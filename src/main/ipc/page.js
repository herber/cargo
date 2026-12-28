'use strict';
// The page in a tab: saving it, and what its website may do.
const downloads = require('../downloads');
const { find, allowed, forget } = require('../guests');
const privacy = require('../privacy');
const engine = require('../engine');
const icon = require('../icons');
const pdf = require('../local-pdf');
const { BrowserWindow } = require('electron');

module.exports = bus => {
  bus.on('download-cancel', (ev, id) => downloads.cancel(id));
  bus.on('download-show', (ev, id) => downloads.show(id));
  bus.handle('download-pdf', (ev, id) => downloads.pdf(id));
  bus.handle('pdf-open', ev => pdf.choose(BrowserWindow.fromWebContents(ev.sender)));

  bus.handle('page-pdf', (ev, id, title) => {
    const contents = find(id, ev.sender);
    return (
      contents && bus.save(ev, `${title || 'Page'}.pdf`, () => contents.printToPDF({ printBackground: true }))
    );
  });
  bus.handle('export', (ev, name, text) => bus.save(ev, String(name), String(text)));
  bus.on('privacy', (ev, prefs) => privacy.set(prefs));
  bus.handle('engine', (ev, check) => engine.look(check === true));
  // Small and only kept in memory, see view/touches.js.
  bus.handle(
    'tab-picture',
    bus.tab(async contents => {
      const picture = await contents.capturePage();
      if (picture.isEmpty()) return null;
      const { width, height } = picture.getSize();
      const wide = picture.crop({ x: 0, y: 0, width, height: Math.min(height, Math.round(width * 0.6)) });
      return `data:image/jpeg;base64,${wide.resize({ width: 480 }).toJPEG(70).toString('base64')}`;
    })
  );
  bus.handle('icon', (ev, url) => icon(String(url)));
  bus.handle('network-others', () => privacy.others());
  bus.handle(
    'site',
    bus.tab(contents => ({ ...privacy.about(contents), allowed: allowed(contents) }))
  );
  bus.handle(
    'site-forget',
    bus.tab((contents, ev, permission) => forget(contents, permission))
  );
  bus.handle(
    'site-clear',
    bus.tab(contents => privacy.clearSite(contents))
  );
  bus.on('visit-plain', (ev, host) => privacy.visit(host));
};
