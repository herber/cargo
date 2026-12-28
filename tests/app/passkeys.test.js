'use strict';
// Passkeys, from your phone and on this Mac.
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { sleep } = require('../driver');
const { start, mac } = require('./start');

describe('passkeys', { concurrency: 1, timeout: 300000, skip: !mac }, () => {
  let t;
  before(async () => {
    t = await start();
    await t.go(`${t.site.base}/one`, 'Station one');
  });
  after(() => t.stop());

  test('a passkey asks for your phone, and only for its own website', async () => {
    const old = await t.page('/one');
    await old.eval(`location.href = 'http://localhost:${t.site.port}/one'; 1`);
    old.close();
    await t.ui.until(`document.querySelector('.urlbar .domain').textContent.includes('localhost')`);
    const page = await t.page('/one');
    const shown = `document.querySelectorAll('.passkey').length`;
    const ask = (more = '', o = '') =>
      page.eval(
        `window.out = null; navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32)${o} }${more} }).then(() => { out = 'ok'; }, e => { out = e.name; }); 1`
      );
    assert.match(
      await page.eval(`String(navigator.credentials.get)`),
      /native code/,
      'websites see nothing unusual'
    );
    assert.equal(
      await page.eval(`PublicKeyCredential.getClientCapabilities().then(c => c.hybridTransport)`),
      true
    );
    await page.eval(`window.stop = new AbortController(); 1`);
    await ask(`, mediation: 'conditional', signal: stop.signal`);
    await sleep(150);
    assert.equal(await t.ui.eval(shown), 0, 'quiet while a page only offers one');
    await page.eval(`stop.abort(); 1`);

    await ask();
    await t.ui.until(`document.querySelector('.passkey .qr path')`);
    assert.match(
      await t.ui.eval(`document.querySelector('.passkey h1').textContent`),
      /Sign in to localhost/
    );
    await t.ui.eval(`document.querySelector('.passkey [title=Close]').click()`);
    await page.until(`window.out == 'NotAllowedError'`);
    assert.equal(await t.ui.eval(shown), 0);

    await page.eval(`window.stop = new AbortController(); 1`);
    await ask(', signal: stop.signal');
    await t.ui.until(`document.querySelector('.passkey')`);
    await page.eval(`stop.abort(); 1`);
    await page.until(`window.out == 'AbortError'`);
    await t.ui.until(`!document.querySelector('.passkey')`);

    await ask('', `, rpId: 'station.invalid'`);
    await page.until(`window.out`, 'Chromium refuses it');
    assert.equal(await page.eval(`out`), 'SecurityError');
    assert.equal(await t.ui.eval(shown), 0, 'another website’s passkey is never asked for');
    const belongs = (name, host) =>
      t.app.inMain(
        `process.getBuiltinModule('module').createRequire(electron.app.getAppPath() + '/x.js')('./src/main/passkey.js').belongs('${name}', '${host}')`
      );
    for (const [name, host, right] of [
      ['google.com', 'accounts.google.com', true],
      ['com', 'google.com', false],
      ['co.uk', 'shop.co.uk', false],
      ['github.io', 'me.github.io', false],
      ['oogle.com', 'google.com', false],
      ['google.com', 'google.com.evil.com', false],
      ['0.0.1', '127.0.0.1', false]
    ]) {
      assert.equal(await belongs(name, host), right, `${name} for ${host}`);
    }
    assert.equal(
      await t.ui.eval(
        `electronAPI.invoke('safari', 'file:///etc/hosts').then(() => 'opened', () => 'refused')`
      ),
      'refused'
    );
    page.close();
  });

  test('a passkey can stay on this Mac, behind your finger', async () => {
    const page = await t.page('/one');
    await t.app.inMain(
      `globalThis.asked = []; electron.systemPreferences.canPromptTouchID = () => true; electron.systemPreferences.promptTouchID = async why => { asked.push(why); if (globalThis.refuse) throw new Error('no'); }; 1`
    );
    assert.ok(await page.eval(`PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()`));
    const run = async (ask, press) => {
      await page.eval(
        `window.out = null; navigator.credentials.${ask}.then(c => { out = c.toJSON(); }, e => { out = { error: String(e) }; }); 1`
      );
      await t.ui.until(`document.querySelector('.passkey .here .primary')`);
      await press();
      await page.until('window.out');
      const out = await page.eval('out');
      assert.equal(out.error, undefined);
      return out;
    };
    const press = () => t.ui.eval(`document.querySelector('.passkey .here .primary').click()`);
    const made = await run(
      `create({ publicKey: { challenge: new Uint8Array(32), rp: { name: 'Station' }, user: { id: new Uint8Array(8).fill(1), name: 'conductor', displayName: 'C' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }] } })`,
      press
    );
    assert.equal(made.authenticatorAttachment, 'platform');
    const file = fs.readFileSync(path.join(t.app.profile, 'passkeys'));
    assert.equal(file.includes('conductor'), false, 'the file is encrypted');

    // No finger, no signature.
    await t.app.inMain(`globalThis.refuse = true; 1`);
    const used = await run(`get({ publicKey: { challenge: new Uint8Array(32).fill(9) } })`, async () => {
      await press();
      await t.ui.until(`/did not work/.test(document.querySelector('.passkey p').textContent)`);
      assert.equal(await page.eval('out'), null);
      await t.app.inMain(`globalThis.refuse = false; 1`);
      await press();
    });
    const buffer = text => Buffer.from(text, 'base64url');
    const { clientDataJSON, authenticatorData, signature, userHandle } = used.response;
    assert.equal(used.id, made.id);
    assert.deepEqual(buffer(userHandle), Buffer.alloc(8, 1));
    const hash = crypto.createHash('sha256').update(buffer(clientDataJSON)).digest();
    const key = crypto.createPublicKey({
      key: buffer(made.response.publicKey),
      type: 'spki',
      format: 'der'
    });
    assert.ok(
      crypto.verify('sha256', Buffer.concat([buffer(authenticatorData), hash]), key, buffer(signature))
    );
    assert.deepEqual(await t.app.inMain('asked'), [
      'save a passkey for localhost',
      'sign in to localhost',
      'sign in to localhost'
    ]);

    // Settings lists it, and deletes it when you say so twice.
    const list = `electronAPI.invoke('passkeys').then(l => l.length)`;
    assert.equal(await t.ui.eval(list), 1);
    await t.ui.eval(`electronAPI.invoke('passkeys').then(l => electronAPI.invoke('passkeys', l[0].id))`);
    assert.equal(await t.ui.eval(list), 0);
  });
});
