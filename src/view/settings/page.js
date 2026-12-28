// The page itself.
const html = require('xou');
const icon = require('../icons');
const pages = require('../pages');

module.exports = (emitter, state, kit) => {
  const sections = {
    general: kit.generalSection,
    account: kit.accountSection,
    look: kit.lookSection,
    tabs: kit.tabsSection,
    chat: kit.chatSection,
    skills: kit.skillsSection,
    profiles: kit.profilesSection,
    privacy: kit.privacySection,
    claude: kit.claudeSection,
    developer: kit.developerSection,
    shortcuts: kit.shortcutsSection
  };

  pages.settings = (e, s, view, { section } = {}) => {
    const place = html`<div class="settings-body"></div>`;
    const list = html`<nav aria-label="Sections">${Object.entries(sections).map(([id, [name, mark]]) => html`<button data-section="${id}" onclick=${() => show(id)}>${icon(mark)}<span>${name}</span></button>`)}</nav>`;
    const show = id => {
      const [name, , build] = sections[id];
      place.replaceChildren(html`<div><h1>${name}</h1>${build()}</div>`);
      place.scrollTop = 0;
      for (const b of list.children) b.toggleAttribute('aria-current', b.dataset.section == id);
      view.url = `https://settings.cargo/${id}`;
      state.changed();
    };
    const element = html`<div class="page settings-page" tabindex="-1">${list}${place}</div>`;
    element.addEventListener('keydown', ev => {
      const by = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
      if (!by || !list.contains(document.activeElement)) return;
      ev.preventDefault();
      const next =
        list.children[
          ([...list.children].indexOf(document.activeElement) + by + list.children.length) %
            list.children.length
        ];
      next.focus();
      show(next.dataset.section);
    });
    // After setPage has written its own address.
    queueMicrotask(() => show(Object.hasOwn(sections, section || '') ? section : 'general'));
    return element;
  };

  emitter.on('settings-toggle', section => {
    const view = state.current();
    if (view && view.page == 'settings' && !section) emitter.emit('page-leave');
    else emitter.emit('page-open', { page: 'settings', section });
  });
};
