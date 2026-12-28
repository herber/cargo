'use strict';
// Opens extension packages: checks who signed them, unpacks them, and makes
// Firefox add-ons understandable for Chromium. No Electron in here, so all of
// it can be tested on its own.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const MOST = 400 * 1024 * 1024;
const POLYFILL = 'cargo-browser.js';

// Chrome writes the first half of a SHA-256 with the letters a to p.
const idOf = key =>
  crypto
    .createHash('sha256')
    .update(key)
    .digest('hex')
    .slice(0, 32)
    .replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)));

/*
  .zip
*/
const unzip = data => {
  let end = data.length - 22;
  while (end >= 0 && data.readUInt32LE(end) != 0x06054b50) end--;
  if (end < 0) throw new Error('This is not an extension package.');
  const files = new Map();
  let at = data.readUInt32LE(end + 16);
  let total = 0;
  for (let n = data.readUInt16LE(end + 10); n > 0; n--) {
    if (data.readUInt32LE(at) != 0x02014b50) throw new Error('The package is damaged.');
    const method = data.readUInt16LE(at + 10);
    const packed = data.readUInt32LE(at + 20);
    const size = data.readUInt32LE(at + 24);
    const [names, extra, comment] = [28, 30, 32].map(o => data.readUInt16LE(at + o));
    const local = data.readUInt32LE(at + 42);
    const name = data.toString('utf8', at + 46, at + 46 + names);
    at += 46 + names + extra + comment;
    if (name.endsWith('/')) continue;
    // ✅ SECURITY: a file may never land outside the extension's own folder.
    if (/^[/\\]|\\|\0|^[a-z]:/i.test(name) || name.split('/').includes('..'))
      throw new Error('The package contains an unsafe path.');
    total += size;
    if (total > MOST) throw new Error('The package is too large.');
    const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28);
    const raw = data.subarray(start, start + packed);
    if (method != 0 && method != 8) throw new Error('The package is packed in an unknown way.');
    files.set(name, method ? zlib.inflateRawSync(raw, { maxOutputLength: Math.max(size, 1) }) : raw);
  }
  return files;
};

/*
  .crx, version 3: a signed header followed by a .zip
*/
const fields = data => {
  const out = [];
  let at = 0;
  const number = () => {
    let value = 0;
    for (let shift = 1; ; shift *= 128) {
      if (at >= data.length) throw new Error('The package is damaged.');
      const byte = data[at++];
      value += (byte & 127) * shift;
      if (byte < 128) return value;
    }
  };
  while (at < data.length) {
    const tag = number();
    if ((tag & 7) != 2) throw new Error('The package is damaged.');
    const size = number();
    out.push([Math.floor(tag / 8), data.subarray(at, at + size)]);
    at += size;
  }
  return out;
};

const uncrx = (data, id) => {
  if (data.toString('latin1', 0, 4) != 'Cr24' || data.readUInt32LE(4) != 3)
    throw new Error('This is not a Chrome extension.');
  const size = data.readUInt32LE(8);
  const header = fields(data.subarray(12, 12 + size));
  const zip = data.subarray(12 + size);
  const signed = (header.find(f => f[0] == 10000) || [])[1];
  if (!signed) throw new Error('The extension is not signed.');

  const length = Buffer.alloc(4);
  length.writeUInt32LE(signed.length);
  const message = Buffer.concat([Buffer.from('CRX3 SignedData\0'), length, signed, zip]);
  for (const [field, proof] of header) {
    if (field != 2 && field != 3) continue;
    const parts = Object.fromEntries(fields(proof));
    // ✅ SECURITY: the key has to be the one this extension is named after, and
    // it has to have signed exactly these files.
    if (!parts[1] || !parts[2] || idOf(parts[1]) != id) continue;
    const key = crypto.createPublicKey({ key: parts[1], format: 'der', type: 'spki' });
    if (crypto.verify('sha256', message, key, parts[2]))
      return { files: unzip(zip), key: parts[1].toString('base64') };
  }
  throw new Error('The signature of this extension is not valid.');
};

/*
  Manifests
*/
const manifest = files => {
  const file = files.get('manifest.json');
  if (!file) throw new Error('The package has no manifest.');
  const text = file.toString('utf8').replace(/^\uFEFF/, '');
  // Browsers allow comments in manifests, JSON does not.
  try {
    return JSON.parse(text);
  } catch (err) {
    return JSON.parse(
      text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (all, string) => string || '')
    );
  }
};

const label = (files, data, text) => {
  const key = /^__MSG_(.+)__$/.exec(text || '');
  if (!key) return text;
  for (const locale of ['en', 'en_US', data.default_locale]) {
    const file = files.get(`_locales/${locale}/messages.json`);
    if (!file) continue;
    try {
      const messages = manifest(new Map([['manifest.json', file]]));
      const found = Object.keys(messages).find(k => k.toLowerCase() == key[1].toLowerCase());
      if (found) return messages[found].message;
    } catch (err) {
      /* try the next language */
    }
  }
  return text;
};

// What an extension may do, in words.
const WORDS = {
  tabs: 'See the addresses and titles of your tabs',
  history: 'Read your history',
  bookmarks: 'Read and change bookmarks',
  cookies: 'Read and change cookies',
  downloads: 'Manage downloads',
  clipboardRead: 'Read what you copy',
  nativeMessaging: 'Talk to other apps on this computer',
  debugger: 'Control pages completely',
  proxy: 'Change how you connect to the internet',
  privacy: 'Change privacy settings',
  management: 'See your other extensions',
  geolocation: 'Know your location',
  webRequest: 'See and block what pages load'
};
const powers = data => {
  const asked = [...(data.permissions || []), ...(data.host_permissions || [])].filter(
    p => typeof p == 'string'
  );
  const sites = [
    ...asked.filter(p => p.includes('://') || p == '<all_urls>'),
    ...(data.content_scripts || []).flatMap(c => c.matches || [])
  ];
  const hosts = [
    ...new Set(sites.map(s => (/^[^:]+:\/\/([^/]+)/.exec(s) || ['', '*'])[1].replace(/^\*\./, '')))
  ];
  const out = [];
  if (hosts.includes('*')) out.push('Read and change everything on every website');
  else if (hosts.length)
    out.push(
      `Read and change ${hosts.slice(0, 4).join(', ')}${hosts.length > 4 ? ` and ${hosts.length - 4} more websites` : ''}`
    );
  for (const p of new Set(asked)) if (WORDS[p]) out.push(WORDS[p]);
  return out;
};

/*
  Firefox add-ons speak `browser.*`, which answers with promises, and may start
  a background page in ways Chromium does not know.
*/
const fromFirefox = (files, polyfill, key) => {
  const data = manifest(files);
  if (data.theme || data.langpack_id || data.dictionaries)
    throw new Error('Cargo can add Firefox extensions, but not themes, languages or dictionaries.');
  const out = new Map(files);
  out.set(POLYFILL, Buffer.from(polyfill));

  data.key = key;
  for (const name of [
    'browser_specific_settings',
    'applications',
    'sidebar_action',
    'developer',
    'chrome_settings_overrides'
  ])
    delete data[name];
  for (const list of ['permissions', 'optional_permissions']) {
    if (data[list]) data[list] = [...new Set(data[list].map(p => (p == 'menus' ? 'contextMenus' : p)))];
  }

  const bg = data.background;
  const v3 = data.manifest_version == 3;
  if (bg && v3 && !bg.service_worker && (bg.scripts || bg.page)) {
    const module = bg.type == 'module';
    let scripts = bg.scripts;
    if (!scripts) {
      const page = files.get(bg.page.replace(/^\//, ''));
      scripts = [...(page ? page.toString() : '').matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map(
        m => m[1]
      );
    }
    const paths = [POLYFILL, ...scripts].map(s => `/${s.replace(/^\.?\//, '')}`);
    out.set(
      'cargo-background.js',
      Buffer.from(
        module
          ? paths.map(p => `import ${JSON.stringify(p)};`).join('\n')
          : `self.window = self;\nimportScripts(${paths.map(p => JSON.stringify(p)).join(', ')});`
      )
    );
    data.background = { service_worker: 'cargo-background.js', ...(module ? { type: 'module' } : {}) };
  } else if (bg && bg.scripts) {
    data.background = { scripts: [POLYFILL, ...bg.scripts] };
  }
  if (!v3 && data.background) delete data.background.persistent;

  for (const script of data.content_scripts || [])
    if (script.js && script.world != 'MAIN') script.js = [POLYFILL, ...script.js];

  for (const [name, content] of files) {
    if (!/\.x?html?$/i.test(name)) continue;
    const page = content.toString('utf8');
    const tag = `<script src="/${POLYFILL}"></script>`;
    out.set(
      name,
      Buffer.from(
        /<head[^>]*>/i.test(page)
          ? page.replace(/<head[^>]*>/i, m => m + tag)
          : page.replace(/^(\s*<!doctype[^>]*>)?/i, m => m + tag)
      )
    );
  }
  out.set('manifest.json', Buffer.from(JSON.stringify(data, null, 2)));
  return out;
};

const fromChrome = (files, key) => {
  const data = { ...manifest(files), key };
  return new Map(files).set('manifest.json', Buffer.from(JSON.stringify(data, null, 2)));
};

const write = async (files, dir) => {
  await fs.promises.rm(dir, { recursive: true, force: true });
  const folders = new Set([...files.keys()].map(name => path.dirname(path.join(dir, name))));
  for (const folder of folders) await fs.promises.mkdir(folder, { recursive: true });
  await Promise.all(
    [...files].map(([name, content]) => fs.promises.writeFile(path.join(dir, name), content))
  );
};

const newKey = () =>
  crypto
    .generateKeyPairSync('rsa', { modulusLength: 2048 })
    .publicKey.export({ format: 'der', type: 'spki' })
    .toString('base64');

module.exports = { unzip, uncrx, idOf, manifest, label, powers, fromFirefox, fromChrome, write, newKey };
