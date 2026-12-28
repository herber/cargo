'use strict';
// Asks the interface, which knows the tabs.
const { AsyncLocalStorage } = require('async_hooks');
const { ipcMain } = require('electron');
const window = require('../../window');

/*
  Asking the interface, which knows the tabs
*/
// Who is asking, for everything one call does. Two agents can be here at once.
const agent = new AsyncLocalStorage();
const asked = new Map();
let count = 0;
ipcMain.on('claude-reply', (ev, id, result, error) => {
  const promise = asked.get(id);
  if (!promise || !window.owns(ev.sender) || ev.sender != promise.sender) return;
  asked.delete(id);
  error ? promise.reject(new Error(error)) : promise.resolve(result);
});

// Never an incognito window.
const place = () => {
  const open = window.all().filter(w => !w.isDestroyed() && w.role != 'incognito');
  return open.find(w => w.isFocused()) || open.find(w => w.role == 'main') || open[0];
};
const tabs = (what, args = {}) =>
  new Promise((resolve, reject) => {
    const win = place();
    if (!win) return reject(new Error('Cargo has no window open.'));
    const id = ++count;
    asked.set(id, { resolve, reject, sender: win.webContents });
    setTimeout(() => {
      if (asked.delete(id)) reject(new Error('Cargo did not answer.'));
    }, 15000).unref();
    win.webContents.send('claude', id, what, { ...args, who: agent.getStore() });
  });

Object.assign(exports, { tabs, agent });
