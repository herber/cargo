// The inspector, docked beside the page.
const html = require('xou');
const alert = require('../alert');
const icon = require('../icons');

const api = window.electronAPI;
const BAR = 40;

module.exports = (emitter, state, kit) => {
  const toast = text => emitter.emit('toast', { text });
  const failed = err => toast(err.message.replace(/^.*?Error: /, ''));
  const idOf = view => {
    try {
      return view.webview.getWebContentsId();
    } catch (err) {
      return null;
    }
  };
  const page = fn => async () => {
    const view = state.current();
    if (!view || view.page || !idOf(view)) return toast('Open a website first.');
    try {
      await fn(view, idOf(view));
    } catch (err) {
      failed(err);
    }
  };

  /*
    Room for the tools around the page
  */
  const arrange = view => {
    const side = view.dev && view.dev.room ? view.dev.side : null;
    const style = view.element.style;
    style.setProperty('--right', side == 'right' ? `min(${state.settings.devSize.right}px, 70%)` : '0px');
    style.setProperty('--bottom', side == 'bottom' ? `min(${state.settings.devSize.bottom}px, 70%)` : '0px');
    style.setProperty('--top', view.device ? `${BAR}px` : '0px');
    view.element.classList.toggle('sized', Boolean(view.device));
    if (view.device) kit.fit(view);
  };

  const drag = (ev, cursor, move, done = () => {}) => {
    ev.preventDefault();
    const from = { x: ev.clientX, y: ev.clientY };
    state.frame.classList.add('dragging');
    document.body.style.cursor = cursor;
    const go = e => move(e.clientX - from.x, e.clientY - from.y);
    const stop = () => {
      state.frame.classList.remove('dragging');
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', go);
      window.removeEventListener('pointerup', stop);
      done();
    };
    window.addEventListener('pointermove', go);
    window.addEventListener('pointerup', stop);
  };

  /*
    The inspector
  */
  const close = view => {
    if (!view.dev) return;
    const { element, watch } = view.dev;
    if (watch) watch.disconnect();
    const id = idOf(view);
    view.dev = null;
    if (id) api.invoke('dev-close', id).catch(() => {});
    if (element) element.remove();
    arrange(view);
    state.changed();
  };

  // The inspector itself is drawn by the main process, on top of the window.
  // This keeps it on the room made for it here.
  let covered = false;
  const place = () => {
    const now = state.current();
    const root = document.documentElement.style;
    const box = now && now.dev && now.dev.room && !now.page ? now.dev.element.getBoundingClientRect() : null;
    root.setProperty('--lift-x', box && now.dev.side == 'right' ? `${box.width}px` : '0px');
    root.setProperty('--lift-y', box && now.dev.side == 'bottom' ? `${box.height}px` : '0px');
    const shown = state.visible();
    for (const view of state.views) {
      const { dev } = view;
      const id = dev && dev.room && dev.open && idOf(view);
      if (!id) continue;
      const { x, y, width, height } = dev.room.getBoundingClientRect();
      const at =
        !covered &&
        !view.page &&
        shown.includes(view) &&
        !state.frame.classList.contains('fullscreen') &&
        width > 0
          ? { x, y, width, height }
          : null;
      const key = JSON.stringify(at);
      if (key == dev.at) continue;
      dev.at = key;
      api.invoke('dev-place', id, at).then(
        () => {
          if (at) dev.room.style.backgroundImage = '';
        },
        () => {}
      );
    }
  };
  alert.watch(async on => {
    if (on)
      for (const view of state.visible()) {
        if (!view.dev || !view.dev.open || !view.dev.room) continue;
        const { room } = view.dev;
        const picture = await api.invoke('dev-cover', idOf(view)).catch(() => null);
        if (picture) room.style.backgroundImage = `url(${picture})`;
      }
    covered = alert.isOpen();
    place();
  });
  emitter.on('render', place);
  window.addEventListener('resize', () => requestAnimationFrame(place));

  const dock = (view, side) => {
    const move = (name, label, to) =>
      html`<button class="tool" title="${label}" aria-label="${label}" onclick=${() => {
        state.set('devSide', to);
        close(view);
        inspect(view);
      }}>${icon(name)}</button>`;
    const grip = html`<div class="dev-grip"></div>`;
    const room = html`<div class="dev-room"></div>`;
    const element = html`<div class="inspector ${side}">${grip}<header><span>Inspector</span>${side == 'right' ? move('bottom', 'Move to the bottom', 'bottom') : move('right', 'Move to the right', 'right')}${move('window', 'Open in its own window', 'window')}<button class="tool" title="Close inspector" aria-label="Close inspector" onclick=${() => close(view)}>${icon('close')}</button></header>${room}</div>`;
    grip.addEventListener('pointerdown', ev => {
      const start = side == 'right' ? element.offsetWidth : element.offsetHeight;
      const most = (side == 'right' ? view.element.offsetWidth : view.element.offsetHeight) * 0.7;
      drag(
        ev,
        side == 'right' ? 'col-resize' : 'row-resize',
        (x, y) => {
          state.settings.devSize = {
            ...state.settings.devSize,
            [side]: Math.round(Math.min(most, Math.max(200, start - (side == 'right' ? x : y))))
          };
          arrange(view);
        },
        () => state.set('devSize', state.settings.devSize)
      );
    });
    view.element.appendChild(element);
    const watch = new ResizeObserver(place);
    watch.observe(room);
    return { side, element, room, watch };
  };

  const inspect = async (view, options = {}) => {
    const id = idOf(view);
    if (!id || view.page) return toast('Open a website first.');
    const { devSide: side } = state.settings;
    if (!view.dev) {
      view.dev = side == 'window' ? { side } : dock(view, side);
      arrange(view);
      if (side == 'window')
        view.webview.addEventListener(
          'devtools-closed',
          () => {
            if (view.dev && !view.dev.room) {
              view.dev = null;
              state.changed();
            }
          },
          { once: true }
        );
    }
    const { dev } = view;
    dev.open = true;
    try {
      const opened = api.invoke('dev-open', id, Boolean(dev.room), options);
      place();
      await opened;
    } catch (err) {
      failed(err);
    }
    state.changed();
  };
  const panel = name => page(view => inspect(view, { panel: name }));

  emitter.on('webview-devtools', () => {
    const view = state.current();
    if (view && view.dev) close(view);
    else if (view) inspect(view);
  });
  emitter.on('dev-pick', panel('pick'));
  emitter.on('dev-console', panel('console'));
  emitter.on('dev-network', panel('network'));
  emitter.on('dev-debugger', panel('sources'));
  api.receive('inspect', (contents, point) => {
    const view = state.views.find(v => idOf(v) == contents);
    if (view) inspect(view, { point });
    else api.invoke('dev-open', contents, null, { point }).catch(failed);
  });

  Object.assign(kit, { toast, failed, idOf, page, arrange, drag });
};
Object.assign(module.exports, { api, BAR });
