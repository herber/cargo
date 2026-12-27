// Cargo's own pages. They are drawn by the interface itself instead of being
// loaded as websites, which makes a new tab instant.
const html = require('xou');
const train = require('./train');
const { shortcuts, pretty } = require('../utils/shortcuts');
const { host } = require('../utils/address');

const mac = new URLSearchParams(location.search).get('platform') == 'macos';

const quips = [
  'Where is the next train station?',
  'Let the train carry you',
  'Hop in',
  'Have you bought a ticket?',
  'Could I sit next to the window?',
  'When does the next train leave?'
];

const button = (label, action, kind = '') =>
  html`<button class="btn ${kind}" onclick=${action}>${label}</button>`;

const home = () => html`<div class="page home-page">
  ${train()}<p class="quip">${quips[Math.floor(Math.random() * quips.length)]}</p>
  <div class="home-command"></div>
  <div class="home-more"></div>
</div>`;

const message = (kind, title, text, actions) => html`<div class="page message-page">${train(kind)}<div>
  <h1>${title}</h1>
  <p>${text}</p>
  <div class="actions">${actions}</div>
</div></div>`;

const reasons = {
  '-105': 'There is no website with this address.',
  '-106': 'You are not connected to the internet.',
  '-102': 'The website refused the connection.',
  '-118': 'The website took too long to answer.'
};

const error = (emitter, state, view, { code, reason, plain }) =>
  plain
    ? message(
        'error',
        `${host(view.url)} has no encrypted connection`,
        'You asked Cargo to open encrypted websites only. Without encryption, others in your network can read and change this page.',
        [
          button('Go back', () => emitter.emit('webview-back'), 'primary'),
          button('Open anyway', () => emitter.emit('visit-plain', view))
        ]
      )
    : message(
        'error',
        `Cargo was unable to load ${host(view.url) || 'this page'}`,
        `${code <= -200 && code > -300 ? 'The website could not prove who it is, so Cargo did not open it.' : reasons[code] || 'You should check if the address is correct and if the website still exists.'} (${reason || code})`,
        [
          button('Try again', () => emitter.emit('webview-reload'), 'primary'),
          button('Go back', () => emitter.emit('webview-back'))
        ]
      );

const crash = emitter =>
  message(
    'crash',
    'This page has crashed',
    'The website you visited likely used too many hardware resources. Your other tabs are fine.',
    [button('Reload', () => emitter.emit('webview-reload'), 'primary')]
  );

// The conversation moves in here from beside the page, see chat/panel.js.
const chat = () => html`<div class="page chat-page"></div>`;

const studio = emitter => html`<div class="page studio-page" tabindex="-1"><div>
  <p class="eyebrow">Cargo Studio</p>
  <h1>Create with your AI provider</h1>
  <p>Cargo sends the request to the model you selected in Chat. The provider creates the work; Cargo gives you a safe preview and a file you can keep.</p>
  <div class="studio-cards">
    <section><h2>Images</h2><p>Ask a provider with image generation enabled. Cargo displays the returned image link in the chat.</p><button class="btn" onclick=${() => emitter.emit('chat-draft', 'Create an image of ')}>Create image</button></section>
    <section><h2>Landing pages</h2><p>Preview provider-generated, standalone HTML in Cargo’s sandbox and save it as an HTML file.</p><button class="btn" onclick=${() => emitter.emit('chat-draft', 'Create a landing page for ')}>Create landing page</button></section>
    <section><h2>Pitch decks and PPTs</h2><p>Present the deck in Cargo, then export a fully editable PowerPoint file.</p><button class="btn" onclick=${() => emitter.emit('chat-draft', 'Create a pitch deck for ')}>Create pitch deck</button></section>
  </div>
  <h2>Choosing a provider</h2>
  <p>Use Chat settings to choose a built-in provider or <b>Custom</b> for an OpenAI-compatible API such as BigSip. Cargo checks the model and attachments it can verify. Generation capabilities remain the provider’s responsibility, so Cargo clearly keeps the original response if the provider cannot produce an artifact.</p>
  <p>Videos are intentionally not part of Studio yet.</p>
</div></div>`;

const about = () => html`<div class="page about-page">${train()}<div>
  <h1>Cargo</h1>
  <p>A browser with almost no UI.</p>
  <p>Cargo is a browser for people that live on the internet and hate mice. Everything can be done with a few keyboard shortcuts, and everything else stays out of the way.</p>
  <p>Cargo was created by Tobias Herber and is built using Electron.</p>
  <h2>Keyboard shortcuts</h2>
  <table>${[
    ...shortcuts.slice(0, 2).map(s => [s.keys, s.label]),
    [['ctrl+enter'], 'Add www. + .com'],
    [['mod+1'], 'Go to first tab, 2 for the second, up to 9'],
    ...shortcuts
      .slice(2)
      .filter(s => s.keys.length)
      .map(s => [s.keys, s.label])
  ].map(
    ([keys, label]) =>
      html`<tr><td>${keys.map(k => html`<kbd>${pretty(k, mac)}</kbd>`)}</td><td>${label}</td></tr>`
  )}</table>
</div></div>`;

// Pages with an address of their own, like about.cargo.
const titles = {
  home: 'New Tab',
  about: 'About Cargo',
  settings: 'Settings',
  chat: 'Chat',
  studio: 'Studio',
  notes: 'Notes'
};

module.exports = { home, about, chat, studio, error, crash, mac, titles };
