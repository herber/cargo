'use strict';
// Your account, importing, and clearing.
const fs = require('fs');
const { session, dialog, BrowserWindow } = require('electron');
const privacy = require('../privacy');
const importing = require('../import');
const account = require('../account');

module.exports = bus => {
  bus.handle('account', (ev, action, value) => account(action, value));

  bus.handle('import-find', () => importing.find());
  bus.handle('import-from', (ev, id) => importing.from(id));
  bus.handle('import-file', async ev => {
    const {
      filePaths: [file]
    } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(ev.sender), {
      properties: ['openFile'],
      filters: [{ name: 'Bookmarks', extensions: ['html', 'htm'] }]
    });
    return file ? importing.file(await fs.promises.readFile(file, 'utf8')) : null;
  });

  const CLEAR = { history: 'your history', cookies: 'all cookies and website data', cache: 'the cache' };
  bus.handle('clear-data', async (ev, what, profiles) => {
    if (!Object.hasOwn(CLEAR, what)) throw new Error('Unknown data');
    const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(ev.sender), {
      type: 'question',
      message: `Clear ${CLEAR[what]}?`,
      detail: `${what == 'cookies' ? 'You will be signed out of every website. ' : ''}This cannot be undone.`,
      buttons: ['Cancel', 'Clear'],
      defaultId: 0,
      cancelId: 0
    });
    if (response != 1) return false;
    for (const id of profiles.filter(p => /^\w+$/.test(p))) {
      const ses = id == 'default' ? session.defaultSession : session.fromPartition(`persist:${id}`);
      if (what == 'cache') await ses.clearCache();
      if (what == 'cookies') await privacy.websites(ses);
    }
    return true;
  });
};
