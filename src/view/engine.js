// Says in Settings, and once a week in a toast, whether the engine is current.
const html = require('xou');
const store = require('./utils/store');
const { row } = require('./controls');

const WEEK = 7 * 86400000;
const api = window.electronAPI;

const describe = e => {
  if (!e.latest) return `Electron ${e.electron}`;
  const how = e.packaged ? 'Build Cargo again' : 'Run “npm run engine”';
  if (!e.supported)
    return `This engine no longer gets security updates. ${how} to move to Electron ${e.latest}.`;
  if (e.patch) return `Electron ${e.patch} fixes problems in this version. ${how} to get it.`;
  return e.latest == e.electron
    ? 'This is the newest engine.'
    : `Still gets security updates. Electron ${e.latest} is the newest.`;
};

module.exports = (emitter, state) => {
  emitter.on('ready', () =>
    setTimeout(async () => {
      if (
        store.role != 'main' ||
        !state.settings.engineCheck ||
        Date.now() - state.settings.engineChecked < WEEK
      )
        return;
      const e = await api.invoke('engine', true).catch(() => null);
      if (!e || !e.latest) return;
      state.set('engineChecked', Date.now());
      if (e.patch || !e.supported)
        emitter.emit('toast', {
          text: 'The browser engine has security updates.',
          action: 'View',
          run: () => emitter.emit('settings-toggle', 'general')
        });
    }, 30000)
  );
};

module.exports.card = () => {
  const box = html`<div></div>`;
  const draw = async check => {
    let e;
    let problem = '';
    try {
      e = await api.invoke('engine', check);
    } catch (err) {
      e = await api.invoke('engine', false);
      problem = 'Could not look for updates. Try again later.';
    }
    const button = html`<button class="btn" onclick=${() => {
      button.disabled = true;
      button.textContent = 'Looking';
      draw(true);
    }}>Look for updates</button>`;
    box.replaceChildren(row(`Chromium ${e.chrome}`, problem || describe(e), button));
  };
  draw(false);
  return box;
};
