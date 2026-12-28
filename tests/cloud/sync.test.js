'use strict';
// Accounts and sync, in two copies of the app.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { sleep } = require('../driver');
const { up, sql, person, open } = require('./start');

test('accounts and sync', { timeout: 60000 }, async t => {
  if (!(await up())) return t.skip('start the local Supabase first');
  await sql('delete from cargo.tries');
  const site = http.createServer((q, s) => s.end('<title>Station</title>')).listen(0);
  const page = `http://localhost:${site.address().port}/`;
  const who = person();
  const [one, two] = await Promise.all([open(), open()]);
  t.after(() => {
    site.close();
    site.closeAllConnections();
  });
  const code = c =>
    c.ui.until(
      `document.querySelector('.pane.shown .account .code') && document.querySelector('.pane.shown .account .code').textContent`
    );

  // Sign up
  await one.section('account');
  await one.press('Create an account');
  await one.fill('Name', 'Casey');
  await one.fill('Email', who.email);
  await one.fill('Password', 'short');
  await one.press('Create account');
  await one.says('at least 10 characters');
  await one.fill('Password', who.password);
  await one.press('Create account');
  const recovery = await code(one);
  await one.press('I kept it');
  await one.done();
  assert.equal(
    await one.ui.eval(
      `document.querySelector('.pane.shown .account').textContent.includes(${JSON.stringify(recovery)})`
    ),
    false,
    'shown once'
  );
  assert.equal(await one.ui.eval(`document.querySelector('[aria-label="Your name"]').value`), 'Casey');

  const saved = fs.readFileSync(path.join(one.app.profile, 'account'));
  assert.ok(!saved.includes('token') && !saved.includes(who.email), 'the session is encrypted on disk');
  assert.ok(
    !(await one.ui.eval(`JSON.stringify(localStorage) + document.documentElement.outerHTML`)).includes(
      'token'
    ),
    'and unknown to the interface'
  );

  // Something to keep, on both computers
  const visit = async (c, url) => {
    await c.ui.eval(
      `document.querySelector('#menu-button').click(); [...document.querySelectorAll('.menu button')].find(b => b.textContent.includes('New tab')).click()`
    );
    await c.ui.until(`document.querySelector('.pane.shown .command-input')`);
    await c.ui.eval(
      `(() => { const i = document.querySelector('.pane.shown .command-input'); i.focus(); i.value = ${JSON.stringify(url)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`
    );
    await c.ui.until(`document.querySelector('.tab.active .title').textContent == 'Station'`);
  };
  await Promise.all([visit(one, `${page}one`), visit(two, `${page}two`)]);
  for (const c of [one, two]) await c.ui.eval(`document.querySelector('#titlebar .star').click()`);
  await one.section('look');
  await one.ui.eval(`[...document.querySelectorAll('.look')].find(b => b.textContent == 'Dark').click()`);
  await one.section('developer');
  await one.toggle('Trust certificates on localhost');
  await one.sync();

  await two.enter(who);
  const marks = c =>
    c.ui.eval(
      `(() => { const s = [...document.querySelectorAll('#bookmarks button')].map(b => b.title.split('\\n').pop().split('/').pop()); return s.sort().join(); })()`
    );
  assert.equal(await marks(two), 'one,two', 'joining keeps both');
  assert.ok(
    await two.ui.eval(`document.documentElement.classList.contains('dark')`),
    'settings arrive and apply'
  );
  await two.section('developer');
  assert.equal(
    await two.ui.eval(`document.querySelector('[aria-label="Trust certificates on localhost"]').checked`),
    false,
    'some stay on their computer'
  );
  await one.sync();
  assert.equal(await marks(one), 'one,two');

  // Removing travels too
  await two.ui.eval(
    `[...document.querySelectorAll('.tab')].find(n => n.textContent.includes('Station')).dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); [...document.querySelectorAll('.tab')].find(n => n.textContent.includes('Station')).click()`
  );
  await two.ui.until(`document.querySelector('.tab.active .title').textContent == 'Station'`);
  await two.ui.eval(`document.querySelector('#titlebar .star').click()`);
  await two.sync();
  await one.sync();
  assert.equal(await marks(one), 'one');

  // History and tabs only once you say so
  const kinds = () =>
    sql(
      `select coalesce(string_agg(distinct kind, ',' order by kind), '') from cargo.items i join cargo.users u on u.id = i.owner_id where email = '${who.email}'`
    );
  const devices = () =>
    sql(
      `select count(*) from cargo.devices d join cargo.users u on u.id = d.owner_id where email = '${who.email}'`
    );
  assert.equal(await kinds(), 'bookmark,setting');
  assert.equal(await devices(), '0');
  await one.section('account');
  await one.toggle('History');
  await one.toggle('Open tabs');
  for (let i = 0; i < 100 && (await devices()) == '0'; i++) await sleep(50);
  assert.equal(await kinds(), 'bookmark,setting,visit');
  await two.section('look');
  await two.section('account');
  await two.ui.until(
    `document.querySelector('.other-tab') && document.querySelector('.other-tab').title.endsWith('/one')`
  );
  await one.toggle('Open tabs');
  for (let i = 0; i < 100 && (await devices()) != '0'; i++) await sleep(50);
  assert.equal(await devices(), '0', 'turning it off takes them out again');

  // A forgotten password
  await two.press('Sign out');
  await two.has('Forgot password');
  await two.press('Forgot password');
  who.password = crypto.randomUUID();
  await two.fill('Email', who.email);
  await two.fill('Recovery code', 'ABCDE-ABCDE-ABCDE-ABCDE');
  await two.fill('New password', who.password);
  await two.press('Save and sign in');
  await two.says('do not match');
  await two.fill('Recovery code', recovery);
  await two.press('Save and sign in');
  assert.notEqual(await code(two), recovery, 'a code works once');
  await two.press('I kept it');

  // The other computer notices, and is told. It may have found out by itself.
  if (
    (await one.ui.until(
      `(() => { const b = [...document.querySelectorAll('.pane.shown .account button')]; return b.some(x => x.textContent == 'Forgot password') ? 'out' : b.some(x => x.textContent == 'Sync now' && !x.disabled) && 'in'; })()`
    )) == 'in'
  )
    await one.press('Sync now');
  await one.has('Forgot password');

  // Delete everything
  await one.enter(who);
  await one.press('Delete');
  await one.fill('Your password', 'wrong');
  const sure = `[...document.querySelectorAll('.pane.shown .account form')].find(f => f.textContent.includes('gone for good'))`;
  const erase = password =>
    one.ui.eval(
      `(() => { const f = ${sure}; f.querySelector('input').value = ${JSON.stringify(password)}; f.querySelector('button').click(); })()`
    );
  await erase('wrong');
  await one.says('current password is not right');
  await erase(who.password);
  await one.has('Create an account');
  assert.equal(
    await sql(`select count(*) from cargo.users where email = '${who.email}'`),
    '0',
    'the account is gone'
  );
  await Promise.all([one.stop(), two.stop()]);
});
