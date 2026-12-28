// Cargo's accounts. Every request is { do, ...values } with the session in a
// header, and every answer is JSON. There is no CORS, so no website can call it.
import postgres from 'npm:postgres@3.4.11';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 2, idle_timeout: 20, prepare: false });

// ✅ SECURITY: nothing runs outside this. The role can only see Cargo's tables,
// and of what people keep only what belongs to `user`.
// deno-lint-ignore no-explicit-any
type Any = any;
const as = (user: string | null, fn: (tx: Any) => Promise<Any>) => sql.begin(async (tx: Any) => {
  await tx`set local role cargo_app`;
  await tx`select set_config('cargo.user', ${user || ''}, true)`;
  return await fn(tx);
});

class No extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}

const sha = (data: string | Buffer) => createHash('sha256').update(data).digest();
const DAYS = 90; // signed in for this long after the last use
const COST = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const stretch = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) =>
  scrypt(password.normalize('NFKC'), salt, 32, COST, (err: Error | null, key: Buffer) => err ? reject(err) : resolve(key)));
const lock = async (password: string) => { const salt = randomBytes(16); return `${salt.toString('hex')}.${(await stretch(password, salt)).toString('hex')}`; };
const opens = async (password: string, saved: string) => {
  const [salt, key] = saved.split('.').map(part => Buffer.from(part, 'hex'));
  return timingSafeEqual(await stretch(password, salt), key);
};
// Somebody to check against when the address is unknown, so both take as long.
const NOBODY = `${'00'.repeat(16)}.${'00'.repeat(32)}`;

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32, none that look alike
const newCode = () => [...randomBytes(20)].map(b => LETTERS[b & 31]).join('').replace(/.{5}(?=.)/g, '$&-');
const codeHash = (code: unknown) => sha(String(code).toUpperCase().replace(/[^A-Z0-9]/g, ''));

const email = (value: unknown) => {
  const text = String(value || '').trim().toLowerCase();
  if (text.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) throw new No('email');
  return text;
};
const secret = (value: unknown) => {
  const text = String(value || '');
  if (text.length < 10) throw new No('short');
  if (text.length > 256) throw new No('long');
  return text;
};
const short = (value: unknown, most: number) => String(value || '').trim().slice(0, most);

// Counts first, in its own transaction, so a refused try counts too.
const limit = (rules: [string, number, number][]) => as(null, async tx => {
  if (Math.random() < 0.02) await tx`delete from cargo.tries where at < now() - interval '1 day'`;
  for (const [what, most, minutes] of rules) {
    const key = sha(what).toString('hex').slice(0, 32);
    const [{ n }] = await tx`select count(*)::int as n from cargo.tries where what = ${key} and at > now() - make_interval(mins => ${minutes})`;
    if (n >= most) return false;
    await tx`insert into cargo.tries (what) values (${key})`;
  }
  return true;
}).then(ok => { if (!ok) throw new No('slow', 429); });

const begin = async (tx: Any, user: string) => {
  const token = randomBytes(32).toString('base64url');
  await tx`insert into cargo.sessions (token, user_id) values (${sha(token)}, ${user})`;
  await tx`delete from cargo.sessions where user_id = ${user} and token not in (select token from cargo.sessions where user_id = ${user} order by seen_at desc limit 20)`;
  return token;
};
const shown = (u: Any) => ({ id: u.id, email: u.email, name: u.name, color: u.color });

type Who = { id: string; token: Buffer };
const outside: Record<string, (v: Any, ip: string) => Promise<Any>> = {
  async create(v, ip) {
    const address = email(v.email);
    const password = secret(v.password);
    // Other apps share this database, so there is a limit for everybody together.
    await limit([[`create ${ip}`, 5, 60], ['create', 200, 1440]]);
    const code = newCode();
    const locked = await lock(password);
    return as(null, async tx => {
      const [user] = await tx`insert into cargo.users (email, password, recovery, name) values (${address}, ${locked}, ${codeHash(code)}, ${short(v.name, 80) || address.split('@')[0].slice(0, 80)})
        on conflict (email) do nothing returning *`;
      if (!user) throw new No('taken', 409);
      return { token: await begin(tx, user.id), user: shown(user), code };
    });
  },
  async enter(v, ip) {
    const address = email(v.email);
    await limit([[`enter ${ip}`, 40, 15], [`enter ${address} ${ip}`, 10, 15], [`enter ${address}`, 100, 60]]);
    const [user] = await as(null, tx => tx`select * from cargo.users where email = ${address}`);
    const right = await opens(String(v.password || '').slice(0, 256), user ? user.password : NOBODY);
    if (!user || !right) throw new No('wrong', 401);
    return as(null, async tx => ({ token: await begin(tx, user.id), user: shown(user) }));
  },
  // The code from when you signed up opens the account, and is replaced.
  async recover(v, ip) {
    const address = email(v.email);
    const next = secret(v.next);
    await limit([[`recover ${ip}`, 10, 60], [`recover ${address}`, 20, 60]]);
    const code = newCode();
    const locked = await lock(next);
    return as(null, async tx => {
      const [user] = await tx`update cargo.users set password = ${locked}, recovery = ${codeHash(code)} where email = ${address} and recovery = ${codeHash(v.code)} returning *`;
      if (!user) throw new No('code', 401);
      await tx`delete from cargo.sessions where user_id = ${user.id}`;
      return { token: await begin(tx, user.id), user: shown(user), code };
    });
  }
};

const sure = async (who: Who, password: unknown) => {
  await limit([[`sure ${who.id}`, 10, 15]]);
  const [user] = await as(null, tx => tx`select password from cargo.users where id = ${who.id}`);
  if (!user || !await opens(String(password || '').slice(0, 256), user.password)) throw new No('current', 403);
};
const KINDS = ['bookmark', 'setting', 'skill', 'visit'];

const inside: Record<string, (v: Any, who: Who) => Promise<Any>> = {
  leave: (_, who) => as(null, tx => tx`delete from cargo.sessions where token = ${who.token}`).then(() => null),
  async password(v, who) {
    const next = secret(v.next);
    await sure(who, v.current);
    const locked = await lock(next);
    return as(null, async tx => {
      await tx`update cargo.users set password = ${locked} where id = ${who.id}`;
      await tx`delete from cargo.sessions where user_id = ${who.id} and token <> ${who.token}`;
      return null;
    });
  },
  async code(v, who) {
    await sure(who, v.password);
    const code = newCode();
    await as(null, tx => tx`update cargo.users set recovery = ${codeHash(code)} where id = ${who.id}`);
    return { code };
  },
  async close(v, who) {
    await sure(who, v.password);
    // Deleting the user takes everything else along.
    await as(who.id, tx => tx`delete from cargo.users where id = ${who.id}`);
    return null;
  },
  profile: (v, who) => as(null, async tx => {
    if (!/^[a-z]{1,20}$/.test(String(v.color))) throw new No('values');
    const [user] = await tx`update cargo.users set name = ${short(v.name, 80)}, color = ${String(v.color)} where id = ${who.id} returning *`;
    return shown(user);
  }),
  pull: (v, who) => as(who.id, tx => {
    if (!KINDS.includes(v.kind)) throw new No('values');
    // As text, because a Date forgets the microseconds.
    return tx`select key, value, deleted, to_json(changed_at) #>> '{}' as changed_at from cargo.items
      where owner_id = ${who.id} and kind = ${v.kind} and (changed_at, key) > (coalesce(${v.since || null}::text::timestamptz, '-infinity'), ${String(v.after || '')}) order by cargo.items.changed_at, key limit 1000`;
  }),
  push: (v, who) => as(who.id, async tx => {
    if (!Array.isArray(v.items) || v.items.length > 500) throw new No('values');
    const rows = v.items.map((i: Any) => ({ kind: i.kind, key: i.key, value: i.deleted ? null : i.value, deleted: Boolean(i.deleted) }));
    // Clocks of computers disagree, so the database writes the time.
    await tx`insert into cargo.items (owner_id, kind, key, value, deleted, changed_at)
      select ${who.id}, r.kind, r.key, r.value, r.deleted, clock_timestamp() from jsonb_to_recordset(${tx.json(rows)}) as r(kind text, key text, value jsonb, deleted boolean)
      on conflict (owner_id, kind, key) do update set value = excluded.value, deleted = excluded.deleted, changed_at = clock_timestamp()`;
    const [{ n, size }] = await tx`select count(*)::int as n, coalesce(sum(pg_column_size(value)), 0)::int as size from cargo.items where owner_id = ${who.id}`;
    if (n > 20000 || size > 10 * 1024 * 1024) throw new No('full', 413);
    return null;
  }),
  // The sync client presents and retains history for the last 30 days.
  tidy: (_, who) => as(who.id, tx => tx`delete from cargo.items where owner_id = ${who.id} and kind = 'visit' and changed_at < now() - interval '30 days'`).then(() => null),
  tabs: (v, who) => as(who.id, async tx => {
    await tx`insert into cargo.devices (owner_id, id, name, tabs) values (${who.id}, ${String(v.device)}, ${short(v.name, 80) || 'Computer'}, ${tx.json(v.tabs)})
      on conflict (owner_id, id) do update set name = excluded.name, tabs = excluded.tabs, changed_at = clock_timestamp()`;
    const [{ n }] = await tx`select count(*)::int as n from cargo.devices where owner_id = ${who.id}`;
    if (n > 20) throw new No('full', 413);
    return null;
  }),
  quiet: (v, who) => as(who.id, tx => tx`delete from cargo.devices where owner_id = ${who.id} and id = ${String(v.device)}`).then(() => null),
  others: (v, who) => as(who.id, tx => tx`select id, name, tabs, changed_at from cargo.devices where owner_id = ${who.id} and id <> ${String(v.device)} order by changed_at desc`),
  wipe: (_, who) => as(who.id, async tx => {
    await tx`delete from cargo.items where owner_id = ${who.id}`;
    await tx`delete from cargo.devices where owner_id = ${who.id}`;
    return null;
  })
};

const signed = async (token: string | null): Promise<Who> => {
  if (!token || token.length > 100) throw new No('session', 401);
  const hash = sha(token);
  const [found] = await as(null, tx => tx`select user_id, seen_at < now() - interval '1 day' as old from cargo.sessions where token = ${hash} and seen_at > now() - make_interval(days => ${DAYS})`);
  if (!found) throw new No('session', 401);
  if (found.old) await as(null, tx => tx`update cargo.sessions set seen_at = now() where token = ${hash}`);
  return { id: found.user_id, token: hash };
};

const answer = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const BIG = 4 * 1024 * 1024;

Deno.serve(async req => {
  try {
    if (req.method != 'POST' || !(req.headers.get('content-type') || '').startsWith('application/json')) throw new No('values', 405);
    if (Number(req.headers.get('content-length')) > BIG) throw new No('large', 413);
    const text = await req.text();
    if (text.length > BIG) throw new No('large', 413);
    let v: Any;
    try { v = JSON.parse(text); } catch (_) { throw new No('values'); }
    if (!v || typeof v != 'object') throw new No('values');
    // Set by the servers in front. The last one, as anybody can add the first.
    const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',').pop()!.trim() || 'unknown';
    if (Object.hasOwn(outside, v.do)) return answer(await outside[v.do](v, ip));
    if (!Object.hasOwn(inside, v.do)) throw new No('values', 404);
    return answer(await inside[v.do](v, await signed(req.headers.get('x-cargo-session'))));
  } catch (err) {
    if (err instanceof No) return answer({ code: err.code }, err.status);
    // A value the database does not take. Never say more than that.
    if (/^(22|23)/.test((err as Any).code || '')) return answer({ code: 'values' }, 400);
    console.error((err as Any).code || '', (err as Error).message);
    return answer({ code: 'broken' }, 500);
  }
});
