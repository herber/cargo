// All chats, and starting one from elsewhere in Cargo.
const html = require('xou');
const icon = require('../icons');
const tree = require('./tree');
const { api, id } = require('./panel');

module.exports = (emitter, state, ui) => {
  /*
    All chats
  */
  const toggleList = async () => {
    ui.listing = ui.listing ? false : 'chats';
    ui.element.classList.toggle('listing', Boolean(ui.listing));
    if (!ui.listing) return show();
    ui.draw();
    const search = html`<input type="text" class="field" placeholder="Search chats" aria-label="Search chats">`;
    const list = html`<div class="chat-list"></div>`;
    const fill = async () => {
      const chats = await api.invoke('chat-list', search.value.trim());
      list.replaceChildren(
        ...chats.map(
          c => html`<div class="row ${c.id == ui.chat.id ? 'on' : ''}"><button class="main" onclick=${() => openChat(c.id)}>
        <span class="title">${c.title}</span><span class="url">${c.count} messages, ${new Date(c.updated).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></button>
        <button class="tool" title="Delete chat" onclick=${async () => {
          const old = await api.invoke('chat-load', c.id);
          await api.invoke('chat-remove', c.id);
          if (ui.chat.id == c.id) {
            stopAll();
            reset();
          }
          fill();
          emitter.emit('toast', {
            text: 'Chat deleted',
            action: 'Undo',
            run: async () => {
              await api.invoke('chat-save', old);
              if (ui.listing) fill();
            }
          });
        }}>${icon('trash')}</button></div>`
        )
      );
      if (!chats.length)
        list.appendChild(
          html`<p class="empty">${search.value ? 'Nothing found' : 'Your chats appear here'}</p>`
        );
    };
    search.addEventListener('input', fill);
    ui.messages.replaceChildren(search, list);
    search.focus();
    fill();
  };
  const stopAll = () =>
    ui.running.forEach((r, nodeId) => {
      if (r.chat == ui.chat) api.send('chat-stop', nodeId);
    });
  const show = () => {
    ui.listing = false;
    ui.element.classList.remove('listing');
    ui.target = null;
    ui.draw();
    ui.drawComposer();
  };
  const reset = () => {
    ui.chat = tree.create(id('c'));
    ui.target = null;
    ui.attached = [];
    ui.dismissed = null;
    ui.without.clear();
  };
  const openChat = async chatId => {
    const busy = [...ui.running.values()].find(r => r.chat.id == chatId);
    if (ui.chat.id != chatId) {
      const chat = busy ? busy.chat : await api.invoke('chat-load', chatId).catch(() => null);
      if (!chat) return emitter.emit('toast', { text: 'This chat was deleted.' });
      ui.chat = chat;
      if (!busy)
        for (const n of Object.values(ui.chat.nodes))
          if (n.status == 'writing' || n.status == 'queued') n.status = 'stopped';
    }
    show();
    ui.messages.scrollTop = ui.messages.scrollHeight;
  };

  emitter.on('chat-new', () => {
    reset();
    if (!ui.isOpen()) ui.toggle(true);
    show();
    ui.input.focus();
  });
  emitter.on('chat-ask', text => {
    const view = state.current();
    ui.toggle(true);
    if (ui.listing) show();
    ui.dismissed = null;
    if (text)
      ui.attached.push({
        kind: 'quote',
        title: `“${text.slice(0, 40)}${text.length > 40 ? '…' : ''}”`,
        url: view ? view.url : '',
        text
      });
    ui.drawComposer();
    ui.input.focus();
  });
  emitter.on('chat-ask-text', text => {
    ui.toggle(true);
    reset();
    show();
    ui.submit(text);
  });
  emitter.on('chat-draft', text => {
    ui.toggle(true);
    if (ui.listing) show();
    ui.input.value = text;
    ui.drawComposer();
    ui.input.focus();
  });
  emitter.on('chat-attach-group', groupId => {
    ui.toggle(true);
    if (ui.listing) show();
    state.views.filter(v => v.group == groupId && !v.page).forEach(ui.attachView);
    ui.drawComposer();
    ui.input.focus();
  });
  emitter.on('chat-organize-tabs', () => {
    const tabs = state
      .shown()
      .filter(view => !view.page)
      .map(view => ({ id: view.id, title: view.name || view.title || 'Untitled', url: view.url }));
    if (tabs.length < 2) return emitter.emit('toast', { text: 'Open at least two tabs to organize them.' });
    ui.toggle(true);
    if (ui.listing) show();
    ui.input.value = `/organize-tabs\n\n<cargo_tabs>\n${tabs
      .map(
        tab =>
          `<tab id="${tab.id}" title="${tab.title.replace(/[<>&"]/g, '')}" url="${tab.url.replace(/[<>&"]/g, '')}"/>`
      )
      .join('\n')}\n</cargo_tabs>`;
    ui.drawComposer();
    ui.input.focus();
  });

  let shownUrl = null;
  emitter.on('render', () => {
    const view = ui.beside();
    const now = view && !view.page ? `${view.id} ${view.url} ${view.title}` : null;
    if (now != shownUrl) {
      shownUrl = now;
      ui.drawComposer();
      if (!ui.chat.order.length) ui.draw();
    }
  });

  Object.assign(ui, { toggleList, openChat, show });
};
