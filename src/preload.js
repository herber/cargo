// The only bridge between Cargo's interface and the main process.
const { contextBridge, ipcRenderer } = require('electron');

// Whitelist of valid channels for security
const validChannels = {
  send: [
    'window-buttons',
    'passkey-answer',
    'dark-mode',
    'window-new',
    'window-incognito',
    'copy',
    'download-cancel',
    'download-show',
    'chat-stop',
    'tab-active',
    'extension-press',
    'extension-options',
    'claude-reply',
    'claude-allow',
    'menu-bar',
    'dev-trust',
    'privacy',
    'visit-plain',
    'shortcuts',
    'keys-pause'
  ],
  invoke: [
    'pointer',
    'safari',
    'passkeys',
    'account',
    'engine',
    'tab-picture',
    'network-others',
    'site',
    'site-forget',
    'site-clear',
    'home-picture',
    'dev-open',
    'dev-close',
    'dev-place',
    'dev-cover',
    'dev-simulate',
    'dev-overlay',
    'dev-overlays',
    'dev-source',
    'dev-picture',
    'dev-color',
    'dev-cargo',
    'extension-develop',
    'extension-reload',
    'extension-inspect',
    'import-find',
    'import-from',
    'import-file',
    'default-browser',
    'clear-data',
    'page-pdf',
    'download-pdf',
    'pdf-open',
    'export',
    'studio-ppt',
    'pick-files',
    'chat-list',
    'chat-load',
    'chat-save',
    'chat-remove',
    'chat-key',
    'chat-models',
    'github-profile',
    'chat-send',
    'skill-import',
    'extensions',
    'extensions-ready',
    'extension-install',
    'extension-remove',
    'extension-toggle',
    'claude-program',
    'agents',
    'agent-connect',
    'icon'
  ],
  receive: [
    'profile-swipe',
    'full-screen',
    'passkey',
    'account',
    'inspect',
    'shortcut',
    'open',
    'peek',
    'ask',
    'download',
    'chat-event',
    'extensions',
    'tab',
    'tab-show',
    'claude',
    'claude-switch'
  ]
};

const check = (kind, channel) => {
  if (!validChannels[kind].includes(channel))
    throw new Error(`Blocked ${kind} on invalid channel: ${channel}`);
};

contextBridge.exposeInMainWorld('electronAPI', {
  nativePasskeys:
    process.platform == 'darwin' &&
    typeof process.versions.electron == 'string' &&
    Number(process.versions.electron.split('.')[0]) >= 46,
  send: (channel, ...args) => {
    check('send', channel);
    ipcRenderer.send(channel, ...args);
  },
  invoke: (channel, ...args) => {
    check('invoke', channel);
    return ipcRenderer.invoke(channel, ...args);
  },
  receive: (channel, func) => {
    check('receive', channel);
    // Deliberately strip event as it includes `sender`
    ipcRenderer.on(channel, (event, ...args) => func(...args));
  }
});
