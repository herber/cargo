// Applies what you changed about Cargo itself: buttons, density, the home page,
// shortcuts and your own CSS.
const html = require('xou');
const { customize } = require('../utils/shortcuts');

const api = window.electronAPI;

module.exports = (emitter, state) => {
  const style = document.createElement('style');
  document.head.appendChild(style);

  const show = () => {
    const { settings: s, frame } = state;
    for (const [name, on] of Object.entries({
      compact: s.compact,
      'no-train': !s.homeTrain,
      'no-tiles': !s.homeTiles,
      'no-skills': !s.homeSkills
    }))
      frame.classList.toggle(name, on);
    for (const [key, selector] of [
      ['buttonMove', '.back'],
      ['buttonMove', '.forward'],
      ['buttonCopy', '.copy-button'],
      ['buttonStar', '.star'],
      ['buttonSplit', '.split-button'],
      ['buttonSite', '.site-button'],
      ['buttonChat', '.chat-button']
    ]) {
      const button = frame.querySelector(`#titlebar ${selector}`);
      if (!button) continue;
      button.classList.toggle('on-hover', s[key] == 'hover');
      button.hidden = s[key] == 'never';
    }
    if (style.textContent != s.css) style.textContent = s.css;
    spare();
  };
  // Your CSS never applies to Settings, so there is always a way back. New text
  // makes a new sheet, which starts out enabled.
  const spare = () => {
    const view = state.current();
    style.disabled = Boolean(view && view.page == 'settings');
  };

  const picture = async change => {
    const url = await api.invoke('home-picture', change).catch(err => {
      emitter.emit('toast', { text: err.message.replace(/^.*?Error: /, '') });
      return undefined;
    });
    if (url === undefined) return;
    state.frame.classList.toggle('pictured', Boolean(url));
    state.frame.style.setProperty('--picture', url ? `url(${url})` : 'none');
    if (change) state.set('homePicture', Boolean(url));
  };
  emitter.on('home-picture', picture);
  if (state.settings.homePicture) picture();

  // The main process hears the keys first, so it has to know them too.
  const keys = () => {
    customize(state.settings.keys);
    api.send('shortcuts', state.settings.keys);
  };
  if (Object.keys(state.settings.keys).length) keys();
  emitter.on('settings-changed', key => {
    if (key == 'keys') keys();
    show();
  });
  emitter.on('ready', show);
  emitter.on('render', spare);
};

// One shortcut in Settings. Click it, then press the new keys.
const { shortcuts, combo, pretty, defaults } = require('../utils/shortcuts');
module.exports.recorder = (emitter, state, shortcut, mac) => {
  const box = html`<span class="keys"></span>`;
  const save = list => {
    const rest = { ...state.settings.keys };
    delete rest[shortcut.id];
    state.set('keys', list ? { ...rest, [shortcut.id]: list } : rest);
    draw();
  };
  const listen = button => {
    api.send('keys-pause', true);
    button.textContent = 'Press keys';
    button.classList.add('recording');
    const end = () => {
      api.send('keys-pause', false);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', end);
      button.removeEventListener('blur', end);
      draw();
    };
    const key = ev => {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (['Meta', 'Control', 'Alt', 'Shift'].includes(ev.key)) return;
      if (ev.key == 'Escape') return end();
      if (ev.key == 'Backspace' && !ev.metaKey && !ev.ctrlKey) {
        save([]);
        return end();
      }
      const [found] = combo(ev, mac);
      const other = found && shortcuts.find(s => s != shortcut && s.keys.includes(found));
      if (!found || !/^(mod|ctrl|alt)\+|^f\d+$/.test(found))
        return emitter.emit('toast', { text: `Start with ${mac ? '⌘, ⌃ or ⌥' : 'Ctrl or Alt'}.` });
      if (other || /^mod\+[1-9]$/.test(found))
        return emitter.emit('toast', {
          text: `${pretty(found, mac)} is already used for “${other ? other.label : 'Go to tab'}”.`
        });
      save([found]);
      end();
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', end);
    button.addEventListener('blur', end);
  };
  const draw = () => {
    const button = html`<button class="record" aria-label="Change keys for ${shortcut.label}" onclick=${() => listen(button)}>${shortcut.keys.length ? shortcut.keys.map(k => html`<kbd>${pretty(k, mac)}</kbd>`) : 'None'}</button>`;
    box.replaceChildren(
      ...(state.settings.keys[shortcut.id]
        ? [
            html`<button class="tool" title="Back to ${
              defaults(shortcut.id)
                .map(k => pretty(k, mac))
                .join(' ') || 'none'
            }" aria-label="Reset ${shortcut.label}" onclick=${() => save(null)}>↺</button>`
          ]
        : []),
      button
    );
  };
  draw();
  return box;
};
