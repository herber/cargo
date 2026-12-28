'use strict';
// Cargo's accounts, against Supabase on this computer. Start it first:
// npx supabase start
const assert = require('node:assert/strict');
const { execFile } = require('child_process');
const { launch } = require('../driver');

const api = 'http://127.0.0.1:56321';
const base = `${api}/functions/v1/cargo`;
const up = async () => {
  try {
    return (await fetch(base, { method: 'POST', signal: AbortSignal.timeout(5000) })).status == 405;
  } catch (err) {
    return false;
  }
};
const sql = text =>
  new Promise((resolve, reject) =>
    execFile('docker', ['exec', 'supabase_db_cargo', 'psql', '-U', 'postgres', '-Atqc', text], (err, out) =>
      err ? reject(err) : resolve(out.trim())
    )
  );

const person = () => ({ email: `cargo-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() });
const ask = async (what, values = {}, token, ip = crypto.randomUUID()) => {
  const r = await fetch(base, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': ip,
      ...(token ? { 'x-cargo-session': token } : {})
    },
    body: JSON.stringify({ ...values, do: what })
  });
  return { status: r.status, said: await r.json() };
};
const fails = async (answer, status, code) => {
  const { status: s, said } = await answer;
  assert.deepEqual([s, said.code], [status, code]);
};

const open = async () => {
  const app = await launch({
    env: { CARGO_CLOUD: base },
    args: ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
  });
  const ui = await app.ui();
  await ui.until(`document.querySelector('.tab')`);
  await ui.eval(`(() => { const b = document.querySelector('#onboarding button'); if (b) b.click(); })()`);
  const c = {
    app,
    ui,
    press: label =>
      ui.eval(
        `[...document.querySelectorAll('.pane.shown .account button')].find(b => b.textContent == ${JSON.stringify(label)}).click()`
      ),
    fill: (label, value) =>
      ui.eval(
        `document.querySelector('.pane.shown .account [aria-label^=${JSON.stringify(label)}]').value = ${JSON.stringify(value)}`
      ),
    says: text =>
      ui.until(
        `document.querySelector('.pane.shown .account').textContent.includes(${JSON.stringify(text)})`
      ),
    has: name =>
      ui.until(
        `[...document.querySelectorAll('.pane.shown .account button')].some(b => b.textContent == ${JSON.stringify(name)})`
      ),
    toggle: label =>
      ui.eval(
        `document.querySelector('.pane.shown .settings-page [aria-label=${JSON.stringify(label)}]').click()`
      ),
    section: async id => {
      await ui.eval(
        `document.querySelector('.pane.shown .settings-page') || (document.querySelector('#menu-button').click(), [...document.querySelectorAll('.menu button')].find(b => b.textContent.includes('Settings')).click())`
      );
      await ui.until(`document.querySelector('.pane.shown [data-section=${id}]')`);
      await ui.eval(`document.querySelector('.pane.shown [data-section=${id}]').click()`);
    },
    enter: async who => {
      await c.section('account');
      await c.fill('Email', who.email);
      await c.fill('Password', who.password);
      await c.press('Sign in');
      await c.has('Sync now');
      await c.done();
    },
    done: () => c.says('Up to date'),
    sync: async () => {
      await c.section('account');
      await ui.until(
        `[...document.querySelectorAll('.pane.shown .account button')].some(b => b.textContent == 'Sync now' && !b.disabled)`
      );
      await c.press('Sync now');
      await c.done();
    },
    stop: async () => {
      const { logs } = ui;
      ui.close();
      await app.quit();
      assert.deepEqual(logs, [], 'the interface never throws');
    }
  };
  return c;
};

module.exports = { api, base, up, sql, person, ask, fails, open };
