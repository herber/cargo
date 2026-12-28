// Choosing how Cargo looks, with small drawings of the result. Used by Settings
// and by the setup.
const html = require('xou');
const store = require('./utils/store');
const { colors } = require('./theme');

const picker = (label, options, current, choose) => {
  const element = html`<div class="looks" role="radiogroup" aria-label="${label}"></div>`;
  const draw = () =>
    element.replaceChildren(
      ...options.map(
        ([value, name, kind]) =>
          html`<button class="look" role="radio" aria-checked="${String(current() == value)}" onclick=${() => {
            choose(value);
            draw();
            element.querySelector('[aria-checked=true]').focus();
          }}><span class="mini ${kind}"><i></i><b></b></span>${name}</button>`
      )
    );
  element.addEventListener('keydown', ev => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
    if (!by) return;
    ev.preventDefault();
    const at = options.findIndex(([value]) => value == current());
    choose(options[(at + by + options.length) % options.length][0]);
    draw();
    element.querySelector('[aria-checked=true]').focus();
  });
  draw();
  return element;
};

module.exports = (emitter, state) => ({
  theme: () =>
    picker(
      'Theme',
      [
        ['system', 'System', 'both'],
        ['light', 'Light', 'bright'],
        ['dark', 'Dark', 'night']
      ],
      () => state.settings.theme || localStorage.getItem('cargo-theme-pref') || 'system',
      value => state.set('theme', value)
    ),
  tabs: () =>
    picker(
      'Tabs',
      [
        [false, 'Tabs on top', 'top'],
        [true, 'Tabs in a sidebar', 'side']
      ],
      () => state.settings.sidebar,
      value => state.set('sidebar', value)
    ),
  color: () => {
    const element = html`<div class="swatches" role="group" aria-label="Color"></div>`;
    const change = more => {
      const id = (state.profiles().find(p => p.id == state.profile) || state.profiles()[0]).id;
      store.set(
        'profiles',
        state.profiles().map(p => (p.id == id ? { ...p, ...more } : p))
      );
      emitter.emit('profile-changed');
      state.changed();
    };
    const draw = () => {
      const mine = state.profiles().find(p => p.id == state.profile) || state.profiles()[0];
      element.replaceChildren(
        ...Object.keys(colors).map(
          c =>
            html`<button class="swatch ${c} ${mine.color == c ? 'on' : ''}" title="${c}" aria-label="${c}" onclick=${() => {
              change({ color: c });
              draw();
            }}></button>`
        )
      );
      const any = html`<input type="range" class="hue ${mine.color == 'custom' ? 'on' : ''}" min="0" max="359" value="${String(mine.hue || 200)}" title="Any color" aria-label="Any color">`;
      any.addEventListener('input', () => {
        change({ color: 'custom', hue: Number(any.value) });
        for (const n of element.querySelectorAll('.on')) n.classList.remove('on');
        any.classList.add('on');
      });
      element.appendChild(any);
    };
    draw();
    return element;
  }
});
