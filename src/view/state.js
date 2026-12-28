const html = require('xou');
const store = require('./utils/store');
const { mac } = require('./pages');

const DEFAULTS = {
  engine: 'google',
  theme: null,
  sidebar: false,
  tabsAway: true, // the tabs wait behind the edge of the window
  focus: false,
  hints: true, // say which keys do what you just did with the pointer
  bookmarksBar: false,
  fullUrl: false,
  grouped: true, // links opened from a grouped tab join its group
  sleep: 120, // minutes until an unused tab gives its memory back, 0 = never
  archive: 0, // hours until an unused tab is closed, 0 = never
  tabCards: true, // a look at a tab while you point at it
  autoPip: true, // pop out a playing video when you switch tabs
  swipe: true, // two fingers sideways go back and forward
  engineCheck: true,
  engineChecked: 0, // look for engine updates once a week
  compact: false, // smaller tabs and toolbar
  // always, hover or never. What has a key and warns of nothing is not there.
  buttonStar: 'hover',
  buttonSite: 'hover',
  buttonMove: 'never',
  buttonCopy: 'never',
  buttonSplit: 'never',
  buttonChat: 'never',
  homeTrain: true,
  homeTiles: true,
  homeSkills: false,
  homePicture: false,
  keys: {}, // your own shortcuts, by id
  css: '', // your own CSS for Cargo
  block: 'trackers', // off, trackers or ads, see main/privacy.js
  unblocked: [], // websites that may load trackers
  cleanLinks: true, // take utm_source and friends out of addresses
  gpc: true, // tell websites not to sell your data
  foreignCookies: false, // block cookies of other websites
  httpsOnly: false,
  hideAddress: false, // keep local addresses out of WebRTC
  dns: 'system', // or who answers over an encrypted connection
  askMedia: true,
  askGeolocation: true,
  askNotifications: true, // may websites ask
  exitHistory: false,
  exitCookies: false,
  exitCache: false, // clear when Cargo closes
  developer: false, // the Develop button in the toolbar
  devSide: 'right', // where the inspector opens: right, bottom or window
  devSize: { right: 520, bottom: 340 },
  device: null, // the last screen in device mode
  localCertificates: false, // trust any certificate on localhost
  menuBar: true, // the icon in the menu bar, on macOS
  claude: false, // let Claude, Codex and others use the browser
  provider: 'claude', // who answers in the chat, see utils/providers.js
  chatModels: {}, // the model chosen for each other provider
  chatBase: '', // address of a custom provider
  chatPage: true, // attach the current page to a chat
  chatSearch: true, // let Claude search the web
  chatResearch: false, // use OpenAI web search before asking any provider
  chatHistory: false, // share matching visited-page titles and addresses with chat
  chatAbout: true, // what you wrote about yourself goes along
  chatTodos: true, // and so do your to-dos
  chatContextNotes: false, // each personal source needs a separate consent choice
  chatContextGithub: false,
  chatContextLinkedin: false,
  syncBookmarks: true,
  syncSettings: true,
  syncSkills: true, // kept in your account, once you have one
  syncHistory: false,
  syncTabs: false // these say where you have been, so you decide
};

// Settings are saved as a whole, so the buttons Cargo used to have would stay
// for whoever never chose them.
const saved = () => {
  const own = store.get('settings', {});
  if ('tabsAway' in own) return own;
  for (const [key, was] of [
    ['buttonCopy', 'hover'],
    ['buttonSplit', 'hover'],
    ['buttonChat', 'always']
  ])
    if (own[key] == was) delete own[key];
  return own;
};

// Everything the parts of the interface share. Parts change it, then call
// `changed()`; whoever listens for `render` redraws once in the next frame.
module.exports = emitter => {
  const frame = html`<div id="frame"><div id="stage"><div id="panes"></div></div></div>`;
  document.body.appendChild(frame);
  document.documentElement.classList.toggle('incognito', store.incognito);
  document.documentElement.classList.toggle('macos', mac);

  let queued = false;

  const state = {
    frame,
    stage: frame.querySelector('#stage'),
    panes: frame.querySelector('#panes'),
    views: [],
    active: null,
    groups: store.role == 'main' ? store.get('groups', []) : [],
    settings: { ...DEFAULTS, ...saved() },
    profile: 'default',
    remembered: {},

    current: () => state.views.find(v => v.id == state.active) || null,
    find: id => state.views.find(v => v.id == id) || null,
    shown: () => state.views.filter(v => v.profile == state.profile),
    profiles: () => store.get('profiles', [{ id: 'default', name: 'Personal', color: 'cargo', tint: 1 }]),

    set(key, value) {
      state.settings[key] = value;
      store.set('settings', state.settings);
      emitter.emit('settings-changed', key);
      state.changed();
    },

    changed() {
      if (queued) return;
      queued = true;
      const run = () => {
        if (queued) {
          queued = false;
          emitter.emit('render');
        }
      };
      // Frames stop while the window is hidden, so do not depend on them.
      requestAnimationFrame(run);
      setTimeout(run, 50);
    }
  };

  return state;
};
module.exports.DEFAULTS = DEFAULTS;
