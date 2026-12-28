'use strict';
// Developer tools.
const { BrowserWindow } = require('electron');
const extensions = require('../extensions');
const develop = require('../develop');
const overlays = require('../overlays');

module.exports = bus => {
  bus.handle(
    'dev-open',
    bus.tab((contents, ev, docked, options) => develop.open(contents, docked, options))
  );
  bus.handle(
    'dev-close',
    bus.tab(contents => develop.close(contents))
  );
  bus.handle(
    'dev-place',
    bus.tab((contents, ev, box) => develop.place(contents, box))
  );
  bus.handle(
    'dev-cover',
    bus.tab(contents => develop.cover(contents))
  );
  bus.handle(
    'dev-simulate',
    bus.tab((contents, ev, what) => develop.simulate(contents, what))
  );
  bus.handle(
    'dev-overlay',
    bus.tab((contents, ev, name) => overlays.toggle(contents, name))
  );
  bus.handle(
    'dev-overlays',
    bus.tab(contents => overlays.on(contents))
  );
  bus.handle(
    'dev-source',
    bus.tab(contents => develop.source(contents))
  );
  bus.handle(
    'dev-picture',
    bus.tab((contents, ev, title) => bus.save(ev, `${title || 'Page'}.png`, () => develop.picture(contents)))
  );
  // Chromium wants a click before it lets anyone pick a color. Coming from a
  // menu or a key, this counts as one.
  bus.handle('dev-color', ev =>
    ev.sender.executeJavaScript('new EyeDropper().open().then(r => r.sRGBHex, () => null)', true)
  );
  bus.handle('dev-cargo', ev => ev.sender.openDevTools({ mode: 'detach' }));
  bus.on('dev-trust', (ev, yes) => develop.trust(yes === true));
  bus.handle('extension-develop', ev => extensions.develop(BrowserWindow.fromWebContents(ev.sender)));
  bus.handle('extension-reload', (ev, id) => extensions.reload(id));
  bus.handle('extension-inspect', (ev, id) => extensions.inspect(id));
};
