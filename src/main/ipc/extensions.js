'use strict';
// Extensions, and AI apps using the browser.
const { BrowserWindow, session } = require('electron');
const extensions = require('../extensions');
const claude = require('../claude');
const agents = require('../claude/connect');
const { find } = require('../guests');

module.exports = bus => {
  bus.on('claude-allow', (ev, yes) => claude.set(Boolean(yes)));
  bus.handle('claude-program', () => claude.program());
  bus.handle('agents', () => agents.state(claude.program()));
  bus.handle('agent-connect', (ev, id) => {
    if (!claude.program()) throw new Error('The program that connects them is not built yet.');
    return agents.connect(id, claude.program());
  });

  bus.on('tab-active', (ev, id) => {
    const contents = find(id, ev.sender);
    if (contents) extensions.select(contents);
  });
  bus.handle('extensions', (ev, id) => extensions.show(find(id, ev.sender)));
  bus.handle('extensions-ready', (ev, profile) => {
    if (profile === undefined) return extensions.ready();
    if (typeof profile != 'string' || !/^[\w-]+$/.test(profile)) throw new Error('Invalid profile.');
    const ses = profile == 'default' ? session.defaultSession : session.fromPartition(`persist:${profile}`);
    extensions.attach(ses);
    return extensions.ready(ses);
  });
  bus.handle('extension-install', (ev, address) =>
    extensions.install(BrowserWindow.fromWebContents(ev.sender), address)
  );
  bus.handle('extension-remove', (ev, id) => extensions.remove(id));
  bus.handle('extension-toggle', (ev, id, yes) => extensions.toggle(id, yes));
  bus.on('extension-press', (ev, tab, id, rect) => {
    const contents = find(tab, ev.sender);
    if (contents) extensions.press(contents, id, rect);
  });
  bus.on('extension-options', (ev, tab, id) => extensions.options(find(tab, ev.sender), id));
};
