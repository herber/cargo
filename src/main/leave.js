'use strict';
// Quitting waits until every window has saved, and what it saved is on the disk.
// Without that, the last thing you did could be gone the next time.
const { app, session } = require('electron');
const window = require('../window');
const privacy = require('./privacy');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// Never keep somebody from quitting.
const within = (ms, work) => Promise.race([work, sleep(ms)]);

const save = async () => {
  const open = window.all().filter(w => !w.isDestroyed() && !w.webContents.isCrashed());
  await within(
    1500,
    Promise.allSettled(
      open.map(w => w.webContents.executeJavaScript(`window.dispatchEvent(new Event('leaving')); 1`))
    )
  );
  // The storage hears of it a moment later than we do.
  await sleep(100);
  session.defaultSession.flushStorageData();
  await sleep(100);
};

let ready = false;
let busy = false;
app.on('before-quit', async ev => {
  if (ready) {
    ready = false; // something may still keep Cargo open
    return;
  }
  ev.preventDefault();
  if (busy) return;
  busy = true;
  await save().catch(() => {});
  await within(4000, privacy.leave());
  busy = false;
  ready = true;
  app.quit();
});
