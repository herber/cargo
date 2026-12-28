'use strict';
// Your Cargo account, which is optional. It runs on Supabase, see supabase/.
// The interface asks for things here and never sees the session, only who is
// signed in.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, session, safeStorage } = require('electron');
const windows = require('../window');

// `npm run cloud` writes the address, which is no secret: it only answers to
// whoever is signed in, with what is theirs.
const place = (() => {
  if (!app.isPackaged && process.env.CARGO_CLOUD) return { url: process.env.CARGO_CLOUD };
  if (process.env.CARGO_OFFLINE) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'cloud.json'), 'utf8'));
  } catch (err) {
    return null;
  }
})();
const safe = url => {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol == 'https:' || ['localhost', '127.0.0.1'].includes(hostname);
  } catch (err) {
    return false;
  }
};
const ready = Boolean(place && safe(place.url));

const file = () => path.join(app.getPath('userData'), 'account');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let me = null; // { url, token, id, email, name, color }

const SAID = {
  short: 'The password needs at least 10 characters.',
  long: 'The password is too long.',
  wrong: 'That email address and password do not match.',
  current: 'The current password is not right.',
  email: 'This does not look like an email address.',
  taken: 'That email address already has an account.',
  code: 'That email address and recovery code do not match.',
  slow: 'Too many tries. Wait a while.',
  full: 'Your account is full. Turn off history to make room.',
  large: 'That request is too large. Try syncing fewer items at once.',
  broken: 'Your account service had a problem. Try again shortly.'
};
const problem = (message, code) => Object.assign(new Error(message), { code });

const load = async () => {
  if (!ready) return;
  try {
    const saved = JSON.parse(
      (await safeStorage.decryptStringAsync(await fs.promises.readFile(file()))).result
    );
    if (saved.url == place.url) me = saved;
  } catch (err) {
    /* not signed in */
  }
};
let loading = null;
const loaded = () => loading || (loading = app.whenReady().then(load));

const save = async () => {
  if (!me) return fs.promises.rm(file(), { force: true });
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return undefined; // signed in until Cargo closes
  return fs.promises.writeFile(file(), await safeStorage.encryptStringAsync(JSON.stringify(me)), {
    mode: 0o600
  });
};

const about = () => ({
  ready,
  device:
    os
      .hostname()
      .replace(/\.(local|lan|home)$/, '')
      .slice(0, 80) || 'Computer',
  user: me && { id: me.id, email: me.email, name: me.name, color: me.color }
});
const tell = () => {
  for (const win of windows.all()) if (!win.isDestroyed()) win.webContents.send('account', about());
};
const ended = async () => {
  me = null;
  await save();
  tell();
};

const send = async (what, values = {}, token) => {
  if (!ready) throw problem('Accounts are not set up in this copy of Cargo.');
  for (let tries = 0; ; tries++) {
    let answer;
    try {
      // No cookies, and nothing an extension could read.
      answer = await session.fromPartition('cargo-account').fetch(place.url, {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
        headers: {
          'content-type': 'application/json',
          ...(place.region ? { 'x-region': place.region } : {}),
          ...(token ? { 'x-cargo-session': token } : {})
        },
        body: JSON.stringify({ ...values, do: what })
      });
    } catch (err) {
      throw problem('Your account cannot be reached right now.', 'offline');
    }
    // The function was not awake yet, and has not seen the request.
    if (answer.status == 503 && tries < 3) {
      await wait(1000 * (tries + 1));
      continue;
    }
    const said = await answer.json().catch(() => null);
    if (answer.ok) return said;
    const code = said && said.code;
    throw problem(
      (Object.hasOwn(SAID, code) && SAID[code]) || `Your account answered with an error (${answer.status}).`,
      code
    );
  }
};

// The same, as the person who is signed in.
const mine = async (what, values) => {
  const who = me;
  if (!who) throw problem('Sign in first.', 'signed-out');
  try {
    return await send(what, values, who.token);
  } catch (err) {
    if (err.code != 'session') throw err;
    if (me == who) await ended();
    throw problem('You were signed out. Sign in again.', 'signed-out');
  }
};

const enter = async ({ token, user }) => {
  me = { url: place.url, token, ...user };
  await save();
  tell();
};

const email = value =>
  String(value || '')
    .trim()
    .slice(0, 320);
const KINDS = ['bookmark', 'setting', 'skill', 'visit'];

const actions = {
  about: async () => about(),

  // Both answer with a recovery code, to be shown once and never kept.
  async create({ email: address, password, name }) {
    const said = await send('create', {
      email: email(address),
      password: String(password),
      name: String(name || '')
    });
    await enter(said);
    return { code: said.code };
  },
  async recover({ email: address, code, next }) {
    const said = await send('recover', { email: email(address), code: String(code), next: String(next) });
    await enter(said);
    return { code: said.code };
  },
  async enter({ email: address, password }) {
    await enter(await send('enter', { email: email(address), password: String(password) }));
  },

  async leave({ device } = {}) {
    // Whatever happens to these, you are signed out here.
    if (device) await actions.quiet({ device }).catch(() => {});
    if (me) await mine('leave').catch(() => {});
    await ended();
  },

  password: ({ current, next }) => mine('password', { current: String(current), next: String(next) }),
  code: ({ password }) => mine('code', { password: String(password) }),
  async close({ password }) {
    await mine('close', { password: String(password) });
    await ended();
  },

  async profile({ name, color }) {
    Object.assign(me || {}, await mine('profile', { name: String(name), color: String(color) }));
    await save();
    tell();
  },

  // Everything of one kind that changed after `since`.
  async pull({ kind, since }) {
    if (!KINDS.includes(kind)) throw problem('Unknown kind');
    const rows = [];
    for (let last = since, after = ''; ;) {
      const more = await mine('pull', { kind, since: last, after });
      rows.push(...more);
      if (more.length < 1000) return rows;
      ({ changed_at: last, key: after } = more[more.length - 1]);
    }
  },
  async push({ items }) {
    // As many as fit in one request.
    for (let i = 0; i < items.length;) {
      const some = [];
      for (let size = 0; i < items.length && some.length < 500; i++) {
        size += Buffer.byteLength(JSON.stringify(items[i]));
        if (some.length && size > 2000000) break;
        some.push(items[i]);
      }
      await mine('push', { items: some });
    }
  },
  tidy: () => mine('tidy'),

  tabs: ({ device, tabs }) => mine('tabs', { device, name: about().device, tabs }),
  quiet: ({ device }) => mine('quiet', { device }),
  others: ({ device }) => mine('others', { device }),
  wipe: () => mine('wipe')
};

module.exports = async (name, value = {}) => {
  if (!Object.hasOwn(actions, name)) throw new Error('Unknown action');
  await loaded();
  // Errors lose their code on the way to the interface, so it travels as a value.
  try {
    return { is: await actions[name](value || {}) };
  } catch (err) {
    return { error: err.message, code: err.code };
  }
};
module.exports.ready = ready;
