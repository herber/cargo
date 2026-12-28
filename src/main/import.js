'use strict';
// Reads bookmarks and history from the other browsers on this computer. It only
// looks whether they exist until you choose one, and never changes their files.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app } = require('electron');

const HISTORY = 3000;

// name: [engine, folder on macOS, on Windows, on Linux]
const browsers = {
  Chrome: ['chromium', 'Google/Chrome', 'Google/Chrome/User Data', 'google-chrome'],
  Arc: ['chromium', 'Arc/User Data'],
  Dia: ['chromium', 'Dia/User Data'],
  Brave: [
    'chromium',
    'BraveSoftware/Brave-Browser',
    'BraveSoftware/Brave-Browser/User Data',
    'BraveSoftware/Brave-Browser'
  ],
  Edge: ['chromium', 'Microsoft Edge', 'Microsoft/Edge/User Data', 'microsoft-edge'],
  Vivaldi: ['chromium', 'Vivaldi', 'Vivaldi/User Data', 'vivaldi'],
  Chromium: ['chromium', 'Chromium', 'Chromium/User Data', 'chromium'],
  Firefox: ['firefox', 'Firefox', '../Roaming/Mozilla/Firefox', '../.mozilla/firefox'],
  Zen: ['firefox', 'zen', '../Roaming/zen', '../.zen']
};

// Tests point this at a folder of their own.
const place = { root: null };
const root = () =>
  place.root || (process.platform == 'win32' ? process.env.LOCALAPPDATA || '' : app.getPath('appData'));
const folder = { darwin: 1, win32: 2 }[process.platform] || 3;

const read = file => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return null;
  }
};
const dirs = dir => {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => d.name);
  } catch (err) {
    return [];
  }
};

const find = () =>
  Object.entries(browsers).flatMap(([name, all]) => {
    if (!all[folder]) return [];
    const base = path.join(root(), all[folder]);
    const firefox = all[0] == 'firefox';
    // Firefox keeps profiles in a folder of their own, except on Linux.
    const inside = firefox && fs.existsSync(path.join(base, 'Profiles')) ? path.join(base, 'Profiles') : base;
    const found = dirs(inside).filter(d =>
      firefox
        ? fs.existsSync(path.join(inside, d, 'places.sqlite'))
        : /^(Default|Profile \d+)$/.test(d) &&
          ['History', 'Bookmarks'].some(f => fs.existsSync(path.join(inside, d, f)))
    );
    const names =
      found.length > 1 && !firefox
        ? ((read(path.join(base, 'Local State')) || {}).profile || {}).info_cache || {}
        : {};
    return found.map(d => ({
      id: `${name}/${d}`,
      name,
      engine: all[0],
      dir: path.join(inside, d),
      profile: found.length > 1 ? String((names[d] || {}).name || d.replace(/^\w{8}\./, '')) : ''
    }));
  });

// The other browser may be running, so its database is copied before reading.
const query = async (file, ...statements) => {
  const { DatabaseSync } = require('node:sqlite');
  const temporary = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cargo-import-'));
  try {
    const copy = path.join(temporary, 'db');
    await fs.promises.copyFile(file, copy);
    if (fs.existsSync(`${file}-wal`)) await fs.promises.copyFile(`${file}-wal`, `${copy}-wal`);
    const db = new DatabaseSync(copy);
    try {
      return statements.map(s => db.prepare(s).all());
    } finally {
      db.close();
    }
  } finally {
    await fs.promises.rm(temporary, { recursive: true, force: true });
  }
};

const web = list => list.filter(e => /^https?:\/\//i.test(e.url || '') && e.url.length < 2000);
const tidy = ({ bookmarks, history }) => ({
  bookmarks: web(bookmarks).map(b => ({ url: b.url, title: String(b.title || b.url) })),
  history: web(history).map(h => ({
    url: h.url,
    title: String(h.title || h.url),
    timestamp: Math.round(Number(h.time))
  }))
});

const engines = {
  async chromium(dir) {
    const bookmarks = [];
    const walk = node => {
      if (node.type == 'url') bookmarks.push({ url: node.url, title: node.name });
      (node.children || []).forEach(walk);
    };
    Object.values((read(path.join(dir, 'Bookmarks')) || {}).roots || {}).forEach(n => {
      if (n && typeof n == 'object') walk(n);
    });
    const file = path.join(dir, 'History');
    // Chromium counts microseconds since 1601.
    const [history] = fs.existsSync(file)
      ? await query(
          file,
          `SELECT url, title, last_visit_time / 1000 - 11644473600000 AS time FROM urls WHERE hidden = 0 AND last_visit_time > 0 ORDER BY last_visit_time DESC LIMIT ${HISTORY}`
        )
      : [[]];
    return { bookmarks, history };
  },
  async firefox(dir) {
    const [bookmarks, history] = await query(
      path.join(dir, 'places.sqlite'),
      'SELECT p.url AS url, b.title AS title FROM moz_bookmarks b JOIN moz_places p ON p.id = b.fk WHERE b.type = 1 AND b.title IS NOT NULL ORDER BY b.parent, b.position',
      `SELECT url, title, last_visit_date / 1000 AS time FROM moz_places WHERE hidden = 0 AND last_visit_date > 0 ORDER BY last_visit_date DESC LIMIT ${HISTORY}`
    );
    return { bookmarks, history };
  }
};

const from = async id => {
  const source = find().find(s => s.id == id);
  if (!source) throw new Error('This browser is no longer there.');
  try {
    return tidy(await engines[source.engine](source.dir));
  } catch (err) {
    throw new Error(`${source.name} could not be read. ${err.message}`, { cause: err });
  }
};

// The bookmarks file every browser can export.
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
const plain = text =>
  text
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39);/g, (m, name) => entities[name])
    .trim();
const file = text =>
  tidy({
    bookmarks: [...text.matchAll(/<a\s[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)].map(m => ({
      url: plain(m[1]),
      title: plain(m[2])
    })),
    history: []
  });

module.exports = {
  find: () => find().map(({ id, name, profile }) => ({ id, name, profile })),
  from,
  file,
  place
};
