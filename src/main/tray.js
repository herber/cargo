'use strict';
// Cargo in the menu bar: your tabs and the few things worth reaching from any
// other app. The menu is made when you open it, so it costs nothing until then.
const path = require('path');
const { app, clipboard, Menu, nativeImage, Tray } = require('electron');
const symbol = require('./symbols');
const claude = require('./claude');
const window = require('../window');

let tray = null;

// Files ending in @2x are picked up for Retina screens.
const logo = () => {
  const image = nativeImage.createFromPath(path.join(__dirname, '../static/menubar.png'));
  image.setTemplateImage(true);
  return image;
};

const front = () => {
  const open = window.all().filter(w => !w.isDestroyed() && w.role != 'incognito');
  const win = open.find(w => w.role == 'main') || open[0] || window();
  if (win.isMinimized()) win.restore();
  win.show();
  app.focus({ steal: true });
  return win;
};
const send =
  (...message) =>
  () => {
    const win = front();
    if (win.webContents.isLoading())
      win.webContents.once('did-finish-load', () => setTimeout(() => win.webContents.send(...message), 150));
    else win.webContents.send(...message);
  };
const run = id => send('shortcut', id);
const item = (label, icon, click, more = {}) => ({ label, icon: symbol(icon), click, ...more });
const short = text => (text.length > 44 ? `${text.slice(0, 44)}…` : text);

const menu = async () => {
  const tabs = window.all().length ? await claude.tabs('list', { quiet: true }).catch(() => []) : [];
  const web = (await clipboard.readText()).trim();
  const copied = /^https?:\/\/\S+$/i.test(web) ? web : null;
  return Menu.buildFromTemplate([
    item('New Tab', 'tabs-create', run('tabs-create')),
    item('New Incognito Window', 'window-incognito', () => window({ incognito: true })),
    item('Ask in Chat', 'chat-toggle', send('ask', '')),
    ...(copied
      ? [
          item(
            `Open ${short(copied.replace(/^https?:\/\/(www\.)?/i, ''))}`,
            'url-copy',
            send('open', { url: copied })
          )
        ]
      : []),
    { type: 'separator' },
    ...tabs
      .slice(0, 12)
      .map(t =>
        item(
          short(t.title || t.url),
          t.active ? 'checkmark' : t.url ? 'globe' : 'tram',
          send('tab-show', t.tab)
        )
      ),
    ...(tabs.length > 12 ? [{ label: `${tabs.length - 12} more tabs`, enabled: false }] : []),
    ...(tabs.length ? [{ type: 'separator' }] : []),
    item('Let AI Apps Use Cargo', 'cursorarrow.rays', send('claude-switch'), {
      type: 'checkbox',
      checked: claude.on()
    }),
    item('Downloads', 'downloads-toggle', run('downloads-toggle')),
    item('Settings', 'settings-toggle', run('settings-toggle')),
    { type: 'separator' },
    item('Quit Cargo', 'power', () => app.quit())
  ]);
};

const set = on => {
  if (process.platform != 'darwin' || Boolean(tray) == on) return;
  if (!on) {
    tray.destroy();
    tray = null;
    return;
  }
  tray = new Tray(logo());
  tray.setToolTip('Cargo');
  const open = async () => {
    const made = await menu();
    if (tray) tray.popUpContextMenu(made);
  };
  tray.on('click', open);
  tray.on('right-click', open);
};

module.exports = { set, menu, shown: () => Boolean(tray) };
