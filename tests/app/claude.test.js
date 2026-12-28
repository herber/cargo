'use strict';
// Claude using the browser, and the menu bar icon.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { sleep } = require('../driver');
const { start, mac } = require('./start');

describe('claude', { concurrency: 1, timeout: 300000 }, () => {
  const bridge = path.join(__dirname, '../../bridge/target/release/cargo-mcp');

  test(
    'Claude, Codex and others can use the browser, but only when allowed',
    { skip: fs.existsSync(bridge) ? false : 'run `npm run bridge` first' },
    async () => {
      const t = await start();
      const child = spawn(bridge, { env: { CARGO_BROWSER_SOCKET: path.join(t.app.profile, 'claude.sock') } });
      let rest = '';
      const waiting = new Map();
      child.stdout.on('data', d => {
        const lines = (rest + d).split('\n');
        rest = lines.pop();
        for (const l of lines) {
          const m = JSON.parse(l);
          waiting.get(m.id)(m);
        }
      });
      let id = 0;
      const rpc = (method, params) =>
        new Promise(resolve => {
          waiting.set(++id, resolve);
          child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
        });
      const call = async (name, args = {}) => {
        const { result } = await rpc('tools/call', { name, arguments: args });
        return { bad: Boolean(result.isError), image: result.content[0].data, text: result.content[0].text };
      };
      const ref = (text, what) => Number(new RegExp(`\\[(\\d+)\\] ${what}`).exec(text)[1]);

      assert.equal(
        (
          await rpc('initialize', {
            protocolVersion: '2025-06-18',
            clientInfo: { name: 'codex-mcp-client', version: '1' }
          })
        ).result.protocolVersion,
        '2025-06-18'
      );
      assert.equal((await rpc('tools/list')).result.tools.length, 5);
      assert.match((await rpc('nonsense')).error.message, /Unknown/);
      const no = await call('tabs');
      assert.ok(no.bad && /turn on/.test(no.text), 'closed until you allow it');

      await t.settings('claude');
      await t.click('.settings-page [aria-label="Let AI apps use Cargo"]');
      await t.ui.until(`document.querySelectorAll('.settings-page [data-agent]').length == 5`);
      assert.ok(
        await t.ui.eval(
          `[...document.querySelectorAll('.settings-page [data-agent]')].every(a => a.querySelector('button') || a.dataset.agent == 'harness')`
        ),
        'each can be connected, or its command copied'
      );
      if (process.env.CARGO_SHOT) await t.ui.shot(process.env.CARGO_SHOT);
      await t.key('Escape');
      const socket = path.join(t.app.profile, 'claude.sock');
      for (let i = 0; i < 100 && !fs.existsSync(socket); i++) await sleep(20);
      assert.equal(fs.statSync(socket).mode & 0o777, 0o600, 'only you can connect');

      const form = await call('open', { url: `${t.site.base}/form` });
      assert.match(form.text, /^Tickets\n[\s\S]*# Tickets\nWhere to\?/);
      assert.doesNotMatch(form.text, /hunter2|invisible words/);
      assert.equal(await t.ui.eval(`document.querySelector('.claude-here').hidden`), false, 'you see it');
      assert.match(await t.ui.eval(`document.querySelector('.claude-here').textContent`), /^Codex is here/);

      const more = await call('act', {
        steps: [{ do: 'click', ref: ref(form.text, 'button "Show platform"') }]
      });
      assert.match(more.text, /Changed[\s\S]*Platform 9 trusted/);
      assert.ok(more.text.length < 300, 'only the change comes back');
      const under = await call('act', { steps: [{ do: 'click', ref: ref(form.text, 'button "Under"') }] });
      assert.ok(under.bad && /covered by div "Cookie wall"/.test(under.text));

      const sent = await call('act', {
        steps: [
          { do: 'type', ref: ref(form.text, 'field "Name'), text: 'Ada Ü' },
          { do: 'choose', ref: ref(form.text, 'choice'), text: 'second class' },
          { do: 'click', ref: ref(form.text, 'checkbox') },
          { do: 'type', ref: ref(form.text, 'field "Secret'), text: '42', enter: true }
        ]
      });
      assert.match(sent.text, /^Sent\n[\s\S]*Got who=Ada Ü pin=42 class=2 window=on/, sent.text);
      assert.match((await call('act', { steps: [{ do: 'back' }] })).text, /^Tickets/);
      const gone = await call('act', { steps: [{ do: 'click', ref: 9999 }] });
      assert.ok(gone.bad && /Step 1/.test(gone.text));

      await call('open', { url: `${t.site.base}/two`, new_tab: true });
      const list = (await call('tabs')).text;
      assert.match(list, /^\* tab \d+: Station two/m);
      assert.match(list, /^ {2}tab \d+: Tickets/m);
      assert.match((await call('read', { tab: 1 })).text, /^Tickets/);
      assert.match((await call('tabs')).text, /\* tab 2/, 'reading does not switch tabs');
      assert.equal(Buffer.from((await call('screenshot')).image, 'base64').readUInt16BE(0), 0xffd8);
      assert.ok((await call('open', { url: 'file:///etc/passwd' })).bad);
      assert.doesNotMatch((await call('tabs', { close: 1 })).text, /Tickets/);

      await t.click('.claude-here');
      for (let i = 0; i < 100 && fs.existsSync(socket); i++) await sleep(20);
      assert.ok((await call('tabs')).bad, 'and you can stop it');
      child.kill();
      await t.stop();
    }
  );

  test('the menu bar icon lists the tabs', { skip: !mac }, async () => {
    const t = await start();
    await t.go(`${t.site.base}/one`, 'Station one');
    const tray = `process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('${path.join(__dirname, '../../src/main/tray.js')}')`;
    for (let i = 0; i < 100 && !(await t.app.inMain(`${tray}.shown()`)); i++) await sleep(30);
    assert.equal(await t.app.inMain(`${tray}.shown()`), true);
    const items = await t.app.inMain(
      `${tray}.menu().then(m => m.items.map(i => i.label + (i.icon ? '' : ' (no icon)')))`
    );
    assert.ok(
      items.includes('Station one') &&
        items.includes('Quit Cargo') &&
        !items.some(i => i.trim() && i != ' (no icon)' && i.includes('(no icon)')),
      items.join()
    );
    await t.app.inMain(
      `${tray}.menu().then(m => { m.items.find(i => i.label == 'New Tab').click(); return 1; })`
    );
    await t.ui.until(`document.querySelectorAll('.tab').length == 2`);
    await t.settings('general');
    await t.click('.settings-page [aria-label="Show in the menu bar"]');
    await sleep(100);
    assert.equal(await t.app.inMain(`${tray}.shown()`), false);
    await t.stop();
  });
});
