'use strict';
const path = require('path');
const { app, BrowserWindow } = require('electron');

const window = require('./window');
const guests = require('./main/guests');
const ipc = require('./main/ipc');
const menu = require('./main/menu');
const extensions = require('./main/extensions');

app.setName('Cargo');
// Native platform WebAuthn lets macOS offer credentials from Apple Passwords
// and other configured providers. Chromium handles these calls directly, so
// the Cargo passkey preload must leave them alone when the native API exists.
if (process.platform == 'darwin' && typeof app.configureWebAuthn == 'function')
  app.configureWebAuthn({ platformPasskeys: true });
// ✅ SECURITY: no page of any kind runs outside Chromium's sandbox.
app.enableSandbox();

// `npm run dev` opts in to hot reload; it slows startup, so `npm start` does not.
const dev = !app.isPackaged && process.env.CARGO_DEV == '1';

if (dev) {
  require('electron-reload')(__dirname, {
    electron: path.join(__dirname, '../node_modules', '.bin', 'electron'),
    hardResetMethod: 'exit'
  });
  require('electron-debug')({ showDevTools: false });
}

// Links from other apps, once Cargo is your browser.
const visit = url => {
  if (!/^https?:\/\//i.test(url || '')) return;
  const win = window.all().find(w => !w.isDestroyed() && w.role != 'incognito') || window();
  const send = () => {
    win.show();
    win.webContents.send('open', { url, outside: true });
  };
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => setTimeout(send, 100));
  else send();
};
const link = args => args.slice(1).find(a => /^https?:\/\//i.test(a));

// Two copies sharing one profile would overwrite each other's tabs.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  require('./main/leave');
  guests();
  ipc();

  app.on('open-url', (ev, url) => {
    ev.preventDefault();
    app.whenReady().then(() => visit(url));
  });

  app.on('second-instance', (ev, args) => {
    if (link(args)) return visit(link(args));
    const [win] = BrowserWindow.getAllWindows();
    if (!win) return window();
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (!window.all().length) window();
  });

  app.whenReady().then(() => {
    menu();
    window();
    extensions.start();
    visit(link(process.argv));
  });
}
