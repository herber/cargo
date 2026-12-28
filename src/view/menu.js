const html = require('xou');
const alert = require('./alert');
const { shortcuts, pretty } = require('../utils/shortcuts');
const { mac } = require('./pages');

module.exports = (emitter, state) => {
  // items: { label, run, key, checked, color, disabled } or '-' for a line
  const popup = ({ items, x, y, anchor, align = 'left' }) => {
    let close;
    const list = items.filter(
      (item, i, all) => item && !(item == '-' && (!i || all[i - 1] == '-' || i == all.length - 1))
    );
    const element = html`<div class="menu" role="menu">${list.map(item =>
      item == '-'
        ? html`<hr>`
        : html`<button role="menuitem" class="${item.checked ? 'checked' : ''}" onclick=${() => {
            close({ focus: !item.keep });
            item.run();
          }}>
      ${item.color ? html`<i class="swatch ${item.color}"></i>` : ''}<span>${item.label}</span>${item.key ? html`<kbd>${item.key}</kbd>` : ''}
    </button>`
    )}</div>`;
    element.querySelectorAll('button').forEach((b, i) => {
      b.disabled = Boolean(list.filter(l => l != '-')[i].disabled);
    });

    close = alert.layer(element, { emitter });
    const box = anchor && anchor.getBoundingClientRect();
    if (box) {
      x = align == 'right' ? box.right - element.offsetWidth : box.left;
      y = box.bottom + 6;
    }
    element.style.left = `${Math.max(8, Math.min(x, innerWidth - element.offsetWidth - 8))}px`;
    element.style.top = `${Math.max(8, Math.min(y, innerHeight - element.offsetHeight - 8))}px`;

    element.addEventListener('keydown', ev => {
      const buttons = [...element.querySelectorAll('button:not(:disabled)')];
      const at = buttons.indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1 }[ev.key];
      if (to === undefined) return;
      ev.preventDefault();
      buttons[(to + buttons.length) % buttons.length].focus();
    });
    const first = element.querySelector('button:not(:disabled)');
    if (first) first.focus();
    return element;
  };
  emitter.on('popup', popup);

  const entry = id => {
    const s = shortcuts.find(x => x.id == id);
    return {
      label: s.label,
      key: pretty(s.keys[0], mac),
      run: () => emitter.emit(id),
      keep: /chat|find|address|home|create/.test(id)
    };
  };

  let shown = null;
  emitter.on('menu-toggle', () => {
    if (shown && shown.isConnected) return alert.close();
    const button = document.querySelector('#menu-button');
    shown = popup({
      anchor: button && button.checkVisibility({ visibilityProperty: true }) ? button : null,
      align: 'right',
      x: innerWidth / 2 - 130,
      y: 60,
      items: [
        entry('webview-home'),
        entry('webview-back'),
        entry('webview-forward'),
        '-',
        entry('tabs-create'),
        entry('window-new'),
        entry('window-incognito'),
        '-',
        entry('chat-toggle'),
        entry('chat-tab'),
        entry('split-add'),
        '-',
        entry('tabs-keep'),
        entry('sidebar-toggle'),
        entry('focus-toggle'),
        '-',
        entry('find-open'),
        entry('url-copy'),
        entry('site-toggle'),
        entry('page-print'),
        { label: 'Save as PDF', run: () => emitter.emit('page-pdf') },
        { label: 'Open PDF…', run: () => emitter.emit('pdf-open') },
        ...(mac ? [{ label: 'Open in Safari', run: () => emitter.emit('safari') }] : []),
        '-',
        entry('bookmark-toggle'),
        entry('notes-open'),
        entry('history-toggle'),
        entry('downloads-toggle'),
        '-',
        { label: 'Export tabs as Markdown', run: () => emitter.emit('tabs-export') },
        entry('studio-open'),
        entry('extensions-toggle'),
        entry('settings-toggle'),
        entry('webview-about')
      ]
    });
  });

  emitter.on('window-new', () => window.electronAPI.send('window-new'));
  emitter.on('window-incognito', () => window.electronAPI.send('window-incognito'));
  emitter.on('toast', alert.toast);

  emitter.on('tabs-export', async () => {
    const lines = ['# Tabs', ''];
    const line = v => `- [${v.title.replace(/([[\]\\])/g, '\\$1')}](${v.url})`;
    for (const profile of state.profiles()) {
      const views = state.views.filter(v => v.profile == profile.id && !v.page);
      if (!views.length) continue;
      lines.push(`## ${profile.name}`, '', ...views.filter(v => !v.group).map(line), '');
      for (const group of state.groups) {
        const inside = views.filter(v => v.group == group.id);
        if (inside.length) lines.push(`### ${group.name}`, '', ...inside.map(line), '');
      }
    }
    if (await window.electronAPI.invoke('export', 'Tabs.md', lines.join('\n')))
      alert.toast({ text: 'Tabs exported' });
  });
};
