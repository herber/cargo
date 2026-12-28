// Opening, closing and moving tabs.
const html = require('xou');
const store = require('../utils/store');
const { resolve, host } = require('../../utils/address');
const { HOME, web, cargoPage } = require('./common');

module.exports = (emitter, state, tabs) => {
  const closed = [];

  /*
    Tab management methods
  */
  const create = (src, options = {}) => {
    const at = state.current();
    const page = src ? cargoPage(src) : { page: 'home' };
    const view = {
      id: `t${crypto.randomUUID()}`,
      url: page ? HOME : src,
      title: options.title || host(src) || 'New Tab',
      favicon: options.favicon || null,
      profile: options.profile || state.profile,
      group: options.group || null,
      pinned: Boolean(options.pinned),
      split: options.split || null,
      name: options.name || null,
      outside: options.outside ? src : null,
      used: Date.now(),
      page: null,
      webview: null,
      element: html`<section class="pane"></section>`
    };
    view.element.addEventListener('mousedown', () => {
      if (state.active != view.id) tabs.activate(view.id, { focus: false });
    });

    // Links open right behind their source; explicit new tabs start the list.
    const near = options.after || (options.split && at);
    const first = options.first ? state.views.findIndex(v => v.profile == view.profile && !v.pinned) : -1;
    const index = near ? state.views.indexOf(near) + 1 : first >= 0 ? first : state.views.length;
    state.views.splice(index, 0, view);
    state.panes.appendChild(view.element);
    if (page) tabs.setPage(view, page.page, page);
    else if (options.load) tabs.attach(view);
    if (options.background) state.changed();
    else if (!options.restore) tabs.activate(view.id);
    return view;
  };

  const open = ({ url, search, background, split, from, outside }) => {
    const target = search ? resolve(search, state.settings) : { url };
    if (!target || !web(target.url)) return;
    const source =
      state.views.find(v => {
        try {
          return from && v.webview && v.webview.getWebContentsId() == from;
        } catch (err) {
          return false;
        }
      }) || state.current();
    if (split) return tabs.splitWith(target.url);
    create(target.url, {
      background,
      outside,
      load: background,
      after: source,
      profile: source && source.profile,
      group: source && !source.pinned && state.settings.grouped ? source.group : null
    });
  };

  const openPDF = ({ url, title }) => {
    if (!/^file:/i.test(url)) return;
    const at = state.current();
    create(url, {
      title: title || 'PDF document',
      load: true,
      after: at && !at.pinned ? at : null,
      profile: at && at.profile
    });
  };

  const remove = (id, { quiet = false } = {}) => {
    const view = state.find(id);
    if (!view) return;
    const siblings = state.shown();
    const index = siblings.indexOf(view);
    const partner = view.split && state.views.find(v => v.split == view.split && v != view);

    if (web(view.url) && !cargoPage(view.url)) {
      closed.push({
        url: view.url,
        title: view.title,
        favicon: view.favicon,
        profile: view.profile,
        group: view.group,
        pinned: view.pinned,
        name: view.name
      });
      if (closed.length > 50) closed.shift();
    }
    tabs.drop(view);
    view.element.remove();
    state.views.splice(state.views.indexOf(view), 1);
    tabs.tidySplits();
    state.groups = state.groups.filter(g => state.views.some(v => v.group == g.id));

    if (state.active == id) {
      state.active = null;
      const next = partner || state.find(view.from) || siblings[index + 1] || siblings[index - 1];
      if (next) tabs.activate(next.id);
      else if (quiet || state.views.length) create();
      else {
        // The last tab closes the window, like it always did.
        tabs.save();
        store.flush();
        return window.close();
      }
    }
    state.changed();
  };

  /*
    Events
  */
  emitter.on('tabs-create', src => create(typeof src == 'string' ? src : undefined, { first: true }));
  emitter.on('tabs-create-grouped', () =>
    create(undefined, { after: state.current(), group: (state.current() || {}).group })
  );
  emitter.on('tabs-open', open);
  emitter.on('tabs-open-pdf', openPDF);
  emitter.on('pdf-open', async () => {
    try {
      const picked = await window.electronAPI.invoke('pdf-open');
      if (picked) openPDF(picked);
    } catch (err) {
      emitter.emit('toast', { text: 'Could not open that PDF.' });
    }
  });
  emitter.on('webview-change', id => tabs.activate(id));
  emitter.on('webview-remove', id => remove(id));

  emitter.on('tabs-remove-current', () => {
    const view = state.current();
    if (!view) return;
    // Closing a pinned tab frees its memory but keeps the pin.
    if (view.pinned && view.webview) {
      tabs.drop(view);
      const next = state
        .shown()
        .filter(v => v != view)
        .sort((a, b) => b.used - a.used)[0];
      if (next) tabs.activate(next.id);
      else create();
      return state.changed();
    }
    remove(view.id);
  });

  emitter.on('tabs-remove-all', () => {
    const list = state.shown().filter(v => !v.pinned);
    list.forEach(v => remove(v.id, { quiet: true }));
    if (list.length)
      emitter.emit('toast', {
        text: `Closed ${list.length} tab${list.length == 1 ? '' : 's'}`,
        action: 'Undo',
        run: () => {
          for (let i = 0; i < Math.min(list.length, 50); i++) reopen();
        }
      });
  });

  const reopen = () => {
    const old = closed.pop();
    if (!old) return;
    if (!state.groups.some(g => g.id == old.group)) old.group = null;
    create(old.url, old);
  };
  emitter.on('tabs-reopen', reopen);

  emitter.on('tabs-go-to', n => {
    const v = state.shown()[n];
    if (v) tabs.activate(v.id);
  });
  emitter.on('tabs-last', () => {
    const v = state.shown().pop();
    if (v) tabs.activate(v.id);
  });
  const step = by => {
    const list = state.shown();
    const next = list[(list.indexOf(state.current()) + by + list.length) % list.length];
    if (next) tabs.activate(next.id);
  };
  emitter.on('tabs-next', () => step(1));
  emitter.on('tabs-prev', () => step(-1));

  emitter.on('tabs-pin', id => {
    const view = state.find(id) || state.current();
    if (!view) return;
    const limit = 8;
    if (!view.pinned && state.shown().filter(tab => tab.pinned).length >= limit) {
      emitter.emit('toast', { text: `You can pin up to ${limit} tabs in this profile.` });
      return;
    }
    view.pinned = !view.pinned;
    view.group = null;
    state.views.sort((a, b) => b.pinned - a.pinned);
    state.changed();
  });

  emitter.on('tabs-move', ({ id, target, after }) => {
    const view = state.find(id);
    const to = state.find(target);
    if (!view || !to || view == to) return;
    state.views.splice(state.views.indexOf(view), 1);
    state.views.splice(state.views.indexOf(to) + (after ? 1 : 0), 0, view);
    view.group = to.group;
    view.pinned = to.pinned;
    if (view.split != to.split) {
      view.split = null;
      tabs.tidySplits();
    }
    tabs.layout();
    state.changed();
  });

  Object.assign(tabs, { create, remove });
};
