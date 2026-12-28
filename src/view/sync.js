// Keeps this computer in step with your account. It runs when Cargo starts,
// when you come back to it and a little after you change something, but never
// on a clock, so the database can sleep.
const store = require('./utils/store');
const sync = require('../utils/sync');
const { DEFAULTS } = require('./state');

const api = window.electronAPI;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const OVERLAP = 10 * SECOND; // rows written at the same moment can arrive late
const KEEP = 10000;

const call = async (action, value) => {
  const { is, error, code } = await api.invoke('account', action, value);
  if (error) throw Object.assign(new Error(error), { code });
  return is;
};

module.exports = (emitter, state) => {
  const possible = new URLSearchParams(location.search).get('account') == '1' && !store.incognito;
  const account = { possible, user: null, device: '', at: 0, busy: false, error: null, call };
  state.account = account;
  const show = () => emitter.emit('account');

  const id = () => {
    if (!store.get('computer', null)) store.set('computer', crypto.randomUUID());
    return store.get('computer');
  };
  account.id = id;

  const kinds = {
    bookmark: {
      on: 'syncBookmarks',
      key: 'bookmarks',
      here: () => sync.collect('bookmark', state.bookmarks()),
      take(rows) {
        const list = new Map(state.bookmarks().map(b => [sync.kinds.bookmark.key(b), b]));
        for (const { key, value } of rows) {
          if (!value) list.delete(key);
          else if (sync.kinds.bookmark.fits(value))
            list.set(key, { ...list.get(key), ...sync.kinds.bookmark.pack(value) });
        }
        emitter.emit('bookmarks-set', [...list.values()]);
      }
    },
    skill: {
      on: 'syncSkills',
      key: 'skills',
      here: () => sync.collect('skill', store.get('skills', [])),
      take(rows) {
        const list = new Map(store.get('skills', []).map(s => [sync.kinds.skill.key(s), s]));
        for (const { key, value } of rows) {
          if (!value) list.delete(key);
          else if (sync.kinds.skill.fits(value)) list.set(key, sync.kinds.skill.pack(value));
        }
        store.set('skills', [...list.values()]);
      }
    },
    setting: {
      on: 'syncSettings',
      key: 'settings',
      here: () => sync.settings.collect(state.settings, DEFAULTS),
      take(rows) {
        for (const { key, value } of rows) {
          const next = sync.settings.read(key, value, DEFAULTS);
          if (next !== undefined && sync.plain(next) != sync.plain(state.settings[key])) state.set(key, next);
        }
      }
    },
    visit: {
      on: 'syncHistory',
      key: 'history',
      here: () => sync.collect('visit', state.history()),
      take(rows) {
        const gone = new Set(rows.filter(r => !r.value).map(r => r.key));
        const come = rows.filter(r => r.value && sync.kinds.visit.fits(r.value));
        const keys = new Set(come.map(r => r.key));
        const rest = state.history().filter(v => {
          const key = sync.kinds.visit.key(v);
          return !gone.has(key) && !keys.has(key);
        });
        store.set(
          'history',
          [...rest, ...come.map(r => ({ ...sync.kinds.visit.pack(r.value), id: r.key }))]
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, KEEP)
        );
      }
    }
  };
  // A history that is cleared each time Cargo closes would be cleared everywhere.
  const wanted = kind => state.settings[kinds[kind].on] && !(kind == 'visit' && state.settings.exitHistory);

  const tabs = () =>
    state.views
      .filter(v => !v.page && sync.web(v.url))
      .slice(0, 200)
      .map(v => ({ url: v.url.slice(0, 2000), title: String(v.name || v.title || '').slice(0, 300) }));

  const one = async (kind, user) => {
    const own = () => {
      const saved = store.get('sync', null);
      return saved && saved.user == user ? saved : { user, kinds: {} };
    };
    const { since, known = null } = own().kinds[kind] || {};
    const rows = await call('pull', { kind, since });
    // From here to the end of `take` nothing else runs, so no change is lost.
    const { apply, push, known: next } = sync.merge({ kind, here: kinds[kind].here(), known, rows });
    if (apply.length) kinds[kind].take(apply);
    if (push.length) await call('push', { items: push });
    const last = rows.length
      ? new Date(Date.parse(rows[rows.length - 1].changed_at) - OVERLAP).toISOString()
      : since;
    const saved = own();
    store.set('sync', { user, kinds: { ...saved.kinds, [kind]: { since: last, known: next } } });
  };

  let timer = null;
  let due = Infinity;
  const later = ms => {
    if (!account.user || store.role != 'main' || Date.now() + ms >= due) return;
    clearTimeout(timer);
    due = Date.now() + ms;
    timer = setTimeout(run, ms);
  };

  const run = async () => {
    clearTimeout(timer);
    due = Infinity;
    if (!account.user || account.busy) return;
    const user = account.user.id;
    Object.assign(account, { busy: true, error: null });
    show();
    try {
      // Two windows never do this at the same time.
      await navigator.locks.request('sync', async () => {
        for (const kind of Object.keys(kinds)) if (wanted(kind) && account.user) await one(kind, user);
        if (state.settings.syncTabs && store.role == 'main' && account.user)
          await call('tabs', { device: id(), tabs: tabs() });
        if (wanted('visit') && Date.now() - store.get('synced-tidy', 0) > 1440 * MINUTE) {
          await call('tidy');
          store.set('synced-tidy', Date.now());
        }
      });
      account.at = Date.now();
    } catch (err) {
      account.error = err.message;
      if (err.code == 'offline') later(5 * MINUTE);
    }
    account.busy = false;
    show();
  };
  account.run = run;

  const signed = ({ user, device }) => {
    const before = account.user && account.user.id;
    Object.assign(account, { user, device });
    if (!user) {
      clearTimeout(timer);
      due = Infinity;
      Object.assign(account, { at: 0, error: null });
    }
    show();
    if (user && user.id != before) later(0);
  };

  if (!possible) return;
  api.receive('account', signed);
  store.listen(key => {
    if (key == 'tabs' && state.settings.syncTabs) return later(5 * MINUTE);
    const kind = Object.keys(kinds).find(k => kinds[k].key == key);
    if (kind && wanted(kind)) later(kind == 'visit' ? 5 * MINUTE : 5 * SECOND);
  });
  emitter.on('settings-changed', key => {
    if (!/^sync[A-Z]/.test(key) || !account.user) return;
    if (key == 'syncTabs' && !state.settings.syncTabs)
      call('quiet', { device: id() }).catch(err => {
        account.error = err.message;
        show();
      });
    else later(0);
  });
  window.addEventListener('focus', () => {
    if (Date.now() - account.at > 5 * MINUTE) later(0);
  });
  // After everything that makes the first page appear.
  emitter.on('ready', () =>
    setTimeout(
      () =>
        call('about')
          .then(signed)
          .catch(() => {}),
      1500
    )
  );
};
