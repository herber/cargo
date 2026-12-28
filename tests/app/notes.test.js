'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./start');

test(
  'notes are local, editable and available again from the library shortcut',
  { timeout: 300000 },
  async () => {
    const t = await start();
    try {
      await t.app.inMain(
        `electron.BrowserWindow.getAllWindows()[0].webContents.send('shortcut', 'notes-open'); 1`
      );
      await t.ui.until(`document.querySelector('.notes-page')`);
      await t.type('.note-title', 'Train ideas');
      await t.type('.note-text', 'Compare the morning route.');
      await t.ui.until(`JSON.parse(localStorage.notes)[0].title == 'Train ideas'`);
      assert.match(await t.ui.eval(`document.querySelector('.notes-list').textContent`), /Train ideas/);
      await t.app.inMain(
        `electron.BrowserWindow.getAllWindows()[0].webContents.send('shortcut', 'notes-open'); 1`
      );
      assert.equal(
        await t.ui.eval(`document.querySelector('.note-text').value`),
        'Compare the morning route.'
      );
    } finally {
      await t.stop();
    }
  }
);
