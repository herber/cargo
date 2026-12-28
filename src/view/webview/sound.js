// Muting a tab, or a website everywhere.
const store = require('../utils/store');
const { host } = require('../../utils/address');

module.exports = (emitter, state, tabs) => {
  let mutedSites = store.get('muted', []);

  const mute = view => {
    const site = mutedSites.includes(host(view.url));
    try {
      view.webview.setAudioMuted(Boolean(view.muted || site));
    } catch (err) {
      /* not attached yet */
    }
  };

  emitter.on('tabs-mute', id => {
    const view = state.find(id) || state.current();
    view.muted = !view.muted;
    mute(view);
    state.changed();
  });
  emitter.on('site-mute', id => {
    const name = host((state.find(id) || state.current()).url);
    mutedSites = mutedSites.includes(name) ? mutedSites.filter(s => s != name) : [...mutedSites, name];
    store.set('muted', mutedSites);
    state.views.forEach(v => v.webview && mute(v));
    emitter.emit('toast', { text: `${name} is ${mutedSites.includes(name) ? 'muted' : 'no longer muted'}` });
  });
  state.siteMuted = view => mutedSites.includes(host(view.url));

  Object.assign(tabs, { mute });
};
