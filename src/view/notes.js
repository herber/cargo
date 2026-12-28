'use strict';
// A deliberately small, local notebook. Notes live beside the browser's other
// personal library data and are never sent to chat unless the person pastes or
// attaches them there.
const html = require('xou');
const icon = require('./icons');
const pages = require('./pages');
const store = require('./utils/store');

const list = () => store.get('notes', []);
const clean = text =>
  String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
const stamp = note => Number(note.updated) || 0;

module.exports = (emitter, state) => {
  const open = () => emitter.emit('page-open', { page: 'notes' });
  emitter.on('notes-open', open);

  pages.notes = () => {
    let selected =
      list()
        .slice()
        .sort((a, b) => stamp(b) - stamp(a))[0]?.id || null;
    const entries = html`<nav class="notes-list" aria-label="Notes"></nav>`;
    const title = html`<input class="note-title" type="text" placeholder="Untitled note" aria-label="Note title">`;
    const text = html`<textarea class="note-text" placeholder="Write anything…" aria-label="Note text"></textarea>`;
    const remove = html`<button class="tool" title="Delete note" aria-label="Delete note">${icon('trash')}</button>`;
    const add = () => {
      const note = { id: `n${crypto.randomUUID()}`, title: '', text: '', updated: Date.now() };
      store.set('notes', [note, ...list()]);
      selected = note.id;
      draw();
      title.focus();
    };
    const current = () => list().find(note => note.id == selected) || null;
    const save = values => {
      const note = current();
      if (!note) return;
      store.set(
        'notes',
        list().map(item => (item.id == note.id ? { ...item, ...values, updated: Date.now() } : item))
      );
      drawList();
    };
    const choose = id => {
      selected = id;
      draw();
      title.focus();
    };
    const drawList = () => {
      const sorted = list()
        .slice()
        .sort((a, b) => stamp(b) - stamp(a));
      entries.replaceChildren(
        ...sorted.map(
          note =>
            html`<button class="${note.id == selected ? 'on' : ''}" onclick=${() => choose(note.id)}><strong>${clean(note.title) || 'Untitled note'}</strong><span>${clean(note.text) || 'Empty note'}</span></button>`
        )
      );
    };
    const draw = () => {
      const note = current();
      title.value = note?.title || '';
      text.value = note?.text || '';
      remove.disabled = !note;
      drawList();
    };
    title.addEventListener('input', () => save({ title: title.value }));
    text.addEventListener('input', () => save({ text: text.value }));
    remove.addEventListener('click', () => {
      const note = current();
      if (!note) return;
      const rest = list().filter(item => item.id != note.id);
      store.set('notes', rest);
      selected = rest.slice().sort((a, b) => stamp(b) - stamp(a))[0]?.id || null;
      draw();
    });
    const page = html`<div class="page notes-page" tabindex="-1"><aside><div class="notes-head"><h1>Notes</h1><button class="tool" title="New note" aria-label="New note" onclick=${add}>${icon('plus')}</button></div>${entries}</aside><main><header>${title}${remove}</header>${text}<p class="note-private">Saved locally in Cargo. Notes are private until you share them.</p></main></div>`;
    if (!selected) add();
    else draw();
    return page;
  };
};
