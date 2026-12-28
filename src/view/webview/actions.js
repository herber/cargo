// What you can do with the page you are looking at.
const { clean } = require('../../utils/trackers');
const { web } = require('./common');

module.exports = (emitter, state, tabs) => {
  const live = fn => () => {
    const view = state.current();
    if (!view || !view.webview) return;
    try {
      fn(view.webview, view);
    } catch (err) {
      console.warn(err.message);
    }
  };

  emitter.on('webview-back', () => {
    const view = state.current();
    if (!view || !view.webview || view.blank) return;
    // Cargo's own pages lie on top of the website, so going back uncovers it.
    if (view.page && view.page != 'error') {
      tabs.setPage(view, null);
      view.url = view.webview.getURL();
      view.title = view.webview.getTitle();
      emitter.emit('view-changed', view);
      return;
    }
    if (view.webview.canGoBack()) {
      if (view.page) tabs.setPage(view, null);
      view.webview.goBack();
    } else {
      tabs.setPage(view, 'home');
      emitter.emit('home-focus', view);
    }
  });
  emitter.on(
    'webview-forward',
    live((w, view) => {
      if (view.page && view.page != 'error') emitter.emit('webview-back');
      else if (w.canGoForward()) w.goForward();
    })
  );
  const reload = hard => () => {
    const view = state.current();
    if (!view || (view.page && view.page != 'error' && view.page != 'crash')) return;
    if (view.page || !view.webview) return tabs.load(view, view.url);
    if (view.loading && !hard) return view.webview.stop();
    hard ? view.webview.reloadIgnoringCache() : view.webview.reload();
  };
  emitter.on('webview-reload', reload(false));
  emitter.on('webview-reload-hard', reload(true));
  emitter.on('webview-home', () => {
    const v = state.current();
    if (v) {
      tabs.setPage(v, 'home');
      emitter.emit('home-focus', v);
    }
  });

  const zoom = by =>
    live(w => {
      const level = by ? Math.max(-5, Math.min(7, w.getZoomLevel() + by)) : 0;
      w.setZoomLevel(level);
      emitter.emit('toast', { text: `${Math.round(100 * 1.2 ** level)}%` });
    });
  emitter.on('zoom-in', zoom(0.5));
  emitter.on('zoom-out', zoom(-0.5));
  emitter.on('zoom-reset', zoom(0));

  emitter.on(
    'page-print',
    live(w => w.print().catch(() => {}))
  );
  emitter.on(
    'page-pdf',
    live(async (w, view) => {
      if (await window.electronAPI.invoke('page-pdf', w.getWebContentsId(), view.title))
        emitter.emit('toast', { text: 'Saved as PDF' });
    })
  );
  emitter.on(
    'page-pip',
    live(async w => {
      const done = await w
        .executeJavaScript(
          `(async () => {
      if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return true; }
      const video = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth - a.clientWidth)[0];
      if (!video) return false;
      await video.requestPictureInPicture();
      return true;
    })()`,
          true
        )
        .catch(() => false);
      if (!done) emitter.emit('toast', { text: 'There is no video to pop out here.' });
    })
  );

  const copyUrl = format => () => {
    const view = state.current();
    if (!view || !web(view.url)) return;
    window.electronAPI.send(
      'copy',
      format({ ...view, url: (state.settings.cleanLinks && clean(view.url)) || view.url })
    );
    emitter.emit('url-copied');
    emitter.emit('toast', { text: 'Address copied' });
  };
  emitter.on(
    'url-copy',
    copyUrl(v => v.url)
  );
  emitter.on(
    'url-copy-markdown',
    copyUrl(v => `[${v.title.replace(/([[\]\\])/g, '\\$1')}](${v.url})`)
  );
};
