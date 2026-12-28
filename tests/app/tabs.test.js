'use strict';
// The edge, the sidebar and small touches.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { sleep } = require('../driver');
const { start, mac, MOD } = require('./start');

describe('tabs', { concurrency: 1, timeout: 300000 }, () => {
  test('every tab in the sidebar can be closed with the pointer, pinned ones too', async () => {
    const t = await start();
    await t.app.inMain(
      `electron.BrowserWindow.getAllWindows()[0].webContents.send('shortcut', 'tabs-keep'); 1`
    );
    await t.go(`${t.site.base}/one`, 'Station one');
    await t.click('.new-tab');
    await t.go(`${t.site.base}/two`, 'Station two');
    await t.tabMenu(0, 'Pin');
    await t.menu('Tabs in sidebar');
    const close = async selector => {
      const at = part =>
        t.ui.eval(
          `(() => { const b = document.querySelector('${selector}${part}').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`
        );
      // A hand keeps moving, and the tab may still be on its way.
      const there = () =>
        t.ui.eval(
          `document.querySelector('${selector}').matches(':hover') && getComputedStyle(document.querySelector('${selector} .close')).opacity == '1'`
        );
      let last = '';
      for (let i = 0; i < 100; i++) {
        const { x, y } = await at('');
        await t.ui.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + (i % 2), y });
        await sleep(50);
        if (last == `${x},${y}` && (await there())) break;
        last = `${x},${y}`;
      }
      assert.ok(await there(), 'pointing at it shows the close button');
      const spot = await at(' .close');
      for (const type of ['mousePressed', 'mouseReleased'])
        await t.ui.send('Input.dispatchMouseEvent', { type, ...spot, button: 'left', clickCount: 1 });
    };
    await t.ui.until(`document.querySelector('.sidebar .pinned .tab')`);
    await close('.pinned .tab');
    await t.ui.until(`document.querySelectorAll('.tab').length == 1`);
    assert.deepEqual(await t.tabs(), ['Station one']);
    await t.click('.new-tab');
    await close('.tabs-bar .tab');
    await t.ui.until(`document.querySelectorAll('.tab').length == 1`);
    assert.deepEqual(await t.tabs(), ['Station one']);
    await t.stop();
  });

  test('tabs and toolbar wait behind the edge, warnings stay, and the keys are taught', async () => {
    const t = await start();
    const { ui } = t;
    // The pointer of the system has to be where the one of the test is.
    const move = async (x, y) => {
      await t.app.inMain(
        `{ const b = electron.BrowserWindow.getAllWindows()[0].getContentBounds(); electron.screen.getCursorScreenPoint = () => ({ x: b.x + ${x}, y: b.y + ${y} }); 1 }`
      );
      await ui.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    };
    const click = async (x, y) => {
      await move(x, y);
      await sleep(60); // a hand arrives before it presses
      for (const type of ['mousePressed', 'mouseReleased'])
        await ui.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    };
    const middle = selector =>
      ui.eval(
        `(() => { const b = document.querySelector('${selector}').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`
      );
    const at = selector =>
      `(() => { const n = document.querySelector('${selector}'); const b = n.getBoundingClientRect(); return !document.querySelector('#tabs').getAnimations().length && getComputedStyle(n).visibility == 'visible' && b.left >= 0 && b.top >= 0 && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2).closest('${selector}') == n; })()`;
    const away = selector => `getComputedStyle(document.querySelector('${selector}')).visibility == 'hidden'`;
    const tip = text => `(document.querySelector('.tip') || {}).textContent == ${JSON.stringify(text)}`;
    const key = (id, value) =>
      t.app.inMain(
        `electron.BrowserWindow.getAllWindows()[0].webContents.send('shortcut', '${id}', ${JSON.stringify(value)}); 1`
      );

    await t.go(`${t.site.base}/one`, 'Station one');
    await t.click('.new-tab');
    await t.go(`${t.site.base}/two`, 'Station two');
    await move(600, 400);
    await ui.until(away('#tabs'));
    assert.ok(await ui.eval(at('.address')), 'the address stays');
    assert.deepEqual(
      await ui.eval(
        `['.back', '.forward', '.copy-button', '.chat-button', '.split-button'].filter(s => { const n = document.querySelector('#titlebar ' + s); return n && n.offsetParent; })`
      ),
      []
    );

    // From the top edge to another tab, with only the pointer. A hand never holds
    // it still, and on Linux the real pointer can interrupt.
    for (let i = 0; i < 100 && !(await ui.eval(at('.tab:not(.active)'))); i++) {
      await move(500 + (i % 2), 3);
      await sleep(100);
    }
    assert.ok(await ui.eval(at('.tab:not(.active)')));
    await ui.until(
      tip(mac ? '⌃⇥ switches tabs, ⌘\\ keeps them here' : 'Ctrl+Tab switches tabs, Ctrl+\\ keeps them here')
    );
    await sleep(700);
    assert.ok(await ui.eval(at('.tab:not(.active)')), 'they stay while you are there');
    await click(...(await middle('.tab:not(.active)')));
    await ui.until(`document.querySelector('.tab.active .title').textContent == 'Station one'`);
    await move(600, 400);
    await ui.until(away('#tabs'));

    // A sidebar is there once you ask for it, and then only listens to its key.
    await key('sidebar-toggle');
    await ui.until(`document.querySelector('#frame.sidebar')`);
    await ui.until(at('.tab:not(.active)'));
    await key('tabs-keep');
    await ui.until(away('#tabs'));
    await move(3, 300);
    await sleep(500);
    assert.ok(await ui.eval(away('#tabs')), 'pointing at the edge does not open it');
    await key('tabs-keep');
    await ui.until(at('.tab:not(.active)'));
    await click(...(await middle('.tab:not(.active)')));
    await ui.until(`document.querySelector('.tab.active .title').textContent == 'Station two'`);
    await move(600, 400);
    await sleep(500);
    assert.ok(await ui.eval(at('.tab.active')), 'it stays until the key is pressed again');
    await key('focus-toggle');
    await key('tabs-keep');
    await ui.until(at('.tab.active'));
    await ui.until(`!document.querySelector('#frame.focus-mode')`);
    await key('tabs-keep');
    await ui.until(away('#tabs'));

    // Focus mode hides the toolbar too, but no warning.
    await key('focus-toggle');
    await ui.until(away('#titlebar'));
    await ui.eval(`document.querySelector('.signs').classList.add('insecure')`);
    assert.ok(await ui.eval(`document.querySelector('.signs .unsafe').offsetHeight > 0`));
    await move(500, 3);
    await ui.until(at('.address'));
    await move(600, 400);
    await ui.until(away('#titlebar'));
    await key('menu-toggle');
    await ui.until(`document.querySelector('.menu')`);
    assert.ok(
      await ui.eval(
        `(() => { const b = document.querySelector('.menu').getBoundingClientRect(); return b.top >= 0 && b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; })()`
      )
    );
    await key('menu-toggle');
    await key('focus-toggle');
    await key('sidebar-toggle');

    // On screen again, for whoever wants them there.
    await key('tabs-keep');
    await ui.until(at('.tab.active'));
    await ui.until(`JSON.parse(localStorage.settings).tabsAway === false`);

    // Holding the command key lists the keys; using it for a shortcut does not.
    const hold = type =>
      t.app.inMain(
        `electron.webContents.getAllWebContents().find(c => c.getType() == 'window').sendInputEvent({ type: '${type}', keyCode: '${mac ? 'Meta' : 'Control'}', modifiers: ${type == 'keyDown' ? `['${MOD}']` : '[]'} }); 1`
      );
    // Letting go is what losing the focus does too, and other tests open windows.
    for (let i = 0; i < 5 && !(await ui.eval(`Boolean(document.querySelector('.key-sheet'))`)); i++) {
      await hold('keyUp');
      await hold('keyDown');
      await sleep(1300);
    }
    await ui.until(`document.querySelector('.key-sheet')`);
    await hold('keyUp');
    await ui.until(`!document.querySelector('.key-sheet')`);

    // Someone who knew the tabs on screen is told once where they went.
    await ui.eval(
      `localStorage.settings = JSON.stringify({ focus: false, buttonChat: 'always', buttonStar: 'never' }); localStorage.onboarded = 'true'; localStorage.removeItem('moved')`
    );
    await t.app.inMain(`electron.BrowserWindow.getAllWindows()[0].webContents.reload(); 1`);
    await ui.until(`document.querySelector('.tip b')`);
    assert.deepEqual(
      await ui.eval(
        `['.chat-button', '.star'].map(s => Boolean(document.querySelector('#titlebar ' + s).offsetParent))`
      ),
      [false, false]
    );
    await ui.eval(
      `[...document.querySelectorAll('.tip button')].find(b => b.textContent == 'Keep on screen').click()`
    );
    await ui.until(at('.tab.active'));
    assert.equal(await ui.eval(`document.querySelector('.tip')`), null);
    await t.stop();
  });

  test('small touches: hand cursor, link target, tab cards, steady tabs, renaming, copying, swiping', async () => {
    const t = await start();
    await t.go(`${t.site.base}/form`, 'Tickets');
    const first = await t.page('/form');
    await first.until(`document.readyState == 'complete'`);
    await first.eval(`setTimeout(() => { location.href = '/one'; }, 50); 1`);
    first.close();
    await t.ui.until(`document.querySelector('.tab.active .title').textContent == 'Station one'`);
    const cursor = selector => t.ui.eval(`getComputedStyle(document.querySelector('${selector}')).cursor`);
    for (const s of ['#menu-button', '.urlbar', '.tab', '.new-tab', '.tab .close'])
      assert.equal(await cursor(s), 'pointer', s);

    await t.click('.copy-button');
    await t.ui.until(`document.querySelector('.copy-button.done')`);

    // Hovering a link shows where it goes.
    const page = await t.page('/one');
    await page.eval(
      `document.body.insertAdjacentHTML('afterbegin', '<a href="/far-away" style="position:fixed;left:0;top:0;width:200px;height:80px;z-index:9">go</a>')`
    );
    // The same tab all along, also while it navigates.
    await t.app.inMain(
      `globalThis.guest = electron.webContents.getAllWebContents().find(c => c.getURL().endsWith('/one')); 1`
    );
    const send = event => t.app.inMain(`guest.sendInputEvent(${JSON.stringify(event)}); 1`);
    await send({ type: 'mouseMove', x: 40, y: 40 });
    await t.ui.until(
      `((document.querySelector('.link-status.shown') || {}).textContent || '').endsWith('/far-away')`
    );

    // Sideways is back, but only far enough.
    if (mac) {
      const wheel = async (list, y = 300) => {
        for (const deltaX of list) {
          await send({
            type: 'mouseWheel',
            x: 300,
            y,
            deltaX,
            deltaY: 0,
            canScroll: true,
            hasPreciseScrollingDeltas: true
          });
          await sleep(12);
        }
      };
      await wheel([30, 30, 30]);
      await sleep(400);
      assert.equal(
        await t.ui.eval(`document.querySelector('.tab.active .title').textContent`),
        'Station one'
      );
      await wheel([40, 60, 60, 60, 60, 20, 10]);
      await t.ui.until(
        `document.querySelector('.tab.active .title').textContent == 'Tickets'`,
        'the swipe goes back'
      );
    }
    page.close();

    const over = (selector, type) =>
      t.ui.eval(`document.querySelector('${selector}').dispatchEvent(new MouseEvent('${type}'))`);
    await t.ui.until(`!document.querySelector('.tab.active .spinner')`);
    const card = `document.querySelector('.tab-card') && document.querySelector('.tab-card span').textContent.startsWith('127.0.0.1') && document.querySelector('.tab-card img').src.startsWith('data:image/jpeg')`;
    await over('#tabs', 'mouseenter');
    // The picture is ready once the main process answered a later question.
    await t.app.inMain(`guest.capturePage().then(() => 1)`);
    await sleep(300);
    for (let i = 0; i < 9; i++) await t.menu('New tab');
    // Other test windows take the focus now and then, which rightly hides it.
    for (let i = 0; i < 6 && !(await t.ui.eval(`Boolean(${card})`)); i++) {
      await t.ui.eval(
        `([...document.querySelectorAll('.tabs-bar .tab')].find(n => n.querySelector('.title').textContent == 'Tickets') || document.querySelector('.tabs-bar .tab')).dispatchEvent(new MouseEvent('mouseenter'))`
      );
      await sleep(550);
    }
    assert.ok(await t.ui.eval(`Boolean(${card})`), 'the card shows the page');
    await over('.tabs-bar .tab', 'mouseleave');
    await t.ui.until(`!document.querySelector('.tab-card')`);

    const width = `document.querySelector('.tabs-bar .tab').offsetWidth`;
    const before = await t.ui.eval(width);
    await t.ui.eval(
      `[...document.querySelectorAll('.tabs-bar .tab .close')].slice(-3).forEach(b => b.click())`
    );
    await t.ui.until(`document.querySelectorAll('.tabs-bar .tab').length <= 7`);
    assert.equal(await t.ui.eval(width), before, 'the next close button stays under the pointer');
    await over('#tabs', 'mouseleave');

    await t.ui.eval(
      `document.querySelector('.tab.active').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`
    );
    await t.ui.until(`document.querySelector('.rename')`);
    await sleep(150);
    await t.type('.rename', 'Mine');
    await t.key('Enter');
    await t.ui.until(`document.querySelector('.tab.active .title').textContent == 'Mine'`);
    await t.stop();
  });
});
