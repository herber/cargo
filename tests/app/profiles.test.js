'use strict';
// The same website in two profiles is two different visitors.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { start } = require('./start');

describe('profiles', { concurrency: 1, timeout: 300000 }, () => {
  test('two profiles share no cookies, cache or stored data, not even for icons', async () => {
    const icons = [];
    let sent = 0;
    const server = http.createServer((req, res) => {
      const { pathname } = new URL(req.url, 'http://x');
      if (pathname == '/icon.png') {
        icons.push(req.headers.cookie || '');
        res.setHeader('set-cookie', 'icon=1; max-age=9999; SameSite=None; Secure');
        res.setHeader('content-type', 'image/png');
        return res.end(
          Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
            'base64'
          )
        );
      }
      if (pathname == '/kept.txt') {
        res.setHeader('cache-control', 'max-age=9999');
        return res.end(String(++sent));
      }
      if (pathname == '/worker.js') {
        res.setHeader('content-type', 'text/javascript');
        return res.end('');
      }
      res.setHeader('content-type', 'text/html');
      res.end(
        `<!doctype html><title>Station ${pathname.slice(1)}</title><link rel="icon" href="/icon.png">Hi`
      );
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const t = await start();
    try {
      const look = `(async () => {
        const base = await new Promise(done => { const r = indexedDB.open('who', 1); r.onupgradeneeded = () => r.result.createObjectStore('me'); r.onsuccess = () => done(r.result); });
        const read = await new Promise(done => { const r = base.transaction('me').objectStore('me').get('name'); r.onsuccess = () => done(r.result || null); });
        return JSON.stringify({ cookie: document.cookie, local: localStorage.who || null, session: sessionStorage.who || null, indexed: read, caches: await caches.keys(), workers: (await navigator.serviceWorker.getRegistrations()).length, kept: await (await fetch('/kept.txt')).text() });
      })()`;
      const sign = who => `(async () => {
        document.cookie = 'who=${who}; max-age=9999; SameSite=None; Secure';
        localStorage.who = sessionStorage.who = '${who}';
        const base = await new Promise(done => { const r = indexedDB.open('who', 1); r.onupgradeneeded = () => r.result.createObjectStore('me'); r.onsuccess = () => done(r.result); });
        await new Promise(done => { const tx = base.transaction('me', 'readwrite'); tx.objectStore('me').put('${who}', 'name'); tx.oncomplete = done; });
        await caches.open('${who}'); await navigator.serviceWorker.register('/worker.js');
        return 1;
      })()`;
      const empty = { cookie: '', local: null, session: null, indexed: null, caches: [], workers: 0 };
      const full = who => ({
        cookie: `who=${who}`,
        local: who,
        session: who,
        indexed: who,
        caches: [who],
        workers: 1
      });
      const see = async (page, wanted, kept) =>
        assert.deepEqual(JSON.parse(await page.eval(look)), { ...wanted, kept });

      await t.go(`${base}/first`, 'Station first');
      const first = await t.page('/first');
      await see(first, empty, '1');
      await first.eval(sign('first'));
      await see(first, full('first'), '1');

      await t.settings('profiles');
      await t.ui.eval(
        `[...document.querySelectorAll('.settings-page .btn')].find(b => b.textContent == 'Add profile').click()`
      );
      await t.key('Escape');
      await t.click('#profile');
      await t.ui.eval(
        `[...document.querySelectorAll('.menu button')].find(b => b.textContent.includes('Profile 2')).click()`
      );
      await t.ui.until(`document.querySelector('.pane.shown .home-page')`);
      await t.go(`${base}/second`, 'Station second');
      const second = await t.page('/second');
      await see(second, empty, '2');
      await second.eval(sign('second'));
      await see(second, full('second'), '2');
      await see(first, full('first'), '1');

      // A window a website opens belongs to the same profile.
      await second.eval(`window.open('/popup', '', 'width=300,height=300'); 1`);
      const popup = await t.app.target(x => x.url.endsWith('/popup'));
      await popup.until(`document.cookie == 'who=second'`);
      popup.close();

      await t.ui.until(`document.querySelector('.tab.active .favicon img')`);
      const mine = `electron.session.defaultSession.cookies.get({ name: 'icon' }).then(c => c.length)`;
      assert.equal(await t.app.inMain(mine), 0, 'the icon leaves nothing in the first profile');
      assert.deepEqual([...new Set(icons)], [''], 'and is asked for without cookies');
      first.close();
      second.close();
    } finally {
      await t.stop();
      server.closeAllConnections();
      server.close();
    }
  });

  test('switching profiles and submitting a search keeps each profile usable', async () => {
    const t = await start();
    const search = async text => {
      await t.go(text);
      await t.ui.until(
        `document.querySelector('#titlebar .address .url').textContent.includes(${JSON.stringify(`google.com/search?q=${encodeURIComponent(text)}`)})`
      );
    };
    const switchTo = async name => {
      await t.click('#profile');
      await t.ui.eval(
        `[...document.querySelectorAll('.menu button')].find(b => b.textContent.includes(${JSON.stringify(name)})).click()`
      );
      await t.ui.until(`document.querySelector('#profile span').textContent == ${JSON.stringify(name)}`);
    };
    try {
      await t.settings('profiles');
      await t.ui.eval(
        `[...document.querySelectorAll('.settings-page .btn')].find(b => b.textContent == 'Add profile').click()`
      );
      await t.key('Escape');

      await switchTo('Profile 2');
      await search('cargo profile switch regression');
      await switchTo('Personal');
      await search('cargo default profile search regression');
      await switchTo('Profile 2');
      await t.ui.until(
        `document.querySelector('#titlebar .address .url').textContent.includes('cargo%20profile%20switch%20regression')`
      );
    } finally {
      await t.stop();
    }
  });

  test('a native sidebar swipe advances exactly one profile', async () => {
    const t = await start();
    try {
      await t.settings('profiles');
      await t.ui.eval(
        `[...document.querySelectorAll('.settings-page .btn')].find(b => b.textContent == 'Add profile').click()`
      );
      await t.ui.eval(
        `[...document.querySelectorAll('.settings-page .btn')].find(b => b.textContent == 'Add profile').click()`
      );
      await t.key('Escape');
      await t.menu('Tabs in sidebar');
      await t.app.inMain(
        `electron.webContents.getAllWebContents().find(c => c.getType() == 'window').send('profile-swipe', 'left'); 1`
      );
      await t.ui.until(`document.querySelector('#profile span').textContent == 'Profile 2'`);
    } finally {
      await t.stop();
    }
  });

  test('a new profile waits for extension startup before opening its first search', async () => {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-profile-extension-'));
    const extensionDir = path.join(profile, 'Extensions', 'profile-test', '1.0.0');
    fs.mkdirSync(path.dirname(extensionDir), { recursive: true });
    fs.cpSync(path.join(__dirname, '../fixtures/profile-extension'), extensionDir, { recursive: true });
    fs.writeFileSync(
      path.join(profile, 'Extensions', 'installed.json'),
      JSON.stringify([
        {
          id: 'profile-test',
          name: 'Cargo profile test extension',
          version: '1.0.0',
          dir: '1.0.0',
          on: true,
          network: false
        }
      ])
    );
    const t = await start({ profile });
    try {
      await t.settings('profiles');
      await t.ui.eval(
        `[...document.querySelectorAll('.settings-page .btn')].find(b => b.textContent == 'Add profile').click()`
      );
      await t.key('Escape');
      await t.click('#profile');
      await t.ui.eval(
        `[...document.querySelectorAll('.menu button')].find(b => b.textContent.includes('Profile 2')).click()`
      );
      await t.ui.until(`document.querySelector('#profile span').textContent == 'Profile 2'`);
      await t.go('extension profile startup regression');
      await t.ui.until(
        `document.querySelector('#titlebar .address .url').textContent.includes('google.com/search?q=extension%20profile%20startup%20regression')`
      );
      await new Promise(resolve => setTimeout(resolve, 15000));
      await t.ui.eval('1');
    } finally {
      await t.stop();
      fs.rmSync(profile, { recursive: true, force: true });
    }
  });
});
