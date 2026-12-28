'use strict';
// A link starts inside an isolated website and ends in Cargo's sidebar.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sleep } = require('../driver');
const { start } = require('./start');

test('a link can be dragged from a page into the sidebar', { timeout: 300000 }, async () => {
  const t = await start();
  await t.go(`${t.site.base}/one`, 'Station one');
  await t.menu('Tabs in sidebar');
  await t.ui.until(`document.querySelector('#frame.sidebar')`);
  const page = await t.page('/one');
  const spot = await page.eval(
    `(() => { const b = document.querySelector('#next').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`
  );
  await t.app.inMain(
    `(() => { const page = electron.webContents.getAllWebContents().find(c => c.getURL().endsWith('/one')); page.sendInputEvent({ type: 'mouseDown', x: ${spot.x}, y: ${spot.y}, button: 'left', clickCount: 1 }); page.sendInputEvent({ type: 'mouseMove', x: ${spot.x + 30}, y: ${spot.y + 30}, button: 'left' }); return 1; })()`
  );
  await sleep(100);
  await t.ui.until(
    `(() => { const tabs = document.querySelector('#tabs'); tabs.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() })); return tabs.classList.contains('link-drop'); })()`,
    'the sidebar accepts the page link'
  );
  await t.ui.eval(
    `document.querySelector('#tabs').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }))`
  );
  await t.ui.until(`document.querySelector('.tab.active .title').textContent == 'Station next'`);
  assert.equal(await t.ui.eval(`document.querySelector('#tabs').classList.contains('link-drop')`), false);
  page.close();
  await t.stop();
});
