// Teaches the keys. After you did something with the pointer, a small card says
// which keys do the same. It gives up after three times, and once you know.
// Holding the command key shows the most useful ones.
const html = require('xou');
const store = require('./utils/store');
const { shortcuts, pretty } = require('../utils/shortcuts');
const { mac } = require('./pages');

const TIMES = 3;
const PAUSE = 20000; // between two cards, so they never nag

module.exports = (emitter, state) => {
  const old = store.get('onboarded', false);
  const keys = id => {
    const s = shortcuts.find(x => x.id == id);
    return s.keys.length ? pretty(s.keys[0], mac) : '';
  };
  const kbd = text => html`<kbd>${text}</kbd>`;

  /*
    The card
  */
  let card = null;
  let timer = null;
  const close = () => {
    clearTimeout(timer);
    if (card) card.remove();
    card = null;
  };
  const tip = (content, { actions = [], time = 5000 } = {}) => {
    close();
    card = html`<div class="tip" role="status">${content}${actions.map(
      ([label, run]) =>
        html`<button class="btn" onclick=${() => {
          close();
          run();
        }}>${label}</button>`
    )}</div>`;
    document.body.appendChild(card);
    if (!time) return;
    const wait = () => {
      timer = setTimeout(close, time);
    };
    card.addEventListener('mouseenter', () => clearTimeout(timer));
    card.addEventListener('mouseleave', wait);
    wait();
  };

  /*
    When it comes
  */
  const known = () => store.get('hints', {}); // id -> how often it was shown
  const learn = (id, times) => store.set('hints', { ...known(), [id]: times });
  let last = 0;
  const teach = (id, content) => {
    const times = known()[id] || 0;
    if (!state.settings.hints || times >= TIMES || card || Date.now() - last < PAUSE) return;
    last = Date.now();
    learn(id, times + 1);
    tip(content);
  };
  emitter.on('key-used', id => {
    const same =
      {
        'tabs-switch-back': 'tabs-switch',
        'tabs-go-to': 'tabs-switch',
        'tabs-prev': 'tabs-switch',
        'tabs-next': 'tabs-switch'
      }[id] || id;
    if (known()[same] !== TIMES) learn(same, TIMES);
    close();
  });

  // Only a real pointer counts: pressing a button with the keyboard says 0.
  // The parts of Cargo hear an event before this does, so note where you were.
  let pointing = false;
  let before = null;
  const point = ev => {
    if (ev.isTrusted && ev.detail > 0) {
      pointing = true;
      before = state.active;
      setTimeout(() => {
        pointing = false;
      });
    }
  };
  window.addEventListener('mousedown', point, true);
  window.addEventListener('click', point, true);

  const same = { 'webview-change': 'tabs-switch', 'webview-remove': 'tabs-remove-current' };
  emitter.on('*', (type, value) => {
    if (!pointing) return;
    const id = same[type] || type;
    if (id == 'menu-toggle') return teach(id, html`<span>Tap ${kbd(pretty('alt', mac))} for the menu</span>`);
    if (id == 'tabs-switch') {
      const at = state.shown().findIndex(v => v.id == value);
      if (value == before || at < 0) return;
      return teach(
        id,
        html`<span>${kbd(keys(id))} goes to your last tab${at < 9 ? [', ', kbd(pretty(`mod+${at + 1}`, mac)), ' to this one'] : ''}</span>`
      );
    }
    if (id == 'tabs-remove-current' && value != before) return;
    if (shortcuts.some(s => s.id == id && s.keys.length))
      teach(id, html`<span>${kbd(keys(id))} does the same</span>`);
  });

  emitter.on('edge', () =>
    teach(
      'tabs-switch',
      html`<span>${kbd(keys('tabs-switch'))} switches tabs, ${kbd(keys('tabs-keep'))} keeps them here</span>`
    )
  );

  /*
    Once, for people who knew Cargo with its tabs on screen
  */
  emitter.on('ready', () => {
    if (store.role != 'main' || store.get('moved', false)) return;
    store.set('moved', true);
    if (!old || !state.settings.tabsAway) return;
    tip(
      html`<div><b>Your tabs made room for the page</b>
      <p>${state.settings.sidebar ? [kbd(keys('tabs-keep')), ' opens and closes the sidebar.'] : 'Point at the top edge of the window to see them.'}</p>
      <p>${kbd(keys('tabs-switch'))} last tab, ${kbd(keys('address-focus'))} find one, ${kbd(keys('tabs-keep'))} keep them on screen</p></div>`,
      {
        time: 0,
        actions: [
          ['Keep on screen', () => state.set('tabsAway', false)],
          ['Got it', () => {}]
        ]
      }
    );
  });

  /*
    All of them, while you hold the key
  */
  const SHEET = [
    [
      'Go',
      [
        'address-focus',
        'webview-back',
        'webview-forward',
        'webview-reload',
        'find-open',
        'url-copy',
        'bookmark-toggle'
      ]
    ],
    [
      'Tabs',
      [
        'tabs-create',
        'tabs-remove-current',
        'tabs-reopen',
        'tabs-switch',
        'split-add',
        'tabs-keep',
        'sidebar-toggle'
      ]
    ],
    [
      'Cargo',
      [
        'chat-toggle',
        'history-toggle',
        'downloads-toggle',
        'extensions-toggle',
        'settings-toggle',
        'focus-toggle',
        'menu-toggle'
      ]
    ]
  ];
  let sheet = null;
  const hide = () => {
    if (sheet) sheet.remove();
    sheet = null;
  };
  emitter.on('keys-hide', hide);
  window.addEventListener('mousedown', hide, true);
  emitter.on('keys-show', () => {
    if (sheet || !state.settings.hints) return;
    close();
    sheet = html`<div class="key-sheet" role="status">${SHEET.map(([name, ids]) => html`<div><h2>${name}</h2>${ids.filter(id => keys(id)).map(id => html`<p><span>${shortcuts.find(s => s.id == id).label}</span>${kbd(keys(id))}</p>`)}</div>`)}</div>`;
    document.body.appendChild(sheet);
  });
};
