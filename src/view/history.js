const html = require('xou');
const alert = require('./alert');
const icon = require('./icons');
const store = require('./utils/store');
const rank = require('../utils/rank');
const { host } = require('../utils/address');

const KEEP = 10000;
const PAGE = 100;

const getGroupTitle = timestamp => {
  const date = new Date(timestamp);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === now.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
};

module.exports = (emitter, state) => {
  // Newest first, in the format older versions used.
  const all = () => store.get('history', []);
  state.history = all;

  emitter.on('history-navigated', ({ view, moved }) => {
    if (store.incognito) return;
    const visits = all();
    // Reloading a page is not another visit.
    if (!moved && visits[0] && visits[0].url == view.url) return;
    const entry = { url: view.url, title: view.title || 'No Title', timestamp: Date.now(), id: Date.now() };
    view.visit = entry;
    visits.unshift(entry);
    if (visits.length > KEEP) visits.length = KEEP;
    store.set('history', visits);
  });

  // The title usually arrives a moment after the page.
  emitter.on('history-titled', view => {
    if (!view.visit || view.visit.url != view.url || view.visit.title == view.title) return;
    view.visit.title = view.title;
    store.set('history', all());
  });

  emitter.on('import', ({ history, added }) => {
    const known = new Set(all().map(h => h.url));
    const fresh = history.filter(h => !known.has(h.url) && known.add(h.url));
    added.history = fresh.length;
    if (!fresh.length) return;
    const start = Date.now();
    store.set(
      'history',
      [...all(), ...fresh.map((h, i) => ({ ...h, id: `${start}-${i}` }))]
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, KEEP)
    );
  });
  emitter.on('history-clear', () => {
    store.set('history', []);
    state.changed();
  });

  let close = null;
  emitter.on('history-toggle', () => {
    if (close) return close();
    const list = html`<div class="scroll"></div>`;
    const input = html`<input type="text" class="field" placeholder="Search history" aria-label="Search history">`;
    const body = html`<div class="panel-body">${input}${list}</div>`;
    let results = [];
    let shown = 0;
    let group = null;

    // Rows are added as you scroll, so a long history opens instantly.
    const more = () => {
      const until = Math.min(results.length, shown + PAGE);
      const part = document.createDocumentFragment();
      for (; shown < until; shown++) {
        const data = results[shown];
        const title = getGroupTitle(data.timestamp);
        if (!input.value && title != group) part.appendChild(html`<h2>${(group = title)}</h2>`);
        const row = html`<div class="row"><button class="main" onclick=${ev => {
          close();
          ev.metaKey || ev.ctrlKey
            ? emitter.emit('tabs-open', { url: data.url, background: true })
            : emitter.emit('tabs-create', data.url);
        }}>
          <span class="title">${data.title || 'No Title'}</span><span class="url">${host(data.url)}</span>
        </button><time>${new Date(data.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
        <button class="tool" title="Delete" onclick=${() => {
          store.set(
            'history',
            all().filter(v => v != data)
          );
          row.remove();
        }}>${icon('close')}</button></div>`;
        part.appendChild(row);
      }
      list.appendChild(part);
    };
    const draw = () => {
      results = input.value.trim() ? rank.search(input.value, all(), 200) : all();
      shown = 0;
      group = null;
      list.scrollTop = 0;
      list.replaceChildren();
      if (!results.length)
        list.appendChild(
          html`<p class="empty">${input.value ? 'Nothing found.' : 'Pages you visit appear here.'}</p>`
        );
      more();
    };

    list.addEventListener('scroll', () => {
      if (shown < results.length && list.scrollTop + list.clientHeight > list.scrollHeight - 600) more();
    });
    input.addEventListener('input', draw);
    if (all().length) {
      body.appendChild(
        html`<footer><button class="btn" onclick=${() => {
          const old = all();
          store.set('history', []);
          draw();
          emitter.emit('toast', {
            text: 'History cleared',
            action: 'Undo',
            run: () => store.set('history', [...all(), ...old])
          });
        }}>Clear history</button></footer>`
      );
    }
    close = alert.panel('History', body, {
      emitter,
      onClose: () => {
        close = null;
      }
    });
    draw();
    input.focus();
  });
};
