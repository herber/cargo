'use strict';
// Extensions you are writing yourself, run from their folder.
const fs = require('fs');
const path = require('path');
const { dialog, webContents } = require('electron');
const packages = require('../packages');
const runner = require('./runner');
const catalog = require('./catalog');
const shop = require('./shop');

/*
  Writing your own
*/
const collect = async (dir, from = dir, files = new Map(), size = { left: 50e6 }) => {
  for (const item of await fs.promises.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name);
    if (item.name.startsWith('.') || item.name == 'node_modules') continue;
    if (item.isDirectory()) await collect(file, from, files, size);
    else if (item.isFile()) {
      const data = await fs.promises.readFile(file);
      if ((size.left -= data.length) < 0) throw new Error('This folder is larger than 50 MB.');
      files.set(path.relative(from, file).split(path.sep).join('/'), data);
    }
  }
  return files;
};

// Chromium runs an extension for Chrome right from its folder. One for Firefox
// is translated into a copy first.
const prepare = async (from, old) => {
  if (!fs.existsSync(path.join(from, 'manifest.json')))
    throw new Error('There is no manifest.json in this folder.');
  const files = await collect(from);
  const data = packages.manifest(files);
  const firefox = Boolean(data.browser_specific_settings || data.applications);
  const key = firefox ? (old && old.key) || packages.newKey() : undefined;
  const entry = {
    ...shop.describe(
      { id: firefox ? packages.idOf(Buffer.from(key, 'base64')) : old && old.id, key, original: files },
      'folder',
      from
    ),
    path: from,
    background: Boolean(data.manifest_version == 2 && data.background)
  };
  if (firefox)
    await packages.write(packages.fromFirefox(files, await shop.polyfill(), key), catalog.folder(entry));
  else entry.dir = null;
  return entry;
};
const started = async entry => {
  try {
    for (const ses of runner.sessions.keys()) {
      runner.host(ses);
      if (!entry.id) entry.id = (await ses.extensions.loadExtension(catalog.folder(entry))).id;
      await runner.load(ses, entry);
    }
  } catch (err) {
    throw new Error(`Chromium could not start ${entry.name}. ${err.message.split('failed with: ').pop()}`, {
      cause: err
    });
  }
};

const develop = async win => {
  const {
    filePaths: [from]
  } = await dialog.showOpenDialog(win, {
    properties: ['openDirectory'],
    message: 'Choose the folder with manifest.json'
  });
  if (!from) return null;
  const had = catalog.all().find(e => e.path == from);
  if (had) {
    await reload(had.id);
    return had.name;
  }
  const entry = await prepare(from);
  await started(entry);
  catalog.all().push(entry);
  catalog.save();
  catalog.changed();
  return entry.name;
};

const reload = async id => {
  const entry = catalog.all().find(e => e.id == id && e.path);
  if (!entry) throw new Error('Only extensions from a folder can be reloaded.');
  const next = await prepare(entry.path, entry);
  await runner.unload(id);
  if (entry.dir) fs.rmSync(catalog.folder(entry), { recursive: true, force: true });
  Object.assign(entry, next, { on: true });
  try {
    await started(entry);
  } finally {
    catalog.save();
    catalog.changed();
  }
  return entry.name;
};

const inspect = id => {
  const page = webContents
    .getAllWebContents()
    .find(c => c.getType() == 'backgroundPage' && c.getURL().startsWith(`chrome-extension://${id}/`));
  if (!page) throw new Error('This extension has no background page to inspect.');
  page.openDevTools({ mode: 'detach' });
};

Object.assign(exports, { develop, reload, inspect });
