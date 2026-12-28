// Where you write: the target, attachments and suggestions.
const html = require('xou');
const icon = require('../icons');
const skills = require('../skills');
const { host } = require('../../utils/address');
const { api } = require('./panel');

module.exports = (emitter, state, ui) => {
  /*
    Composer
  */
  const aim = to => {
    ui.target = to;
    ui.draw();
    drawComposer();
    ui.input.focus();
  };
  const reply = node => aim({ anchor: node.id, parent: node.id });
  const reask = node => {
    aim({ anchor: node.id, parent: node.parent, edit: true });
    ui.input.value = (node.skill ? `/${node.skill} ` : '') + node.text;
    grow();
  };

  const icons = {
    quote: 'reply',
    about: 'user',
    todos: 'todo',
    notes: 'note',
    github: 'code',
    linkedin: 'user'
  };
  const chip = (a, remove) =>
    html`<span class="chip ${a.auto ? 'auto' : ''}" title="${a.url || a.text || a.title}">${a.view ? state.favicon(a.view) : icon(icons[a.kind] || 'clip')}<span>${a.title}</span><button title="Remove" onclick=${remove}>${icon('close')}</button></span>`;

  const grow = () => {
    ui.input.style.height = 'auto';
    ui.input.style.height = `${Math.min(180, ui.input.scrollHeight)}px`;
  };

  const drawComposer = () => {
    if (!ui.isOpen()) return;
    const auto = ui.page();
    ui.chips.replaceChildren(
      ...ui.context(ui.above()).map(a =>
        chip({ ...a, auto: true }, () => {
          ui.without.add(a.kind);
          drawComposer();
        })
      ),
      ...(auto
        ? [
            chip(auto, () => {
              ui.dismissed = auto.url;
              drawComposer();
            })
          ]
        : []),
      ...ui.attached.map(a =>
        chip(a, () => {
          ui.attached = ui.attached.filter(x => x != a);
          drawComposer();
        })
      )
    );
    ui.where.replaceChildren();
    if (ui.target) {
      const about = ui.target.anchor
        ? ui.chat.nodes[ui.target.anchor].text
        : ui.preview(ui.chat.threads[ui.target.thread]);
      ui.where.appendChild(
        html`<div>${icon('reply')}<span>${ui.target.edit ? 'Asking differently: ' : 'In thread: '}${about.slice(0, 80)}</span><button title="Back to the main conversation" onclick=${() => aim(null)}>${icon('close')}</button></div>`
      );
    }
    const busy = ui.mine().length && !ui.input.value.trim();
    ui.sendButton.replaceChildren(icon(busy ? 'stop' : 'send'));
    ui.sendButton.title = busy ? 'Stop' : 'Send';
    ui.sendButton.classList.toggle('stop', Boolean(busy));
    ui.sendButton.disabled = !busy && !ui.input.value.trim() && !ui.attached.length;
    grow();
  };

  const insert = text => {
    ui.input.setRangeText(text, ui.input.selectionStart, ui.input.selectionEnd, 'end');
    ui.input.dispatchEvent(new Event('input'));
  };

  let options = [];
  let at = 0;
  const attachView = view => {
    if (!ui.attached.some(a => a.view == view))
      ui.attached.push({ kind: 'tab', title: view.title, url: view.url, view });
  };

  const pick = () => {
    const before = ui.input.value.slice(0, ui.input.selectionStart);
    const mention = /(?:^|\s)@([^\s@]*)$/.exec(before);
    const slash = /^\/([\w-]*)$/.exec(before);
    options = [];
    if (mention) {
      const q = mention[1].toLowerCase();
      const clear = () => {
        const start = ui.input.selectionStart - mention[1].length - 1;
        ui.input.setRangeText('', start, ui.input.selectionStart, 'end');
      };
      const has = text => text.toLowerCase().includes(q);
      options = [
        ...state.groups
          .filter(g => has(g.name) && state.views.some(v => v.group == g.id && v.profile == state.profile))
          .map(g => ({
            node: html`<i class="swatch ${g.color}"></i>`,
            title: g.name,
            note: 'Group',
            run: () => {
              clear();
              state.views.filter(v => v.group == g.id && !v.page).forEach(attachView);
            }
          })),
        ...state
          .shown()
          .filter(v => !v.page && (has(v.title) || has(v.url)))
          .map(v => ({
            node: state.favicon(v),
            title: v.title,
            note: host(v.url),
            run: () => {
              clear();
              attachView(v);
            }
          }))
      ].slice(0, 7);
    } else if (slash) {
      options = skills
        .all()
        .filter(s => s.name.startsWith(slash[1].toLowerCase()))
        .slice(0, 7)
        .map(s => ({
          node: icon('slash'),
          title: `/${s.name}`,
          note: s.about || '',
          run: () => {
            ui.input.value = `/${s.name} `;
          }
        }));
    }
    at = 0;
    drawPicker();
  };
  const drawPicker = () => {
    ui.picker.hidden = !options.length;
    ui.picker.replaceChildren(
      ...options.map(
        (o, i) =>
          html`<button class="${i == at ? 'on' : ''}" onclick=${() => choose(i)}>${o.node}<span class="title">${o.title}</span><span class="note">${o.note}</span></button>`
      )
    );
  };
  const choose = i => {
    options[i].run();
    options = [];
    drawPicker();
    drawComposer();
    ui.input.focus();
  };

  ui.input.addEventListener('input', () => {
    pick();
    drawComposer();
  });
  ui.input.addEventListener('blur', () =>
    setTimeout(() => {
      if (document.activeElement != ui.input) {
        options = [];
        drawPicker();
      }
    }, 150)
  );
  ui.input.addEventListener('keydown', ev => {
    if (options.length) {
      if (ev.key == 'ArrowDown' || ev.key == 'ArrowUp') {
        ev.preventDefault();
        at = (at + (ev.key == 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        return drawPicker();
      }
      if (ev.key == 'Enter' || ev.key == 'Tab') {
        ev.preventDefault();
        return choose(at);
      }
      if (ev.key == 'Escape') {
        ev.preventDefault();
        options = [];
        return drawPicker();
      }
    }
    if (ev.key == 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      if (ui.input.value.trim() || ui.attached.length) ui.submit();
    }
    if (ev.key == 'Escape' && ui.target) {
      ev.preventDefault();
      aim(null);
    }
  });

  const addFiles = files => {
    for (const file of files) {
      if (file.error) emitter.emit('toast', { text: file.error });
      else ui.attached.push({ kind: 'file', title: file.name, file });
    }
    drawComposer();
    ui.input.focus();
  };
  const pickFiles = async () => addFiles(await api.invoke('pick-files'));

  Object.assign(ui, { icons, aim, reply, reask, drawComposer, insert, attachView, pickFiles });
};
