// The rows Settings and the setup are made of. They follow a setting when it
// changes somewhere else.
const html = require('xou');

const row = (label, hint, control) =>
  html`<div class="setting"><div><span>${label}</span>${hint ? html`<small>${hint}</small>` : ''}</div>${control}</div>`;

const controls = (emitter, state) => ({
  row,

  select(key, options, label, hint) {
    const el = html`<select aria-label="${label}">${options.map(([value, name]) => html`<option value="${String(value)}">${name}</option>`)}</select>`;
    el.value = String(state.settings[key]);
    el.addEventListener('change', () =>
      state.set(key, typeof options[0][0] == 'number' ? Number(el.value) : el.value)
    );
    return row(label, hint, el);
  },

  toggle(key, label, hint) {
    const el = html`<input type="checkbox" class="switch" aria-label="${label}">`;
    el.checked = state.settings[key];
    el.addEventListener('change', () => state.set(key, el.checked));
    const follow = changed => {
      if (changed == key) el.checked = state.settings[key];
      if (!el.isConnected) emitter.off('settings-changed', follow);
    };
    emitter.on('settings-changed', follow);
    return row(label, hint, el);
  },

  // Only the built app can be known to the system as a browser.
  browser() {
    const box = html`<div></div>`;
    const draw = async wanted => {
      const { can, is } = await window.electronAPI.invoke('default-browser', wanted);
      const button = html`<button class="btn" onclick=${() => draw(true)}>Make default</button>`;
      button.disabled = !can;
      box.replaceChildren(
        row(
          'Default browser',
          is
            ? 'Links from other apps open in Cargo.'
            : can
              ? 'Open links from other apps in Cargo.'
              : 'Possible once Cargo is built as an app, with “npm run build”.',
          is ? html`<span></span>` : button
        )
      );
    };
    draw();
    // The system asks for a confirmation, so look again when you come back.
    window.addEventListener('focus', function again() {
      if (box.isConnected) draw();
      else window.removeEventListener('focus', again);
    });
    return box;
  }
});

module.exports = { controls, row };
