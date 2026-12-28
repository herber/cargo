// Decides what changed on which computer. For every kind of thing Cargo keeps
// a fingerprint of what the account last knew. Whatever differs from it here
// was changed here, whatever arrives different was changed somewhere else.
const DAY = 86400000;
const VISITS = 30 * DAY; // how far back history is kept in step
const LIMIT = 90000;

// Belongs to one computer, or decides who may use it and where your API key is
// sent, which nobody should be able to change from somewhere else.
const LOCAL = [
  'engineChecked',
  'menuBar',
  'claude',
  'localCertificates',
  'unblocked',
  'device',
  'devSize',
  'homePicture',
  'chatBase',
  'css',
  'syncBookmarks',
  'syncSettings',
  'syncSkills',
  'syncHistory',
  'syncTabs'
];

// 53 bits, enough to tell a few thousand things apart. Not for secrets.
const hash = text => {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};

// The database does not keep the order of names inside an object.
const plain = value =>
  Array.isArray(value)
    ? `[${value.map(plain)}]`
    : value && typeof value == 'object'
      ? `{${Object.keys(value)
          .sort()
          .filter(k => value[k] !== undefined)
          .map(k => `${JSON.stringify(k)}:${plain(value[k])}`)}}`
      : JSON.stringify(value === undefined ? null : value);
const print = value => hash(plain(value));

const web = url => typeof url == 'string' && /^https?:\/\//.test(url);
const text = (value, max) => String(value || '').slice(0, max);

// How each kind is stored, and how an arriving one is checked.
const kinds = {
  bookmark: {
    key: b => hash(b.url),
    pack: b => ({
      url: b.url,
      title: text(b.title, 500),
      favicon: web(b.favicon) && b.favicon.length < 2000 ? b.favicon : null
    }),
    fits: b => web(b.url)
  },
  skill: {
    key: s => hash(s.name),
    pack: s => ({
      name: s.name,
      prompt: s.prompt,
      about: text(s.about, 240),
      source: web(s.source) && s.source.length < 2000 ? s.source : null
    }),
    fits: s => typeof s.name == 'string' && /^[\w-]{1,60}$/.test(s.name) && typeof s.prompt == 'string'
  },
  visit: {
    key: v => `${Number(v.timestamp).toString(36)}-${hash(v.url)}`,
    pack: v => ({ url: v.url, title: text(v.title, 500), timestamp: v.timestamp }),
    fits: v => web(v.url) && Number.isSafeInteger(v.timestamp) && v.timestamp > 0
  }
};
const seen = key => parseInt(key, 36); // stops at the dash

const collect = (kind, list) =>
  new Map(list.filter(kinds[kind].fits).map(x => [kinds[kind].key(x), kinds[kind].pack(x)]));

// Only what differs from Cargo's own choice is worth sending.
const settings = {
  collect: (now, defaults) =>
    new Map(
      Object.keys(defaults)
        .filter(k => !LOCAL.includes(k) && plain(now[k]) != plain(defaults[k]))
        .map(k => [k, { is: now[k] }])
    ),
  // What to set for an arriving row, or nothing when it does not fit.
  read(key, value, defaults) {
    if (!Object.hasOwn(defaults, key) || LOCAL.includes(key)) return undefined;
    if (!value) return defaults[key];
    const kind = x => (Array.isArray(x) ? 'list' : typeof x);
    if (defaults[key] === null)
      return value.is === null || typeof value.is == 'string' ? value.is : undefined;
    return value.is !== null && kind(value.is) == kind(defaults[key]) ? value.is : undefined;
  }
};

// `known` is null the first time. Then both sides are joined: the account wins
// where they differ, and nothing you have here is deleted.
const merge = ({ kind, here, known, rows, now = Date.now() }) => {
  const first = !known;
  const next = { ...known };
  const mine = new Map([...here].map(([key, value]) => [key, print(value)]));
  const apply = [];

  for (const { key, value, deleted } of rows) {
    const there = deleted ? undefined : print(value);
    const own = mine.get(key);
    if (own !== there) {
      if (first ? deleted : own !== next[key]) continue; // changed here, goes out below
      apply.push({ key, value: deleted ? null : value });
      if (deleted) mine.delete(key);
      else mine.set(key, there);
    }
    if (deleted) delete next[key];
    else next[key] = there;
  }

  const push = [];
  const old = key => kind == 'visit' && seen(key) < now - VISITS;
  for (const [key, value] of here) {
    if (!mine.has(key) || mine.get(key) === next[key] || old(key) || plain(value).length > LIMIT) continue;
    push.push({ kind, key, value, deleted: false });
    next[key] = mine.get(key);
  }
  for (const key of Object.keys(next)) {
    if (!old(key) && mine.has(key)) continue;
    if (!old(key)) push.push({ kind, key, value: null, deleted: true });
    delete next[key];
  }
  return { apply, push, known: next };
};

module.exports = { hash, plain, collect, settings, merge, kinds, web, VISITS };
