'use strict';
// Extensions from both stores and from a folder.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const servers = require('../servers');
const { sleep } = require('../driver');
const { zip, crx } = require('../packages');
const { start } = require('./start');

describe('extensions', { concurrency: 1, timeout: 300000 }, () => {
  test('Chrome and Firefox extensions install after a question, run, and can be removed', async () => {
    const mark = name => `document.documentElement.dataset.${name} = 'yes';`;
    const chrome = crx({
      'manifest.json': {
        manifest_version: 3,
        name: 'Three',
        version: '1.0',
        action: { default_title: 'Three here', default_popup: 'p.html' },
        permissions: ['tabs'],
        background: { service_worker: 'bg.js' },
        content_scripts: [{ matches: ['<all_urls>'], js: ['c.js'] }]
      },
      'bg.js': `chrome.runtime.onMessage.addListener((m, s, answer) => { chrome.tabs.query({ active: true }, tabs => { chrome.action.setBadgeText({ text: String(tabs.length) }); answer(tabs[0].title); }); return true; });`,
      'c.js': `${mark('three')} addEventListener('load', () => chrome.runtime.sendMessage('?', t => { document.documentElement.dataset.asked = t; }));`,
      'p.html': '<!doctype html><title>Popup</title><p>All aboard</p>'
    });
    const forged = Buffer.from(chrome.data);
    forged[forged.length - 40] ^= 1;
    const firefox = zip({
      'manifest.json': `{ // comments are allowed\n "manifest_version": 2, "name": "__MSG_name__", "default_locale": "en", "version": "2.0", "browser_specific_settings": { "gecko": { "id": "a@b" } }, "permissions": ["storage", "tabs", "https://*.example.com/*"], "background": { "scripts": ["bg.js"] }, "content_scripts": [{ "matches": ["<all_urls>"], "js": ["c.js"] }] }`,
      '_locales/en/messages.json': { name: { message: 'Fox' } },
      'bg.js': `browser.runtime.onMessage.addListener(async m => { await browser.storage.local.set({ m }); return (await browser.storage.local.get('m')).m + ' back'; });`,
      'c.js': `browser.runtime.sendMessage('there and').then(t => { document.documentElement.dataset.fox = t; });`
    });
    const store = await servers.stores({
      [`/chrome/${chrome.id}`]: chrome.data,
      [`/chrome/${'a'.repeat(32)}`]: chrome.data,
      '/chrome/forged': forged,
      '/fox.xpi': firefox,
      '/firefox/fox': base =>
        JSON.stringify({
          type: 'extension',
          current_version: {
            version: '2.0',
            file: {
              url: `${base}/fox.xpi`,
              hash: `sha256:${crypto.createHash('sha256').update(firefox).digest('hex')}`
            }
          }
        }),
      '/firefox/wrong': base =>
        JSON.stringify({
          type: 'extension',
          current_version: { version: '2.0', file: { url: `${base}/fox.xpi`, hash: 'sha256:00' } }
        })
    });
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-test-'));
    let t = await start({ profile });
    const setup = forgedId =>
      t.app.inMain(`(() => {
      const { sources } = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('${path.join(__dirname, '../../src/main/extensions')}');
      sources.chrome = id => '${store.base}/chrome/' + (id == '${forgedId}' ? 'forged' : id); sources.firefox = slug => '${store.base}/firefox/' + slug;
      globalThis.asked = []; globalThis.reply = 1; electron.dialog.showMessageBox = async (w, o) => { asked.push(o.message + o.detail); return { response: reply }; }; return 1; })()`);
    await setup('');
    const add = async address => {
      await t.type('.panel .setting .field', address);
      await t.key('Enter');
    };
    const toast = text =>
      t.ui.until(
        `[...document.querySelectorAll('.toast')].some(n => n.textContent.includes(${JSON.stringify(text)}))`
      );
    await t.go(`${t.site.base}/one`, 'Station one');
    await t.menu('Extensions');

    await add('https://example.com/detail/x');
    await toast('Paste the address');
    await add('a'.repeat(32));
    await toast('signature of this extension is not valid');
    await add('https://addons.mozilla.org/en-US/firefox/addon/wrong/');
    await toast('does not match');
    await setup(chrome.id);
    await add(`https://chromewebstore.google.com/detail/three/${chrome.id}`);
    await t.ui.until(
      `[...document.querySelectorAll('.toast')].filter(n => n.textContent.includes('signature')).length > 1`
    );
    await setup('');
    assert.deepEqual(await t.app.inMain('asked'), [], 'nothing unverified is ever offered');

    await t.app.inMain('reply = 0');
    await add(`https://chromewebstore.google.com/detail/three/${chrome.id}`);
    await t.ui.until('1');
    for (let i = 0; i < 100 && !(await t.app.inMain('asked.length')); i++) await sleep(20);
    assert.match(
      (await t.app.inMain('asked'))[0],
      /Three[\s\S]*everything on every website[\s\S]*addresses and titles/
    );
    await sleep(100);
    assert.deepEqual(fs.existsSync(path.join(profile, 'Extensions')), false, 'no means no');

    await t.app.inMain('reply = 1');
    await add(`https://chromewebstore.google.com/detail/three/${chrome.id}?hl=en`);
    await toast('Three added');
    await add('https://addons.mozilla.org/en-US/firefox/addon/fox/');
    await toast('Fox added');
    assert.equal(await t.ui.eval(`document.querySelectorAll('.panel .switch').length`), 2);
    await t.key('Escape');
    await t.click('#titlebar .reload');
    const check = async () => {
      const page = await t.page('/one');
      await page
        .until(
          `document.documentElement.dataset.three && document.documentElement.dataset.fox && document.documentElement.dataset.asked`
        )
        .catch(async err => {
          throw new Error(
            (await page.eval(`JSON.stringify({ ...document.documentElement.dataset })`)) + t.app.output()
          );
        });
      const seen = await page.eval(`JSON.stringify({ ...document.documentElement.dataset })`);
      page.close();
      return JSON.parse(seen);
    };
    assert.deepEqual(await check(), { three: 'yes', fox: 'there and back', asked: 'Station one' });
    await t.ui.until(
      `document.querySelector('.extension i') && document.querySelector('.extension i').textContent == '1'`
    );
    await t.click('.extension');
    const popup = await t.app.target(x => x.url.endsWith('/p.html'));
    await popup.until(`document.body && document.body.innerText.includes('All aboard')`);
    popup.close();

    // A new tab has no website, and the button works all the same
    await t.click('.new-tab');
    await t.ui.until(
      `document.querySelector('.tab.active .title').textContent == 'New Tab' && document.querySelector('.extension')`
    );
    await t.app.inMain(
      `electron.webContents.getAllWebContents().filter(c => c.getURL().endsWith('/p.html')).forEach(c => c.close()); 1`
    );
    for (let i = 0; i < 100 && (await t.app.list()).some(x => x.url.endsWith('/p.html')); i++)
      await sleep(20);
    await t.click('.extension');
    const again = await t.app.target(x => x.url.endsWith('/p.html'));
    await again.until(`document.body && document.body.innerText.includes('All aboard')`);
    again.close();
    assert.ok(
      await t.ui.eval(
        `document.querySelector('.pane.shown .home-page') && document.querySelector('#titlebar .back').disabled && document.querySelector('#titlebar .forward').disabled`
      ),
      'and it stays a new tab'
    );
    await t.go(`${t.site.base}/two`, 'Station two');
    await t.click('#titlebar .back');
    await t.ui.until(`document.querySelector('.pane.shown .home-page')`, 'nothing empty to go back to');
    await t.click('.tab.active .close');

    t.ui.close();
    await t.app.quit();
    t.ai.close();
    const { site } = t;
    t = await start({ profile });
    assert.equal((await check()).three, 'yes', 'they are there from the first page after a restart');
    await t.ui.until(`document.querySelector('.extension')`);
    await t.menu('Extensions');
    await t.ui.until(`document.querySelectorAll('.panel .switch').length == 2`);
    await t.ui.eval(`document.querySelector('.panel [title=Remove]').click()`);
    await t.ui.until(
      `document.querySelectorAll('.panel .switch').length == 1 && !document.querySelector('.extension')`
    );
    assert.equal(fs.existsSync(path.join(profile, 'Extensions', chrome.id)), false);
    await t.stop();
    site.close();
    store.close();
    fs.rmSync(profile, { recursive: true, force: true });
  });

  test('extensions run from a folder and reload', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-test-'));
    const write = (name, value) =>
      fs.writeFileSync(path.join(folder, name), typeof value == 'string' ? value : JSON.stringify(value));
    const t = await start();
    await t.go(`${t.site.base}/one`, 'Station one');
    await t.app.inMain(`electron.dialog.showOpenDialog = async () => ({ filePaths: ['${folder}'] }); 1`);
    const choose = async () => {
      await t.settings('developer');
      await t.click('.settings-page [aria-label="Choose extension folder"]');
    };
    const toast = text =>
      t.ui.until(
        `[...document.querySelectorAll('.toast')].some(n => n.textContent.includes(${JSON.stringify(text)}))`
      );
    await choose();
    await toast('no manifest.json');
    const manifest = {
      manifest_version: 3,
      name: 'Mine',
      version: '1',
      content_scripts: [{ matches: ['<all_urls>'], js: ['c.js'] }]
    };
    write('manifest.json', manifest);
    write('c.js', `document.documentElement.dataset.mine = 'one'`);
    await t.click('.settings-page [aria-label="Choose extension folder"]');
    await toast('Mine is running');
    write('c.js', `document.documentElement.dataset.mine = 'two'`);
    await t.ui.until(`document.querySelector('.panel [title="Reload from its folder"]')`);
    await t.click('.panel [title="Reload from its folder"]');
    await toast('Mine reloaded');
    const page = await t.page('/one');
    await page.eval('location.reload()').catch(() => {});
    await page.until(`document.documentElement.dataset.mine == 'two'`);
    page.close();
    await t.click('.panel [title=Remove]');
    await toast('Mine removed');
    assert.ok(fs.existsSync(path.join(folder, 'c.js')), 'your own folder is never deleted');
    await t.stop();
    fs.rmSync(folder, { recursive: true, force: true });
  });

  test('Cargo steps aside for an extension that watches the network, and says so', async () => {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-test-'));
    // As installed by an older Cargo, which did not keep track of this.
    const made = crx({
      'manifest.json': {
        manifest_version: 2,
        name: 'Blocker',
        version: '1',
        permissions: ['webRequest', 'webRequestBlocking', '<all_urls>'],
        background: { scripts: ['b.js'] }
      },
      'b.js': `chrome.webRequest.onBeforeRequest.addListener(d => ({ cancel: /unwanted/.test(d.url) }), { urls: ['<all_urls>'] }, ['blocking'])`
    });
    const packages = require('../../src/main/packages');
    const { files, key } = packages.uncrx(made.data, made.id);
    await packages.write(packages.fromChrome(files, key), path.join(profile, 'Extensions', made.id, '1'));
    fs.writeFileSync(
      path.join(profile, 'Extensions/installed.json'),
      JSON.stringify([
        {
          id: made.id,
          store: 'chrome',
          slug: made.id,
          version: '1',
          dir: '1',
          name: 'Blocker',
          powers: [],
          on: true,
          checked: Date.now()
        }
      ])
    );
    const t = await start({ profile, args: ['--host-resolver-rules=MAP * 127.0.0.1'] });
    const at = (host, rest) => `http://${host}:${t.site.port}${rest}`;
    const get = (page, url) =>
      page.eval(`fetch(${JSON.stringify(url)}, { mode: 'no-cors' }).then(() => 'came', () => 'stopped')`);

    await t.go(at('shop.example', '/one'), 'Station one');
    let page = await t.page('/one');
    assert.equal(await get(page, at('x.example', '/unwanted')), 'stopped', 'the extension blocks');
    assert.equal(await get(page, at('x.example', '/fine')), 'came');
    page.close();
    await t.settings('privacy');
    await t.ui.until(
      `/Blocker watches the network/.test((document.querySelector('.notice') || {}).textContent)`
    );
    await t.key('Escape');

    await t.ui.eval(`electronAPI.invoke('extension-toggle', '${made.id}', false).then(() => 1)`);
    await t.menu('New tab');
    await t.go(at('shop.example', '/two'), 'Station two');
    page = await t.page('/two');
    assert.equal(await get(page, at('static.hotjar.com', '/c')), 'stopped', 'Cargo is back');
    assert.equal(await get(page, at('x.example', '/unwanted')), 'came');
    page.close();
    await t.stop();
    fs.rmSync(profile, { recursive: true, force: true });
  });
});
