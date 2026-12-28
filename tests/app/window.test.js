'use strict';
// The shape of the window: the sidebar's width, full screen, and what needs Safari.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { sleep } = require('../driver');
const { start, mac } = require('./start');

describe('window', { concurrency: 1, timeout: 300000 }, () => {
  test('the sidebar can be made wider and narrower', async () => {
    const t = await start();
    const { ui } = t;
    await t.app.inMain(
      `electron.BrowserWindow.getAllWindows()[0].webContents.send('shortcut', 'sidebar-toggle'); 1`
    );
    await ui.until(`document.querySelector('#frame.sidebar:not(.tabs-away)')`);
    // Its edge can be dragged, within limits, and stays where you leave it.
    const wide = `document.querySelector('#tabs').offsetWidth`;
    const drag = async to => {
      const from = await ui.eval(wide);
      await ui.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: from,
        y: 300,
        button: 'left',
        clickCount: 1
      });
      await ui.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: to,
        y: 300,
        button: 'left',
        buttons: 1
      });
      await ui.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: to,
        y: 300,
        button: 'left',
        clickCount: 1
      });
    };
    assert.equal(await ui.eval(wide), 248);
    await drag(330);
    await ui.until(`${wide} == 330`);
    await ui.until(`localStorage['sidebar-width'] == '330'`);
    await drag(20);
    await ui.until(`${wide} == 180`);
    await ui.eval(`document.querySelector('.side-grip').dispatchEvent(new MouseEvent('dblclick'))`);
    await ui.until(`${wide} == 248`);
    await t.stop();
  });

  test('protected video is offered in Safari', { skip: !mac }, async () => {
    const t = await start({ args: ['--host-resolver-rules=MAP www.netflix.com 127.0.0.1'] });
    await t.go(`http://www.netflix.com:${t.site.port}/one`, 'Station one');
    await t.ui.until(`/Safari/.test((document.querySelector('.toast') || {}).textContent)`);
    await t.click('#menu-button');
    assert.ok(await t.ui.eval(`document.querySelector('.menu').textContent.includes('Open in Safari')`));
    await t.stop();
  });

  test('leaving full screen puts everything back where it was', { skip: !mac }, async () => {
    const t = await start();
    const { ui, app } = t;
    // Every place the window's own buttons are given, and how the bar lies.
    await app.inMain(
      `{ const win = electron.BrowserWindow.getAllWindows()[0]; globalThis.places = []; const real = win.setWindowButtonPosition.bind(win); win.setWindowButtonPosition = at => { places.push(at); real(at); }; 1 }`
    );
    const bar = () =>
      ui.eval(
        `JSON.stringify(['#titlebar', '.address', '#menu-button'].map(s => { const b = document.querySelector(s).getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }))`
      );
    const full = on =>
      app.inMain(
        `{ const win = electron.BrowserWindow.getAllWindows()[0]; new Promise(done => { win.once('${on ? 'enter' : 'leave'}-full-screen', () => done(1)); win.setFullScreen(${on}); }) }`
      );
    // As narrow as on a small screen, where the window's buttons need their room.
    await app.inMain(`electron.BrowserWindow.getAllWindows()[0].setContentSize(800, 560); 1`);
    await ui.until('innerWidth == 800');
    await t.go(`${t.site.base}/one`, 'Station one');
    const before = await bar();
    const [, address] = JSON.parse(before);
    const width = await ui.eval('innerWidth');
    assert.ok(Math.abs(address[0] + address[2] / 2 - width / 2) <= 1, 'the address is in the middle');

    await full(true);
    await ui.until(`document.querySelector('#frame.full-screen') && innerWidth > ${width}`);
    await app.inMain('places.length = 0');
    await full(false);
    await ui.until(`!document.querySelector('#frame.full-screen')`);
    // The system usually gives the old width back, and not on every computer.
    let now = await ui.eval('innerWidth');
    for (let same = 0; same < 10;) {
      await sleep(50);
      const next = await ui.eval('innerWidth');
      same = next == now ? same + 1 : 0;
      now = next;
    }
    const flat = text => JSON.parse(text).map(([, top, , height]) => [top, height]);
    const after = await bar();
    if (now == width) assert.equal(after, before);
    assert.deepEqual(flat(after), flat(before));
    const [, moved] = JSON.parse(after);
    assert.ok(Math.abs(moved[0] + moved[2] / 2 - now / 2) <= 1, 'the address is in the middle again');
    const at = JSON.parse(await app.inMain('JSON.stringify(places.at(-1) || null)'));
    const [title] = JSON.parse(before);
    assert.deepEqual(at, { x: 16, y: title[1] + title[3] / 2 - 7 }, 'the buttons are on the middle line');
    await t.stop();
  });
});
