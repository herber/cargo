'use strict';
// Developer tools.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sleep } = require('../driver');
const { start } = require('./start');

describe('develop', { concurrency: 1, timeout: 300000 }, () => {
  test('developer tools: inspector, device mode, simulation, overlays, source and JSON', async () => {
    const t = await start();
    const run = id =>
      t.app.inMain(`electron.BrowserWindow.getAllWindows()[0].webContents.send('shortcut', '${id}'); 1`);
    await t.go(`${t.site.base}/one`, 'Station one');
    const page = await t.page('/one');

    await run('dev-console');
    const frame = await t.app.target(x => x.url.startsWith('devtools://'));
    const selected = `(() => { const out = []; const walk = n => n.querySelectorAll('*').forEach(e => { if (e.getAttribute('role') == 'tab' && e.getAttribute('aria-selected') == 'true') out.push(e.textContent.trim()); if (e.shadowRoot) walk(e.shadowRoot); }); walk(document); return out.join(); })()`;
    await frame.until(`${selected}.includes('Console')`);
    const seen = `(() => { const out = []; const walk = n => n.querySelectorAll('*').forEach(e => { if (e.matches('.elements-disclosure li')) out.push(e.textContent); if (e.shadowRoot) walk(e.shadowRoot); }); walk(document); return out.join(); })()`;
    await run('dev-pick');
    await frame.until(`${seen}.includes('<body')`, 'the inspector shows the elements of the page');
    assert.ok(await t.ui.eval(`document.querySelector('.inspector.right').offsetWidth > 300`));
    await run('dev-network');
    await frame.until(`${selected}.includes('Network')`);
    const narrow = await page.eval('innerWidth');
    frame.close();
    await run('webview-devtools');
    await page.until(`innerWidth > ${narrow} + 300`);
    assert.equal(await t.ui.eval(`document.querySelectorAll('.inspector').length`), 0);
    await run('webview-devtools');
    const again = await t.app.target(x => x.url.startsWith('devtools://'));
    await again.until(`${selected}.length > 0`);
    const views = `electron.BrowserWindow.getAllWindows()[0].contentView.children`;
    const place = async () =>
      JSON.parse(
        await t.app.inMain(`JSON.stringify([${views}.at(-1).getVisible(), ${views}.at(-1).getBounds()])`)
      );
    const until = async (check, what) => {
      for (let i = 0; i < 100; i++) {
        if (check(await place())) return;
        await sleep(20);
      }
      assert.fail(what);
    };
    const room = await t.ui.eval(
      `(() => { const b = document.querySelector('.dev-room').getBoundingClientRect(); return Math.round(b.x); })()`
    );
    await until(
      ([shown, box]) => shown && Math.abs(box.x - room) < 2 && box.width > 300,
      'it sits in the room made for it'
    );
    await t.click('#menu-button');
    await until(([shown]) => !shown, 'menus are not hidden behind it');
    await t.key('Escape');
    await until(([shown]) => shown, 'and it comes back');
    await t.click('[aria-label="Move to the bottom"]');
    await t.ui.until(`document.querySelector('.inspector.bottom')`);
    await until(([shown, box]) => shown && box.width > 600, 'it moves');
    again.close();
    await t.click('[aria-label="Open in its own window"]');
    for (
      let i = 0;
      i < 100 &&
      !(await t.app.inMain(
        `electron.webContents.getAllWebContents().some(c => c.getType() == 'webview' && c.isDevToolsOpened())`
      ));
      i++
    )
      await sleep(20);
    assert.equal(await t.ui.eval(`document.querySelectorAll('.inspector').length`), 0);
    await run('webview-devtools');

    await run('dev-device');
    await t.ui.until(`document.querySelector('.device-bar')`);
    const reloaded = t.site.hits.length;
    await t.ui.eval(
      `(() => { const s = document.querySelector('[aria-label=Device]'); s.value = 'iPhone 16'; s.dispatchEvent(new Event('change')); })()`
    );
    await page.until(
      `/iPhone/.test(navigator.userAgent) && screen.width == 393 && devicePixelRatio == 3 && navigator.maxTouchPoints == 5`
    );
    for (let i = 0; i < 100 && t.site.hits.length <= reloaded; i++) await sleep(20);
    assert.ok(t.site.hits.length > reloaded, 'websites that look at the browser get a new chance');
    await page.until(`document.readyState == 'complete' && /iPhone/.test(navigator.userAgent)`);
    await t.click('.device-bar [aria-label=Rotate]');
    await page.until('screen.width == 852');
    await t.click('[aria-label="Leave device mode"]');
    await page.until(
      `!/iPhone/.test(navigator.userAgent) && devicePixelRatio != 3 && navigator.maxTouchPoints == 0`
    );

    const simulate = async label => {
      await run('dev-simulate');
      await t.ui.until(`document.querySelector('.menu')`);
      await t.ui.eval(
        `[...document.querySelectorAll('.menu button')].find(b => b.textContent.includes('${label}')).click()`
      );
    };
    await t.ui.until(`document.querySelector('.develop-button').hidden`);
    // Some computers ask for less motion themselves.
    const calm = await page.eval(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
    await simulate('Reduced motion');
    await page.until(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
    await simulate('Offline');
    await page.until(`fetch('/x').then(() => false, () => true)`);
    await t.ui.until(`!document.querySelector('.develop-button').hidden`, 'you see that the page pretends');
    await simulate('Back to normal');
    await page.until(
      `matchMedia('(prefers-reduced-motion: reduce)').matches == ${calm} && fetch('/x').then(() => true, () => false)`
    );

    await run('dev-rulers');
    await page.until(
      `document.documentElement.lastElementChild.shadowRoot === null && document.documentElement.children.length == 3`
    );
    await run('dev-rulers');
    await page.until(`document.documentElement.children.length == 2`);
    await run('dev-outline');
    await page.until(`getComputedStyle(document.querySelector('h1')).outlineStyle == 'solid'`);

    const file = path.join(t.app.profile, 'shot.png');
    await t.app.inMain(`electron.dialog.showSaveDialog = async () => ({ filePath: '${file}' }); 1`);
    await run('dev-picture');
    for (let i = 0; i < 100 && !(fs.existsSync(file) && fs.statSync(file).size > 8); i++) await sleep(30);
    assert.equal(fs.readFileSync(file).readUInt32BE(0), 0x89504e47);
    page.close();

    await run('dev-source');
    await t.ui.until(`document.querySelector('.tab.active .title').textContent == 'Source of Station one'`);
    assert.match(
      await t.ui.eval(`document.querySelector('.source-page code').textContent`),
      /^<!doctype html><title>Station one[\s\S]*window\.hasNode/
    );
    await t.key('Escape');
    await t.ui.until(`document.querySelector('.tab.active .title').textContent == 'Station one'`);

    await t.menu('New tab');
    await t.go(`${t.site.base}/data.json`);
    const json = await t.page('/data.json');
    await json.until(`document.querySelector('details')`);
    assert.match(await json.eval('document.body.innerText'), /big: 12345678901234567890/);
    assert.equal(await json.eval(`document.querySelector('.string').textContent`), '"<b>not bold</b>"');
    await json.eval(`document.querySelector('header button').click()`);
    assert.match(await json.eval(`document.querySelector('pre').textContent`), /^\{"name"/);
    json.close();
    await t.stop();
  });
});
