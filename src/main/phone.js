'use strict';
// Signs you in with a passkey on your phone. Browsers call this the hybrid
// transport (FIDO CTAP 2.2). A QR code hands the phone a secret, the phone
// answers over Bluetooth, which proves it is near, and then both talk through
// a relay that Google or Apple runs and that cannot read a word of it.
const crypto = require('crypto');

const sha = (...parts) => crypto.createHash('sha256').update(Buffer.concat(parts)).digest();
const hkdf = (key, salt, info, size) => Buffer.from(crypto.hkdfSync('sha256', key, salt, info, size));
const NONE = Buffer.alloc(0);

/*
  CBOR, only the parts passkeys use. Maps become Map, bytes become Buffer.
*/
const head = (major, n) => {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  if (n < 65536) return Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
  const out = Buffer.alloc(5);
  out[0] = (major << 5) | 26;
  out.writeUInt32BE(n, 1);
  return out;
};
const encode = value => {
  if (typeof value == 'boolean') return Buffer.from([value ? 0xf5 : 0xf4]);
  if (typeof value == 'number') return value < 0 ? head(1, -1 - value) : head(0, value);
  if (typeof value == 'string') return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  if (Array.isArray(value)) return Buffer.concat([head(4, value.length), ...value.map(encode)]);
  if (value instanceof Map) {
    // Authenticators insist on this order: short keys first, then by their bytes.
    const pairs = [...value]
      .map(([k, v]) => [encode(k), encode(v)])
      .sort(([a], [b]) => (a[0] >> 5 != b[0] >> 5 ? a[0] - b[0] : a.length - b.length || a.compare(b)));
    return Buffer.concat([head(5, pairs.length), ...pairs.flat()]);
  }
  throw new Error('Cannot encode this');
};
const decode = (data, { rest = false } = {}) => {
  let at = 0;
  const take = n => {
    if (n < 0 || at + n > data.length) throw new Error('The message ends too early');
    return data.subarray(at, (at += n));
  };
  const read = depth => {
    if (depth > 16) throw new Error('The message is nested too deeply');
    const [first] = take(1);
    const major = first >> 5;
    const small = first & 31;
    let n = small;
    if (small == 24) n = take(1)[0];
    else if (small == 25) n = take(2).readUInt16BE();
    else if (small == 26) n = take(4).readUInt32BE();
    else if (small == 27) n = Number(take(8).readBigUInt64BE());
    else if (small > 27) throw new Error('Unknown length');
    if (major == 0) return n;
    if (major == 1) return -1 - n;
    if (major == 2) return Buffer.from(take(n));
    if (major == 3) return take(n).toString();
    if (major == 4) {
      const list = [];
      for (let i = 0; i < n; i++) list.push(read(depth + 1));
      return list;
    }
    if (major == 5) {
      const map = new Map();
      for (let i = 0; i < n; i++) map.set(read(depth + 1), read(depth + 1));
      return map;
    }
    if (major == 7 && small >= 20 && small <= 23) return [false, true, null, undefined][small - 20];
    throw new Error('Unknown value');
  };
  const value = read(0);
  if (!rest && at != data.length) throw new Error('The message is too long');
  return value;
};

/*
  The QR code
*/
const DIGITS = [0, 3, 5, 8, 10, 13, 15, 17];
const digits = data => {
  let out = '';
  for (let i = 0; i < data.length; i += 7) {
    const chunk = data.subarray(i, i + 7);
    out += Buffer.concat([chunk, Buffer.alloc(8 - chunk.length)])
      .readBigUInt64LE()
      .toString()
      .padStart(DIGITS[chunk.length], '0');
  }
  return out;
};

const pair = () => {
  const key = crypto.createECDH('prime256v1');
  key.generateKeys();
  return key;
};

const invite = (kind, now = Date.now()) => {
  const identity = pair();
  const secret = crypto.randomBytes(16);
  const code = `FIDO:/${digits(
    encode(
      new Map([
        [0, identity.getPublicKey(null, 'compressed')],
        [1, secret],
        [2, RELAYS.length],
        [3, Math.floor(now / 1000)],
        [4, false],
        [5, kind == 'create' ? 'mc' : 'ga'],
        // Advertise WebSocket transport only; Cargo does not implement BLE CoC.
        [6, [0]]
      ])
    )
  )}`;
  return { identity, secret, code };
};

/*
  The Bluetooth beacon
*/
const derive = (secret, salt, what, size) => hkdf(secret, salt, Buffer.from([what, 0, 0, 0]), size);

const RELAYS = ['cable.ua5v.com', 'cable.auth.com'];
const relay = id => {
  if (id < 256) return RELAYS[id] || null;
  let n = sha(
    Buffer.from('caBLEv2 tunnel server domain'),
    Buffer.from([id & 255, id >> 8, 0])
  ).readBigUInt64LE();
  const end = ['.com', '.org', '.net', '.info'][Number(n & 3n)];
  let name = '';
  for (n >>= 2n; n; n >>= 5n) name += 'abcdefghijklmnopqrstuvwxyz234567'[Number(n & 31n)];
  return `cable.${name}${end}`;
};

// Other people's phones may be calling too, so anything not meant for us is null.
const beacon = (secret, advert) => {
  if (advert.length != 20) return null;
  const key = derive(secret, NONE, 1, 64);
  const mark = crypto
    .createHmac('sha256', key.subarray(32))
    .update(advert.subarray(0, 16))
    .digest()
    .subarray(0, 4);
  if (!crypto.timingSafeEqual(mark, advert.subarray(16))) return null;
  const cipher = crypto.createDecipheriv('aes-256-ecb', key.subarray(0, 32), null).setAutoPadding(false);
  const plain = Buffer.concat([cipher.update(advert.subarray(0, 16)), cipher.final()]);
  const host = relay(plain.readUInt16LE(14));
  if (plain[0] != 0 || !host) return null;
  return { plain, host, route: plain.subarray(11, 14) };
};

/*
  The conversation: Noise KNpsk0 over P-256, with the quirks Chrome gave it
*/
const seal = (key, nonce, text, more) => {
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce).setAAD(more);
  return Buffer.concat([cipher.update(text), cipher.final(), cipher.getAuthTag()]);
};
const unseal = (key, nonce, data, more) => {
  if (data.length < 16) throw new Error('The message is too short');
  const cipher = crypto
    .createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 })
    .setAAD(more)
    .setAuthTag(data.subarray(-16));
  return Buffer.concat([cipher.update(data.subarray(0, -16)), cipher.final()]);
};

const greet = (identity, psk) => {
  const mine = pair();
  let chain = Buffer.from('Noise_KNpsk0_P256_AESGCM_SHA256\0');
  let hash = chain;
  let key = null;
  const mix = data => {
    hash = sha(hash, data);
  };
  const stir = data => {
    const out = hkdf(data, chain, NONE, 64);
    chain = out.subarray(0, 32);
    key = out.subarray(32);
  };
  const zero = Buffer.alloc(12);

  mix(Buffer.from([1]));
  mix(identity.getPublicKey());
  const first = hkdf(psk, chain, NONE, 96);
  chain = first.subarray(0, 32);
  mix(first.subarray(32, 64));
  key = first.subarray(64);
  mix(mine.getPublicKey());
  stir(mine.getPublicKey());
  const tag = seal(key, zero, NONE, hash);
  mix(tag);

  const finish = reply => {
    if (reply.length != 81) throw new Error('The phone sent an unknown greeting');
    const theirs = reply.subarray(0, 65);
    mix(theirs);
    stir(theirs);
    stir(mine.computeSecret(theirs));
    stir(identity.computeSecret(theirs));
    unseal(key, zero, reply.subarray(65), hash); // throws unless it is our phone
    const keys = hkdf(NONE, chain, NONE, 64);
    return talk(keys.subarray(0, 32), keys.subarray(32));
  };
  return { hello: Buffer.concat([mine.getPublicKey(), tag]), finish };
};

// Older phones count and label messages differently. The first one tells.
const talk = (write, read) => {
  let sent = 0;
  let got = 0;
  let old = null;
  const nonce = (n, before) => {
    const out = Buffer.alloc(12);
    before ? out.writeUInt32LE(n, 0) : out.writeUInt32BE(n, 8);
    return out;
  };
  const label = before => (before ? Buffer.from([2]) : NONE);
  return {
    open(data) {
      let text;
      for (const before of old === null ? [false, true] : [old]) {
        try {
          text = unseal(read, nonce(got, before), data, label(before));
          old = before;
          break;
        } catch (err) {
          /* try the other way */
        }
      }
      if (!text) throw new Error('The phone sent something unreadable');
      got++;
      const extra = text.length ? text[text.length - 1] + 1 : 0;
      if (!extra || extra > text.length) throw new Error('The phone sent something unreadable');
      return text.subarray(0, text.length - extra);
    },
    close(text) {
      const padded = Buffer.alloc((text.length + 32) & ~31);
      text.copy(padded);
      padded[padded.length - 1] = padded.length - text.length - 1;
      return seal(write, nonce(sent++, old), padded, label(old));
    }
  };
};

/*
  One question, one answer
*/
class Refused extends Error {
  constructor(code) {
    super(`The phone refused (${code})`);
    this.code = code;
  }
}

const ask = (
  { secret, identity },
  found,
  command,
  { signal, onReady = () => {}, connect = url => new WebSocket(url, ['fido.cable']) } = {}
) =>
  new Promise((resolve, reject) => {
    const id = derive(secret, NONE, 2, 16).toString('hex').toUpperCase();
    const socket = connect(
      `wss://${found.host}/cable/connect/${found.route.toString('hex').toUpperCase()}/${id}`
    );
    socket.binaryType = 'arraybuffer';
    const { hello, finish } = greet(identity, derive(secret, found.plain, 3, 32));
    let line = null;
    let ready = false;

    const done = (fn, value) => {
      signal && signal.removeEventListener('abort', stop);
      try {
        socket.close();
      } catch (err) {
        /* already closed */
      }
      fn(value);
    };
    const stop = () => done(reject, new Error('Cancelled'));
    if (signal) signal.addEventListener('abort', stop, { once: true });

    socket.onopen = () => socket.send(hello);
    socket.onerror = () => done(reject, new Error('Could not reach the phone'));
    socket.onclose = () => done(reject, new Error('The phone hung up'));
    socket.onmessage = ({ data }) => {
      try {
        if (typeof data == 'string' || data.byteLength > 1 << 20) throw new Error('Unknown message');
        data = Buffer.from(data);
        if (!line) {
          line = finish(data);
          return;
        }
        const text = line.open(data);
        if (!ready) {
          // What the phone can do. Any phone that gets here can do what is asked.
          ready = true;
          socket.send(line.close(Buffer.concat([Buffer.from([1]), command])));
          return onReady();
        }
        if (text[0] == 0) throw new Error('The phone hung up');
        if (text[0] != 1) return; // an offer to remember this Mac
        socket.send(line.close(Buffer.from([0])));
        if (text[1] != 0) return done(reject, new Refused(text[1]));
        done(resolve, decode(text.subarray(2)));
      } catch (err) {
        done(reject, err);
      }
    };
  });

module.exports = { invite, beacon, ask, encode, decode, digits, relay, Refused };
