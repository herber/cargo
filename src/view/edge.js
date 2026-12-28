// The top edge of the window. The tabs are away, and in focus mode the toolbar
// is too. They slide in while you point at it. A sidebar only listens to its key.
const html = require('xou');
const alert = require('./alert');

const api = window.electronAPI;

module.exports = (emitter, state) => {
  const { frame } = state;
  const q = s => frame.querySelector(s);
  let shown = false;
  let timer = null;
  let visit = 0; // each time something slides in

  const parts = () => (state.settings.sidebar ? [q('#titlebar')] : [q('#tabs'), q('#titlebar')]);
  // The window's own buttons lie on top of the page, so they follow.
  let told = '';
  const draw = () => {
    const { focus, tabsAway } = state.settings;
    const away = focus || tabsAway;
    if (!away) shown = false;
    frame.classList.toggle('focus-mode', focus);
    frame.classList.toggle('tabs-away', away);
    frame.classList.toggle('near-top', shown);
    const buttons = { on: !focus || shown, middle: state.settings.compact ? 18 : 24 };
    if (told == JSON.stringify(buttons)) return;
    told = JSON.stringify(buttons);
    api.send('window-buttons', buttons);
  };

  // They stay while you are there. A website keeps the pointer to itself, and
  // so does the system where you can move the window, so ask where it is.
  const there = async () => {
    if (
      alert.isOpen() ||
      frame.classList.contains('dragging') ||
      document.querySelector('.rename') ||
      parts().some(n => n.querySelector(':focus-visible'))
    )
      return true;
    const at = await api.invoke('pointer').catch(() => null);
    if (!at || at.x < 0 || at.y < 0) return false;
    // Still at the edge, while they are on their way.
    if (at.y < 8 && at.x < innerWidth) return true;
    return parts().some(n => {
      const b = n.getBoundingClientRect();
      return at.x < b.right && at.x >= b.left - 8 && at.y < b.bottom && at.y >= b.top - 8;
    });
  };
  const watch = async (missed, now) => {
    clearTimeout(timer);
    const stay = await there();
    if (!shown || now != visit) return;
    if (!stay && missed) {
      shown = false;
      return draw();
    }
    timer = setTimeout(watch, 200, !stay, now);
  };

  const element = html`<div class="edge" aria-hidden="true"></div>`;
  let waiting;
  element.addEventListener('mouseenter', () => {
    clearTimeout(waiting);
    // Not when you are only passing by.
    waiting = setTimeout(() => {
      shown = true;
      draw();
      if (!state.settings.sidebar) emitter.emit('edge');
      watch(false, ++visit);
    }, 70);
  });
  element.addEventListener('mouseleave', () => clearTimeout(waiting));
  frame.appendChild(element);

  api.receive('full-screen', full => frame.classList.toggle('full-screen', full));
  emitter.on('settings-changed', draw);
  emitter.on('ready', draw);
  draw();
};
