'use strict';
// A local PDF is copied into Cargo's private viewer folder before it opens.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { start } = require('./start');

test('a chosen local PDF opens in a browser tab', { timeout: 300000 }, async () => {
  const t = await start();
  const file = path.join(t.app.profile, 'ticket.pdf');
  await t.app.inMain(
    `process.getBuiltinModule('fs').writeFileSync(${JSON.stringify(file)}, '%PDF-1.4\\n%%EOF\\n'); electron.dialog.showOpenDialog = async () => ({ filePaths: [${JSON.stringify(file)}] }); 1`
  );
  await t.menu('Open PDF');
  await t.ui.until(`document.querySelector('.tab.active .title').textContent == 'ticket.pdf'`);
  await t.ui.until(`document.querySelector('.pane.shown webview').getURL().startsWith('file:')`);
  const address = await t.ui.eval(`document.querySelector('.pane.shown webview').getURL()`);
  assert.match(address, /^file:/, address);
  assert.equal(
    await t.ui.eval(`document.querySelector('.pane.shown webview').hasAttribute('plugins')`),
    true
  );
  await t.stop();
});

test('a downloaded PDF can open in Cargo', { timeout: 300000 }, async () => {
  const t = await start();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-pdf-download-'));
  await t.app.inMain(`electron.app.setPath('downloads', ${JSON.stringify(folder)}); 1`);
  await t.app.inMain(
    `electron.BrowserWindow.getAllWindows()[0].webContents.send('open', { url: '${t.site.base}/download.pdf' }); 1`
  );
  await t.ui.until(`document.querySelector('.toast')`);
  await t.menu('Open downloads');
  await t.ui.until(`document.querySelector('.downloads .btn:nth-last-child(1)')`);
  await t.ui.eval(
    `[...document.querySelectorAll('.downloads .btn')].find(b => b.textContent == 'Open').click()`
  );
  await t.ui.until(`document.querySelector('.tab.active .title').textContent == 'ticket.pdf'`);
  await t.ui.until(`document.querySelector('.pane.shown webview').getURL().startsWith('file:')`);
  await t.stop();
  fs.rmSync(folder, { recursive: true, force: true });
});
