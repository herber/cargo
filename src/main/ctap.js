'use strict';
// What a page asks, in the words of a passkey's keeper, and its answer in the
// words of a page. A keeper is your phone or this Mac.
const crypto = require('crypto');
const phone = require('./phone');

const bytes = (text, most = 1024) => {
  const data = Buffer.from(String(text), 'base64url');
  if (data.length > most) throw new TypeError('Too long');
  return data;
};
const text = data => Buffer.from(data).toString('base64url');

const ids = list =>
  (Array.isArray(list) ? list : []).slice(0, 64).map(
    c =>
      new Map([
        ['id', bytes(c.id)],
        ['type', 'public-key']
      ])
  );

// The page's wish as the phone wants to hear it.
const command = (kind, wish, site, hash) => {
  const list = ids(wish.credentials);
  if (kind == 'get') {
    const map = new Map([
      [1, site],
      [2, hash]
    ]);
    if (list.length) map.set(3, list);
    if (wish.verify != 'discouraged') map.set(5, new Map([['uv', true]]));
    return Buffer.concat([Buffer.from([2]), phone.encode(map)]);
  }
  const user = {
    id: bytes(wish.user.id, 64),
    name: String(wish.user.name).slice(0, 256),
    label: String(wish.user.label).slice(0, 256)
  };
  if (!user.id.length) throw new TypeError('A user needs an id');
  const kinds = wish.kinds.map(Number).filter(Number.isInteger).slice(0, 32);
  const map = new Map([
    [1, hash],
    [
      2,
      new Map([
        ['id', site],
        ['name', String(wish.name).slice(0, 256)]
      ])
    ],
    [
      3,
      new Map([
        ['id', user.id],
        ['name', user.name],
        ['displayName', user.label]
      ])
    ],
    [
      4,
      (kinds.length ? kinds : [-7, -257]).map(
        alg =>
          new Map([
            ['alg', alg],
            ['type', 'public-key']
          ])
      )
    ],
    [
      7,
      new Map([
        ['rk', true],
        ['uv', true]
      ])
    ]
  ]);
  if (list.length) map.set(5, list);
  return Buffer.concat([Buffer.from([1]), phone.encode(map)]);
};

// The public key the way websites like it.
const publicKey = cose => {
  const part = n => text(cose.get(n));
  try {
    const key = {
      1: () => ({ kty: 'OKP', crv: 'Ed25519', x: part(-2) }),
      2: () => ({
        kty: 'EC',
        crv: { 1: 'P-256', 2: 'P-384', 3: 'P-521' }[cose.get(-1)],
        x: part(-2),
        y: part(-3)
      }),
      3: () => ({ kty: 'RSA', n: part(-1), e: part(-2) })
    }[cose.get(1)]();
    return text(crypto.createPublicKey({ format: 'jwk', key }).export({ type: 'spki', format: 'der' }));
  } catch (err) {
    return null;
  }
};

// ✅ SECURITY: a passkey for another website never reaches the page.
const checked = (data, site) => {
  if (
    !Buffer.isBuffer(data) ||
    data.length < 37 ||
    !data.subarray(0, 32).equals(crypto.createHash('sha256').update(site).digest())
  )
    throw new Error('This passkey is for another website');
  return data;
};

const answer = (kind, wish, site, client, map) => {
  if (kind == 'get') {
    const used = map.get(1);
    const id = used ? used.get('id') : wish.credentials.length == 1 && bytes(wish.credentials[0].id);
    if (!id || (wish.credentials.length && !wish.credentials.some(c => bytes(c.id).equals(id))))
      throw new Error('Unknown passkey');
    const user = map.get(4);
    return {
      id: text(id),
      client: text(client),
      data: text(checked(map.get(2), site)),
      signature: text(map.get(3)),
      user: user && user.get('id') ? text(user.get('id')) : null
    };
  }
  const data = checked(map.get(2), site);
  const size = data.readUInt16BE(53);
  const id = data.subarray(55, 55 + size);
  const cose = phone.decode(data.subarray(55 + size), { rest: true });
  // Which phone you have is nobody's business unless they ask.
  const plain = !['direct', 'enterprise', 'indirect'].includes(wish.proof);
  const proof = new Map([
    ['fmt', plain ? 'none' : map.get(1)],
    ['attStmt', plain ? new Map() : map.get(3)],
    ['authData', data]
  ]);
  return {
    id: text(id),
    client: text(client),
    data: text(data),
    object: text(phone.encode(proof)),
    key: publicKey(cose),
    kind: cose.get(3)
  };
};

module.exports = { bytes, text, command, answer };
