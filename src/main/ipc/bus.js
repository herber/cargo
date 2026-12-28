'use strict';
// Who may ask, and what several handlers need.
const fs = require('fs');
const path = require('path');
const { app, ipcMain, dialog, BrowserWindow } = require('electron');
const window = require('../../window');
const { find } = require('../guests');
const develop = require('../develop');

module.exports = bus => {
  // ✅ SECURITY: only Cargo's own interface may call these.
  const trusted = ev => window.owns(ev.sender) && ev.senderFrame == ev.sender.mainFrame;
  const on = (channel, fn) =>
    ipcMain.on(channel, (ev, ...args) => {
      if (trusted(ev)) fn(ev, ...args);
    });
  const handle = (channel, fn) =>
    ipcMain.handle(channel, (ev, ...args) => {
      if (!trusted(ev)) throw new Error('Not allowed');
      return fn(ev, ...args);
    });

  const save = async (ev, name, data) => {
    const { filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(ev.sender), {
      defaultPath: path.join(app.getPath('downloads'), name.replace(/[/\\:]/g, '-').slice(0, 100))
    });
    if (filePath) await fs.promises.writeFile(filePath, typeof data == 'function' ? await data() : data);
    return Boolean(filePath);
  };

  const tab =
    fn =>
    (ev, id, ...args) => {
      const contents = find(id, ev.sender);
      if (!contents || develop.isFrame(contents)) throw new Error('This page is gone.');
      return fn(contents, ev, ...args);
    };

  Object.assign(bus, { on, handle, save, tab });
};
