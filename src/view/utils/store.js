// localStorage with a memory cache. Reads are free after the first one, and
// writes are grouped, instead of parsing and saving everything on every change.
const cache = new Map();
const dirty = new Set();
const watchers = new Map();
const listeners = new Set();
let timer = null;

const role = new URLSearchParams(location.search).get('window') || 'main';
const incognito = role == 'incognito';

const flush = () => {
  clearTimeout(timer);
  timer = null;
  for (const key of dirty) {
    try {
      localStorage.setItem(key, JSON.stringify(cache.get(key)));
    } catch (err) {
      console.error(`Could not save ${key}:`, err.message);
    }
  }
  dirty.clear();
};

const store = {
  role,
  incognito,

  get(key, fallback) {
    if (!cache.has(key)) {
      let value;
      try {
        const raw = localStorage.getItem(key);
        value = raw === null ? undefined : JSON.parse(raw);
      } catch (err) {
        console.warn(`Ignoring unreadable ${key}:`, err.message);
      }
      if (value === undefined || value === null || (Array.isArray(fallback) && !Array.isArray(value)))
        value = fallback;
      cache.set(key, value);
    }
    return cache.get(key);
  },

  set(key, value) {
    cache.set(key, value);
    // An incognito window reads your settings but never writes anything.
    if (incognito) return;
    dirty.add(key);
    for (const fn of listeners) fn(key);
    if (!timer) timer = setTimeout(flush, 400);
  },

  watch(key, fn) {
    watchers.set(key, fn);
  },
  // Something was changed in this window.
  listen(fn) {
    listeners.add(fn);
  },
  flush
};

window.addEventListener('leaving', () => queueMicrotask(flush)); // after everybody else
window.addEventListener('pagehide', flush);
window.addEventListener('beforeunload', flush);
// Another Cargo window changed something.
window.addEventListener('storage', ev => {
  if (!ev.key || dirty.has(ev.key)) return;
  cache.delete(ev.key);
  if (watchers.has(ev.key)) watchers.get(ev.key)();
});

module.exports = store;
