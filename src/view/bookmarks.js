const html = require('xou');
const store = require('./utils/store');

module.exports = (emitter, state) => {
  const all = () => store.get('bookmarks', []);
  const element = html`<div id="bookmarks" aria-label="Bookmarks"></div>`;
  state.stage.insertBefore(element, state.panes);

  state.bookmarks = all;
  state.isBookmarked = url => all().some(b => b.url == url);

  const open = (url, ev) => {
    if (ev.metaKey || ev.ctrlKey) emitter.emit('tabs-open', { url, background: true });
    else if (ev.altKey) emitter.emit('tabs-open', { url, split: true });
    else if (ev.shiftKey) emitter.emit('peek', url);
    else emitter.emit('navigate', { slug: url });
  };
  state.openLink = open;

  const draw = () => {
    if (!all().length) return element.replaceChildren(html`<p>Bookmarks you add appear here.</p>`);
    element.replaceChildren(
      ...all().map(b => {
        const node = html`<button title="${b.title}\n${b.url}" onclick=${ev => open(b.url, ev)}>${state.favicon(b)}<span>${b.title}</span></button>`;
        node.addEventListener('contextmenu', ev => {
          ev.preventDefault();
          emitter.emit('popup', {
            x: ev.clientX,
            y: ev.clientY,
            items: [
              { label: 'Open in new tab', run: () => emitter.emit('tabs-open', { url: b.url }) },
              {
                label: 'Open in split view',
                run: () => emitter.emit('tabs-open', { url: b.url, split: true })
              },
              '-',
              { label: 'Delete', run: () => save(all().filter(x => x.url != b.url)) }
            ]
          });
        });
        return node;
      })
    );
  };

  const save = list => {
    store.set('bookmarks', list);
    draw();
    emitter.emit('bookmarks-changed');
    state.changed();
  };

  emitter.on('bookmark-toggle', () => {
    const view = state.current();
    if (!view || view.page || store.incognito) return;
    if (state.isBookmarked(view.url)) {
      save(all().filter(b => b.url != view.url));
      return emitter.emit('toast', { text: 'Bookmark removed' });
    }
    save([...all(), { url: view.url, title: view.title, favicon: view.favicon }]);
    emitter.emit('toast', { text: 'Bookmarked' });
  });

  emitter.on('import', ({ bookmarks, added }) => {
    const known = new Set(all().map(b => b.url));
    const fresh = bookmarks
      .filter(b => !known.has(b.url) && known.add(b.url))
      .map(b => ({ ...b, favicon: null }));
    added.bookmarks = fresh.length;
    if (fresh.length) save([...all(), ...fresh]);
  });

  emitter.on('bookmarks-set', save);
  store.watch('bookmarks', draw);
  emitter.on('ready', draw);
};
