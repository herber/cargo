// Brings bookmarks and history over from another browser. Used by Settings and
// by the setup.
const html = require('xou');

const api = window.electronAPI;
const count = (n, one) =>
  `${n.toLocaleString()} ${n == 1 ? one : one == 'history entry' ? 'history entries' : `${one}s`}`;

module.exports = emitter => {
  const box = html`<div class="card"></div>`;
  const row = (label, load) => {
    const note = html`<small></small>`;
    const button = html`<button class="btn" aria-label="Import from ${label}" onclick=${async () => {
      button.disabled = true;
      note.textContent = 'Importing';
      try {
        const got = await load();
        note.textContent = '';
        if (got) {
          const added = { bookmarks: 0, history: 0 };
          emitter.emit('import', { ...got, added });
          note.textContent =
            added.bookmarks + added.history
              ? `Added ${count(added.bookmarks, 'bookmark')} and ${count(added.history, 'history entry')}`
              : 'Everything is already here';
        }
      } catch (err) {
        note.textContent = err.message.replace(/^.*?Error: /, '');
      }
      button.disabled = false;
    }}>Import</button>`;
    return html`<div class="setting"><div><span>${label}</span>${note}</div>${button}</div>`;
  };
  const file = () => row('Bookmarks file', () => api.invoke('import-file'));
  api
    .invoke('import-find')
    .catch(() => [])
    .then(list =>
      box.replaceChildren(
        ...list.map(b =>
          row(b.profile ? `${b.name}, ${b.profile}` : b.name, () => api.invoke('import-from', b.id))
        ),
        file()
      )
    );
  return box;
};
