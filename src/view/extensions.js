const html = require('xou');
const alert = require('./alert');
const icon = require('./icons');
const store = require('./utils/store');
const { stores, find } = require('../utils/stores');

const api = window.electronAPI;

module.exports = (emitter, state) => {
  const bar = state.frame.querySelector('#extensions');
  let list = [];
  let busy = false;

  const tab = () => {
    const view = state.current();
    try {
      return view && view.webview ? view.webview.getWebContentsId() : null;
    } catch (err) {
      return null;
    }
  };
  const failed = err => emitter.emit('toast', { text: err.message.replace(/^.*?Error: /, ''), time: 7000 });

  const install = async address => {
    if (busy) return;
    busy = true;
    draw();
    try {
      const name = await api.invoke('extension-install', address);
      if (name) emitter.emit('toast', { text: `${name} added` });
    } catch (err) {
      failed(err);
    }
    busy = false;
    refresh();
  };
  const remove = async e => {
    await api.invoke('extension-remove', e.id).catch(failed);
    emitter.emit('toast', { text: `${e.name} removed` });
  };
  const options = e => api.send('extension-options', tab(), e.id);
  const press = async (e, element) => {
    const view = state.current();
    const id = view && (await state.behind(view));
    if (!id || state.current() != view) return;
    const { x, y, width, height } = element.getBoundingClientRect();
    api.send('tab-active', id);
    api.send('extension-press', id, e.id, { x, y, width, height });
  };

  /*
    Buttons in the toolbar. There are none until you add an extension, or look
    at one in a store.
  */
  const button = e => {
    const element = html`<button class="tool extension" title="${e.button.title}" aria-label="${e.button.title}" onclick=${() => press(e, element)}>${e.button.icon ? html`<img src="${e.button.icon}" alt="">` : icon('puzzle')}${e.button.badge ? html`<i>${e.button.badge}</i>` : ''}</button>`;
    element.addEventListener('contextmenu', ev => {
      ev.preventDefault();
      emitter.emit('popup', {
        x: ev.clientX,
        y: ev.clientY,
        items: [
          e.options && { label: 'Options', run: () => options(e) },
          { label: 'Turn off', run: () => api.invoke('extension-toggle', e.id, false).catch(failed) },
          { label: 'Remove', run: () => remove(e) },
          '-',
          { label: 'All extensions', run: () => emitter.emit('extensions-toggle') }
        ]
      });
    });
    return element;
  };

  const draw = () => {
    const view = state.current();
    const offer = !store.incognito && view && !view.page ? find(view.url) : null;
    const buttons = store.incognito ? [] : list.filter(e => e.button).map(button);
    if (offer)
      buttons.unshift(
        html`<button class="btn primary add" onclick=${() => install(view.url)}>${busy ? 'Adding' : 'Add to Cargo'}</button>`
      );
    bar.replaceChildren(...buttons);
    if (redraw) redraw();
  };

  let turn = 0;
  const refresh = async () => {
    const mine = ++turn;
    const next = await api.invoke('extensions', tab()).catch(() => list);
    if (mine == turn) {
      list = next;
      draw();
    }
  };

  api.receive('extensions', refresh);
  api.receive('tab', ({ do: what, contents }) => {
    const view = state.views.find(v => {
      try {
        return v.webview.getWebContentsId() == contents;
      } catch (err) {
        return false;
      }
    });
    if (view) emitter.emit(what == 'close' ? 'webview-remove' : 'webview-change', view.id);
  });

  let shown = null;
  emitter.on('render', () => {
    const view = state.current();
    const id = tab();
    const now = `${id} ${view && find(view.url) ? view.url : ''}`;
    if (now == shown) return;
    shown = now;
    if (id) api.send('tab-active', id);
    if (list.length) refresh();
    else draw();
  });

  /*
    All extensions
  */
  let close = null;
  let redraw = null;
  emitter.on('extensions-toggle', () => {
    if (close) return close();
    const rows = html`<div></div>`;
    const input = html`<input type="text" class="field" placeholder="Paste the address of an extension" aria-label="Address of an extension">`;
    const add = () => {
      if (input.value.trim()) {
        install(input.value.trim());
        input.value = '';
      }
    };
    input.addEventListener('keydown', ev => {
      if (ev.key == 'Enter') add();
    });
    const visit = url => {
      close({ focus: false });
      emitter.emit('tabs-open', { url });
    };

    redraw = () => {
      rows.replaceChildren(
        ...list.map(e => {
          const on = html`<input type="checkbox" class="switch" aria-label="${e.name}">`;
          on.checked = e.on;
          on.addEventListener('change', () =>
            api.invoke('extension-toggle', e.id, on.checked).catch(err => {
              failed(err);
              refresh();
            })
          );
          return html`<div class="setting"><div><span>${e.name}</span><small title="${e.powers.join('\n')}">${e.version}, from ${e.store}</small></div>
          ${e.path && e.on && e.background ? html`<button class="tool" title="Inspect the background page" onclick=${() => api.invoke('extension-inspect', e.id).catch(failed)}>${icon('code')}</button>` : ''}
          ${e.path ? html`<button class="tool" title="Reload from its folder" onclick=${() => api.invoke('extension-reload', e.id).then(name => emitter.emit('toast', { text: `${name} reloaded` }), failed)}>${icon('reload')}</button>` : ''}
          ${e.on && e.options ? html`<button class="tool" title="Options" onclick=${() => options(e)}>${icon('gear')}</button>` : ''}
          <button class="tool" title="Remove" onclick=${() => remove(e)}>${icon('trash')}</button>${on}</div>`;
        })
      );
      if (!list.length)
        rows.appendChild(
          html`<p class="hint">Open an extension in either store and choose Add to Cargo in the toolbar.</p>`
        );
    };
    const body = html`<div class="scroll">${rows}
      <h2>Add</h2>
      <div class="setting">${input}<button class="btn" onclick=${add}>Add</button></div>
      <div class="setting"><div class="choices">${Object.values(stores).map(s => html`<button class="btn" onclick=${() => visit(s.url)}>${s.name}</button>`)}</div></div>
      <p class="hint">Extensions run in all profiles, never in incognito windows. Some rely on parts of Chrome or Firefox that Cargo does not have.</p>
    </div>`;
    redraw();
    close = alert.panel('Extensions', body, {
      emitter,
      className: 'wide',
      onClose: () => {
        close = null;
        redraw = null;
      }
    });
    refresh();
  });
  emitter.on('ready', refresh);
};
