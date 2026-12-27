'use strict';
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./start');

describe('Studio', { concurrency: 1, timeout: 300000 }, () => {
  let t;
  before(async () => {
    t = await start();
    await t.go(`${t.site.base}/studio`, 'Station studio');
  });
  after(() => t.stop());

  test('provider-created decks can be presented and landing pages are sandboxed', async () => {
    t.ai.state.reply = `Created it.\n\n\`\`\`cargo-slides
{"title":"Cargo pitch","slides":[{"title":"Cargo pitch","body":["A focused browser"]},{"title":"The idea","body":["Work without browser clutter"]}]}
\`\`\``;
    await t.click('.chat-button');
    await t.say('Create a pitch deck for Cargo');
    assert.match(t.ai.requests.at(-1).body.system, /Cargo will render and export this editable deck/);
    assert.equal(await t.ui.eval(`document.querySelector('.compatibility').open`), true);
    await t.click('.compatibility summary');
    assert.equal(await t.ui.eval(`document.querySelector('.compatibility').open`), false);
    await t.click('.compatibility summary');
    await t.click('.artifacts button');
    await t.ui.until(`document.querySelector('.deck-stage')`);
    assert.equal(await t.ui.eval(`document.querySelector('.deck-content h2').textContent`), 'Cargo pitch');
    await t.key('Escape');

    t.ai.state.reply =
      'Done.\n\n```html\n<!doctype html><h1>Safe landing page</h1><script>window.pwned = true</script>\n```';
    await t.say('Create a landing page for Cargo');
    await t.ui.eval(
      `[...document.querySelectorAll('.artifacts button')].find(b => /Preview/.test(b.textContent)).click()`
    );
    await t.ui.until(`document.querySelector('.studio-frame[sandbox]')`);
    assert.equal(await t.ui.eval(`document.querySelector('.studio-frame').getAttribute('sandbox')`), '');
    await t.key('Escape');
    t.ai.state.reply = null;
  });

  test('Studio has a documentation tab and safe starter prompts', async () => {
    await t.app.inMain(
      `electron.BrowserWindow.getAllWindows()[0].webContents.send('shortcut', 'studio-open'); 1`
    );
    await t.ui.until(`document.querySelector('.studio-page')`);
    assert.match(await t.ui.eval(`document.querySelector('.studio-page').textContent`), /BigSip/);
    await t.click('.studio-cards button');
    assert.match(await t.ui.eval(`document.querySelector('.composer textarea').value`), /Create an image/);
  });
});
