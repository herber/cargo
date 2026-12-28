'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./start');

test('tabs can be reordered or Shift-dragged into a group', { timeout: 300000 }, async () => {
  const t = await start();
  await t.go(`${t.site.base}/one`, 'Station one');
  await t.click('.new-tab');
  await t.go(`${t.site.base}/two`, 'Station two');
  const drag = (from, to, shift = false) =>
    t.ui.eval(`(() => {
      const tabs = [...document.querySelectorAll('.tabs-bar > .tab')];
      const data = new DataTransfer();
      tabs.find(tab => tab.textContent.includes(${JSON.stringify(from)})).dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: data, shiftKey: ${shift} }));
      const target = [...document.querySelectorAll('.tabs-bar .tab')].find(tab => tab.textContent.includes(${JSON.stringify(to)}));
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data, shiftKey: ${shift}, clientX: target.getBoundingClientRect().left + 2, clientY: target.getBoundingClientRect().top + 2 }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data, shiftKey: ${shift}, clientX: target.getBoundingClientRect().left + 2, clientY: target.getBoundingClientRect().top + 2 }));
    })()`);

  await drag('Station two', 'Station one');
  await t.ui.until(
    `[...document.querySelectorAll('.tabs-bar > .tab .title')].map(n => n.textContent).join() == 'Station two,Station one'`
  );
  await drag('Station one', 'Station two', true);
  await t.ui.until(`document.querySelector('.tab-group')`);
  assert.equal(await t.ui.eval(`document.querySelectorAll('.tab-group .tab').length`), 2);

  await t.tabMenu(0, 'Organize tabs with AI');
  await t.ui.until(`document.querySelector('.composer textarea').value.startsWith('/organize-tabs')`);
  const ids = await t.ui.eval(
    `[...document.querySelector('.composer textarea').value.matchAll(/<tab id="([^"]+)"/g)].map(m => m[1])`
  );
  t.ai.state.reply = `Suggested cleanup.\n\n\`\`\`cargo-tabs
{"groups":[{"name":"Research","tabs":["${ids[0]}","${ids[1]}"]}],"renames":[{"id":"${ids[0]}","name":"Project brief"}]}
\`\`\``;
  const before = await t.ui.eval(`document.querySelectorAll('.message').length`);
  await t.key('Enter');
  await t.ui.until(
    `document.querySelectorAll('.message').length > ${before} && !document.querySelector('.message.busy')`
  );
  await t.ui.eval(
    `[...document.querySelectorAll('.artifacts button')].find(b => /Apply/.test(b.textContent)).click()`
  );
  await t.ui.until(`document.querySelector('.tab .title').textContent == 'Project brief'`);
  t.ai.state.reply = null;
  await t.stop();
});
