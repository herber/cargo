'use strict';
const electron = require('electron');
const path = require('path');
const platform = require('./utils/platform.js');
const lights = require('./main/lights');

const page = path.join(__dirname, 'index.html');
const windows = new Set();
let main = null;

const create = ({ incognito = false } = {}) => {
  const area = electron.screen.getPrimaryDisplay().workAreaSize;
  const macos = platform() == 'macos';

  const win = new electron.BrowserWindow({
    width: Math.min(1440, Math.floor(area.width * 0.8)),
    height: Math.min(900, Math.floor(area.height * 0.85)),
    minWidth: 640,
    minHeight: 420,
    center: true,
    backgroundColor: incognito || electron.nativeTheme.shouldUseDarkColors ? '#1d1c22' : '#eceaf1',
    titleBarStyle: 'hidden',
    trafficLightPosition: lights.start,
    titleBarOverlay: macos ? false : { color: '#00000000', symbolColor: '#808088', height: 52 },
    show: false,
    title: 'Cargo',
    icon: macos ? undefined : path.join(__dirname, './static/icon.png'),
    webPreferences: {
      // ✅ SECURITY: the interface has no Node.js access, only the preload API
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
      // ✅ REQUIRED: Enables <webview> for the browser UI
      webviewTag: true
    }
  });

  // Only one window restores and saves tabs, others start empty.
  const role = incognito ? 'incognito' : main ? 'extra' : 'main';
  win.role = role;
  if (role == 'main') main = win;
  windows.add(win);
  // macOS delivers three-finger trackpad swipes as a native BrowserWindow event.
  if (process.platform == 'darwin')
    win.on('swipe', (ev, direction) => win.webContents.send('profile-swipe', direction));

  lights.watch(win);
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    windows.delete(win);
    if (main == win) main = null;
  });

  // The interface itself must never navigate anywhere.
  win.webContents.on('will-navigate', ev => ev.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.loadFile(page, {
    query: {
      window: role,
      platform: platform(),
      ...(require('./main/account').ready ? { account: '1' } : {})
    }
  });
  if (!macos) win.setMenuBarVisibility(false);

  return win;
};

module.exports = create;
module.exports.all = () => [...windows];
module.exports.owns = contents => [...windows].some(win => !win.isDestroyed() && win.webContents == contents);
