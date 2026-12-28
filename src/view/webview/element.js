// The <webview> behind a tab, and everything it reports.
const store = require('../utils/store');
const { host } = require('../../utils/address');
const { web } = require('./common');

// Failures that can mean "this site only speaks http". Certificate problems
// are deliberately not on this list.
const NO_HTTPS = [-100, -101, -102, -107, -118];

module.exports = (emitter, state, tabs) => {
  const partition = `incognito-${Math.random().toString(36).slice(2)}`;

  /*
    The <webview> behind a tab. It only exists once a website is needed, so new
    tabs and restored tabs cost next to nothing.
  */
  const load = (view, url, { guessed = false } = {}) => {
    view.guessed = guessed ? url : null;
    view.outside = null;
    view.url = url;
    view.title = host(url) || url;
    view.favicon = null;
    view.used = Date.now();
    tabs.setPage(view, null);
    if (view.blank) drop(view);
    if (view.webview) view.webview.src = url;
    else attach(view);
  };

  const wake = view => {
    if (!view.webview && !view.page) attach(view);
  };
  state.wake = wake;

  // Extensions only work on a tab with something behind it. A new tab gets an
  // empty page there once you press one, and stays a new tab.
  state.behind = async view => {
    if (!view.webview) {
      if (!view.page) wake(view);
      else {
        attach(view, 'about:blank');
        view.blank = true;
      }
    }
    const { webview } = view;
    for (let i = 0; i < 100 && view.webview == webview; i++) {
      try {
        return webview.getWebContentsId();
      } catch (err) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    }
    return null;
  };

  const attach = (view, src = view.url) => {
    const webview = document.createElement('webview');
    webview.setAttribute('allowpopups', '');
    // Enables Chromium's sandboxed built-in PDF viewer for PDF responses.
    webview.setAttribute('plugins', '');
    if (store.incognito) webview.setAttribute('partition', partition);
    else if (view.profile != 'default') webview.setAttribute('partition', `persist:${view.profile}`);
    webview.setAttribute('src', src);
    view.webview = webview;
    view.typed = false;

    const on = (name, fn) =>
      webview.addEventListener(name, ev => {
        if (view.webview == webview) fn(ev);
      });

    on('did-attach', () => tabs.mute(view));
    on('did-start-loading', () => {
      view.loading = true;
      emitter.emit('progress-start', view);
      state.changed();
    });
    on('did-stop-loading', () => {
      view.loading = false;
      emitter.emit('progress-stop', view);
      state.changed();
    });
    on('page-title-updated', ev => {
      view.title = ev.title;
      emitter.emit('history-titled', view);
      state.changed();
    });
    on('page-favicon-updated', ev => {
      view.favicon = ev.favicons.find(f => web(f) || f.startsWith('data:image/')) || null;
      state.changed();
    });
    on('did-change-theme-color', ev => {
      view.color = ev.themeColor;
      state.changed();
    });
    const navigated = url => {
      if (!web(url)) return;
      const moved = view.url != url;
      if (host(view.url) != host(url)) view.favicon = null;
      view.url = url;
      if (view.id == state.active) emitter.emit('view-changed', view);
      emitter.emit('history-navigated', { view, moved });
      tabs.mute(view);
      state.changed();
    };
    on('did-navigate', ev => {
      view.typed = false;
      view.color = null;
      view.guessed = null;
      // An extension opened a website here. Nothing empty to go back to.
      if (view.blank && web(ev.url)) {
        view.blank = false;
        webview.clearHistory();
      }
      if (view.page && web(ev.url)) tabs.setPage(view, null);
      navigated(ev.url);
    });
    on('did-navigate-in-page', ev => {
      if (ev.isMainFrame) navigated(ev.url);
    });
    on('did-fail-load', ev => {
      // -3 means the page was stopped on purpose, by a new click or a download.
      if (!ev.isMainFrame || ev.errorCode == -3) return;
      if (view.guessed && !state.settings.httpsOnly && NO_HTTPS.includes(ev.errorCode))
        return load(view, view.guessed.replace(/^https:/, 'http:'));
      view.url = web(ev.validatedURL) ? ev.validatedURL : view.url;
      tabs.setPage(view, 'error', {
        code: ev.errorCode,
        reason: ev.errorDescription,
        plain: state.settings.httpsOnly && NO_HTTPS.includes(ev.errorCode) && view.url.startsWith('https:')
      });
    });
    on('render-process-gone', ev => {
      if (ev.reason && ev.reason == 'clean-exit') return;
      drop(view);
      tabs.setPage(view, 'crash');
    });
    const audio = () => {
      try {
        view.audible = webview.isCurrentlyAudible();
      } catch (err) {
        view.audible = false;
      }
      state.changed();
    };
    on('media-started-playing', () => setTimeout(audio, 300));
    on('media-paused', () => setTimeout(audio, 300));
    on('enter-html-full-screen', () => state.frame.classList.add('fullscreen'));
    on('leave-html-full-screen', () => state.frame.classList.remove('fullscreen'));
    on('focus', () => {
      emitter.emit('page-focused');
      if (state.active != view.id && tabs.visible().includes(view)) tabs.activate(view.id, { focus: false });
    });
    on('found-in-page', ev => emitter.emit('find-result', ev.result));
    on('update-target-url', ev => emitter.emit('link-hover', { view, url: ev.url }));
    on('ipc-message', ev => {
      if (ev.channel == 'swipe') return emitter.emit('swipe', { ...ev.args[0], view });
      if (ev.channel == 'peek' && web(ev.args[0])) return emitter.emit('peek', ev.args[0]);
      if (ev.channel == 'typed') view.typed = true;
      if (ev.channel == 'link-drag') {
        const link = ev.args[0] || {};
        if (!link.url || !web(link.url)) return emitter.emit('link-drag');
        return emitter.emit('link-drag', {
          view,
          url: link.url,
          title: typeof link.title == 'string' ? link.title.slice(0, 500) : ''
        });
      }
      if (
        ev.channel == 'shortcut' &&
        ['webview-back', 'webview-forward', 'tabs-prev', 'tabs-next'].includes(ev.args[0])
      )
        emitter.emit(ev.args[0]);
    });

    view.element.prepend(webview);
  };

  // Only after a clear yes, and only until Cargo quits.
  emitter.on('visit-plain', view => {
    const url = view.url.replace(/^https:/, 'http:');
    window.electronAPI.send('visit-plain', new URL(url).hostname);
    load(view, url);
  });

  const drop = view => {
    if (!view.webview) return;
    const old = view.webview;
    view.webview = null;
    view.loading = view.audible = view.blank = false;
    emitter.emit('progress-stop', view);
    emitter.emit('view-dropped', view);
    old.remove();
  };
  state.load = load;

  Object.assign(tabs, { load, wake, attach, drop });
};
