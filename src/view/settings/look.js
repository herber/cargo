// How Cargo looks.
const html = require('xou');

module.exports = (emitter, state, kit) => {
  const when = [
    ['always', 'Always'],
    ['hover', 'When you point at the toolbar'],
    ['never', 'Never']
  ];
  const css = () => {
    const field = html`<textarea class="field code" rows="6" spellcheck="false" placeholder="#titlebar { height: 32px; }" aria-label="Your own CSS"></textarea>`;
    field.value = state.settings.css;
    field.addEventListener('change', () => state.set('css', field.value));
    return field;
  };

  const lookSection = [
    'Look',
    'eye',
    () => [
      html`<h2>Theme</h2>`,
      kit.looks.theme(),
      html`<h2>Tabs</h2>`,
      kit.looks.tabs(),
      html`<h2>Color of this profile</h2>`,
      kit.looks.color(),
      html`<h2>Toolbar</h2>`,
      kit.card(
        kit.toggle('compact', 'Compact', 'Smaller tabs and toolbar.'),
        kit.toggle('bookmarksBar', 'Bookmarks bar', ''),
        kit.toggle('fullUrl', 'Always show the full address', ''),
        kit.select('buttonMove', when, 'Back and forward buttons'),
        kit.select('buttonCopy', when, 'Copy address button'),
        kit.select('buttonStar', when, 'Bookmark button'),
        kit.select('buttonSplit', when, 'Split view button'),
        kit.select('buttonSite', when, 'Website button'),
        kit.select('buttonChat', when, 'Chat button')
      ),
      html`<h2>New tab</h2>`,
      kit.card(
        kit.toggle('homeTrain', 'Train', ''),
        kit.toggle('homeTiles', 'Bookmarks', ''),
        kit.toggle('homeSkills', 'Skills', ''),
        kit.row(
          'Picture',
          'Shown behind the search field.',
          html`<span class="choices">${kit.button('Remove', () => emitter.emit('home-picture', 'remove'), 'Remove picture')}${kit.button('Choose', () => emitter.emit('home-picture', 'choose'), 'Choose picture')}</span>`
        )
      ),
      html`<h2>Your own CSS</h2>`,
      css(),
      html`<p class="hint">Changes anything about Cargo’s interface, except this page.</p>`
    ]
  ];

  Object.assign(kit, { lookSection });
};
