// What Cargo knows about the website you are on, and what it may do.
const html = require('xou');
const alert = require('./alert');
const icon = require('./icons');
const store = require('./utils/store');
const { row } = require('./controls');
const { shortcuts } = require('../utils/shortcuts');
const { host } = require('../utils/address');

const api = window.electronAPI;
const KEYS = [
  'block',
  'unblocked',
  'cleanLinks',
  'gpc',
  'foreignCookies',
  'httpsOnly',
  'hideAddress',
  'dns',
  'exitCookies',
  'exitCache',
  'askMedia',
  'askGeolocation',
  'askNotifications'
];

module.exports = (emitter, state) => {
  const tell = () => api.send('privacy', Object.fromEntries(KEYS.map(k => [k, state.settings[k]])));
  tell();
  emitter.on('settings-changed', key => {
    if (KEYS.includes(key)) tell();
  });

  // The history is Cargo's own, so it is cleared here and not by the main process.
  const forget = () => {
    if (store.role != 'main' || !state.settings.exitHistory) return;
    store.set('history', []);
    store.flush();
  };
  window.addEventListener('leaving', forget);
  window.addEventListener('beforeunload', forget);

  const { label } = shortcuts.find(s => s.id == 'site-toggle');
  const button = html`<button class="tool on-hover site-button" title="${label}" aria-label="${label}" onclick=${() => emitter.emit('site-toggle')}>${icon('shield')}</button>`;
  state.frame.querySelector('.urlbar').before(button);

  emitter.on('site-toggle', async () => {
    const view = state.current();
    let id = null;
    try {
      id = view && !view.page && view.webview.getWebContentsId();
    } catch (err) {
      /* not loaded yet */
    }
    if (!id) return emitter.emit('toast', { text: 'Open a website first.' });
    const { blocked, allowed, others } = await api.invoke('site', id);
    const name = new URL(view.url).hostname;
    const total = blocked.reduce((n, [, times]) => n + times, 0);
    const secure = view.url.startsWith('https:');
    const here = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(name);

    let close;
    const protect = html`<input type="checkbox" class="switch" aria-label="Block trackers on this website">`;
    protect.checked = !state.settings.unblocked.includes(name);
    protect.addEventListener('change', () => {
      state.set(
        'unblocked',
        protect.checked
          ? state.settings.unblocked.filter(h => h != name)
          : [...state.settings.unblocked, name]
      );
      view.webview.reload();
    });
    const off = others.length > 0 || state.settings.block == 'off';
    const count = others.length
      ? `${others.join(' and ')} takes care of this instead of Cargo.`
      : off
        ? 'Blocking is off in Settings.'
        : total
          ? `${total} request${total == 1 ? '' : 's'} stopped`
          : 'Nothing to stop so far';
    const rows = [
      row(
        secure ? 'Encrypted connection' : here ? 'On this computer' : 'Not encrypted',
        here
          ? 'Nothing leaves your computer to open this page.'
          : secure
            ? 'Nobody in between can read along.'
            : 'Others in your network can read what you send.',
        html`<span></span>`
      ),
      row('Block trackers here', count, off ? html`<span></span>` : protect)
    ];
    if (blocked.length)
      rows.push(
        html`<details><summary>Who was stopped</summary><ul>${blocked.slice(0, 40).map(([h, n]) => html`<li><span>${h}</span><i>${String(n)}</i></li>`)}</ul></details>`
      );
    for (const { permission, text, yes } of allowed) {
      const line = row(
        text,
        yes ? 'Allowed until Cargo quits' : 'Not allowed until Cargo quits',
        html`<button class="btn" onclick=${async () => {
          await api.invoke('site-forget', id, permission);
          line.remove();
        }}>Ask again</button>`
      );
      rows.push(line);
    }
    rows.push(
      row(
        'Cookies and data',
        'Signs you out of this website.',
        html`<button class="btn" onclick=${async () => {
          close();
          await api.invoke('site-clear', id);
          view.webview.reload();
          emitter.emit('toast', { text: `Data of ${host(view.url)} cleared` });
        }}>Clear</button>`
      )
    );
    const element = html`<div class="menu site" role="dialog" aria-label="${label}"><h2>${name}</h2>${rows}<button onclick=${() => {
      close({ focus: false });
      emitter.emit('settings-toggle', 'privacy');
    }}><span>Privacy settings</span></button></div>`;
    close = alert.layer(element, { emitter });
    const box = button.checkVisibility({ visibilityProperty: true }) ? button.getBoundingClientRect() : {};
    element.style.top = `${box.width ? box.bottom + 6 : 60}px`;
    element.style.left = `${Math.max(8, Math.min(box.width ? box.left : innerWidth / 2 - 160, innerWidth - element.offsetWidth - 8))}px`;
  });
};
