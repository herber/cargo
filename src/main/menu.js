'use strict';
const { app, Menu, BrowserWindow } = require('electron');
const { shortcuts, accelerator } = require('../utils/shortcuts');
const window = require('../window');
const symbol = require('./symbols');

const mac = process.platform == 'darwin';

// Keys are handled in keys.js, which runs before the menu does. The menu only
// has to show them, and to work when it is clicked.
const items = (name, icons) =>
  shortcuts
    .filter(s => s.menu == name)
    .map(s => ({
      label: s.label,
      icon: icons ? symbol(s.id) : undefined,
      accelerator: accelerator(s.keys[s.keys.length > 1 && s.soft ? 1 : 0]),
      registerAccelerator: false,
      click: () => {
        const win = BrowserWindow.getFocusedWindow();
        if (win && window.owns(win.webContents)) win.webContents.send('shortcut', s.id);
        else if (s.id == 'window-new' || s.id == 'tabs-create') window();
        else if (s.id == 'window-incognito') window({ incognito: true });
      }
    }));

const build = icons => {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac
        ? [
            {
              label: 'Cargo',
              submenu: [
                { role: 'about' },
                { type: 'separator' },
                { role: 'services' },
                { type: 'separator' },
                { label: 'Hide Cargo', click: () => app.hide() },
                { role: 'hideOthers' },
                { role: 'unhide' },
                { type: 'separator' },
                { role: 'quit' }
              ]
            }
          ]
        : []),
      {
        label: 'File',
        submenu: [...items('File', icons), ...(mac ? [] : [{ type: 'separator' }, { role: 'quit' }])]
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'pasteAndMatchStyle' },
          { role: 'delete' },
          { role: 'selectAll' },
          { type: 'separator' },
          ...items('Edit', icons)
        ]
      },
      {
        label: 'View',
        submenu: [...items('View', icons), { type: 'separator' }, { role: 'togglefullscreen' }]
      },
      { label: 'Develop', submenu: items('Develop', icons) },
      { label: 'Tabs', submenu: items('Tabs', icons) },
      { label: 'Chat', submenu: items('Chat', icons) },
      { label: 'Library', submenu: items('Library', icons) },
      { role: 'window', submenu: [{ role: 'minimize' }, { role: 'zoom' }] }
    ])
  );
};

// The symbols take a moment to draw, so the menus get them after the start.
let icons = false;
module.exports = () => {
  build(false);
  if (mac)
    setTimeout(() => {
      icons = true;
      build(true);
    }, 1500);
};
module.exports.refresh = () => build(icons);
