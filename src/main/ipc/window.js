'use strict';
// Windows, the system around them, and shortcuts.
const lights = require('../lights');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { app, nativeImage, dialog, nativeTheme, clipboard, screen, BrowserWindow } = require('electron');
const window = require('../../window');
const tray = require('../tray');
const keys = require('../keys');
const vault = require('../vault');
const menu = require('../menu');
const { customize } = require('../../utils/shortcuts');

module.exports = bus => {
  bus.on('dark-mode', (ev, theme) => {
    if (['light', 'dark', 'system'].includes(theme)) nativeTheme.themeSource = theme;
  });
  bus.on('window-new', () => window());
  // See view/edge.js. The buttons only exist on macOS.
  bus.on('window-buttons', (ev, buttons) => lights.set(BrowserWindow.fromWebContents(ev.sender), buttons));
  bus.handle('pointer', ev => {
    const win = BrowserWindow.fromWebContents(ev.sender);
    const at = screen.getCursorScreenPoint();
    const { x, y } = win.getContentBounds();
    return { x: at.x - x, y: at.y - y };
  });
  bus.on('window-incognito', () => window({ incognito: true }));
  bus.on('copy', (ev, text) => clipboard.writeText(String(text)));

  bus.on('shortcuts', (ev, own) => {
    customize(own);
    menu.refresh();
  });
  bus.on('keys-pause', (ev, yes) => {
    keys.pause(yes === true);
    if (yes) ev.sender.once('did-start-navigation', () => keys.pause(false));
  });

  const picture = () => path.join(app.getPath('userData'), 'home-picture.jpg');
  bus.handle('home-picture', async (ev, change) => {
    if (change == 'remove') await fs.promises.rm(picture(), { force: true });
    if (change == 'choose') {
      const {
        filePaths: [file]
      } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(ev.sender), {
        properties: ['openFile'],
        filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png'] }]
      });
      if (!file) return undefined;
      const image = nativeImage.createFromPath(file);
      if (image.isEmpty()) throw new Error('This picture could not be read.');
      await fs.promises.writeFile(
        picture(),
        (image.getSize().width > 2560 ? image.resize({ width: 2560, quality: 'best' }) : image).toJPEG(85)
      );
    }
    return fs.promises.readFile(picture()).then(
      data => `data:image/jpeg;base64,${data.toString('base64')}`,
      () => null
    );
  });

  bus.handle('passkeys', (ev, gone) => (gone ? vault.remove(String(gone)) : vault.list()));

  // Apple lets Safari use the passkeys saved on a Mac, and not Cargo.
  bus.handle('safari', (ev, address) => {
    const url = new URL(address);
    if (process.platform != 'darwin' || !/^https?:$/.test(url.protocol))
      throw new Error('Only websites open in Safari');
    return new Promise((resolve, reject) =>
      execFile('/usr/bin/open', ['-b', 'com.apple.Safari', url.href], err => (err ? reject(err) : resolve()))
    );
  });

  bus.handle('default-browser', (ev, wanted) => {
    const can = app.isPackaged;
    if (can && wanted) ['http', 'https'].forEach(s => app.setAsDefaultProtocolClient(s));
    return { can, is: can && app.isDefaultProtocolClient('https') };
  });
  bus.on('menu-bar', (ev, yes) => tray.set(Boolean(yes)));
};
