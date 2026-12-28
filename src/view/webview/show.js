// Which tabs are on screen, and which one has the focus.
const store = require('../utils/store');
const pages = require('../pages');

module.exports = (emitter, state, tabs) => {
  /*
    Saving
  */
  const save = () => {
    if (store.role != 'main') return;
    store.set(
      'tabs',
      state.views.map(v => ({
        url: v.url,
        title: v.title,
        favicon: v.favicon,
        profile: v.profile,
        pinned: v.pinned,
        group: v.group,
        split: v.split,
        name: v.name,
        active: v.id == state.active
      }))
    );
    store.set('groups', state.groups);
  };
  emitter.on('render', save);
  window.addEventListener('leaving', () => {
    save();
    store.flush();
  });

  /*
    Showing tabs
  */
  const visible = () => {
    const view = state.current();
    if (!view) return [];
    return view.split ? state.views.filter(v => v.split == view.split) : [view];
  };
  state.visible = visible;

  const layout = () => {
    const now = visible();
    state.panes.classList.toggle('split', now.length > 1);
    for (const view of state.views) {
      const show = now.includes(view);
      view.element.classList.toggle('shown', show);
      view.element.classList.toggle('focused', view.id == state.active);
      view.element.style.order = now.indexOf(view);
      if (show) tabs.wake(view);
      view.element.classList.toggle('paged', Boolean(view.page));
    }
  };

  const activate = (id, { focus = true } = {}) => {
    const view = state.find(id);
    if (!view) return;
    const before = state.current();
    if (before) before.used = Date.now();
    if (view.profile != state.profile) {
      state.profile = view.profile;
      emitter.emit('profile-changed');
    }
    state.active = id;
    state.remembered[view.profile] = id;
    view.used = Date.now();
    const group = state.groups.find(g => g.id == view.group);
    if (group) group.collapsed = false;
    layout();
    emitter.emit('view-changed', view);
    if (focus) focusView(view);
    state.changed();
  };

  const focusView = view => {
    const own = view.element.querySelector('.page[tabindex]');
    if (view.page == 'home') emitter.emit('home-focus', view);
    else if (view.page == 'chat') emitter.emit('chat-write');
    else if (own) own.focus({ preventScroll: true });
    else if (view.webview) view.webview.focus();
  };

  const setPage = (view, page, data = {}) => {
    view.page = page;
    const old = view.element.querySelector('.page');
    if (old) old.remove();
    if (page) {
      view.element.appendChild(pages[page](emitter, state, view, data));
      view.color = null;
      if (pages.titles[page]) {
        view.title = pages.titles[page];
        view.url = `https://${page}.cargo/`;
        view.favicon = null;
      }
    }
    view.element.classList.toggle('paged', Boolean(page));
    if (view.id == state.active) emitter.emit('view-changed', view);
    state.changed();
  };

  emitter.on('webview-set-focus', () => {
    const v = state.current();
    if (v) focusView(v);
  });

  Object.assign(tabs, { save, visible, layout, activate, focusView, setPage });
};
