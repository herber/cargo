'use strict';
// Passkeys on a Mac. Apple keeps the ones in its Passwords app for browsers it
// approved, so Cargo keeps its own, see vault.js, and uses the ones on your phone,
// see phone.js.
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { app, ipcMain, session } = require('electron');
const window = require('../window');
const phone = require('./phone');
const { bytes, text, command, answer } = require('./ctap');
const vault = require('./vault');

const TIME = 5 * 60 * 1000;
const fail = (name, message) => ({ error: { name, message } });
const NO = fail('NotAllowedError', 'The operation either timed out or was not allowed.');

// ✅ SECURITY: a website may only ask for passkeys of its own domain. Whether a
// name like co.uk belongs to everybody is Chromium's to say: it refuses cookies
// for those. The session is only in memory and holds nothing else.
const belongs = async (name, host) => {
  if (name == host) return true;
  if (!name || !host.endsWith(`.${name}`) || /^[\d.]+$|:/.test(host)) return false;
  try {
    const { cookies } = session.fromPartition('cargo-domains');
    await cookies.set({ url: `https://${host}/`, domain: name, name: 'mine', value: '1', secure: true });
    return true;
  } catch (err) {
    return false;
  }
};

const listener = () => {
  const file = app.isPackaged
    ? path.join(process.resourcesPath, 'cargo-nearby')
    : process.env.CARGO_NEARBY || path.join(__dirname, '../../bridge/target/release/cargo-nearby');
  return spawn(file, [], { stdio: ['pipe', 'pipe', 'ignore'] });
};

// What this Mac can do here: sign in with one of these, or keep a new one.
const mine = async (kind, wish, site, contents) => {
  if (!vault.usable()) return null;
  const all = (await vault.list().catch(() => [])).filter(p => p.site == site);
  const named = (wish.credentials || []).map(c => String(c.id));
  if (kind == 'get') {
    const fit = all.filter(p => !named.length || named.includes(p.id));
    return fit.length ? fit.map(({ id, name, label }) => ({ id, name: name || label })) : null;
  }
  const kinds = wish.kinds.map(Number);
  const known = all.some(p => named.includes(p.id));
  return contents.session.isPersistent() && !known && (!kinds.length || kinds.includes(-7)) ? [] : null;
};

let current = null;

const start = async (ev, kind, wish) => {
  const contents = ev.sender;
  const frame = ev.senderFrame;
  if (!frame || frame.parent || !['get', 'create'].includes(kind)) return NO;
  const { origin, hostname, protocol } = new URL(frame.url);
  if (protocol != 'https:' && hostname != 'localhost')
    return fail('SecurityError', 'Passkeys need a secure page.');
  const site = wish.site ? String(wish.site).toLowerCase() : hostname;
  // Some companies share passkeys between domains. Chromium knows how to check that.
  if (!(await belongs(site, hostname))) return { native: true };

  const client = Buffer.from(
    JSON.stringify({
      type: `webauthn.${kind}`,
      challenge: text(bytes(wish.challenge, 65536)),
      origin,
      crossOrigin: false
    })
  );
  const hash = crypto.createHash('sha256').update(client).digest();
  const message = command(kind, wish, site, hash);
  const accounts = await mine(kind, wish, site, contents);

  const webview = contents.getType() == 'webview';
  const [first] = window.all();
  const host = webview ? contents.hostWebContents : first && first.webContents;
  if (!host || host.isDestroyed() || contents.isDestroyed()) return NO;
  if (current) current.end(NO);

  return new Promise(resolve => {
    let ear = null;
    let abort = null;
    let busy = false;
    const tell = (step, more = {}) => {
      if (!host.isDestroyed())
        host.send('passkey', { step, site, kind, tab: webview ? contents.id : null, ...more });
    };
    const quiet = () => {
      if (ear) {
        ear.removeAllListeners();
        ear.on('error', () => {});
        ear.kill();
        ear = null;
      }
      if (abort) {
        abort.abort();
        abort = null;
      }
    };
    const me = {
      host,
      tab: contents,
      end(value) {
        if (current != me) return;
        current = null;
        clearTimeout(timer);
        quiet();
        if (!contents.isDestroyed()) {
          contents.off('destroyed', gone);
          contents.off('did-start-navigation', left);
        }
        tell('done');
        resolve(value);
      },
      // With your finger, on this Mac.
      async here(id) {
        if (busy || !accounts) return;
        busy = true;
        quiet();
        try {
          const map =
            kind == 'get'
              ? await vault.sign(site, String(id), hash, `sign in to ${site}`)
              : await vault.create(
                  site,
                  {
                    id: bytes(wish.user.id, 64),
                    name: String(wish.user.name),
                    label: String(wish.user.label)
                  },
                  `save a passkey for ${site}`
                );
          me.end({ ...answer(kind, wish, site, client, map), here: true });
        } catch (err) {
          if (current == me) tell('mac', { accounts, failed: true });
        } finally {
          busy = false;
        }
      },
      again() {
        if (busy) return;
        quiet();
        const invite = phone.invite(kind);
        const lines = listener();
        ear = lines;
        tell('scan', { code: invite.code });
        const lost = () => {
          if (ear == lines) {
            quiet();
            tell('failed');
          }
        };
        lines.on('error', lost);
        lines.on('exit', lost);
        let rest = '';
        lines.stdout.on('data', data => {
          const all = (rest + data).split('\n');
          rest = all.pop().slice(-100);
          for (const line of all) {
            if (ear != lines) return;
            if (['on', 'off', 'denied', 'none'].includes(line)) {
              tell('bluetooth', { state: line });
              continue;
            }
            const found = phone.beacon(invite.secret, Buffer.from(line, 'hex'));
            if (found) {
              quiet();
              me.talk(invite, found);
              return;
            }
          }
        });
      },
      async talk(invite, found) {
        const mine = (abort = new AbortController());
        tell('phone');
        try {
          const map = await phone.ask(invite, found, message, { signal: mine.signal });
          if (abort != mine) return;
          const done = answer(kind, wish, site, client, map);
          abort = null;
          me.end(done);
        } catch (err) {
          if (abort != mine) return;
          abort = null;
          if (err.code == 0x19)
            return me.end(fail('InvalidStateError', 'Your phone already has a passkey for this account.'));
          tell('failed', { why: err.code == 0x2e ? 'none' : err.code ? 'refused' : 'lost' });
        }
      }
    };
    const gone = () => me.end(NO);
    const left = details => {
      if (details.isMainFrame && !details.isSameDocument) me.end(NO);
    };
    const timer = setTimeout(() => me.end(NO), TIME);
    contents.once('destroyed', gone);
    contents.on('did-start-navigation', left);
    current = me;
    if (accounts) tell('mac', { accounts });
    else me.again();
  });
};

module.exports = () => {
  ipcMain.handle('passkey', async (ev, kind, wish) => {
    try {
      return await start(ev, kind, wish);
    } catch (err) {
      return fail(err instanceof TypeError ? 'TypeError' : 'NotAllowedError', err.message);
    }
  });
  // Websites ask this before they offer to make one.
  ipcMain.handle('passkey-here', () => vault.usable());
  ipcMain.on('passkey-stop', ev => {
    if (current && current.tab == ev.sender) current.end(NO);
  });
  // What you press in the window with the code.
  ipcMain.on('passkey-answer', (ev, what, id) => {
    if (!current || ev.sender != current.host || ev.senderFrame != ev.sender.mainFrame) return;
    if (what == 'again') current.again();
    else if (what == 'mac') current.here(id);
    else current.end(what == 'key' ? { native: true } : NO);
  });
};
module.exports.script = path.join(__dirname, '../passkey.js');
module.exports.belongs = belongs;
