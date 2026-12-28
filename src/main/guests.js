'use strict';
const path = require('path');
const { app, session, Menu, clipboard, webContents, dialog, BrowserWindow } = require('electron');
const window = require('../window');
const keys = require('./keys');
const downloads = require('./downloads');
const extensions = require('./extensions');
const develop = require('./develop');
const privacy = require('./privacy');
const passkey = require('./passkey');
const { isLocalPDF } = require('./local-pdf');

// Websites see Chromium's main version, and Cargo's name after it, where Edge and
// Opera have theirs. Google shows a page from years ago to a browser that names
// Electron, and refuses sign-in to one that claims to be Chrome and nothing else.
const plain = agent =>
  agent.replace(
    /(\(KHTML, like Gecko\)) .*?Chrome\/(\d+)[\d.]*.*? (Safari\/[\d.]+).*/,
    `$1 Chrome/$2.0.0.0 $3 Cargo/${require('../../package.json').version}`
  );
app.userAgentFallback = plain(app.userAgentFallback);

const web = url => /^https?:/i.test(url);
const allowed = url => web(url) || isLocalPDF(url) || url == 'about:blank';

const hostname = url => {
  try {
    return new URL(url).host;
  } catch (err) {
    return url;
  }
};

const ASK = {
  media: 'use your camera or microphone',
  geolocation: 'know your location',
  notifications: 'show notifications'
};

const given = new WeakMap(); // session -> what you answered

const prepare = (ses, incognito) => {
  if (ses.cargo) return;
  ses.cargo = true;
  const answers = new Map();
  given.set(ses, answers);
  privacy.attach(ses);
  if (process.platform == 'darwin')
    ses.registerPreloadScript({ type: 'frame', id: 'cargo-passkey', filePath: passkey.script });
  const key = (origin, permission) => `${hostname(origin)} ${permission}`;

  // ✅ SECURITY: everything is denied unless it is harmless or you say yes.
  // Answers last until Cargo quits.
  ses.setPermissionRequestHandler(async (contents, permission, callback, details) => {
    if (permission == 'fullscreen' || permission == 'clipboard-sanitized-write') return callback(true);
    if (permission == 'openExternal') return callback(/^(mailto|tel):/i.test(details.externalURL || ''));

    const origin = details.requestingUrl || contents.getURL();
    if (!ASK[permission] || !web(origin) || !privacy.may(permission)) return callback(false);

    const id = key(origin, permission);
    if (!answers.has(id)) {
      const parent = BrowserWindow.fromWebContents(contents.hostWebContents || contents);
      answers.set(
        id,
        dialog
          .showMessageBox(parent, {
            type: 'question',
            message: `${hostname(origin)} wants to ${ASK[permission]}`,
            buttons: ['Don’t Allow', 'Allow'],
            defaultId: 0,
            cancelId: 0
          })
          .then(({ response }) => response == 1)
      );
    }
    const yes = await answers.get(id);
    answers.set(id, yes);
    callback(yes);
  });

  ses.setPermissionCheckHandler(
    (contents, permission, origin) =>
      permission == 'fullscreen' ||
      permission == 'clipboard-sanitized-write' ||
      answers.get(key(origin, permission)) === true
  );

  downloads(ses, incognito);
  if (!incognito) extensions.attach(ses);
};

const contextMenu = (contents, send) => (ev, p) => {
  const text = p.selectionText.trim();
  const items = [];
  const add = (label, click, enabled = true) => items.push({ label, click, enabled });
  const line = () => {
    if (items.length && items[items.length - 1].type != 'separator') items.push({ type: 'separator' });
  };

  if (web(p.linkURL)) {
    add('Open Link in New Tab', () => send('open', { url: p.linkURL, background: true }));
    add('Open Link in Split View', () => send('open', { url: p.linkURL, split: true }));
    add('Peek at Link', () => send('peek', p.linkURL));
    add('Copy Link', () => clipboard.writeText(p.linkURL));
    line();
  }
  if (p.mediaType == 'image' && web(p.srcURL)) {
    add('Open Image in New Tab', () => send('open', { url: p.srcURL, background: true }));
    add('Save Image', () => contents.downloadURL(p.srcURL));
    add('Copy Image', () => contents.copyImageAt(p.x, p.y));
    line();
  }
  if (p.isEditable) {
    for (const word of p.dictionarySuggestions.slice(0, 4))
      add(word, () => contents.replaceMisspelling(word));
    line();
    items.push(
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'selectAll' }
    );
    line();
  } else if (text) {
    items.push({ role: 'copy' });
  }
  if (text) {
    const short = text.length > 24 ? text.slice(0, 24) + '…' : text;
    add(`Search for “${short}”`, () => send('open', { search: text }));
    add(`Ask About “${short}”`, () => send('ask', text.slice(0, 20000)));
    line();
  }
  if (!items.length) {
    add('Back', () => contents.navigationHistory.goBack(), contents.navigationHistory.canGoBack());
    add('Forward', () => contents.navigationHistory.goForward(), contents.navigationHistory.canGoForward());
    add('Reload', () => contents.reload());
    line();
    add('Ask About This Page', () => send('ask', ''));
    add('Save as PDF', () => send('shortcut', 'page-pdf'));
    line();
  }
  const extra = extensions.menuItems(contents, p);
  if (extra.length) {
    items.push(...extra);
    line();
  }
  add('Inspect Element', () => send('inspect', contents.id, { x: p.x, y: p.y }));
  // With its frame, macOS adds AutoFill, which fills in from the Passwords app.
  Menu.buildFromTemplate(items).popup(p.frame ? { frame: p.frame } : {});
};

const guest = contents => {
  const send = (...args) => {
    const host = contents.isDestroyed() ? null : contents.hostWebContents;
    if (host && !host.isDestroyed()) host.send(...args);
  };

  privacy.track(contents);
  keys(contents, send);
  contents.on('context-menu', contextMenu(contents, send));

  contents.setWindowOpenHandler(({ url, disposition, features }) => {
    if (!web(url) && !(url == 'about:blank' && features)) return { action: 'deny' };

    // Sign-in popups need a real window that can talk to the page that opened it.
    if (disposition == 'new-window' && features) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            webviewTag: false,
            preload: undefined
          }
        }
      };
    }
    if (disposition == 'new-window') send('peek', url);
    else send('open', { url, background: disposition == 'background-tab', from: contents.id });
    return { action: 'deny' };
  });
};

module.exports = () => {
  passkey();
  app.on('session-created', ses => prepare(ses, !ses.isPersistent()));
  app.whenReady().then(() => prepare(session.defaultSession, false));

  app.on('web-contents-created', (event, contents) => {
    // See develop.js for what the inspector may do.
    if (develop.isFrame(contents)) return;

    // ✅ SECURITY: a <webview> can only ever be created with these settings.
    contents.on('will-attach-webview', (ev, prefs, params) => {
      if (!window.owns(contents) || !allowed(params.src)) return ev.preventDefault();
      prefs.preload = path.join(__dirname, '../guest.js');
      prefs.nodeIntegration = false;
      prefs.nodeIntegrationInSubFrames = false;
      prefs.contextIsolation = true;
      prefs.sandbox = true;
      prefs.webSecurity = true;
      // Chromium's built-in PDF reader is a plugin inside a guest webview.
      // It stays sandboxed with the page and receives no Cargo privileges.
      prefs.plugins = true;
      prefs.webviewTag = false;
      prefs.allowRunningInsecureContent = false;
    });

    contents.on('did-attach-webview', (ev, tab) =>
      extensions.track(tab, BrowserWindow.fromWebContents(contents))
    );

    // Websites may not reach local files, whatever starts the navigation. An
    // extension may move between its own pages.
    const within = url =>
      extensions.own(url) &&
      extensions.own(contents.getURL()) &&
      new URL(url).host == new URL(contents.getURL()).host;
    const guard = (ev, url) => {
      if (
        !window.owns(contents) &&
        !allowed(ev.url || url) &&
        !within(ev.url || url) &&
        !/^(mailto|tel):/i.test(ev.url || url)
      )
        ev.preventDefault();
    };
    contents.on('will-navigate', guard);
    contents.on('will-redirect', guard);

    if (contents.getType() == 'webview') return guest(contents);

    if (contents.getType() == 'window') {
      setImmediate(() => {
        if (contents.isDestroyed()) return;
        if (window.owns(contents)) return keys(contents, (...args) => contents.send(...args));
        // A popup opened by a website.
        contents.setWindowOpenHandler(({ url }) => {
          const [win] = window.all();
          if (web(url) && win) win.webContents.send('open', { url });
          return { action: 'deny' };
        });
      });
    }
  });
};

// What a website may do, and forgetting it.
module.exports.allowed = contents => {
  const answers = given.get(contents.session) || new Map();
  return Object.keys(ASK)
    .filter(p => typeof answers.get(`${hostname(contents.getURL())} ${p}`) == 'boolean')
    .map(p => ({
      permission: p,
      text: ASK[p][0].toUpperCase() + ASK[p].slice(1),
      yes: answers.get(`${hostname(contents.getURL())} ${p}`)
    }));
};
module.exports.forget = (contents, permission) =>
  given.get(contents.session).delete(`${hostname(contents.getURL())} ${permission}`);

module.exports.find = (id, host) => {
  const contents = Number.isInteger(id) ? webContents.fromId(id) : null;
  return contents && contents.hostWebContents == host ? contents : null;
};
