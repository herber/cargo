// The Develop button and its menu.
const html = require('xou');
const icon = require('../icons');
const pages = require('../pages');
const { shortcuts, pretty } = require('../../utils/shortcuts');
const { api } = require('./inspector');

module.exports = (emitter, state, kit) => {
  /*
    The menu
  */
  const button = html`<button class="tool develop-button" title="Develop" aria-label="Develop" onclick=${() => menu()} hidden>${icon('code')}</button>`;
  state.frame.querySelector('.chat-button').before(button);
  const menu = async () => {
    const view = state.current();
    const id = view && !view.page && kit.idOf(view);
    const on = id ? await api.invoke('dev-overlays', id).catch(() => []) : [];
    const entry = (name, checked) => {
      const s = shortcuts.find(x => x.id == name);
      return {
        label: s.label,
        key: pretty(s.keys[0], pages.mac),
        checked,
        disabled: !id && !['dev-color', 'dev-cargo'].includes(name),
        run: () => emitter.emit(name)
      };
    };
    emitter.emit('popup', {
      anchor: button.hidden ? null : button,
      align: 'right',
      x: innerWidth / 2 - 130,
      y: 60,
      items: [
        entry('webview-devtools', Boolean(view && view.dev)),
        entry('dev-pick'),
        entry('dev-console'),
        entry('dev-debugger'),
        entry('dev-network'),
        '-',
        entry('dev-device', Boolean(view && view.device)),
        { ...entry('dev-simulate', Boolean(view && view.sim && Object.keys(view.sim).length)), keep: true },
        '-',
        entry('dev-color'),
        entry('dev-rulers', on.includes('rulers')),
        entry('dev-measure', on.includes('measure')),
        entry('dev-outline', on.includes('outline')),
        '-',
        entry('dev-picture'),
        entry('dev-source'),
        '-',
        { label: 'Extension from a folder', run: () => emitter.emit('extension-develop') },
        entry('dev-cargo')
      ]
    });
  };

  emitter.on('render', () => {
    const view = state.current();
    // A page that pretends always shows it, so it is never a mystery later.
    const pretending = Boolean(
      view && !view.page && (view.device || (view.sim && Object.keys(view.sim).length))
    );
    button.hidden = !state.settings.developer && !pretending;
    button.classList.toggle('on', pretending);
  });

  // The website behind a tab is gone: asleep, crashed or closed.
  emitter.on('view-dropped', view => {
    if (view.dev && view.dev.element) {
      view.dev.watch.disconnect();
      view.dev.element.remove();
    }
    if (view.screen) {
      view.screen.bar.remove();
      view.screen.grip.remove();
      view.screen.watch.disconnect();
    }
    view.dev = view.device = view.screen = view.sim = null;
    kit.arrange(view);
  });

  const trust = () => api.send('dev-trust', state.settings.localCertificates);
  trust();
  emitter.on('settings-changed', key => {
    if (key == 'localCertificates') trust();
  });
};
