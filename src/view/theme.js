const store = require('./utils/store');

// One color per profile, as [hue, chroma]. It becomes the accent, and a trace
// of it reaches the window behind the page. `cargo` is the red of the icon.
const colors = {
  cargo: [22, 0],
  sky: [240, 0.012],
  mint: [160, 0.012],
  lemon: [90, 0.014],
  peach: [55, 0.014],
  rose: [350, 0.012],
  violet: [300, 0.012]
};

module.exports = (emitter, state) => {
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;

  // Older versions kept the choice under its own key, as a plain string.
  const pref = () => state.settings.theme || localStorage.getItem('cargo-theme-pref') || 'system';

  const apply = () => {
    const profile = state.profiles().find(p => p.id == state.profile) || state.profiles()[0];
    const [hue, chroma] =
      profile.color == 'custom' ? [Number(profile.hue) || 0, 0.013] : colors[profile.color] || colors.cargo;
    // The main process turns this into prefers-color-scheme for every website.
    window.electronAPI.send('dark-mode', pref());
    root.classList.toggle(
      'dark',
      store.incognito || pref() == 'dark' || (pref() == 'system' && system.matches)
    );
    root.style.setProperty('--hue', hue);
    root.style.setProperty('--chroma', store.incognito ? 0 : chroma * profile.tint);
  };

  apply();
  system.addEventListener('change', apply);
  emitter.on('profile-changed', apply);
  emitter.on('settings-changed', key => {
    if (key == 'theme') apply();
  });
  emitter.on('theme-cycle', () => {
    const next = { light: 'dark', dark: 'system', system: 'light' }[pref()];
    state.set('theme', next);
    emitter.emit('toast', { text: `Theme: ${next}` });
  });
};

module.exports.colors = colors;
