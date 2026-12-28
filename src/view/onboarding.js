// The setup: a short ride with one thing to choose at every station. Nothing in
// it is required, and all of it is in Settings later.
const html = require('xou');
const alert = require('./alert');
const train = require('./train');
const store = require('./utils/store');
const look = require('./look');
const importer = require('./import');
const account = require('./account');
const chat = require('./chat/setup');
const { controls } = require('./controls');
const { pretty } = require('../utils/shortcuts');
const { mac } = require('./pages');

module.exports = (emitter, state) => {
  const stations = () => {
    const looks = look(emitter, state);
    const { toggle, browser } = controls(emitter, state);
    const key = (keys, text) => html`<li><kbd>${pretty(keys, mac)}</kbd><span>${text}</span></li>`;
    return [
      {
        title: 'Welcome to Cargo',
        text: 'A browser with almost no UI. Setting it up takes a minute.',
        next: 'Hop in'
      },
      {
        title: 'Bring your things',
        text: 'Bookmarks and history come along. Passwords stay where they are.',
        body: () => importer(emitter)
      },
      ...(state.account.possible
        ? [
            {
              title: 'More than one computer?',
              text: 'An account keeps your bookmarks and settings the same on all of them. You can do without.',
              body: () => account(emitter, state, { short: true })
            }
          ]
        : []),
      {
        title: 'Make it yours',
        text: 'Changes apply right away. The color belongs to your first profile.',
        body: () => html`<div class="stack looks-all">${looks.theme()}${looks.tabs()}${looks.color()}</div>`
      },
      {
        title: 'Someone to ask',
        text: 'Chat about any page with Claude, or with a provider you already use.',
        body: () => html`<div class="card">${chat(emitter, state)}</div>`
      },
      {
        title: 'How do you travel?',
        text: 'Turn on what you need.',
        body: () => html`<div class="card">
          ${toggle('developer', 'I build websites', 'Adds a Develop button to the toolbar.')}
          ${toggle('bookmarksBar', 'Show the bookmarks bar', '')}
          ${mac ? toggle('menuBar', 'Show Cargo in the menu bar', '') : ''}
          ${browser()}
        </div>`
      },
      {
        title: 'Five keys run Cargo',
        text:
          'Hold ' +
          (mac ? '⌘' : 'Ctrl') +
          ` to see more. ${mac ? '⌘\\' : 'Ctrl+\\'} shows and hides your tabs.`,
        next: 'Start browsing',
        body: () =>
          html`<ul>${key('mod+t', 'Search, open a website or ask')}${key('ctrl+tab', 'Go to your last tab')}${key('mod+e', 'Chat about the page')}${key('mod+s', 'Hide everything but the page')}${key('alt', 'Everything else')}</ul>`
      }
    ];
  };

  const open = () => {
    let close;
    let at = 0;
    const list = stations();
    const line = html`<div class="setup-line" role="progressbar" aria-valuemin="1" aria-valuemax="${String(list.length)}">${list.map(() => html`<i></i>`)}</div>`;
    const ride = html`<div class="setup-ride">${train()}</div>`;
    const place = html`<div class="setup-place"></div>`;
    const back = html`<button class="btn" onclick=${() => go(at - 1)}>Back</button>`;
    const next = html`<button class="btn primary" onclick=${() => (at == list.length - 1 ? close() : go(at + 1))}></button>`;
    const element = html`<div id="onboarding" role="dialog" aria-label="Set up Cargo">
      <button class="btn skip" onclick=${() => close()}>Skip</button>
      <div class="setup-top">${ride}${line}</div>
      ${place}
      <footer>${back}${next}</footer>
    </div>`;
    const go = to => {
      at = to;
      const { title, text, body, next: label } = list[at];
      place.replaceChildren(
        html`<div class="setup-step"><h1>${title}</h1><p>${text}</p>${body ? body() : ''}</div>`
      );
      place.scrollTop = 0;
      back.style.visibility = at ? 'visible' : 'hidden';
      next.textContent = label || 'Continue';
      line.setAttribute('aria-valuenow', at + 1);
      [...line.children].forEach((n, i) => n.classList.toggle('passed', i <= at));
      ride.style.setProperty('--way', at / (list.length - 1));
      next.focus();
    };
    close = alert.layer(element, { emitter });
    go(0);
  };
  emitter.on('setup-open', open);

  emitter.on('ready', () => {
    // Shown once, and not to people who already used an older version.
    if (store.role != 'main' || store.get('onboarded', false)) return;
    store.set('onboarded', true);
    if (!store.get('history', []).length) open();
  });
};
