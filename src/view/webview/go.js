// Going to an address, or to one of Cargo's own pages.
const alert = require('../alert');
const { resolve } = require('../../utils/address');

module.exports = (emitter, state, tabs) => {
  // Cargo's own pages: the one that is open, an empty tab, or a new tab that
  // leads back to where you were.
  emitter.on('page-open', ({ page, section = '' }) => {
    const at = state.current();
    const open = state.shown().find(v => v.page == page);
    if (open) {
      // Chat keeps to the page you came from.
      if (page == 'chat' && at && at != open) open.from = at.id;
      if (section) tabs.setPage(open, page, { section });
      tabs.activate(open.id);
    } else if (at && at.page == 'home' && (!at.webview || at.blank)) {
      tabs.setPage(at, page, { section });
      tabs.focusView(at);
    } else {
      tabs.create(`https://${page}.cargo/${section}`, {
        after: at && !at.pinned ? at : null,
        group: at && !at.pinned ? at.group : null
      }).from = at && at.id;
    }
  });
  emitter.on('tabs-page', ({ page, title, url, data }) => {
    const at = state.current();
    const view = tabs.create(undefined, {
      after: at && !at.pinned ? at : null,
      group: at && !at.pinned ? at.group : null
    });
    view.from = at && at.id;
    tabs.setPage(view, page, data);
    Object.assign(view, { title, url });
    tabs.focusView(view);
    state.changed();
  });
  emitter.on('page-leave', () => {
    const view = state.current();
    if (view && state.find(view.from)) tabs.remove(view.id);
    else emitter.emit('webview-home');
  });
  document.addEventListener('keydown', ev => {
    const view = state.current();
    if (
      ev.key != 'Escape' ||
      ev.defaultPrevented ||
      alert.isOpen() ||
      !view ||
      !['settings', 'source'].includes(view.page)
    )
      return;
    if (document.activeElement != document.body && !view.element.contains(document.activeElement)) return;
    ev.preventDefault();
    emitter.emit('page-leave');
  });
  emitter.on('webview-about', () => emitter.emit('page-open', { page: 'about' }));
  emitter.on('studio-open', () => emitter.emit('page-open', { page: 'studio' }));
  emitter.on('notes-open', () => emitter.emit('page-open', { page: 'notes' }));

  emitter.on('navigate', ({ slug, expand, tab }) => {
    const target = resolve(slug, { engine: state.settings.engine, expand });
    if (!target) return;
    let view = state.current();
    if (target.type == 'cargo') {
      if (!view || tab) return tabs.create(`https://${target.page}.cargo/`);
      tabs.setPage(view, target.page, target);
      return tabs.focusView(view);
    }
    if (!view || tab) view = tabs.create(undefined, { after: view });
    tabs.load(view, target.url, { guessed: target.guessed });
    tabs.layout();
    tabs.focusView(view);
  });
};
