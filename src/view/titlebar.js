const html = require('xou');
const icon = require('./icons');
const { host } = require('../utils/address');
const { shortcuts, pretty } = require('../utils/shortcuts');
const { mac } = require('./pages');

// Is a page's own color light or dark? Decides the text color on top of it.
const isDark = color => {
  const m = /^#(..)(..)(..)/.exec(color);
  return m && 0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16) < 140;
};

module.exports = (emitter, state) => {
  const btn = (name, id, extra = '') => {
    const s = shortcuts.find(x => x.id == id);
    return html`<button class="tool ${extra}" title="${s.label} (${pretty(s.keys[0], mac)})" aria-label="${s.label}" onclick=${() => emitter.emit(id)}>${icon(name)}</button>`;
  };

  // Without tabs on screen, this is where you see what plays.
  const noisy = () => {
    const all = state.views.filter(v => v.audible && !(v.id != state.active && v.muted));
    return all.find(v => v.id != state.active) || all[0];
  };

  const element = html`<div id="titlebar">
    <div class="controls">
      ${btn('back', 'webview-back', 'back')}
      ${btn('forward', 'webview-forward', 'forward')}
      ${btn('reload', 'webview-reload', 'reload on-hover')}
    </div>
    <div class="address">
      <button class="urlbar" onclick=${() => emitter.emit('address-focus')}><span class="lock"></span><span class="domain"></span><span class="name"></span><span class="url"></span></button>
      ${btn('copy', 'url-copy', 'copy-button on-hover')}
      ${btn('star', 'bookmark-toggle', 'star on-hover')}
    </div>
    <div class="controls">
      ${btn('split', 'split-add', 'split-button on-hover')}
      <span id="extensions"></span>
      <button class="tool playing" hidden="hidden" onclick=${() => {
        const v = noisy();
        if (v) emitter.emit(v.id == state.active ? 'tabs-mute' : 'webview-change', v.id);
      }}></button>
      ${btn('chat', 'chat-toggle', 'chat-button')}
      <button id="menu-button" class="tool" title="Menu (${pretty('alt', mac)})" aria-label="Menu" onclick=${() => emitter.emit('menu-toggle')}>${icon('menu')}</button>
    </div>
  </div>`;
  state.stage.prepend(element);

  const q = s => element.querySelector(s);
  const parts = {
    bar: q('.urlbar'),
    lock: q('.lock'),
    domain: q('.domain'),
    name: q('.name'),
    url: q('.url'),
    back: q('.back'),
    forward: q('.forward'),
    reload: q('.reload'),
    star: q('.star'),
    playing: q('.playing')
  };
  const signs = html`<div class="signs"><span class="unsafe">Not secure</span><span class="private">Incognito</span></div>`;
  state.frame.appendChild(signs);
  let loading = null;

  emitter.on('render', () => {
    const view = state.current();
    if (!view) return;

    // The page's color flows into the toolbar and its tab.
    const color =
      !view.page && !(state.visible().length > 1) && /^#[0-9a-f]{6}/i.test(view.color || '')
        ? view.color.slice(0, 7)
        : null;
    state.frame.classList.toggle('tinted', Boolean(color));
    state.frame.classList.toggle('tinted-dark', Boolean(color) && Boolean(isDark(color)));
    if (color) state.frame.style.setProperty('--page', color);
    element.style.backgroundColor = color || '';
    state.frame.classList.toggle('at-home', view.page == 'home');

    // Title first; hovering shows the full address.
    const site = view.page && view.page != 'error' && view.page != 'crash';
    const insecure =
      !site && view.url.startsWith('http:') && !/^http:\/\/(localhost|127\.|\[::1\])/.test(view.url);
    parts.bar.classList.toggle('full', state.settings.fullUrl && !site);
    signs.classList.toggle('insecure', insecure);
    parts.lock.textContent = insecure ? 'Not secure' : '';
    parts.domain.textContent = site ? '' : host(view.url);
    parts.name.textContent = view.page == 'home' ? 'Search or enter address' : view.title;
    parts.url.textContent = site ? '' : view.url;
    parts.star.classList.toggle('on', state.isBookmarked(view.url));

    const sound = (state.settings.tabsAway || state.settings.focus) && noisy();
    parts.playing.hidden = !sound;
    if (sound) {
      parts.playing.replaceChildren(icon(sound.muted ? 'mute' : 'sound'));
      parts.playing.title =
        sound.id != state.active
          ? `Go to ${sound.name || sound.title}`
          : sound.muted
            ? 'Unmute tab'
            : 'Mute tab';
      parts.playing.setAttribute('aria-label', parts.playing.title);
    }

    let back = false,
      forward = false;
    try {
      back = view.webview.canGoBack();
      forward = view.webview.canGoForward();
    } catch (err) {
      /* no website yet */
    }
    parts.back.disabled = !view.webview || view.blank || (!back && view.page == 'home');
    parts.forward.disabled = !forward && !(view.webview && !view.blank && view.page == 'home');
    const now = Boolean(view.loading && !view.page);
    if (now !== loading) {
      loading = now;
      element.classList.toggle('loading', now);
      parts.reload.replaceChildren(icon(now ? 'close' : 'reload'));
    }
  });
};
