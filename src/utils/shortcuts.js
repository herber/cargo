// The one list of keyboard shortcuts: used for key handling, the native menu
// and the About page. `mod` is command on macOS and ctrl everywhere else.
// Shortcuts marked `soft` mean something while typing (⌘← jumps to the start
// of the line), so they only apply when no text field has focus.
const shortcuts = [
  { id: 'menu-toggle', keys: ['alt'], label: 'Open menu' },
  { id: 'address-focus', keys: ['mod+l', 'mod+k'], label: 'Search or enter address', menu: 'File' },
  { id: 'tabs-create', keys: ['mod+t'], label: 'New tab', menu: 'File' },
  { id: 'tabs-create-grouped', keys: ['mod+alt+t'], label: 'New tab in this group', menu: 'File' },
  { id: 'window-new', keys: ['mod+n'], label: 'New window', menu: 'File' },
  { id: 'window-incognito', keys: ['mod+shift+n'], label: 'New incognito window', menu: 'File' },
  { id: 'tabs-remove-current', keys: ['mod+w'], label: 'Close tab', menu: 'File' },
  { id: 'tabs-remove-all', keys: ['mod+shift+k'], label: 'Close all tabs except pinned', menu: 'File' },
  { id: 'tabs-reopen', keys: ['mod+shift+t'], label: 'Reopen closed tab', menu: 'File' },
  { id: 'page-print', keys: ['mod+p'], label: 'Print', menu: 'File' },
  { id: 'find-open', keys: ['mod+f'], label: 'Find on page', menu: 'Edit' },
  { id: 'find-next', keys: ['mod+g'], label: 'Find next', menu: 'Edit' },
  { id: 'url-copy', keys: ['mod+shift+c'], label: 'Copy address', menu: 'Edit' },
  { id: 'url-copy-markdown', keys: ['mod+alt+shift+c'], label: 'Copy address as Markdown', menu: 'Edit' },
  { id: 'webview-back', keys: ['mod+left', 'mod+['], label: 'Go back', soft: true, menu: 'View' },
  { id: 'webview-forward', keys: ['mod+right', 'mod+]'], label: 'Go forward', soft: true, menu: 'View' },
  { id: 'webview-reload', keys: ['mod+r', 'f5'], label: 'Reload', menu: 'View' },
  { id: 'webview-reload-hard', keys: ['mod+shift+r'], label: 'Reload without cache', menu: 'View' },
  { id: 'webview-home', keys: ['mod+shift+h'], label: 'Go to home.cargo', menu: 'View' },
  { id: 'zoom-in', keys: ['mod+=', 'mod+shift+='], label: 'Zoom in', menu: 'View' },
  { id: 'zoom-out', keys: ['mod+-'], label: 'Zoom out', menu: 'View' },
  { id: 'zoom-reset', keys: ['mod+alt+0'], label: 'Actual size', menu: 'View' },
  { id: 'page-pip', keys: ['mod+alt+p'], label: 'Picture in picture', menu: 'View' },
  { id: 'split-add', keys: ['ctrl+shift+='], label: 'Add split view', menu: 'View' },
  { id: 'focus-toggle', keys: ['mod+s'], label: 'Focus mode: hide all UI', menu: 'View' },
  { id: 'sidebar-toggle', keys: ['mod+shift+s'], label: 'Tabs in sidebar', menu: 'View' },
  { id: 'tabs-keep', keys: ['mod+\\'], label: 'Show or hide tabs', menu: 'View' },
  { id: 'bookmarks-bar', keys: ['mod+shift+b'], label: 'Show bookmarks bar', menu: 'View' },
  { id: 'theme-cycle', keys: ['mod+shift+l'], label: 'Switch light, dark, system', menu: 'View' },
  // The keys of Firefox Developer Edition, where they are free.
  { id: 'webview-devtools', keys: ['mod+alt+i', 'mod+shift+d', 'f12'], label: 'Inspector', menu: 'Develop' },
  { id: 'dev-pick', keys: ['mod+alt+c'], label: 'Pick an element', menu: 'Develop' },
  { id: 'dev-console', keys: ['mod+alt+k', 'mod+alt+j'], label: 'Console', menu: 'Develop' },
  { id: 'dev-debugger', keys: ['mod+alt+z'], label: 'Debugger', menu: 'Develop' },
  { id: 'dev-network', keys: ['mod+alt+e'], label: 'Network', menu: 'Develop' },
  { id: 'dev-device', keys: ['mod+alt+m'], label: 'Device mode', menu: 'Develop' },
  { id: 'dev-simulate', keys: [], label: 'Simulate', menu: 'Develop' },
  { id: 'dev-color', keys: [], label: 'Pick a color', menu: 'Develop' },
  { id: 'dev-rulers', keys: [], label: 'Rulers', menu: 'Develop' },
  { id: 'dev-measure', keys: [], label: 'Measure', menu: 'Develop' },
  { id: 'dev-outline', keys: [], label: 'Outline elements', menu: 'Develop' },
  { id: 'dev-picture', keys: ['mod+alt+s'], label: 'Picture of the whole page', menu: 'Develop' },
  { id: 'dev-source', keys: ['mod+alt+u'], label: 'Page source', menu: 'Develop' },
  { id: 'dev-cargo', keys: [], label: 'Inspect Cargo itself', menu: 'Develop' },
  { id: 'chat-toggle', keys: ['mod+e'], label: 'Open chat', menu: 'Chat' },
  { id: 'chat-tab', keys: ['mod+j'], label: 'Chat in a full tab', menu: 'Chat' },
  { id: 'todos-toggle', keys: ['mod+shift+o'], label: 'To-dos', menu: 'Chat' },
  { id: 'chat-new', keys: ['mod+shift+e'], label: 'New chat', menu: 'Chat' },
  { id: 'chat-focus', keys: ['ctrl+shift+e'], label: 'Move between page and chat', menu: 'Chat' },
  { id: 'notes-open', keys: ['mod+alt+n'], label: 'Open notes', menu: 'Library' },
  { id: 'tabs-switch', keys: ['ctrl+tab'], label: 'Recent tabs', menu: 'Tabs' },
  { id: 'tabs-switch-back', keys: ['ctrl+shift+tab'], label: 'Recent tabs, backwards', menu: 'Tabs' },
  {
    id: 'tabs-prev',
    keys: ['mod+shift+left', 'mod+shift+['],
    label: 'Go to previous tab',
    soft: true,
    menu: 'Tabs'
  },
  {
    id: 'tabs-next',
    keys: ['mod+shift+right', 'mod+shift+]'],
    label: 'Go to next tab',
    soft: true,
    menu: 'Tabs'
  },
  { id: 'tabs-last', keys: ['mod+0'], label: 'Go to last tab', menu: 'Tabs' },
  { id: 'tabs-pin', keys: ['mod+shift+p'], label: 'Pin or unpin tab', menu: 'Tabs' },
  { id: 'tabs-group', keys: ['mod+alt+g'], label: 'Group this tab', menu: 'Tabs' },
  { id: 'profile-prev', keys: ['mod+alt+left'], label: 'Previous profile', menu: 'Tabs' },
  { id: 'profile-next', keys: ['mod+alt+right'], label: 'Next profile', menu: 'Tabs' },
  { id: 'bookmark-toggle', keys: ['mod+d'], label: 'Bookmark this page', menu: 'Library' },
  { id: 'history-toggle', keys: ['mod+h', 'mod+y'], label: 'Open history', menu: 'Library' },
  { id: 'downloads-toggle', keys: ['mod+shift+j'], label: 'Open downloads', menu: 'Library' },
  { id: 'extensions-toggle', keys: ['mod+shift+x'], label: 'Extensions', menu: 'Library' },
  { id: 'site-toggle', keys: [], label: 'About this website', menu: 'Library' },
  { id: 'settings-toggle', keys: ['mod+,'], label: 'Settings', menu: 'Library' },
  { id: 'studio-open', keys: [], label: 'Open Studio documentation', menu: 'Library' },
  { id: 'webview-about', keys: ['mod+shift+a'], label: 'Open about page', menu: 'Library' }
];

const codes = {
  arrowleft: 'left',
  arrowright: 'right',
  equal: '=',
  numpadadd: '=',
  minus: '-',
  numpadsubtract: '-',
  bracketleft: '[',
  bracketright: ']',
  backslash: '\\',
  comma: ',',
  tab: 'tab'
};

// Accepts Electron's before-input-event input as well as a DOM KeyboardEvent.
const combo = (ev, mac) => {
  const meta = ev.meta || ev.metaKey;
  const control = ev.control || ev.ctrlKey;
  const alt = ev.alt || ev.altKey;
  const shift = ev.shift || ev.shiftKey;
  const code = (ev.code || '').toLowerCase();
  let key = (ev.key || '').toLowerCase();

  if (codes[code]) key = codes[code];
  else if (/^digit\d$/.test(code)) key = code.slice(5);
  // Option turns letters into symbols on macOS.
  else if (alt && /^key[a-z]$/.test(code)) key = code.slice(3);

  const mod = mac ? meta : control;
  const other = mac ? control : meta;
  const base = `${alt ? 'alt+' : ''}${shift ? 'shift+' : ''}${key}`;

  // On Windows and Linux ctrl is both `mod` and `ctrl`.
  if (mod && other) return [];
  if (mod) return mac ? [`mod+${base}`] : [`mod+${base}`, `ctrl+${base}`];
  if (other) return mac ? [`ctrl+${base}`] : [];
  return [base];
};

const byKey = new Map();
const original = new Map(shortcuts.map(s => [s.id, s.keys]));

// Your own keys, as { id: [keys] }. Everything else keeps its default.
const customize = (own = {}) => {
  byKey.clear();
  for (const shortcut of shortcuts) {
    const mine =
      Object.hasOwn(own, shortcut.id) && Array.isArray(own[shortcut.id])
        ? own[shortcut.id].filter(k => typeof k == 'string' && /^[^+\s]+(\+[^\s]+)*$/.test(k))
        : null;
    shortcut.keys = mine || original.get(shortcut.id);
    if (shortcut.id == 'menu-toggle') continue;
    // The first shortcut to claim a key keeps it.
    for (const key of shortcut.keys) if (!byKey.has(key)) byKey.set(key, shortcut);
  }
};
customize();

const match = (ev, mac) => {
  for (const key of combo(ev, mac)) {
    const digit = /^mod\+([1-9])$/.exec(key);
    if (digit) return { id: 'tabs-go-to', value: digit[1] - 1 };
    const found = byKey.get(key);
    if (found) return { id: found.id, soft: Boolean(found.soft) && /left|right/.test(key) };
  }
  return null;
};

const pretty = (key, mac) => {
  if (!key) return '';
  const names = mac
    ? { mod: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧', left: '←', right: '→', tab: '⇥' }
    : { mod: 'Ctrl', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', left: '←', right: '→', tab: 'Tab' };
  const parts = key.split('+').map(p => names[p] || p.toUpperCase());
  return parts.join(mac ? '' : '+');
};

const accelerator = key =>
  key &&
  key
    .split('+')
    .map(
      p =>
        ({
          mod: 'CommandOrControl',
          ctrl: 'Control',
          alt: 'Alt',
          shift: 'Shift',
          left: 'Left',
          right: 'Right',
          tab: 'Tab',
          '=': 'Plus'
        })[p] || p.toUpperCase()
    )
    .join('+');

module.exports = {
  shortcuts,
  match,
  pretty,
  accelerator,
  combo,
  customize,
  defaults: id => original.get(id)
};
