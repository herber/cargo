// Your to-dos, inside chat. Each one remembers the conversation it came from.
const html = require('xou');
const icon = require('../icons');
const store = require('../utils/store');
const { todos } = require('./you');
const { id } = require('./panel');

// Tasks in an answer, as Markdown writes them: "- [ ] Buy a ticket"
const tasks = text => [...String(text || '').matchAll(/^\s*[-*+] \[ \] (.+)$/gm)].map(m => m[1].trim());

module.exports = (emitter, state, ui) => {
  const save = list => {
    store.set('todos', list);
    ui.drawComposer();
    if (ui.listing == 'todos') draw();
  };
  const add = texts => {
    const known = new Set(todos().map(t => t.text));
    const from = ui.chat.order.length ? { chat: ui.chat.id, title: ui.chat.title } : {};
    const fresh = [...new Set(texts)].filter(text => text && !known.has(text));
    save([...todos(), ...fresh.map(text => ({ id: id('d'), text, done: false, ...from }))]);
    return fresh.length;
  };
  const change = (todo, values) => save(todos().map(t => (t.id == todo.id ? { ...t, ...values } : t)));
  const remove = gone => {
    const before = todos();
    save(before.filter(t => !gone.includes(t)));
    emitter.emit('toast', {
      text: gone.length == 1 ? 'To-do deleted' : `${gone.length} to-dos deleted`,
      action: 'Undo',
      run: () => save(before)
    });
  };

  const box = html`<div class="todo-list"></div>`;
  const input = html`<input type="text" class="field" placeholder="Add a to-do" aria-label="Add a to-do">`;
  input.addEventListener('keydown', ev => {
    if (ev.key != 'Enter' || ev.isComposing || !input.value.trim()) return;
    ev.preventDefault();
    add([input.value.trim()]);
    input.value = '';
  });

  const line = todo => {
    const check = html`<input type="checkbox" class="check" aria-label="Done">`;
    check.checked = todo.done;
    check.addEventListener('change', () => change(todo, { done: check.checked }));
    const text = html`<input type="text" class="todo-text" value="${todo.text}" aria-label="To-do">`;
    text.addEventListener('change', () =>
      text.value.trim() ? change(todo, { text: text.value.trim() }) : remove([todo])
    );
    text.addEventListener('keydown', ev => {
      if (ev.key == 'Enter') text.blur();
    });
    return html`<div class="row todo ${todo.done ? 'done' : ''}">${check}<div class="todo-body">${text}
      ${todo.chat ? html`<button class="todo-chat" title="Open this chat" onclick=${() => ui.openChat(todo.chat)}>${icon('chat')}<span>${todo.title || 'Chat'}</span></button>` : ''}</div>
      <button class="tool" title="Ask about this" onclick=${() => emitter.emit('chat-draft', `Help me with this to-do: ${todo.text}`)}>${icon('reply')}</button>
      <button class="tool" title="Delete to-do" onclick=${() => remove([todo])}>${icon('trash')}</button></div>`;
  };

  const draw = () => {
    const done = todos().filter(t => t.done);
    const open = todos().filter(t => !t.done);
    box.replaceChildren(
      ...open.map(line),
      ...(done.length
        ? [
            html`<div class="todo-done"><span>Done</span><button onclick=${() => remove(done)}>Clear</button></div>`,
            ...done.map(line)
          ]
        : [])
    );
    if (!todos().length)
      box.appendChild(
        html`<p class="empty">Nothing to do. Chat sees this list, and can write tasks for it.</p>`
      );
  };

  const toggleTodos = () => {
    if (ui.listing == 'todos') return ui.show();
    ui.listing = 'todos';
    ui.element.classList.add('listing');
    ui.draw();
    ui.messages.replaceChildren(input, box);
    draw();
    input.focus();
  };
  emitter.on('todos-toggle', () => {
    if (!ui.isOpen()) {
      ui.toggle(true);
      if (ui.listing == 'todos') return;
    }
    toggleTodos();
  });
  store.watch('todos', () => {
    if (ui.listing == 'todos') draw();
  });

  // Below an answer that has tasks in it.
  const offer = node => {
    const found = tasks(node.text);
    const known = new Set(todos().map(t => t.text));
    const fresh = found.filter(text => !known.has(text));
    if (!fresh.length) return '';
    const button = html`<button class="btn add-todos" onclick=${() => {
      add(fresh);
      button.remove();
      emitter.emit('toast', {
        text: fresh.length == 1 ? 'Added to your to-dos' : `${fresh.length} added to your to-dos`,
        action: 'Show',
        run: () => ui.listing != 'todos' && toggleTodos()
      });
    }}>${icon('todo')}${fresh.length == 1 ? 'Add to to-dos' : `Add ${fresh.length} to-dos`}</button>`;
    return button;
  };

  Object.assign(ui, { offer, toggleTodos });
};
