const html = require('xou');
const icon = require('./icons');

module.exports = (emitter, state) => {
  let view = null;
  const input = html`<input type="text" placeholder="Find on page" aria-label="Find on page">`;
  const count = html`<span class="count"></span>`;
  const element = html`<div id="find" hidden="hidden">${input}${count}
    <button class="tool up" title="Previous" onclick=${() => go(false)}>${icon('chevron')}</button>
    <button class="tool" title="Next" onclick=${() => go(true)}>${icon('chevron')}</button>
    <button class="tool" title="Close" onclick=${() => close()}>${icon('close')}</button>
  </div>`;
  state.stage.appendChild(element);

  const go = (forward, fresh) => {
    if (!view || !view.webview) return;
    if (!input.value) {
      view.webview.stopFindInPage('clearSelection');
      count.textContent = '';
      return;
    }
    // In Electron `findNext: true` starts a new search.
    view.webview.findInPage(input.value, { forward, findNext: Boolean(fresh) });
  };
  const close = (focus = true) => {
    if (element.hidden) return;
    element.hidden = true;
    if (view && view.webview)
      try {
        view.webview.stopFindInPage('keepSelection');
      } catch (err) {
        /* gone */
      }
    view = null;
    if (focus) emitter.emit('webview-set-focus');
  };

  emitter.on('find-open', () => {
    const now = state.current();
    if (!now || !now.webview || now.page) return;
    view = now;
    element.hidden = false;
    input.focus();
    input.select();
    if (input.value) go(true, true);
  });
  emitter.on('find-next', () => (element.hidden ? emitter.emit('find-open') : go(true)));
  emitter.on('find-result', r => {
    count.textContent = r.matches ? `${r.activeMatchOrdinal} of ${r.matches}` : 'None';
  });
  emitter.on('view-changed', now => {
    if (view && now != view) close(false);
  });

  input.addEventListener('input', () => go(true, true));
  input.addEventListener('keydown', ev => {
    if (ev.key == 'Enter') {
      ev.preventDefault();
      go(!ev.shiftKey);
    }
    if (ev.key == 'Escape') {
      ev.preventDefault();
      close();
    }
  });
};
