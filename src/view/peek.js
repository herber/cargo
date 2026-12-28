const html = require('xou');
const alert = require('./alert');
const store = require('./utils/store');
const { host } = require('../utils/address');

// Shift-click a link to look at it without leaving the page.
module.exports = (emitter, state) => {
  emitter.on('peek', url => {
    const source = state.current();
    if (!/^https?:/i.test(url)) return;
    const webview = document.createElement('webview');
    const partition = source && source.webview && source.webview.getAttribute('partition');
    if (partition) webview.setAttribute('partition', partition);
    else if (store.incognito) return emitter.emit('tabs-open', { url });
    webview.setAttribute('src', url);

    let close;
    const now = () => {
      try {
        return webview.getURL() || url;
      } catch (err) {
        return url;
      }
    };
    const title = html`<span class="title">${host(url)}</span>`;
    const element = html`<div class="peek" role="dialog" aria-label="Peek">
      <header>${title}
        <button class="btn" onclick=${() => {
          const to = now();
          close();
          emitter.emit('tabs-open', { url: to, split: true });
        }}>Split</button>
        <button class="btn primary" onclick=${() => {
          const to = now();
          close();
          emitter.emit('tabs-open', { url: to });
        }}>Open as tab</button>
      </header>
    </div>`;
    element.appendChild(webview);
    webview.addEventListener('page-title-updated', ev => {
      title.textContent = ev.title;
    });
    close = alert.layer(element, { dim: true, emitter });
    element.querySelector('.primary').focus();
  });
};
