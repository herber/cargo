// Messages, drawn as threads.
const html = require('xou');
const icon = require('../icons');
const store = require('../utils/store');
const tree = require('./tree');
const { api } = require('./panel');
const { about } = require('./you');

module.exports = (emitter, state, ui) => {
  /*
    Messages, drawn as threads
  */
  const save = () => {
    if (!store.incognito && ui.chat.order.length)
      api.invoke('chat-save', ui.chat).catch(err => console.error('Could not save chat:', err.message));
  };

  const near = () => ui.messages.scrollHeight - ui.messages.scrollTop - ui.messages.clientHeight < 80;

  const preview = thread => {
    const first = ui.chat.nodes[tree.inThread(ui.chat, thread.id)[0]];
    return first ? (first.skill ? `/${first.skill} ` : '') + first.text : '';
  };

  // One line of messages. Every message can carry side threads, which hang off
  // its connecting line and can carry threads of their own.
  const line = thread => {
    const ids = tree.inThread(ui.chat, thread);
    return ids.map((nodeId, i) => {
      const node = ui.chat.nodes[nodeId];
      const threads = tree.threadsAt(ui.chat, nodeId).filter(t => tree.inThread(ui.chat, t.id).length);
      const root = html`<div class="node ${threads.length || i < ids.length - 1 ? 'linked' : ''} ${i < ids.length - 1 ? 'more' : ''}">${ui.message(node)}</div>`;
      if (threads.length) root.appendChild(html`<div class="threads">${threads.map(side)}</div>`);
      return root;
    });
  };

  const side = thread => {
    const total = tree.count(ui.chat, thread.id);
    const depth = tree.depth(ui.chat, thread.id);
    const here = ui.target && ui.target.thread == thread.id;
    const root = html`<section class="thread d${(depth - 1) % 5} ${depth > 2 ? 'deep' : ''} ${here ? 'here' : ''} ${thread.collapsed ? 'collapsed' : ''}">
      <button class="fold" aria-expanded="${thread.collapsed ? 'false' : 'true'}" onclick=${() => {
        thread.collapsed = !thread.collapsed;
        save();
        draw();
      }}>
        ${icon('chevron')}<b>${thread.label || 'Thread'}</b><span>${thread.collapsed ? preview(thread) : ''}</span><i>${total}</i>
      </button>
    </section>`;
    if (!thread.collapsed) {
      root.append(...line(thread.id));
      root.appendChild(
        html`<button class="continue" onclick=${() => ui.aim({ thread: thread.id })}>${icon('reply')}Reply in thread</button>`
      );
    }
    return root;
  };

  const draw = () => {
    if (!ui.isOpen()) return;
    const stick = near();
    const top = ui.messages.scrollTop;
    ui.live.clear();
    ui.title.firstChild.textContent =
      ui.listing == 'todos' ? 'To-dos' : ui.listing ? 'All chats' : ui.chat.title || 'New chat';
    if (ui.listing) return;
    if (!ui.chat.order.length) {
      const texts = Object.values(about()).filter(text => text.trim());
      ui.messages
        .replaceChildren(html`<div class="chat-empty"><h2>${ui.page() ? 'Ask about this page' : 'Ask anything'}</h2>
        <p>Type @ to add other tabs. Reply to any message to branch off onto a line of its own.</p>${texts.length ? '' : html`<button class="btn" onclick=${() => emitter.emit('settings-toggle', 'chat')}>Tell chat about you</button>`}</div>`);
      return;
    }
    ui.messages.replaceChildren(...line(null));
    ui.messages.scrollTop = stick ? ui.messages.scrollHeight : top;
  };

  // While an answer is written only that answer is redrawn, once per frame.
  const stale = new Set();
  const refresh = node => {
    if (!stale.size)
      requestAnimationFrame(() => {
        const stick = near();
        for (const n of stale) {
          const content = ui.live.get(n.id);
          if (content && content.isConnected) {
            const open = content.querySelector('.thinking');
            const next = ui.body(n);
            if (open && open.open && next.querySelector('.thinking'))
              next.querySelector('.thinking').open = true;
            content.replaceChildren(next);
          }
        }
        stale.clear();
        if (stick) ui.messages.scrollTop = ui.messages.scrollHeight;
      });
    stale.add(node);
  };

  Object.assign(ui, { save, preview, draw, refresh });
};
