'use strict';
// Passkeys kept on this Mac. They are Cargo's own: Apple only shares the ones in
// its Passwords app with browsers it approved. The file is encrypted with a key
// from the keychain, and each use asks for your fingerprint.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app, safeStorage, systemPreferences } = require('electron');
const { encode } = require('./phone');

const file = () => path.join(app.getPath('userData'), 'passkeys');
const text = data => Buffer.from(data).toString('base64url');
const bytes = data => Buffer.from(data, 'base64url');

const usable = () => process.platform == 'darwin' && systemPreferences.canPromptTouchID();

const read = async () => {
  let data;
  try {
    data = await fs.promises.readFile(file());
  } catch (err) {
    if (err.code == 'ENOENT') return [];
    throw err;
  }
  return JSON.parse((await safeStorage.decryptStringAsync(data)).result);
};

// One change at a time, and never half a file. A file that cannot be read is
// left alone, because read() fails first.
let last = Promise.resolve();
const change = fn => {
  const next = last.then(async () => {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('The keychain is not available');
    const data = await safeStorage.encryptStringAsync(JSON.stringify(fn(await read())));
    await fs.promises.writeFile(`${file()}.new`, data, { mode: 0o600 });
    await fs.promises.rename(`${file()}.new`, file());
  });
  last = next.catch(() => {});
  return next;
};

const list = async () =>
  (await read()).map(({ id, site, name, label, made }) => ({ id, site, name, label, made }));
const remove = id => change(all => all.filter(p => p.id != id));

// You are here (1), it was your finger (4).
const HERE = 1 | 4;
const NEW = 0x40;
const facts = (site, flags, more = Buffer.alloc(0)) =>
  Buffer.concat([crypto.createHash('sha256').update(site).digest(), Buffer.from([flags, 0, 0, 0, 0]), more]);

// Both answer the way a phone would, see passkey.js.
const create = async (site, user, reason) => {
  await systemPreferences.promptTouchID(reason);
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const id = crypto.randomBytes(32);
  const key = text(privateKey.export({ type: 'pkcs8', format: 'der' }));
  const made = {
    id: text(id),
    site,
    user: text(user.id),
    name: user.name,
    label: user.label,
    key,
    made: Date.now()
  };
  // A new one for the same account takes the place of the old.
  await change(all => [...all.filter(p => p.site != site || p.user != made.user), made]);
  const cose = new Map([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, bytes(x)],
    [-3, bytes(y)]
  ]);
  const size = Buffer.from([0, id.length]);
  return new Map([
    [1, 'none'],
    [2, facts(site, HERE | NEW, Buffer.concat([Buffer.alloc(16), size, id, encode(cose)]))],
    [3, new Map()]
  ]);
};

const sign = async (site, id, hash, reason) => {
  const found = (await read()).find(p => p.id == id && p.site == site);
  if (!found) throw new Error('Unknown passkey');
  await systemPreferences.promptTouchID(reason);
  const data = facts(site, HERE);
  const key = crypto.createPrivateKey({ key: bytes(found.key), type: 'pkcs8', format: 'der' });
  return new Map([
    [1, new Map([['id', bytes(found.id)]])],
    [2, data],
    [3, crypto.sign('sha256', Buffer.concat([data, hash]), key)],
    [4, new Map([['id', bytes(found.user)]])]
  ]);
};

module.exports = { usable, list, remove, create, sign };
