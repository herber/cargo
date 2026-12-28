'use strict';
// A whole sign-in: a website, the code on screen, a phone and the real relay
// between them. The phone is another project's code, so it checks Cargo's.
// Needs the internet and Rust: npm run test:passkey
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { launch } = require('./driver');
const { site } = require('./servers');

const program = process.env.CARGO_PHONE || path.join(__dirname, 'phone/target/debug/phone');

test(
  'a passkey on a phone signs you in',
  { skip: process.platform != 'darwin', timeout: 60000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-phone-'));
    const beacon = path.join(dir, 'beacon');
    fs.writeFileSync(beacon, '');
    const web = await site();
    const app = await launch({
      env: { CARGO_NEARBY: path.join(__dirname, 'nearby.sh'), CARGO_BEACON: beacon }
    });
    try {
      const ui = await app.ui();
      await ui.until(`document.querySelector('#onboarding .skip')`);
      await ui.eval(
        `document.querySelector('#onboarding .skip').click(); electronAPI.receive('passkey', d => { if (d.code) window.code = d.code; }); 1`
      );
      await ui.until(`document.querySelector('.pane.shown .command-input')`);
      await ui.eval(
        `(() => { const i = document.querySelector('.pane.shown .command-input'); i.value = 'http://localhost:${web.port}/one'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`
      );
      // This Mac offers itself first when it can. Here it cannot.
      await app.inMain(`electron.systemPreferences.canPromptTouchID = () => false; 1`);
      const page = await app.target(t => t.type == 'webview' && t.url.endsWith('/one'));
      await page.until(`document.readyState == 'complete'`);

      const phone = async () => {
        await ui.until(`window.code`);
        const code = await ui.eval(`(() => { const c = code; delete window.code; return c; })()`);
        if (process.env.CARGO_SHOT) {
          const { data } = await ui.send('Page.captureScreenshot', { format: 'png' });
          fs.writeFileSync(process.env.CARGO_SHOT, Buffer.from(data, 'base64'));
        }
        const child = spawn(program, [path.join(dir, 'token'), code], {
          stdio: ['ignore', 'pipe', 'ignore']
        });
        child.stdout.on('data', d => fs.writeFileSync(beacon, `${'00'.repeat(20)}\n${d}`)); // a stranger's phone first
      };
      const run = async ask => {
        await page.eval(
          `window.out = null; navigator.credentials.${ask}.then(c => { out = { json: c.toJSON(), real: c instanceof PublicKeyCredential && c.response.clientDataJSON instanceof ArrayBuffer }; }, e => { out = { error: String(e) }; }); 1`
        );
        await phone();
        await page.until(`window.out`, 'an answer', 20000);
        fs.writeFileSync(beacon, '');
        const out = await page.eval(`out`);
        assert.equal(out.error, undefined);
        assert.ok(out.real);
        return out.json;
      };
      const buffer = text => Buffer.from(text, 'base64url');

      const made = await run(
        `create({ publicKey: { challenge: new Uint8Array(32).fill(7), rp: { name: 'Station' }, user: { id: new Uint8Array(8).fill(1), name: 'a', displayName: 'A' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }] } })`
      );
      assert.equal(JSON.parse(buffer(made.response.clientDataJSON)).type, 'webauthn.create');
      const key = crypto.createPublicKey({
        key: buffer(made.response.publicKey),
        format: 'der',
        type: 'spki'
      });

      const got = await run(
        `get({ publicKey: { challenge: new Uint8Array(32).fill(9), allowCredentials: [{ type: 'public-key', id: Uint8Array.fromBase64('${made.id}', { alphabet: 'base64url' }) }] } })`
      );
      const client = buffer(got.response.clientDataJSON);
      assert.deepEqual(JSON.parse(client), {
        type: 'webauthn.get',
        challenge: Buffer.alloc(32, 9).toString('base64url'),
        origin: `http://localhost:${web.port}`,
        crossOrigin: false
      });
      const signed = Buffer.concat([
        buffer(got.response.authenticatorData),
        crypto.createHash('sha256').update(client).digest()
      ]);
      assert.ok(
        crypto.verify('sha256', signed, key, buffer(got.response.signature)),
        'the signature is right'
      );
      assert.equal(await ui.eval(`document.querySelectorAll('.passkey').length`), 0, 'the window closes');
      page.close();
      ui.close();
    } finally {
      await app.quit();
      web.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
);
