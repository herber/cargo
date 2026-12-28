'use strict';
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./start');
const { sleep } = require('../driver');

describe('tab layout', { concurrency: 1, timeout: 300000 }, () => {
  test('pinned tabs are ordinary in the top bar and separated in the sidebar', async () => {
    const t = await start();
    try {
      await t.go(`${t.site.base}/one`, 'Station one');
      await t.click('.new-tab');
      await t.go(`${t.site.base}/two`, 'Station two');
      await t.tabMenu(1, 'Pin');
      await t.click('.new-tab');
      await t.ui.until(
        `document.querySelector('.pinned').hidden && !document.querySelector('.pinned .tab') && document.querySelectorAll('.tabs-bar .tab').length == 3`
      );
      assert.deepEqual(await t.tabs(), ['Station one', 'New Tab', 'Station two']);
      assert.equal(await t.ui.eval(`document.querySelectorAll('#tabs .pin').length`), 0);
      assert.deepEqual(
        await t.ui.eval(`(() => {
          const tab = getComputedStyle(document.querySelector('.tab.active'));
          const page = getComputedStyle(document.querySelector('#stage'));
          return [tab.borderBottomWidth, page.borderTopWidth, tab.borderBottomColor == page.borderTopColor];
        })()`),
        ['2px', '2px', true]
      );
      await t.ui.eval(
        `([...document.querySelectorAll('.tabs-bar .tab')].find(n => n.querySelector('.title').textContent == 'Station two')).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))`
      );
      await t.ui.until(
        `document.querySelector('#frame.tinted') && document.querySelector('.tab.active .title').textContent == 'Station two'`
      );
      await sleep(250);
      assert.equal(
        await t.ui.eval(
          `getComputedStyle(document.querySelector('.tab.active')).borderBottomColor == getComputedStyle(document.querySelector('#stage')).borderTopColor`
        ),
        true
      );
      assert.deepEqual(
        await t.ui.eval(`(() => {
          const tab = document.querySelector('.tab.active');
          return [
            getComputedStyle(tab).backgroundColor == getComputedStyle(document.querySelector('#titlebar')).backgroundColor,
            getComputedStyle(document.querySelector('#tabs')).backgroundColor != getComputedStyle(tab).backgroundColor,
            document.querySelector('#tabs').getBoundingClientRect().bottom == document.querySelector('#stage').getBoundingClientRect().top
          ];
        })()`),
        [true, true, true]
      );
      const page = await t.page('/two');
      await page.eval(`location.href = ${JSON.stringify(`${t.site.base}/black`)}; 1`);
      page.close();
      await t.ui.until(
        `document.querySelector('#frame.tinted-dark') && document.querySelector('.tab.active .title').textContent == 'Station black'`
      );
      await t.app.inMain(
        `{ const b = electron.BrowserWindow.getAllWindows()[0].getContentBounds(); electron.screen.getCursorScreenPoint = () => ({ x: b.x + 600, y: b.y + 3 }); 1 }`
      );
      await t.ui.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 600, y: 3 });
      await t.ui.until(`document.querySelector('#frame.near-top')`);
      await sleep(250);
      assert.deepEqual(
        await t.ui.eval(`(() => {
          const tab = document.querySelector('.tab.active');
          const mark = tab.querySelector('.favicon > .icon, .favicon > img');
          return [
            getComputedStyle(tab).backgroundColor,
            getComputedStyle(tab).color,
            getComputedStyle(tab.querySelector('.favicon')).backgroundColor,
            Boolean(mark && mark.getBoundingClientRect().width >= 16 && getComputedStyle(mark).visibility == 'visible'),
            getComputedStyle(document.querySelector('#tabs')).backgroundColor != getComputedStyle(tab).backgroundColor
          ];
        })()`),
        ['rgb(0, 0, 0)', 'rgb(255, 255, 255)', 'rgb(255, 255, 255)', true, true]
      );
      assert.equal(
        await t.ui.eval(`getComputedStyle(document.querySelector('.tabs-bar')).borderLeftWidth`),
        '0px'
      );
      assert.deepEqual(
        await t.ui.eval(`(() => {
          const tray = document.querySelector('.pinned');
          return [tray.hidden, tray.children.length, document.querySelectorAll('.tabs-bar .tab').length];
        })()`),
        [true, 0, 3]
      );

      await t.menu('Tabs in sidebar');
      await t.ui.until(`document.querySelector('#frame.sidebar')`);
      await t.ui.until(`document.querySelector('#frame.sidebar.tinted')`);
      await sleep(250);
      assert.deepEqual(
        await t.ui.eval(`(() => {
          const tab = document.querySelector('.tab.active');
          return [
            getComputedStyle(tab).backgroundColor == getComputedStyle(document.querySelector('#titlebar')).backgroundColor,
            getComputedStyle(document.querySelector('#tabs')).backgroundColor != getComputedStyle(tab).backgroundColor
          ];
        })()`),
        [true, true]
      );
      assert.deepEqual(await t.tabs(), ['Station one', 'New Tab', 'Station black']);
      assert.equal(await t.ui.eval(`document.querySelectorAll('#tabs .pin').length`), 0);
      assert.deepEqual(
        await t.ui.eval(`(() => {
          const tab = document.querySelector('.tab.active');
          const tabStyle = getComputedStyle(tab);
          const page = document.querySelector('#stage');
          const pageStyle = getComputedStyle(page);
          const gap = Math.abs(tab.getBoundingClientRect().right - document.querySelector('#stage').getBoundingClientRect().left);
          return [tabStyle.borderRightWidth, pageStyle.borderLeftWidth, tabStyle.borderRightColor == pageStyle.borderLeftColor, gap, getComputedStyle(document.querySelector('.tabs-bar')).paddingRight, getComputedStyle(document.querySelector('#tabs')).paddingRight];
        })()`),
        ['2px', '2px', true, 0, '0px', '0px']
      );
      assert.deepEqual(
        await t.ui.eval(`[
          getComputedStyle(document.querySelector('.tabs-bar')).borderTopWidth,
          getComputedStyle(document.querySelector('.tabs-bar')).borderLeftWidth,
          getComputedStyle(document.querySelector('.pinned'), '::before').content,
          getComputedStyle(document.querySelector('.tabs-bar'), '::before').content
        ]`),
        ['2px', '0px', '"Pinned"', '"Tabs"']
      );
    } finally {
      await t.stop();
    }
  });
});
