// Profiles, tabs nobody uses, and bringing everything back at the start.
const store = require('../utils/store');
const { HOME, web } = require('./common');

module.exports = (emitter, state, tabs) => {
  /*
    Profiles
  */
  emitter.on('profile-switch', id => {
    if (id == state.profile || store.incognito) return;
    window.electronAPI
      .invoke('extensions-ready', id)
      .then(() => {
        if (id == state.profile || store.incognito || !state.profiles().some(p => p.id == id)) return;
        const view = state.find(state.remembered[id]) || state.views.find(v => v.profile == id);
        if (view) tabs.activate(view.id);
        else tabs.create(undefined, { profile: id });
      })
      .catch(() => emitter.emit('toast', { text: 'Could not open this profile.' }));
  });
  const cycle = by => () => {
    const list = state.profiles();
    emitter.emit(
      'profile-switch',
      list[(list.findIndex(p => p.id == state.profile) + by + list.length) % list.length].id
    );
  };
  emitter.on('profile-next', cycle(1));
  emitter.on('profile-prev', cycle(-1));
  emitter.on('profile-removed', id => {
    state.views
      .filter(v => v.profile == id)
      .forEach(v => {
        tabs.drop(v);
        v.element.remove();
      });
    state.views = state.views.filter(v => v.profile != id);
    if (state.profile == id) {
      state.active = null;
      emitter.emit('profile-switch', 'default');
    }
    state.changed();
  });

  /*
    Tabs nobody uses give their memory back, or close, if you asked for that.
  */
  const sweep = () => {
    const { sleep, archive } = state.settings;
    const now = Date.now();
    const shown = tabs.visible();
    let archived = 0;
    for (const view of [...state.views]) {
      if (shown.includes(view) || view.audible || view.typed || view.loading || view.dev || view.device)
        continue;
      const idle = now - view.used;
      if (archive && !view.pinned && idle > archive * 3600000) {
        tabs.remove(view.id);
        archived++;
      } else if (sleep && view.webview && idle > sleep * 60000) tabs.drop(view);
    }
    if (archived) emitter.emit('toast', { text: `Closed ${archived} unused tab${archived == 1 ? '' : 's'}` });
    state.changed();
  };
  state.sweep = sweep;
  setInterval(sweep, 60000);

  /*
    Start: bring back the tabs, but only load the one you are looking at.
  */
  emitter.on('ready', () => {
    let active = null;
    const profiles = state.profiles().map(p => p.id);
    const saved = store.role == 'main' ? store.get('tabs', []) : [];
    for (const entry of saved) {
      // Older versions saved plain addresses, with file:// for Cargo's pages.
      const tab = typeof entry == 'string' ? { url: entry.startsWith('file:') ? HOME : entry } : entry;
      if (!tab || !web(tab.url)) continue;
      const view = tabs.create(tab.url, {
        ...tab,
        profile: profiles.includes(tab.profile) ? tab.profile : 'default',
        restore: true
      });
      if (tab.active) active = view;
    }
    state.groups = state.groups.filter(g => state.views.some(v => v.group == g.id));
    tabs.tidySplits();
    if (!state.views.length) return tabs.create();
    // Extensions should be there for the very first page.
    const first = active || state.views[state.views.length - 1];
    state.changed();
    window.electronAPI
      .invoke('extensions-ready')
      .catch(() => {})
      .then(() => {
        if (!state.active) tabs.activate((state.views.includes(first) ? first : state.views[0]).id);
      });
  });
};
