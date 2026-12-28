// The two places extensions come from, and how to recognize their pages.
const stores = {
  chrome: { name: 'Chrome Web Store', url: 'https://chromewebstore.google.com/' },
  firefox: { name: 'Firefox Add-ons', url: 'https://addons.mozilla.org/firefox/' }
};

// An address, or a bare Chrome id, becomes { store, id }.
const find = text => {
  const value = String(text || '').trim();
  if (/^[a-p]{32}$/.test(value)) return { store: 'chrome', id: value };
  let url;
  try {
    url = new URL(value);
  } catch (err) {
    return null;
  }
  if (url.protocol != 'https:') return null;
  if (
    url.hostname == 'chromewebstore.google.com' ||
    (url.hostname == 'chrome.google.com' && url.pathname.startsWith('/webstore/'))
  ) {
    const id = /\/detail\/(?:[^/]+\/)?([a-p]{32})(?:\/|$)/.exec(url.pathname);
    return id && { store: 'chrome', id: id[1] };
  }
  if (url.hostname == 'addons.mozilla.org') {
    const slug = /\/addon\/([^/]+)/.exec(url.pathname);
    return slug && { store: 'firefox', id: decodeURIComponent(slug[1]) };
  }
  return null;
};

module.exports = { stores, find };
