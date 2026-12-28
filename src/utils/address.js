// Turns what somebody typed into somewhere to go.
const engines = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=' },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=' }
};

// `@yt trains` searches one site directly.
const sites = {
  yt: { name: 'YouTube', url: 'https://www.youtube.com/results?search_query=' },
  gh: { name: 'GitHub', url: 'https://github.com/search?q=' },
  w: { name: 'Wikipedia', url: 'https://en.wikipedia.org/w/index.php?search=' },
  maps: { name: 'Google Maps', url: 'https://www.google.com/maps/search/' },
  r: { name: 'Reddit', url: 'https://www.reddit.com/search/?q=' },
  npm: { name: 'npm', url: 'https://www.npmjs.com/search?q=' }
};

const cargo = /^(?:https?:\/\/)?(home|about|settings|chat|studio|notes)\.cargo(?:\/(\w*))?\/?$/i;

const label = /^[\p{L}\p{N}_](?:[\p{L}\p{N}_-]*[\p{L}\p{N}_])?$/u;
const ipv4 = /^(\d{1,3})(\.\d{1,3}){3}$/;

const isLocal = host =>
  host == 'localhost' || host.endsWith('.localhost') || ipv4.test(host) || host.startsWith('[');

const isHost = host => {
  if (host.startsWith('[')) return true;
  if (ipv4.test(host)) return host.split('.').every(n => n <= 255);
  if (isLocal(host)) return true;
  const parts = host.replace(/\.$/, '').split('.');
  const last = parts[parts.length - 1];
  return (
    parts.length > 1 &&
    parts.every(p => p.length < 64 && label.test(p)) &&
    /^(xn--[a-z0-9-]+|\p{L}{2,})$/iu.test(last)
  );
};

const search = (text, engine) => ({
  type: 'search',
  url: (engines[engine] || engines.google).url + encodeURIComponent(text),
  engine: (engines[engine] || engines.google).name
});

const resolve = (input, { engine = 'google', expand = false } = {}) => {
  const text = String(input || '').trim();
  if (!text) return null;

  const site = /^@(\w+)\s+(.+)$/s.exec(text);
  if (site && sites[site[1].toLowerCase()]) {
    const { url, name } = sites[site[1].toLowerCase()];
    return { type: 'search', url: url + encodeURIComponent(site[2]), engine: name };
  }

  if (expand && /^[\w-]+$/.test(text)) return { type: 'url', url: `https://www.${text}.com/` };

  const own = cargo.exec(text);
  if (own)
    return {
      type: 'cargo',
      page: own[1].toLowerCase(),
      ...(own[2] ? { section: own[2].toLowerCase() } : {})
    };

  if (/^https?:\/\//i.test(text)) {
    try {
      return { type: 'url', url: new URL(text).href };
    } catch (err) {
      return search(text, engine);
    }
  }

  // ✅ SECURITY: javascript:, data:, file: and friends are never opened.
  // They are searched for instead, like any other text.
  if (/\s/.test(text)) return search(text, engine);

  const [, host] = /^(\[[\da-f:.]+\]|[^/?#:@]+)(?::\d{1,5})?(?:[/?#].*)?$/i.exec(text) || [];
  if (!host || !isHost(host)) return search(text, engine);

  // Websites get https. If one does not support it, webview.js retries http.
  const local = isLocal(host);
  try {
    return { type: 'url', url: new URL(`${local ? 'http' : 'https'}://${text}`).href, guessed: !local };
  } catch (err) {
    return search(text, engine);
  }
};

const host = url => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch (err) {
    return '';
  }
};

module.exports = { resolve, engines, sites, host };
