/* global chrome */
// Runs inside Firefox extensions, right after Mozilla's polyfill, and fills in
// the calls that only Firefox has.
(() => {
  const b = globalThis.browser;
  if (!b || !globalThis.chrome) return;
  const set = (name, value) => {
    try {
      if (!b[name]) b[name] = value;
    } catch (err) {
      /* read only */
    }
  };
  set('menus', b.contextMenus);
  try {
    if (!b.runtime.getBrowserInfo)
      b.runtime.getBrowserInfo = async () => ({
        name: 'Cargo',
        vendor: 'Cargo',
        version: '140.0',
        buildID: ''
      });
  } catch (err) {
    /* read only */
  }

  // Firefox can add content scripts while running. Chromium cannot in this
  // manifest version, so they are put into each page as it starts loading.
  if (!chrome.tabs || !chrome.tabs.executeScript || b.contentScripts) return;
  const added = new Set();
  const one = (pattern, url) => {
    if (pattern == '<all_urls>') return /^https?:/.test(url);
    const [, scheme, host, path] = /^(\*|[a-z-]+):\/\/([^/]*)(\/.*)$/.exec(pattern) || [];
    if (!scheme) return false;
    const u = new URL(url);
    const glob = text =>
      new RegExp(
        `^${text
          .split('*')
          .map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
          .join('.*')}$`
      );
    return (
      (scheme == '*' ? /^https?:$/.test(u.protocol) : u.protocol == `${scheme}:`) &&
      (host == '*' ||
        u.hostname == host ||
        (host.startsWith('*.') && `.${u.hostname}`.endsWith(host.slice(1)))) &&
      glob(path).test(u.pathname + u.search)
    );
  };
  const fits = (patterns, url) => (patterns || []).some(p => one(p, url));
  const done = () => void chrome.runtime.lastError;
  chrome.tabs.onUpdated.addListener((id, change, tab) => {
    if (change.status != 'loading' || !tab.url) return;
    for (const s of added) {
      if (!fits(s.matches, tab.url) || fits(s.excludeMatches, tab.url)) continue;
      const rest = {
        allFrames: Boolean(s.allFrames),
        matchAboutBlank: Boolean(s.matchAboutBlank),
        runAt: s.runAt || 'document_idle'
      };
      for (const js of s.js || []) chrome.tabs.executeScript(id, { ...js, ...rest }, done);
      for (const css of s.css || []) chrome.tabs.insertCSS(id, { ...css, ...rest }, done);
    }
  });
  set('contentScripts', {
    register: async script => {
      added.add(script);
      return { unregister: async () => added.delete(script) };
    }
  });
})();
