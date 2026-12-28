'use strict';
// What stays between two starts, and what does not.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep } = require('../driver');
const { start, mac } = require('./start');

describe('sessions', { concurrency: 1, timeout: 300000 }, () => {
  test('tabs, groups and settings survive a restart, and wake up only when needed', async () => {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-test-'));
    let t = await start({ profile });
    const { site } = t;
    await t.go(`${site.base}/a`, 'Station a');
    await t.menu('New tab');
    await t.go(`${site.base}/b`, 'Station b');
    await t.tabMenu(0, 'New group with this tab');
    await t.menu('Tabs in sidebar');
    await t.ui.until(`document.querySelector('#frame.sidebar')`);
    await sleep(700);
    t.ui.close();
    await t.app.quit();
    t.ai.close();

    site.hits.length = 0;
    t = await start({ profile });
    await t.ui.until(
      `document.querySelectorAll('.tab').length == 2 && document.querySelector('#frame.sidebar') && document.querySelector('.tab-group')`
    );
    await t.ui.until(`document.querySelector('.tab.active .title').textContent == 'Station b'`);
    await sleep(500);
    assert.equal(site.hits.includes('/a'), false, 'the other tab stays asleep');
    await t.ui.eval(
      `[...document.querySelectorAll('.tab')].find(n => n.querySelector('.title').textContent == 'Station a').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))`
    );
    await t.ui.until(`document.querySelector('webview[src$="/a"]')`);
    await t.stop();
    site.close();
    fs.rmSync(profile, { recursive: true, force: true });
  });

  test('tabs and history from the previous version are kept', async () => {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-test-'));
    let t = await start({ profile });
    await t.ui.eval(`(() => {
      localStorage.setItem('tabs', JSON.stringify(['file:///x/src/pages/home.html#light', '${t.site.base}/old']));
      localStorage.setItem('history', JSON.stringify([{ url: '${t.site.base}/old', title: 'Old visit', timestamp: 1, id: 1 }]));
      Storage.prototype.setItem = () => {};
    })()`);
    t.ui.close();
    await t.app.quit();
    t.ai.close();
    const { site } = t;
    t = await start({ profile });
    await t.ui.until(`document.querySelectorAll('.tab').length == 2`);
    await t.ui.until(`document.querySelector('.tab.active .title').textContent == 'Station old'`);
    await t.menu('Open history');
    await t.ui.until(`document.querySelector('.panel').textContent.includes('Old visit')`);
    await t.stop();
    site.close();
    fs.rmSync(profile, { recursive: true, force: true });
  });

  test('incognito leaves nothing behind, and profiles do not share cookies', async () => {
    const t = await start();
    await t.go(`${t.site.base}/cookie`, 'Station cookie');
    const page = await t.page('/cookie');
    await page.eval(`document.cookie = 'who=me; max-age=9999'`);
    page.close();

    await t.settings('profiles');
    await t.ui.eval(
      `[...document.querySelectorAll('.settings-page .btn')].find(b => b.textContent == 'Add profile').click()`
    );
    await t.key('Escape');
    await t.click('#profile');
    await t.ui.eval(
      `[...document.querySelectorAll('.menu button')].find(b => b.textContent.includes('Profile 2')).click()`
    );
    await t.ui.until(
      `document.querySelectorAll('.tab').length == 1 && document.querySelector('.pane.shown .home-page')`
    );
    await t.go(`${t.site.base}/other`, 'Station other');
    const other = await t.page('/other');
    assert.equal(await other.eval('document.cookie'), '');
    other.close();

    await t.ui.until(`localStorage.history.includes('/other') && localStorage.tabs.includes('/other')`);
    await sleep(700);
    const before = await t.ui.eval(`JSON.stringify([localStorage.history, localStorage.tabs])`);
    await t.menu('New incognito window');
    const dark = await t.app.target(x => x.url.includes('window=incognito'));
    await dark.until(`document.querySelector('.pane.shown .command-input')`);
    await dark.eval(
      `(() => { const i = document.querySelector('.command-input'); i.value = '${t.site.base}/secret'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); })()`
    );
    await dark.until(`document.querySelector('.tab.active .title').textContent == 'Station secret'`);
    await sleep(600);
    assert.equal(await t.ui.eval(`JSON.stringify([localStorage.history, localStorage.tabs])`), before);
    dark.close();
    await t.stop();
  });

  test('the setup imports from another browser and remembers every choice', async () => {
    const { DatabaseSync } = require('node:sqlite');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-test-'));
    const root = path.join(home, 'config');
    const chrome = path.join(root, mac ? 'Google/Chrome/Default' : 'google-chrome/Default');
    const firefox = path.join(
      root,
      mac ? 'Firefox/Profiles/abcdefgh.default' : '../.mozilla/firefox/abcdefgh.default'
    );
    fs.mkdirSync(chrome, { recursive: true });
    fs.mkdirSync(firefox, { recursive: true });
    fs.writeFileSync(
      path.join(chrome, 'Bookmarks'),
      JSON.stringify({
        roots: {
          bookmark_bar: {
            type: 'folder',
            children: [
              { type: 'url', name: 'Kept', url: 'https://kept.example/' },
              { type: 'url', name: 'Bad', url: 'javascript:alert(1)' }
            ]
          },
          sync: null
        }
      })
    );
    let db = new DatabaseSync(path.join(chrome, 'History'));
    db.exec(
      `CREATE TABLE urls (url, title, last_visit_time INTEGER, hidden); INSERT INTO urls VALUES ('https://was.example/', 'Was here', ${Date.UTC(2026, 0, 2) + 11644473600000}000, 0)`
    );
    db.close();
    db = new DatabaseSync(path.join(firefox, 'places.sqlite'));
    db.exec(`CREATE TABLE moz_places (id, url, title, last_visit_date INTEGER, hidden); CREATE TABLE moz_bookmarks (type, fk, title, parent, position);
      INSERT INTO moz_places VALUES (1, 'https://fox.example/', 'Fox', ${Date.UTC(2026, 0, 3)}000, 0), (2, 'https://kept.example/', 'Kept', NULL, 0); INSERT INTO moz_bookmarks VALUES (1, 1, 'Fox', 1, 0), (1, 2, 'Kept too', 1, 1)`);
    db.close();

    const t = await start();
    await t.app.inMain(
      `process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('${path.join(__dirname, '../../src/main/import.js')}').place.root = '${root}'; 1`
    );
    await t.settings('general');
    await t.ui.until(`document.querySelector('.settings-page [aria-label="Open setup"]')`);
    await t.click('.settings-page [aria-label="Open setup"]');
    const next = title =>
      t.ui
        .eval(`document.querySelector('#onboarding footer .primary').click()`)
        .then(
          () => title && t.ui.until(`document.querySelector('#onboarding h1').textContent == '${title}'`)
        );
    await next('Bring your things');
    await t.ui.until(`document.querySelectorAll('#onboarding .setting').length == 3`);
    const note = n => `document.querySelectorAll('#onboarding .setting small')[${n}].textContent`;
    await t.click('#onboarding [aria-label="Import from Chrome"]');
    await t.ui.until(`${note(0)} == 'Added 1 bookmark and 1 history entry'`);
    await t.click('#onboarding [aria-label="Import from Firefox"]');
    await t.ui.until(`${note(1)} == 'Added 1 bookmark and 1 history entry'`);
    await t.ui.until(
      `JSON.parse(localStorage.history || '[]').length == 2 && JSON.parse(localStorage.bookmarks).length == 2`
    );
    const [first] = JSON.parse(await t.ui.eval('localStorage.history'));
    assert.deepEqual([first.title, first.timestamp], ['Fox', Date.UTC(2026, 0, 3)]);

    await next('Make it yours');
    await t.ui.eval(
      `[...document.querySelectorAll('#onboarding .look')].find(b => b.textContent == 'Dark').click()`
    );
    await t.ui.until(`document.documentElement.classList.contains('dark')`);
    await next('Someone to ask');
    await next('How do you travel?');
    await t.click('#onboarding [aria-label="I build websites"]');
    await next('Five keys run Cargo');
    await next();
    await t.ui.until(
      `!document.querySelector('#onboarding') && !document.querySelector('.develop-button').hidden`
    );

    // Clearing website data must not touch what Cargo itself remembers.
    await t.go(`${t.site.base}/crumbs`, 'Station crumbs').catch(async () => {
      await t.menu('New tab');
      await t.go(`${t.site.base}/crumbs`, 'Station crumbs');
    });
    const page = await t.page('/crumbs');
    await page.eval(`document.cookie = 'a=1; max-age=999'; localStorage.b = 2`);
    await t.app.inMain(`electron.dialog.showMessageBox = async () => ({ response: 1 }); 1`);
    await t.settings('privacy');
    await t.click('.settings-page [aria-label="Clear cookies and website data"]');
    await t.ui.until(`[...document.querySelectorAll('.toast')].some(n => n.textContent.includes('cleared'))`);
    await sleep(500);
    await page.eval(`location.reload()`).catch(() => {});
    await page.until(`document.cookie == '' && localStorage.b === undefined`);
    await t.ui.until(
      `JSON.parse(localStorage.bookmarks).length == 2 && JSON.parse(localStorage.settings).developer`
    );
    page.close();
    await t.stop();
    fs.rmSync(home, { recursive: true, force: true });
  });
});
