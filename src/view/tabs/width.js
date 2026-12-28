// The edge of the sidebar: drag it to make the sidebar wider or narrower.
const html = require('xou');
const store = require('../utils/store');

const USUAL = 248;
const LEAST = 180;

module.exports = (emitter, state) => {
  const grip = html`<div class="side-grip" role="separator" aria-orientation="vertical" aria-label="Width of the sidebar" title="Drag to resize, double-click to reset" tabindex="0"></div>`;
  let width = store.get('sidebar-width', USUAL);
  const most = () => Math.max(LEAST, Math.min(480, Math.floor(innerWidth / 2)));
  const draw = () => {
    const now = Math.max(LEAST, Math.min(most(), width));
    state.frame.style.setProperty('--side', `${now}px`);
    grip.setAttribute('aria-valuenow', now);
    grip.setAttribute('aria-valuemin', LEAST);
    grip.setAttribute('aria-valuemax', most());
  };
  const set = value => {
    width = Math.max(LEAST, Math.min(most(), Math.round(value)));
    draw();
  };
  const keep = () => store.set('sidebar-width', width);

  grip.addEventListener('mousedown', ev => {
    if (ev.button) return;
    ev.preventDefault();
    // Keep the edge where the pointer took it.
    const off = state.frame.querySelector('#tabs').getBoundingClientRect().right - ev.clientX;
    state.frame.classList.add('dragging');
    const move = e => set(e.clientX + off);
    window.addEventListener('mousemove', move);
    window.addEventListener(
      'mouseup',
      () => {
        state.frame.classList.remove('dragging');
        window.removeEventListener('mousemove', move);
        keep();
      },
      { once: true }
    );
  });
  grip.addEventListener('dblclick', () => {
    set(USUAL);
    keep();
  });
  grip.addEventListener('keydown', ev => {
    const step = { ArrowLeft: -16, ArrowRight: 16 }[ev.key];
    if (!step) return;
    ev.preventDefault();
    set(width + step);
    keep();
  });
  window.addEventListener('resize', draw);
  state.frame.appendChild(grip);
  draw();
};
