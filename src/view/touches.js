// Small things that make a browser feel cared for. Each one stands alone.
const html = require('xou');
const icon = require('./icons');
const { host } = require('../utils/address');

const api = window.electronAPI;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

module.exports = (emitter, state) => {
  /*
    Where a link leads, before you click it
  */
  const status = html`<div class="link-status" aria-hidden="true"></div>`;
  let hiding = null;
  emitter.on('link-hover', ({ view, url }) => {
    clearTimeout(hiding);
    if (!url) {
      hiding = setTimeout(() => status.classList.remove('shown'), 120);
      return;
    }
    if (status.parentNode != view.element) view.element.appendChild(status);
    status.textContent = url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 300);
    status.classList.add('shown');
  });

  /*
    A look at a tab while you point at it. Pictures are taken when the pointer
    reaches the tabs, so an idle browser never takes any.
  */
  const card = html`<div class="tab-card" aria-hidden="true"><img alt=""><b></b><span></span></div>`;
  const pictures = new WeakMap(); // view -> { url, src }
  let waiting = null;
  let shownAt = 0;
  emitter.on('tabs-near', async () => {
    const view = state.current();
    if (!state.settings.tabCards || !view || view.page || !view.webview || view.loading) return;
    const { url } = view;
    try {
      const src = await api.invoke('tab-picture', view.webview.getWebContentsId());
      if (src) pictures.set(view, { url, src });
    } catch (err) {
      /* the tab went away */
    }
  });
  const hide = () => {
    clearTimeout(waiting);
    if (card.isConnected) shownAt = Date.now();
    card.remove();
  };
  emitter.on('tab-hover', ({ view, node } = {}) => {
    hide();
    if (!view || !state.settings.tabCards) return;
    const show = () => {
      if (!node.isConnected) return;
      const [img, title, site] = card.children;
      const picture = pictures.get(view);
      img.hidden = !picture || picture.url != view.url || view.id == state.active;
      if (!img.hidden) img.src = picture.src;
      title.textContent = view.name || view.title || 'New Tab';
      site.textContent = view.page ? 'Cargo' : host(view.url);
      document.body.appendChild(card);
      const box = node.getBoundingClientRect();
      const side = state.settings.sidebar;
      card.style.left = `${side ? box.right + 8 : Math.max(8, Math.min(box.left, innerWidth - card.offsetWidth - 8))}px`;
      card.style.top = `${side ? Math.min(box.top, innerHeight - card.offsetHeight - 8) : box.bottom + 6}px`;
    };
    // Once one is open, the next ones follow without a wait.
    waiting = setTimeout(show, Date.now() - shownAt < 300 ? 0 : 450);
  });
  window.addEventListener('mousedown', hide, true);
  window.addEventListener('blur', hide);

  /*
    A playing video stays on screen when you switch to another tab
  */
  const POP = `(async () => {
    const video = [...document.querySelectorAll('video')].find(v => !v.paused && !v.ended && !v.muted && v.clientWidth > 200 && !v.disablePictureInPicture);
    if (!video || document.pictureInPictureElement) return false;
    await video.requestPictureInPicture();
    return true;
  })()`;
  let was = null;
  emitter.on('view-changed', async view => {
    const before = was;
    was = view;
    if (view.popped) {
      view.popped = false;
      if (view.webview)
        view.webview
          .executeJavaScript(
            'document.pictureInPictureElement && document.exitPictureInPicture().then(() => 1)'
          )
          .catch(() => {});
    }
    if (
      !state.settings.autoPip ||
      !before ||
      before == view ||
      !before.webview ||
      !before.audible ||
      state.visible().includes(before)
    )
      return;
    const popped = await before.webview.executeJavaScript(POP, true).catch(() => false);
    // You may have been back before the video was out.
    if (popped && was == before)
      before.webview
        .executeJavaScript(
          'document.pictureInPictureElement && document.exitPictureInPicture().then(() => 1)'
        )
        .catch(() => {});
    else before.popped = popped;
  });

  /*
    Two fingers sideways go back and forward. The page says how far they moved,
    see guest.js.
  */
  const arrow = html`<div class="swipe" aria-hidden="true"></div>`;
  emitter.on('swipe', ({ view, at, done }) => {
    if (!state.settings.swipe || view.id != state.active) return;
    const back = at < 0;
    let can = false;
    try {
      can = back ? view.webview.canGoBack() : view.webview.canGoForward();
    } catch (err) {
      /* not loaded */
    }
    if (!at || !can) return arrow.remove();
    const far = Math.min(1, Math.abs(at));
    if (arrow.parentNode != view.element) view.element.appendChild(arrow);
    if (arrow.dataset.to != String(back)) {
      arrow.dataset.to = String(back);
      arrow.replaceChildren(icon(back ? 'back' : 'forward'));
    }
    arrow.className = `swipe ${back ? 'left' : 'right'} ${far == 1 ? 'ready' : ''}`;
    arrow.style.setProperty('--far', far);
    if (done) {
      arrow.remove();
      emitter.emit(back ? 'webview-back' : 'webview-forward');
    }
  });

  /*
    The copy button turns into a check mark
  */
  emitter.on('url-copied', () => {
    const button = state.frame.querySelector('.copy-button');
    button.replaceChildren(icon('check'));
    button.classList.add('done');
    clearTimeout(button.timer);
    button.timer = setTimeout(() => {
      button.replaceChildren(icon('copy'));
      button.classList.remove('done');
    }, 1400);
  });

  // Click the train and it leaves, then comes back around.
  document.addEventListener('click', ev => {
    const train = ev.target.closest && ev.target.closest('.home-page .track svg');
    if (!train || calm() || train.getAnimations().length) return;
    const way = innerWidth;
    train.animate(
      [
        { transform: 'none', easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)' },
        { transform: `translateX(-${way}px)`, offset: 0.5 },
        { transform: `translateX(${way}px)`, offset: 0.5, easing: 'cubic-bezier(0.1, 0.5, 0.3, 1)' },
        { transform: 'none' }
      ],
      2400
    );
  });
};
