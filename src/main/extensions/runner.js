'use strict';
// Running extensions, and opening the tabs they ask for.
const { dialog, webContents, BrowserWindow } = require('electron');
const window = require('../../window');
const packages = require('../packages');
const catalog = require('./catalog');

const sessions = new Map(); // session -> its host, or null while nothing is installed
const readiness = new Map(); // session -> the extensions loaded into it
const shown = new Map(); // session -> the tab you are looking at
const waiting = []; // extensions waiting for the tab they asked for
let begun = Promise.resolve(); // done once everything installed is running

/*
  Running them
*/
const page = (url, ses) => {
  const win = new BrowserWindow({
    width: 960,
    height: 720,
    title: 'Cargo',
    autoHideMenuBar: true,
    webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  win.loadURL(url);
  return win;
};

const cargoWindow = () => {
  const open = window.all().filter(w => !w.isDestroyed() && w.role != 'incognito');
  return open.find(w => w.isFocused()) || open[0] || window();
};

const openTab = (url, ses, active = true) =>
  new Promise((resolve, reject) => {
    if (catalog.own(url)) {
      const win = page(url, ses);
      return resolve([win.webContents, win]);
    }
    if (!/^https?:/i.test(url || ''))
      return reject(new Error('Cargo cannot open this address for an extension.'));
    const win = cargoWindow();
    const entry = { win, resolve };
    waiting.push(entry);
    setTimeout(() => {
      const i = waiting.indexOf(entry);
      if (i >= 0) {
        waiting.splice(i, 1);
        reject(new Error('The tab did not open.'));
      }
    }, 8000);
    const send = () => win.webContents.send('open', { url, background: active === false });
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => setTimeout(send, 100));
    else send();
  });

const tell = what => contents => {
  const host = contents.isDestroyed() ? null : contents.hostWebContents;
  if (host && !host.isDestroyed()) host.send('tab', { do: what, contents: contents.id });
  else if (what == 'close' && !contents.isDestroyed()) BrowserWindow.fromWebContents(contents).close();
};

const host = ses => {
  if (sessions.get(ses)) return sessions.get(ses);
  const { ElectronChromeExtensions } = require('../../build/extensions.js');
  const made = new ElectronChromeExtensions({
    session: ses,
    createTab: details => openTab(details.url, ses, details.active),
    selectTab: tell('select'),
    removeTab: tell('close'),
    createWindow: async details => {
      const [url] = [].concat(details.url || []);
      return catalog.own(url) ? page(url, ses) : (await openTab(url || 'https://home.cargo/', ses))[1];
    },
    removeWindow: win => {
      if (!window.owns(win.webContents)) win.close();
    },
    requestPermissions: async (extension, permissions) => {
      const extra = packages.powers({
        permissions: permissions.permissions,
        host_permissions: permissions.origins
      });
      const { response } = await dialog.showMessageBox(cargoWindow(), {
        type: 'question',
        message: `${extension.name} wants to do more`,
        detail: extra.map(p => `• ${p}`).join('\n'),
        buttons: ['Don’t Allow', 'Allow'],
        defaultId: 0,
        cancelId: 0
      });
      if (response == 1 && catalog.watches(permissions.permissions)) {
        const entry = catalog.all().find(e => e.id == extension.id);
        if (entry) {
          entry.network = true;
          catalog.save();
          catalog.settle();
        }
      }
      return response == 1;
    }
  });
  sessions.set(ses, made);
  made.api.browserAction.observers.add({ isDestroyed: () => false, send: catalog.changed });
  // Tabs that were already open when the first extension arrived.
  for (const contents of webContents.getAllWebContents()) {
    if (contents.getType() == 'webview' && contents.session == ses && contents.hostWebContents)
      made.addTab(contents, BrowserWindow.fromWebContents(contents.hostWebContents));
  }
  const now = shown.get(ses);
  if (now && !now.isDestroyed()) made.selectTab(now);
  return made;
};

const load = async (ses, entry) => {
  host(ses);
  if (ses.extensions.getExtension(entry.id)) return;
  const { manifest, url } = await ses.extensions.loadExtension(catalog.folder(entry));
  // Those installed before Cargo kept track of this.
  if (!entry.network && catalog.watches(manifest.permissions)) {
    entry.network = true;
    catalog.settle();
  }
  if (manifest.manifest_version != 2 || !manifest.background) return;
  // Pages may talk to the background page right away, so wait until it listens.
  for (let i = 0; i < 100; i++) {
    const page = webContents
      .getAllWebContents()
      .find(c => c.getType() == 'backgroundPage' && c.session == ses && c.getURL().startsWith(url));
    if (page && !page.isLoading()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};

// A profile was opened.
const attach = ses => {
  if (sessions.has(ses)) return readiness.get(ses) || Promise.resolve();
  sessions.set(ses, null);
  catalog.settle();
  const loading = catalog
    .all()
    .filter(e => e.on)
    .map(entry => load(ses, entry).catch(err => console.warn(`${entry.name}: ${err.message}`)));
  const ready = Promise.all(loading);
  readiness.set(ses, ready);
  begun = Promise.all([begun, ready]);
  return ready;
};

// A tab was opened.
const track = (contents, win) => {
  const made = sessions.get(contents.session);
  if (made) made.addTab(contents, win);
  const i = waiting.findIndex(w => w.win == win);
  if (i >= 0) waiting.splice(i, 1)[0].resolve([contents, win]);
};

const select = contents => {
  shown.set(contents.session, contents);
  const made = sessions.get(contents.session);
  if (made) {
    made.selectTab(contents);
    catalog.changed();
  }
};

const everywhere = async fn => {
  for (const ses of sessions.keys()) await fn(ses);
};
const unload = id =>
  everywhere(async ses => {
    if (ses.extensions.getExtension(id)) ses.extensions.removeExtension(id);
  });

const ready = ses =>
  ses
    ? readiness.get(ses) || Promise.resolve()
    : Promise.race([begun, new Promise(resolve => setTimeout(resolve, 1500))]).then(() => true);

Object.assign(exports, {
  sessions,
  page,
  cargoWindow,
  host,
  load,
  attach,
  track,
  select,
  everywhere,
  unload,
  ready
});
