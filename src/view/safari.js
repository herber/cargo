// Films and series are locked with Widevine or FairPlay. Cargo has no license for
// either, and Safari does.
const { mac } = require('./pages');
const { host } = require('../utils/address');

const LOCKED =
  /(^|\.)(netflix|crunchyroll|disneyplus|primevideo|hulu|max|hbomax|hotstar|jiohotstar|sonyliv|zee5|paramountplus|peacocktv)\.com$/;

module.exports = (emitter, state) => {
  if (!mac) return;
  emitter.on('safari', address => {
    const view = state.current();
    address = address || (view && (view.outside || (!view.page && view.url)));
    if (!address) return;
    window.electronAPI
      .invoke('safari', address)
      .catch(() => emitter.emit('toast', { text: 'Safari did not open.' }));
  });
  const told = new Set(); // once per website is enough
  emitter.on('view-changed', view => {
    if (view.page || view.id != state.active || !/^https?:/.test(view.url || '')) return;
    const { hostname } = new URL(view.url);
    if (!LOCKED.test(hostname) || told.has(hostname)) return;
    told.add(hostname);
    emitter.emit('toast', {
      text: `Cargo cannot play protected video from ${host(view.url)}.`,
      action: 'Open in Safari',
      run: () => emitter.emit('safari'),
      time: 10000
    });
  });
};
