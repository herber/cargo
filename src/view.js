// Note: With contextIsolation, we cannot use Node.js built-in modules like 'path'
// All dependencies must be npm packages that work in the browser/renderer
const mittModule = require('mitt');
const mitt = mittModule.default || mittModule;

const createState = require('./view/state');

const parts = [
  require('./view/theme'),
  require('./view/tabs'),
  require('./view/titlebar'),
  require('./view/progress'),
  require('./view/history'),
  require('./view/bookmarks'),
  require('./view/downloads'),
  require('./view/webview'),
  require('./view/find'),
  require('./view/peek'),
  require('./view/passkey'),
  require('./view/safari'),
  require('./view/switcher'),
  require('./view/command'),
  require('./view/menu'),
  require('./view/sync'),
  require('./view/settings'),
  require('./view/site'),
  require('./view/extensions'),
  require('./view/develop'),
  require('./view/claude'),
  require('./view/chat'),
  require('./view/notes'),
  require('./view/studio'),
  require('./view/edge'),
  require('./view/hints'),
  require('./view/keyboard'),
  require('./view/touches'),
  require('./view/engine'),
  require('./view/custom'),
  require('./view/onboarding')
];

const emitter = mitt();
const state = createState(emitter);

document.addEventListener('DOMContentLoaded', () => {
  for (const part of parts) part(emitter, state);
  emitter.emit('ready');
});
