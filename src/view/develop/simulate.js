// Other devices, slow connections, and how someone else sees the page.
const html = require('xou');
const icon = require('../icons');
const { devices, networks, visions } = require('../../utils/devices');
const { api, BAR } = require('./inspector');

module.exports = (emitter, state, kit) => {
  /*
    Simulated conditions
  */
  const pretend = view => {
    const id = kit.idOf(view);
    if (id)
      return api.invoke('dev-simulate', id, { device: view.device, sim: view.sim || {} }).catch(kit.failed);
  };
  const condition = async (view, key, value, reload) => {
    view.sim = { ...view.sim, [key]: value };
    for (const k of Object.keys(view.sim)) if (!view.sim[k]) delete view.sim[k];
    await pretend(view);
    if (reload && view.webview) view.webview.reload();
    state.changed();
  };

  emitter.on(
    'dev-simulate',
    kit.page(view => {
      const sim = view.sim || {};
      const flip = (key, label, value = true, reload = false) => ({
        label,
        checked: sim[key] === value,
        run: () => condition(view, key, sim[key] === value ? null : value, reload)
      });
      emitter.emit('popup', {
        anchor: document.querySelector('.develop-button:not([hidden])'),
        align: 'right',
        x: innerWidth / 2 - 130,
        y: 60,
        items: [
          flip('scheme', 'Dark theme', 'dark'),
          flip('scheme', 'Light theme', 'light'),
          flip('motion', 'Reduced motion'),
          flip('print', 'Print styles'),
          '-',
          ...Object.entries(networks).map(([id, n]) => flip('network', n.name, id)),
          flip('cache', 'Without cache'),
          flip('slow', 'Four times slower computer'),
          '-',
          flip('scripts', 'Without JavaScript', true, true),
          '-',
          ...Object.entries(visions).map(([id, name]) => flip('vision', name, id)),
          '-',
          Object.keys(sim).length && {
            label: 'Back to normal',
            run: async () => {
              const { scripts } = sim;
              view.sim = {};
              await pretend(view);
              if (scripts) view.webview.reload();
              state.changed();
            }
          }
        ]
      });
    })
  );

  /*
    Device mode: the page in the size, and with the manners, of another screen
  */
  const fit = view => {
    const d = view.device;
    const area = view.dev && view.dev.room ? view.dev : null;
    const width =
      view.element.clientWidth - (area && area.side == 'right' ? area.element.offsetWidth : 0) - 48;
    const height =
      view.element.clientHeight - BAR - (area && area.side == 'bottom' ? area.element.offsetHeight : 0) - 48;
    if (width < 1 || height < 1) return;
    const scale = Math.max(0.1, Math.min(1, width / d.width, height / d.height));
    view.element.style.setProperty('--w', `${d.width * scale}px`);
    view.element.style.setProperty('--h', `${d.height * scale}px`);
    if (view.screen) view.screen.zoom.textContent = `${Math.round(scale * 100)}%`;
    if (d.scale != scale) {
      d.scale = scale;
      pretend(view);
    }
  };

  const measure = async (view, change, reload) => {
    Object.assign(view.device, change);
    view.screen.draw();
    fit(view);
    await pretend(view);
    if (reload && view.webview) view.webview.reload();
  };

  const leave = async view => {
    if (!view.device) return;
    const agent = view.device.agent;
    view.screen.bar.remove();
    view.screen.grip.remove();
    view.screen.watch.disconnect();
    view.device = view.screen = null;
    kit.arrange(view);
    await pretend(view);
    if (agent && view.webview) view.webview.reload();
    state.changed();
  };

  const enter = async view => {
    const start = state.settings.device || {
      name: '',
      width: 390,
      height: 844,
      dpr: 2,
      mobile: true,
      touch: true,
      agent: ''
    };
    view.device = { ...start, scale: null };
    const choose = html`<select aria-label="Device"><option value="">Any size</option>${devices.map(d => html`<option value="${d.name}">${d.name}</option>`)}</select>`;
    choose.addEventListener('change', () => {
      const d = devices.find(x => x.name == choose.value);
      const before = view.device.agent;
      if (d) measure(view, { ...d, touch: d.mobile }, before != d.agent);
      else measure(view, { name: '', agent: '' }, Boolean(before));
    });
    const size = (key, label) => {
      const input = html`<input type="number" min="50" max="9999" aria-label="${label}">`;
      input.addEventListener('change', () => {
        const n = Math.round(Number(input.value));
        if (n >= 50 && n <= 9999) measure(view, { [key]: n, name: '' });
        else input.value = view.device[key];
      });
      return input;
    };
    const width = size('width', 'Width');
    const height = size('height', 'Height');
    const ratio = html`<select aria-label="Pixel ratio" title="Pixel ratio">${[1, 1.5, 2, 2.625, 3, 4].map(n => html`<option value="${String(n)}">${n}x</option>`)}</select>`;
    ratio.addEventListener('change', () => measure(view, { dpr: Number(ratio.value) }));
    const speed = html`<select aria-label="Connection"><option value="">Full speed</option>${Object.entries(networks).map(([id, n]) => html`<option value="${id}">${n.name}</option>`)}</select>`;
    speed.addEventListener('change', () => condition(view, 'network', speed.value || null));
    const touch = html`<button class="tool" title="Touch instead of a mouse" aria-label="Touch" onclick=${() => measure(view, { touch: !view.device.touch, mobile: !view.device.touch })}>${icon('touch')}</button>`;
    const zoom = html`<span class="zoom"></span>`;
    const bar = html`<div class="device-bar" role="toolbar" aria-label="Device mode">${choose}${width}<span>×</span>${height}
      <button class="tool" title="Rotate" aria-label="Rotate" onclick=${() => measure(view, { width: view.device.height, height: view.device.width })}>${icon('rotate')}</button>
      ${ratio}${speed}${touch}${zoom}
      <button class="tool" title="Picture of the whole page" aria-label="Take a picture" onclick=${() => emitter.emit('dev-picture')}>${icon('camera')}</button>
      <button class="tool" title="Leave device mode" aria-label="Leave device mode" onclick=${() => leave(view)}>${icon('close')}</button></div>`;
    const grip = html`<div class="device-grip" title="Drag to resize"></div>`;
    grip.addEventListener('pointerdown', ev => {
      const { width: w, height: h, scale } = view.device;
      // The page stays in the middle, so its edge moves half as far.
      kit.drag(ev, 'nwse-resize', (x, y) =>
        measure(view, {
          name: '',
          width: Math.max(50, Math.round(w + (2 * x) / scale)),
          height: Math.max(50, Math.round(h + y / scale))
        })
      );
    });
    const watch = new ResizeObserver(() => view.device && fit(view));
    const draw = () => {
      const { screen: s, device: d } = view;
      if (!s) return;
      choose.value = d.name;
      width.value = d.width;
      height.value = d.height;
      ratio.value = String(d.dpr);
      touch.classList.toggle('on', Boolean(d.touch));
      speed.value = (view.sim || {}).network || '';
      const rest = { ...d };
      delete rest.scale;
      state.set('device', rest);
    };
    view.screen = { bar, grip, watch, zoom, draw };
    view.element.append(bar, grip);
    draw();
    kit.arrange(view);
    watch.observe(view.element);
    await pretend(view);
    if (view.device && view.device.agent) view.webview.reload();
    state.changed();
  };
  emitter.on(
    'dev-device',
    kit.page(view => (view.device ? leave(view) : enter(view)))
  );

  Object.assign(kit, { fit });
};
