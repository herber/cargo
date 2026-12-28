'use strict';
// What the Develop menu does to a page: the docked inspector, device mode,
// simulated conditions, screenshots and the source.
const { app, session, WebContentsView, BrowserWindow } = require('electron');
const keys = require('./keys');
const { networks, visions } = require('../utils/devices');

// The inspector is a native view on top of the window, because Chromium does not
// connect one inside a <webview>. Its session never sees a website.
const PARTITION = 'cargo-devtools';
const isFrame = contents => contents.session == session.fromPartition(PARTITION);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/*
  The inspector
*/
const PANELS = ['elements', 'console', 'sources', 'network', 'timeline', 'resources'];
const show = async (frame, panel) => {
  const id = panel == 'pick' ? 'elements' : panel;
  // It picks a panel of its own when it starts. Asking before that is asking in vain.
  const code = `import('devtools://devtools/bundled/ui/legacy/legacy.js').then(async UI => {
    const { tabbedPane } = UI.InspectorView.InspectorView.instance();
    if (!tabbedPane || !tabbedPane.selectedTabId) return false;
    const views = UI.ViewManager.ViewManager.instance();
    if (views.isViewVisible('${id}')) return true;
    await views.showView('${id}');
    return false;
  }).catch(() => false)`;
  // It takes a moment to start, longer the first time and on a busy computer.
  // Its own choice can also come after ours, so ours has to stay a while.
  const end = Date.now() + 20000;
  let stayed = 0;
  while (!frame.isDestroyed() && Date.now() < end) {
    const there =
      frame.getURL().startsWith('devtools:') &&
      !frame.isLoading() &&
      (await frame.executeJavaScript(code).catch(() => false));
    stayed = there ? stayed + 1 : 0;
    if (stayed == 6) {
      if (panel == 'pick')
        await frame
          .executeJavaScript(
            `import('devtools://devtools/bundled/ui/legacy/legacy.js').then(UI => UI.ActionRegistry.ActionRegistry.instance().getAction('elements.toggle-element-search').execute()).then(() => true)`
          )
          .catch(() => {});
      return;
    }
    await sleep(50);
  }
};

const views = new Map(); // a tab's contents -> its docked inspector
// The inspector has its own menus, and keys such as ⌘F and ⌘P.
const KEYS =
  /^(webview-devtools|webview-reload|dev-|tabs-(create|remove-current|reopen|go-to|last|switch)|window-)/;

const dock = contents => {
  if (views.has(contents)) return views.get(contents).view.webContents;
  const host = contents.hostWebContents;
  const win = BrowserWindow.fromWebContents(host);
  const view = new WebContentsView({
    webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  const frame = view.webContents;
  const send = (...args) => {
    if (!host.isDestroyed()) host.send(...args);
  };
  view.setVisible(false);
  view.setBorderRadius(8);
  win.contentView.addChildView(view);
  keys(frame, send, KEYS);
  frame.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) send('open', { url });
    return { action: 'deny' };
  });
  const gone = () => close(contents);
  contents.once('destroyed', gone);
  views.set(contents, { view, win, gone });
  contents.setDevToolsWebContents(frame);
  contents.openDevTools();
  return frame;
};

const close = contents => {
  const docked = views.get(contents);
  if (!contents.isDestroyed()) contents.closeDevTools();
  if (!docked) return;
  views.delete(contents);
  if (!contents.isDestroyed()) contents.removeListener('destroyed', docked.gone);
  if (!docked.win.isDestroyed()) docked.win.contentView.removeChildView(docked.view);
  if (!docked.view.webContents.isDestroyed()) docked.view.webContents.close();
};

// The interface says where it left room, or null while something covers it.
const place = (contents, box) => {
  const docked = views.get(contents);
  if (!docked) return;
  if (box)
    docked.view.setBounds(
      Object.fromEntries(
        ['x', 'y', 'width', 'height'].map(k => [k, Math.max(0, Math.round(Number(box[k]) || 0))])
      )
    );
  docked.view.setVisible(Boolean(box));
};

// A still picture takes its place under menus and dialogs.
const cover = async contents => {
  const docked = views.get(contents);
  return docked ? (await docked.view.webContents.capturePage()).toDataURL() : null;
};

const open = async (contents, docked, { panel, point } = {}) => {
  if (docked) dock(contents);
  else if (!contents.isDevToolsOpened()) contents.openDevTools({ mode: 'detach' });
  for (let i = 0; i < 40 && !contents.devToolsWebContents; i++) await sleep(25);
  const frame = contents.devToolsWebContents;
  if (!frame) return;
  if (point) {
    await show(frame, 'elements');
    contents.inspectElement(Math.round(Number(point.x)), Math.round(Number(point.y)));
  } else if (PANELS.includes(panel) || panel == 'pick') await show(frame, panel);
};

/*
  Simulating
*/
const held = new WeakMap(); // what each page is asked to pretend

const link = contents => {
  if (!contents.debugger.isAttached()) contents.debugger.attach('1.3');
  return (method, params) => contents.debugger.sendCommand(method, params);
};

const simulate = async (contents, { device, sim = {} }) => {
  const idle = !device && !Object.values(sim).some(Boolean);
  if (idle) {
    held.delete(contents);
    // Letting go undoes everything at once.
    if (contents.debugger.isAttached()) contents.debugger.detach();
    return;
  }
  held.set(contents, true);
  const send = link(contents);
  if (device) {
    const number = (value, least, most) => Math.min(most, Math.max(least, Number(value) || least));
    await send('Emulation.setDeviceMetricsOverride', {
      width: Math.round(number(device.width, 50, 9999)),
      height: Math.round(number(device.height, 50, 9999)),
      deviceScaleFactor: number(device.dpr, 0.5, 5),
      mobile: Boolean(device.mobile),
      scale: number(device.scale || 1, 0.05, 1)
    });
  } else await send('Emulation.clearDeviceMetricsOverride');
  const touch = Boolean(device && device.touch);
  await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
  await send('Emulation.setEmitTouchEventsForMouse', { enabled: touch, configuration: 'mobile' });
  await send('Emulation.setUserAgentOverride', {
    userAgent: (device && device.agent) || contents.getUserAgent()
  });

  const features = [];
  if (sim.scheme)
    features.push({ name: 'prefers-color-scheme', value: sim.scheme == 'dark' ? 'dark' : 'light' });
  if (sim.motion) features.push({ name: 'prefers-reduced-motion', value: 'reduce' });
  await send('Emulation.setEmulatedMedia', { media: sim.print ? 'print' : '', features });
  await send('Emulation.setEmulatedVisionDeficiency', {
    type: Object.hasOwn(visions, sim.vision || '') ? sim.vision : 'none'
  });
  await send('Emulation.setScriptExecutionDisabled', { value: Boolean(sim.scripts) });
  await send('Emulation.setCPUThrottlingRate', { rate: sim.slow ? 4 : 1 });
  const net = Object.hasOwn(networks, sim.network || '') ? networks[sim.network] : null;
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: Boolean(sim.cache) });
  await send(
    'Network.emulateNetworkConditions',
    net
      ? {
          offline: Boolean(net.offline),
          latency: net.latency,
          downloadThroughput: net.down,
          uploadThroughput: net.up
        }
      : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }
  );
};

// Borrows the connection for one question.
const once = async (contents, ask) => {
  const send = link(contents);
  try {
    return await ask(send);
  } finally {
    if (!held.has(contents) && !contents.isDestroyed() && contents.debugger.isAttached())
      contents.debugger.detach();
  }
};

/*
  Looking
*/
// The whole page, however long. Chromium cannot draw more than 16384 pixels.
const picture = contents =>
  once(contents, async send => {
    const { cssContentSize: size, cssVisualViewport: view } = await send('Page.getLayoutMetrics');
    const { result } = await send('Runtime.evaluate', {
      expression: 'devicePixelRatio',
      returnByValue: true
    });
    const height = Math.min(Math.ceil(size.height), Math.floor(16384 / (result.value || 1)));
    const { data } = await send('Page.captureScreenshot', {
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: Math.ceil(Math.max(size.width, view.clientWidth)), height, scale: 1 }
    });
    return Buffer.from(data, 'base64');
  });

const source = contents =>
  once(contents, async send => {
    await send('Page.enable');
    const {
      frameTree: { frame }
    } = await send('Page.getResourceTree');
    const { content, base64Encoded } = await send('Page.getResourceContent', {
      frameId: frame.id,
      url: frame.url
    });
    return (base64Encoded ? Buffer.from(content, 'base64').toString('utf8') : content).slice(0, 3e6);
  });

/*
  Certificates you made for your own computer
*/
let trusting = false;
const mine = url => /^(localhost|.+\.localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(url).hostname);
app.on('certificate-error', (ev, contents, url, error, certificate, answer) => {
  if (!trusting || !mine(url)) return;
  ev.preventDefault();
  answer(true);
});

module.exports = {
  isFrame,
  open,
  close,
  place,
  cover,
  simulate,
  picture,
  source,
  trust: yes => {
    trusting = yes;
  }
};
