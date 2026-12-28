'use strict';
// Installing from the Chrome Web Store and Firefox Add-ons.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { dialog, session } = require('electron');
const packages = require('../packages');
const { find } = require('../../utils/stores');
const catalog = require('./catalog');
const runner = require('./runner');

/*
  Installing
*/
const sources = {
  chrome: id =>
    `https://clients2.google.com/service/update2/crx?response=redirect&acceptformat=crx3&prodversion=${process.versions.chrome}&x=${encodeURIComponent(`id=${id}&uc`)}`,
  firefox: slug => `https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(slug)}/?lang=en-US`
};

// Downloads use a connection of their own: no cookies, and no extension that
// could get in between.
const get = async url => {
  const answer = await session.fromPartition('cargo-stores').fetch(url, { credentials: 'omit' });
  if (answer.status == 404 || answer.status == 204)
    throw new Error('This extension was not found in the store.');
  if (!answer.ok) throw new Error(`The store answered with an error (${answer.status}).`);
  return answer;
};

const polyfill = async () =>
  (
    await Promise.all(
      ['build/webextension-polyfill', 'static/firefox'].map(n =>
        fs.promises.readFile(path.join(__dirname, `../../${n}.js`), 'utf8')
      )
    )
  ).join('\n;');

const download = {
  async chrome(id) {
    const { files, key } = packages.uncrx(
      Buffer.from(await (await get(sources.chrome(id))).arrayBuffer()),
      id
    );
    return { id, files: packages.fromChrome(files, key), original: files };
  },
  async firefox(slug, old) {
    const about = await (await get(sources.firefox(slug))).json();
    if (about.type != 'extension')
      throw new Error('Cargo can add Firefox extensions, but not themes, languages or dictionaries.');
    const { file, version } = about.current_version;
    if (old && old.version == version) return { version };
    const data = Buffer.from(await (await get(file.url)).arrayBuffer());
    // ✅ SECURITY: exactly the file Mozilla describes, or nothing.
    if (file.hash != `sha256:${crypto.createHash('sha256').update(data).digest('hex')}`)
      throw new Error('The download does not match what Mozilla published.');
    const files = packages.unzip(data);
    // The key decides the id, so it stays the same across updates.
    const key = old ? old.key : packages.newKey();
    return {
      id: packages.idOf(Buffer.from(key, 'base64')),
      key,
      files: packages.fromFirefox(files, await polyfill(), key),
      original: files
    };
  }
};

const ask = async (parent, message, detail, yes) =>
  (
    await dialog.showMessageBox(parent, {
      type: 'question',
      message,
      detail,
      buttons: ['Cancel', yes],
      defaultId: 1,
      cancelId: 0
    })
  ).response == 1;

const describe = (got, store, slug) => {
  const data = packages.manifest(got.original);
  return {
    id: got.id,
    store,
    slug,
    key: got.key,
    version: String(data.version),
    dir: `${String(data.version).replace(/[^\w.-]/g, '_')}-${Date.now().toString(36)}`,
    name: String(packages.label(got.original, data, data.name)).slice(0, 80),
    powers: packages.powers(data),
    network: catalog.watches(data.permissions),
    options: Boolean(data.options_page || (data.options_ui && data.options_ui.page)),
    on: true
  };
};

const install = async (win, address) => {
  const wanted = find(address);
  if (!wanted)
    throw new Error('Paste the address of an extension in the Chrome Web Store or in Firefox Add-ons.');
  const had = catalog.all().find(e => e.store == wanted.store && e.slug == wanted.id);
  if (had) throw new Error(`${had.name} is already installed.`);
  const got = await download[wanted.store](wanted.id);
  const entry = describe(got, wanted.store, wanted.id);
  const can = entry.powers.length
    ? `It can:\n${entry.powers.map(p => `• ${p}`).join('\n')}`
    : 'It needs no special access.';
  if (!(await ask(win, `Add “${entry.name}” to Cargo?`, can, 'Add'))) return null;

  await packages.write(got.files, catalog.folder(entry));
  try {
    await runner.everywhere(ses => runner.load(ses, entry));
  } catch (err) {
    await runner.unload(entry.id);
    fs.rmSync(path.join(catalog.root(), entry.id), { recursive: true, force: true });
    throw new Error(`Chromium could not start ${entry.name}. ${err.message.split('failed with: ').pop()}`, {
      cause: err
    });
  }
  catalog.all().push(entry);
  catalog.save();
  catalog.changed();
  return entry.name;
};

const remove = async id => {
  const entry = catalog.all().find(e => e.id == id);
  if (!entry) return;
  await runner.unload(id);
  catalog.list = catalog.all().filter(e => e != entry);
  catalog.save();
  fs.rmSync(path.join(catalog.root(), entry.id), { recursive: true, force: true });
  catalog.changed();
};

const toggle = async (id, on) => {
  const entry = catalog.all().find(e => e.id == id);
  if (!entry) return;
  if (on) await runner.everywhere(ses => runner.load(ses, entry));
  else await runner.unload(id);
  entry.on = Boolean(on);
  catalog.save();
  catalog.changed();
};

Object.assign(exports, { sources, polyfill, download, ask, describe, install, remove, toggle });
