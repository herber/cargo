'use strict';
// Privacy, and changing how Cargo looks and works.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep } = require('../driver');
const { start, mac, MOD } = require('./start');

describe('settings', { concurrency: 1, timeout: 300000 }, () => {
  test('trackers, tracking links, foreign cookies and plain http are kept away', async () => {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-test-'));
    const args = ['--host-resolver-rules=MAP * 127.0.0.1'];
    let t = await start({ profile, args });
    const at = (host, rest) => `http://${host}:${t.site.port}${rest}`;
    const get = (page, url) =>
      page.eval(
        `fetch(${JSON.stringify(url)}, { mode: 'no-cors', credentials: 'include' }).then(() => 'came', () => 'stopped')`
      );

    await t.go(at('shop.example', '/one?utm_source=mail&x=1&fbclid=2'), 'Station one');
    assert.ok(
      t.site.hits.includes('/one?x=1') && !t.site.hits.some(h => /utm_|fbclid/.test(h)),
      'links are cleaned before they are opened'
    );
    assert.equal(t.site.asked.find(a => a.url == '/one?x=1').headers['sec-gpc'], '1');
    let page = await t.page('/one?x=1');
    assert.equal(await get(page, at('static.hotjar.com', '/collect')), 'stopped');
    assert.equal(await get(page, at('cdn.friend.example', '/fine')), 'came');
    assert.equal(await get(page, at('api.shop.example', '/own')), 'came');
    assert.equal(await get(page, at('friend.test', '/give')), 'came');

    await t.click('.site-button');
    await t.ui.until(
      `document.querySelector('.site') && /1 request stopped/.test(document.querySelector('.site').textContent) && /static.hotjar.com/.test(document.querySelector('.site').textContent)`
    );
    await t.click('.site [aria-label="Block trackers on this website"]');
    await t.key('Escape');
    await page.until(
      `document.readyState == 'complete' && fetch(${JSON.stringify(at('static.hotjar.com', '/collect'))}, { mode: 'no-cors' }).then(() => true, () => false)`,
      'the exception works'
    );
    page.close();

    await t.settings('privacy');
    for (const label of [
      'Block cookies of other websites',
      'Encrypted websites only',
      'History',
      'Cookies and website data'
    ])
      await t.click(`.settings-page [aria-label="${label}"]`);
    await t.key('Escape');
    page = await t.page('/one?x=1');
    await page.eval(`document.cookie = 'mine=1; max-age=9999'`);
    await get(page, at('friend.test', '/again'));
    assert.equal(t.site.asked.find(a => a.url == '/again').headers.cookie, undefined);
    page.close();

    await t.menu('New tab');
    await t.go(at('plain.example', '/two'));
    await t.ui.until(
      `/no encrypted connection/.test((document.querySelector('.pane.shown .message-page h1') || {}).textContent)`
    );
    assert.equal(t.site.hits.includes('/two'), false);
    await t.ui.eval(
      `[...document.querySelectorAll('.pane.shown .message-page .btn')].find(b => b.textContent == 'Open anyway').click()`
    );
    await t.ui.until(`document.querySelector('.tab.active .title').textContent == 'Station two'`);

    // Closing clears what you asked for, and nothing else.
    const { site } = t;
    await t.ui.until(`(localStorage.history || '').includes('/two')`);
    t.ui.close();
    await t.app.quit();
    t.ai.close();
    t = await start({ profile, args });
    assert.equal(
      await t.ui.eval(`JSON.parse(localStorage.history).filter(h => h.url.includes('/one')).length`),
      0
    );
    assert.ok(await t.ui.eval(`JSON.parse(localStorage.settings).foreignCookies`));
    assert.equal(
      await t.app.inMain(`electron.session.defaultSession.cookies.get({}).then(c => c.length)`),
      0
    );
    await t.stop();
    site.close();
    fs.rmSync(profile, { recursive: true, force: true });
  });

  test('shortcuts, buttons, the home page and the look can be changed', async () => {
    const t = await start();
    await t.settings('shortcuts');
    const record = async (label, init) => {
      await t.click(`[aria-label="Change keys for ${label}"]`);
      await t.ui.eval(
        `window.dispatchEvent(new KeyboardEvent('keydown', { ${mac ? 'metaKey' : 'ctrlKey'}: true, bubbles: true, cancelable: true, ${init} }))`
      );
    };
    await record('New tab', `key: 'w', code: 'KeyW'`);
    await t.ui.until(
      `[...document.querySelectorAll('.toast')].some(n => n.textContent.includes('already used for “Close tab”'))`
    );
    await t.ui.eval(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', code: 'KeyU', shiftKey: true, ${mac ? 'metaKey' : 'ctrlKey'}: true }))`
    );
    await t.ui.until(
      `/U/.test(document.querySelector('[aria-label="Change keys for New tab"]').textContent)`
    );
    await sleep(100);
    const tabs = await t.ui.eval(`document.querySelectorAll('.tab').length`);
    await t.app.press('window', 'T', [MOD]);
    await t.app.press('window', 'U', [MOD, 'shift']);
    await t.ui.until(`document.querySelectorAll('.tab').length == ${tabs + 1}`);
    assert.equal(
      await t.app.inMain(
        `electron.Menu.getApplicationMenu().items.find(i => i.label == 'File').submenu.items.find(i => i.label == 'New tab').accelerator`
      ),
      'CommandOrControl+Shift+U'
    );

    await t.app.inMain(
      `electron.dialog.showOpenDialog = async () => ({ filePaths: ['${path.join(__dirname, '../../src/static/icon.png')}'] }); 1`
    );
    await t.settings('look');
    await t.ui.eval(
      `(() => { const s = document.querySelector('[aria-label="Chat button"]'); s.value = 'never'; s.dispatchEvent(new Event('change')); const c = document.querySelector('[aria-label="Your own CSS"]'); c.value = '#titlebar { opacity: 0.5; }'; c.dispatchEvent(new Event('change')); const h = document.querySelector('[aria-label="Any color"]'); h.value = 130; h.dispatchEvent(new Event('input')); })()`
    );
    await t.click('.settings-page [aria-label="Skills"]');
    await t.click('.settings-page [aria-label="Choose picture"]');
    await t.ui.until(
      `document.querySelector('#frame.pictured:not(.no-skills)') && document.querySelector('.chat-button').hidden && document.documentElement.style.getPropertyValue('--hue') == '130'`
    );
    assert.equal(
      await t.ui.eval(`getComputedStyle(document.querySelector('#titlebar')).opacity`),
      '1',
      'Settings stays usable whatever the CSS says'
    );
    await t.key('Escape');
    await t.ui.until(`getComputedStyle(document.querySelector('#titlebar')).opacity == '0.5'`);
    await t.stop();
  });
});
