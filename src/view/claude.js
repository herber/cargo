// The hands of Claude and other agents in the interface: finds, opens and closes
// tabs for main/claude/ and always shows who is using one.
const html = require('xou');

const api = window.electronAPI;

module.exports = (emitter, state) => {
  let next = 1;
  const number = view => view.number || (view.number = next++);
  const wanted = tab => {
    const view = tab ? state.views.find(v => v.number == tab) : state.current();
    if (!view) throw new Error(`There is no tab ${tab}.`);
    return view;
  };

  const contents = async view => {
    if ((!view.webview || view.blank) && view.page)
      throw new Error('This tab has no website open. Use open first.');
    state.wake(view);
    for (let i = 0; i < 400; i++) {
      try {
        const id = view.webview.getWebContentsId();
        if (id) return { contents: id, tab: number(view) };
      } catch (err) {
        /* not attached yet */
      }
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error('The tab did not open.');
  };
  const about = view => ({
    tab: number(view),
    title: view.title,
    url: view.page == 'home' || view.page == 'about' ? '' : view.url,
    active: view.id == state.active,
    asleep: !view.webview && !view.page
  });

  const does = {
    list: () => state.shown().map(about),
    current: () => about(wanted()),
    find: ({ tab }) => contents(wanted(tab)),
    use({ tab }) {
      const view = wanted(tab);
      if (view.id != state.active) emitter.emit('webview-change', view.id);
      return view.page && (!view.webview || view.blank) ? { tab: number(view) } : contents(view);
    },
    open({ url, tab, fresh }) {
      const now = tab ? wanted(tab) : state.current();
      if (fresh || !now) emitter.emit('tabs-create', url);
      else {
        if (now.id != state.active) emitter.emit('webview-change', now.id);
        state.load(now, url);
      }
      return contents(state.current());
    },
    close: ({ tab }) => {
      emitter.emit('webview-remove', wanted(tab).id);
      return true;
    }
  };

  const badge = html`<button class="btn claude-here" hidden="hidden" title="Stop AI apps from using Cargo" onclick=${() => state.set('claude', false)}><span></span><b>Stop</b></button>`;
  state.frame.querySelector('.signs').appendChild(badge);
  let timer;
  const here = who => {
    badge.querySelector('span').textContent = `${who || 'Claude'} is here`;
    badge.hidden = false;
    state.frame.classList.add('claude-driving');
    clearTimeout(timer);
    timer = setTimeout(away, 8000);
  };
  const away = () => {
    clearTimeout(timer);
    badge.hidden = true;
    state.frame.classList.remove('claude-driving');
  };

  api.receive('claude', async (id, what, args) => {
    try {
      // The menu bar asks for the list of tabs too, that is nobody.
      if (!args.quiet) here(args.who);
      api.send('claude-reply', id, await does[what](args));
    } catch (err) {
      api.send('claude-reply', id, null, err.message);
    }
  });

  api.receive('claude-switch', () => state.set('claude', !state.settings.claude));
  api.receive('tab-show', tab => {
    const view = state.views.find(v => v.number == tab);
    if (view) emitter.emit('webview-change', view.id);
  });

  const apply = () => {
    api.send('claude-allow', state.settings.claude);
    if (!state.settings.claude) away();
  };
  const menuBar = () => api.send('menu-bar', state.settings.menuBar);
  emitter.on('settings-changed', key => {
    if (key == 'claude') apply();
    if (key == 'menuBar') menuBar();
  });
  emitter.on('ready', () => {
    if (state.settings.claude) apply();
    setTimeout(menuBar, 300);
  });
};
