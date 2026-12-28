'use strict';
// What is installed, and which of it watches the network.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const window = require('../../window');
const privacy = require('../privacy');

const root = () => path.join(app.getPath('userData'), 'Extensions');
const index = () => path.join(root(), 'installed.json');
exports.list = null;

const all = () => {
  if (!exports.list) {
    try {
      exports.list = JSON.parse(fs.readFileSync(index(), 'utf8'));
    } catch (err) {
      exports.list = [];
    }
  }
  return exports.list;
};
const save = () => {
  fs.mkdirSync(root(), { recursive: true });
  fs.writeFileSync(`${index()}.new`, JSON.stringify(all(), null, 2));
  fs.renameSync(`${index()}.new`, index());
};
// One you are writing yourself runs from your own folder.
const folder = entry => (entry.path && !entry.dir ? entry.path : path.join(root(), entry.id, entry.dir));
const own = url => /^chrome-extension:\/\//.test(url || '');

// Some extensions, such as ad blockers, need the network for themselves.
const NETWORK = [
  'webRequest',
  'webRequestBlocking',
  'declarativeNetRequest',
  'declarativeNetRequestWithHostAccess'
];
const watches = permissions => (permissions || []).some(p => NETWORK.includes(p));
const settle = () =>
  privacy.yieldTo(
    all()
      .filter(e => e.on && e.network)
      .map(e => e.name)
  );

let queued = false;
const changed = () => {
  settle();
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    for (const win of window.all()) if (!win.isDestroyed()) win.webContents.send('extensions');
  }, 30);
};

Object.assign(exports, { root, all, save, folder, own, watches, settle, changed });
