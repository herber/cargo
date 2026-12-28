const html = require('xou');

// ctrl+tab walks through the last five tabs; letting go of ctrl picks one.
module.exports = (emitter, state) => {
  let element = null;
  let list = [];
  let at = 0;

  const draw = () =>
    element.replaceChildren(
      ...list.map(
        (view, i) =>
          html`<div class="${i == at ? 'on' : ''}">${state.favicon(view)}<span>${view.name || view.title}</span></div>`
      )
    );

  const move = by => () => {
    if (!element) {
      const current = state.current();
      list = state
        .shown()
        .sort((a, b) => (b == current) - (a == current) || b.used - a.used)
        .slice(0, 5);
      if (list.length < 2) return;
      at = 0;
      element = html`<div id="switcher"></div>`;
      document.body.appendChild(element);
    }
    at = (at + by + list.length) % list.length;
    draw();
  };

  emitter.on('tabs-switch', move(1));
  emitter.on('tabs-switch-back', move(-1));
  emitter.on('tabs-switch-commit', () => {
    if (!element) return;
    element.remove();
    element = null;
    if (list[at] && state.find(list[at].id)) emitter.emit('webview-change', list[at].id);
  });
};
