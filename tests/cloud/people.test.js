'use strict';
// What the function in supabase/ allows, and to whom.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { api, up, sql, person, ask, fails } = require('./start');

test('the function keeps people apart', { timeout: 60000 }, async t => {
  if (!(await up())) return t.skip('start the local Supabase first');
  await sql('delete from cargo.tries');
  const [a, b] = [person(), person()];
  await fails(ask('create', { ...a, password: 'short' }), 400, 'short');
  await fails(ask('create', { ...a, email: 'nobody' }), 400, 'email');
  const [{ said: one }, { said: two }] = await Promise.all([
    ask('create', { ...a, name: 'Casey' }),
    ask('create', b)
  ]);
  assert.equal(one.user.name, 'Casey');
  assert.match(one.code, /^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/);
  await fails(ask('create', { ...a, email: a.email.toUpperCase() }), 409, 'taken');

  // Nothing readable is stored
  const saved = await sql(
    `select row_to_json(u)::text || (select string_agg(row_to_json(s)::text, '') from cargo.sessions s) from cargo.users u where email = '${a.email}'`
  );
  for (const secret of [
    a.password,
    one.token,
    one.code,
    one.code.replace(/-/g, ''),
    Buffer.from(one.token).toString('hex')
  ])
    assert.ok(!saved.includes(secret));

  // Only your own, and only signed in
  const row = { kind: 'skill', key: 'k', value: { mine: true } };
  assert.equal((await ask('push', { items: [row] }, one.token)).status, 200);
  assert.equal(
    (
      await ask(
        'tabs',
        { device: 'computer-1', name: 'Mac', tabs: [{ url: 'https://example.com' }] },
        one.token
      )
    ).status,
    200
  );
  assert.deepEqual((await ask('pull', { kind: 'skill' }, two.token)).said, []);
  assert.deepEqual((await ask('others', { device: 'x' }, two.token)).said, []);
  await ask('push', { items: [{ ...row, owner_id: one.user.id, value: { stolen: true } }] }, two.token);
  await ask('wipe', {}, two.token);
  const [kept] = (await ask('pull', { kind: 'skill' }, one.token)).said;
  assert.deepEqual(kept.value, { mine: true });
  assert.deepEqual(
    (await ask('pull', { kind: 'skill', since: kept.changed_at, after: kept.key }, one.token)).said,
    [],
    'only what is new'
  );
  for (const what of ['pull', 'push', 'wipe', 'close', 'profile'])
    await fails(ask(what, {}, 'x'), 401, 'session');
  await fails(ask('toString'), 404, 'values');
  await fails(ask('push', { items: [{ kind: 'other', key: 'k', value: 1 }] }, one.token), 400, 'values');
  await fails(
    ask('push', { items: [{ kind: 'skill', key: 'big', value: 'x'.repeat(100001) }] }, one.token),
    400,
    'values'
  );
  await fails(ask('pull', { kind: 'skill', since: "'; drop schema cargo; --" }, one.token), 400, 'values');

  // The database itself refuses too, and other ways in are closed
  const own = who => `begin; set local role cargo_app; ${who ? `set local cargo."user" = '${who}';` : ''}`;
  assert.equal(await sql(`${own('')} select count(*) from cargo.items; commit;`), '0');
  assert.equal(
    await sql(
      `${own(two.user.id)} select count(*) from cargo.items where owner_id = '${one.user.id}'; commit;`
    ),
    '0'
  );
  await assert.rejects(
    sql(
      `${own(two.user.id)} insert into cargo.items (owner_id, kind, key, value) values ('${one.user.id}', 'skill', 'z', '1'); commit;`
    ),
    /row-level security/
  );
  for (const role of ['anon', 'authenticated'])
    await assert.rejects(
      sql(`set role ${role}; select * from cargo.users`),
      /permission denied for schema cargo/
    );
  await assert.rejects(sql('set role cargo_app; select * from auth.users'), /permission denied/);
  assert.notEqual(
    (await fetch(`${api}/rest/v1/users`, { headers: { 'accept-profile': 'cargo' } })).status,
    200,
    'the Data API does not serve it'
  );

  // Passwords and recovery
  await fails(ask('password', { current: 'wrong', next: crypto.randomUUID() }, one.token), 403, 'current');
  const { said: other } = await ask('enter', a);
  const next = crypto.randomUUID();
  assert.equal((await ask('password', { current: a.password, next }, one.token)).status, 200);
  await fails(ask('others', { device: 'x' }, other.token), 401, 'session');
  assert.equal((await ask('others', { device: 'x' }, one.token)).status, 200, 'you stay signed in here');
  await fails(ask('enter', a), 401, 'wrong');
  await fails(ask('recover', { email: a.email, code: two.code, next }), 401, 'code');
  const { said: back } = await ask('recover', {
    email: a.email,
    code: one.code.toLowerCase().replace(/-/g, ' '),
    next: a.password
  });
  assert.equal(back.user.id, one.user.id);
  await fails(ask('others', { device: 'x' }, one.token), 401, 'session');
  await fails(ask('recover', { email: a.email, code: one.code, next }), 401, 'code');

  // Guessing ends soon
  const guesses = [];
  for (let i = 0; i < 12; i++)
    guesses.push(
      (await ask('enter', { email: b.email, password: `guess ${i}` }, undefined, 'one place')).status
    );
  assert.deepEqual([guesses.slice(0, 10).every(s => s == 401), guesses.slice(10)], [true, [429, 429]]);

  await fails(ask('close', { password: 'wrong' }, back.token), 403, 'current');
  assert.equal((await ask('close', { password: a.password }, back.token)).status, 200);
  assert.equal(
    await sql(
      `select (select count(*) from cargo.items where owner_id = '${one.user.id}') + (select count(*) from cargo.devices where owner_id = '${one.user.id}') + (select count(*) from cargo.sessions where user_id = '${one.user.id}')`
    ),
    '0',
    'everything is gone'
  );
  await ask('close', { password: b.password }, two.token);
});
