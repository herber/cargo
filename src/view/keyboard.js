// Keys are recognized in the main process (see main/keys.js), because a website
// with focus would otherwise swallow them. They arrive here by name.
const alert = require('./alert');
const { match } = require('../utils/shortcuts');
const { mac } = require('./pages');

const typing = el => el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));

module.exports = (emitter, state) => {
  const run = (id, value) => {
    // Opening something else closes whatever lies on top of the page.
    if (alert.isOpen() && !/^(menu-toggle|keys-|theme|zoom|tabs-switch)/.test(id)) alert.close();
    if (!id.startsWith('keys-')) emitter.emit('key-used', id);
    emitter.emit(id, value);
  };

  window.electronAPI.receive('shortcut', run);
  window.electronAPI.receive('open', data => emitter.emit('tabs-open', data));
  window.electronAPI.receive('peek', url => emitter.emit('peek', url));
  window.electronAPI.receive('ask', text => emitter.emit('chat-ask', text));

  // Arrow shortcuts keep their usual meaning while you are typing.
  document.addEventListener('keydown', ev => {
    if (ev.defaultPrevented || typing(document.activeElement)) return;
    const found = match(ev, mac);
    if (!found || !found.soft) return;
    ev.preventDefault();
    run(found.id);
  });

  const apply = () => {
    state.frame.classList.toggle('sidebar', state.settings.sidebar);
    state.frame.classList.toggle('with-bookmarks', state.settings.bookmarksBar);
  };
  apply();
  emitter.on('settings-changed', apply);
  // Whoever asks for a sidebar wants to see it. The tabs on top go back to
  // where they were afterwards.
  let side = state.settings.sidebar;
  let wasAway = false;
  emitter.on('settings-changed', () => {
    const { sidebar, tabsAway } = state.settings;
    if (sidebar == side) return;
    side = sidebar;
    if (sidebar) {
      wasAway = tabsAway;
      if (tabsAway) state.set('tabsAway', false);
    } else if (wasAway) state.set('tabsAway', true);
  });
  emitter.on('sidebar-toggle', () => state.set('sidebar', !state.settings.sidebar));
  emitter.on('tabs-keep', () => {
    const { focus, tabsAway } = state.settings;
    if (focus) state.set('focus', false);
    state.set('tabsAway', !focus && !tabsAway);
  });
  emitter.on('bookmarks-bar', () => state.set('bookmarksBar', !state.settings.bookmarksBar));
  emitter.on('focus-toggle', () => {
    state.set('focus', !state.settings.focus);
    if (state.settings.focus)
      emitter.emit('toast', {
        text: `Point at the top edge to see the toolbar. ${mac ? '⌘S' : 'Ctrl+S'} brings them back.`
      });
  });
};
