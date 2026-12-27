const html = require('xou');
const alert = require('./alert');
const icon = require('./icons');
const skills = require('./skills');
const rank = require('../utils/rank');
const { resolve, engines, sites, host } = require('../utils/address');
const { shortcuts, pretty } = require('../utils/shortcuts');
const { mac } = require('./pages');

const question =
  /^(how|what|why|when|who|where|which|can|could|should|is|are|do|does|explain|summari[sz]e|compare|write|tell)\b.*\s/i;

module.exports = (emitter, state) => {
  // Made each time, because the keys can change.
  const actions = () =>
    shortcuts
      .filter(s => s.menu && s.id != 'address-focus')
      .map(s => ({ title: s.label, url: '', id: s.id, key: pretty(s.keys[0], mac) }))
      .concat(
        { title: 'Save as PDF', url: '', id: 'page-pdf' },
        { title: 'Open PDF…', url: '', id: 'pdf-open' },
        { title: 'Export tabs as Markdown', url: '', id: 'tabs-export' },
        { title: 'Open Studio documentation', url: '', id: 'studio-open' },
        { title: 'Open notes', url: '', id: 'notes-open' }
      );

  const suggest = (text, bar) => {
    const query = text.trim();
    const items = [];
    const views = state.shown().filter(v => v.id != state.active && v.page != 'home');
    const tabItem = v => ({
      icon: () => state.favicon(v),
      title: v.name || v.title,
      note: 'Switch to tab',
      run: () => emitter.emit('webview-change', v.id)
    });

    if (!query)
      return bar.home
        ? []
        : [...views]
            .sort((a, b) => b.used - a.used)
            .slice(0, 6)
            .map(tabItem);

    if (query.startsWith('/')) {
      const [name] = query.slice(1).split(/\s/);
      return skills
        .all()
        .filter(s => s.name.startsWith(name))
        .slice(0, 7)
        .map(s => ({
          icon: () => icon('slash'),
          title: `/${s.name}`,
          note: s.about || 'Skill',
          run: () => emitter.emit('chat-ask-text', `/${s.name}${query.slice(name.length + 1)}`)
        }));
    }

    const target = resolve(query, state.settings);
    const ask = {
      icon: () => icon('chat'),
      title: query,
      note: 'Ask in chat',
      run: () => emitter.emit('chat-ask-text', query)
    };
    if (target.type == 'search')
      items.push({
        icon: () => icon('search'),
        title: query,
        note: `Search ${target.engine}`,
        run: tab => emitter.emit('navigate', { slug: query, tab })
      });
    else
      items.push({
        icon: () => icon('globe'),
        title: query,
        note: target.type == 'cargo' ? 'Cargo' : 'Open',
        run: tab => emitter.emit('navigate', { slug: query, tab })
      });
    if (question.test(query)) items.push(ask);

    items.push(
      ...rank
        .search(
          query,
          views.map(v => ({ title: v.name || v.title, url: v.url, view: v })),
          3
        )
        .map(r => tabItem(r.view))
    );
    const link = kind => b => ({
      icon: () => (kind == 'star' ? icon('star') : icon('clock')),
      title: b.title,
      note: host(b.url),
      run: tab => emitter.emit('navigate', { slug: b.url, tab })
    });
    const marks = rank.search(query, state.bookmarks(), 3);
    items.push(...marks.map(link('star')));
    items.push(
      ...rank
        .search(query, state.history(), 5)
        .filter(h => !marks.some(m => m.url == h.url))
        .map(link('clock'))
    );
    items.push(
      ...rank.search(query, actions(), 2).map(a => ({
        icon: () => icon('key'),
        title: a.title,
        note: a.key || 'Command',
        run: () => emitter.emit(a.id)
      }))
    );
    if (!items.includes(ask)) items.push(ask);
    return items.slice(0, 10);
  };

  // The one place to type: on a new tab, and over the page with mod+l.
  const create = ({ home = false, value = '', done = () => {} } = {}) => {
    const bar = { home };
    let items = [];
    let at = 0;
    const input = html`<input type="text" class="command-input" spellcheck="false" autocomplete="off" aria-label="Search, enter an address or ask" placeholder="Search, enter an address or ask">`;
    const list = html`<div class="suggestions" role="listbox"></div>`;
    const element = html`<div class="command">
      <div class="command-top">${icon('search')}${input}</div>${list}
    </div>`;

    const mark = () =>
      [...list.children].forEach((n, i) => {
        n.classList.toggle('on', i == at);
        n.setAttribute('aria-selected', i == at);
      });
    const draw = () => {
      items = suggest(input.value, bar);
      at = 0;
      list.replaceChildren(
        ...items.map((item, i) => {
          const node = html`<button role="option" tabindex="-1" onclick=${ev => choose(i, ev.metaKey || ev.ctrlKey)}>${item.icon()}<span class="title">${item.title}</span><span class="note">${item.note}</span></button>`;
          // Chromium also reports a move when the list appears under a resting pointer.
          node.addEventListener('mousemove', ev => {
            if (at != i && (ev.movementX || ev.movementY)) {
              at = i;
              mark();
            }
          });
          return node;
        })
      );
      element.classList.toggle('open', items.length > 0);
      mark();
    };
    const finish = () => {
      input.value = '';
      draw();
      done();
    };
    const choose = (i, tab) => {
      const item = items[i];
      if (!item) return;
      finish();
      item.run(tab);
    };
    const ask = () => {
      const text = input.value.trim();
      finish();
      text ? emitter.emit('chat-ask-text', text) : emitter.emit('chat-open');
    };

    input.addEventListener('input', draw);
    input.addEventListener('keydown', ev => {
      if (ev.key == 'ArrowDown' || ev.key == 'ArrowUp') {
        ev.preventDefault();
        if (items.length) at = (at + (ev.key == 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        mark();
      } else if (ev.key == 'Enter' && !ev.isComposing) {
        ev.preventDefault();
        const text = input.value.trim();
        if (ev.ctrlKey && ev.metaKey) ask();
        else if (ev.ctrlKey && text) {
          finish();
          emitter.emit('navigate', { slug: text, expand: true });
        } else if (ev.shiftKey && ev.metaKey && text) {
          finish();
          emitter.emit('tabs-open', { search: text });
        } else choose(at, ev.altKey || ev.metaKey);
      } else if (ev.key == 'Escape' && home && input.value) {
        ev.preventDefault();
        input.value = '';
        draw();
      }
    });
    input.value = value;
    if (!home) draw();
    return { element, input };
  };

  emitter.on('address-focus', () => {
    const view = state.current();
    if (view && view.page == 'home') return emitter.emit('home-focus', view);
    let close;
    const { element, input } = create({
      value: view && !view.page ? view.url : '',
      done: () => close({ focus: false })
    });
    // Right where the address is, and over the page when the toolbar is away.
    const place = () => {
      const stage = state.stage.getBoundingClientRect();
      const bar = state.stage.querySelector('.address').getBoundingClientRect();
      const width = Math.min(640, stage.width - 32);
      Object.assign(element.style, {
        width: `${width}px`,
        left: `${stage.left + (stage.width - width) / 2}px`,
        top: `${Math.max(8, stage.top + 8, bar.top + bar.height / 2 - 24)}px`
      });
    };
    place();
    window.addEventListener('resize', place);
    close = alert.layer(html`<div class="command-layer">${element}</div>`, {
      emitter,
      onClose: () => window.removeEventListener('resize', place)
    });
    document.querySelector('.command-layer').addEventListener('mousedown', ev => {
      if (ev.target.className == 'command-layer') close();
    });
    input.focus();
    input.select();
  });

  // Fills in the home page: the command bar, favorites and skills.
  const furnish = view => {
    const slot = view.element.querySelector('.home-command');
    if (!slot) return;
    if (!slot.firstChild) slot.appendChild(create({ home: true }).element);
    const more = view.element.querySelector('.home-more');
    const marks = state.bookmarks().slice(0, 8);
    more.replaceChildren(
      ...(marks.length
        ? [
            html`<div class="tiles">${marks.map(b => html`<button title="${b.title}" onclick=${ev => state.openLink(b.url, ev)}>${state.favicon(b)}<span>${b.title}</span></button>`)}</div>`
          ]
        : []),
      html`<div class="chips">${skills
        .all()
        .slice(0, 4)
        .map(
          s =>
            html`<button title="${s.about || s.prompt}" onclick=${() => emitter.emit('chat-draft', `/${s.name} `)}>/${s.name}</button>`
        )}</div>`
    );
  };
  emitter.on('view-changed', view => {
    if (view.page == 'home') furnish(view);
  });
  emitter.on('home-focus', view => {
    furnish(view);
    const input = view.element.querySelector('.command-input');
    if (input) input.focus();
  });
};

module.exports.sites = sites;
module.exports.engines = engines;
