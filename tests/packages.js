'use strict';
// Builds small, properly signed extension packages for the tests.
const crypto = require('crypto');
const zlib = require('zlib');
const { idOf } = require('../src/main/packages');

const zip = files => {
  const parts = [];
  const list = [];
  let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(typeof content == 'string' ? content : JSON.stringify(content));
    const packed = zlib.deflateRawSync(raw);
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(n.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(n.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(local, n, packed);
    list.push(entry, n);
    at += 30 + n.length + packed.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(list.length / 2, 8);
  end.writeUInt16LE(list.length / 2, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, directory, end]);
};

const number = value => {
  const out = [];
  while (value > 127) {
    out.push((value & 127) | 128);
    value = Math.floor(value / 128);
  }
  return Buffer.from([...out, value]);
};
const field = (n, data) => Buffer.concat([number(n * 8 + 2), number(data.length), data]);

const crx = files => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const key = publicKey.export({ format: 'der', type: 'spki' });
  const id = idOf(key);
  const signed = field(1, crypto.createHash('sha256').update(key).digest().subarray(0, 16));
  const body = zip(files);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(signed.length);
  const signature = crypto.sign(
    'sha256',
    Buffer.concat([Buffer.from('CRX3 SignedData\0'), size, signed, body]),
    privateKey
  );
  const header = Buffer.concat([
    field(2, Buffer.concat([field(1, key), field(2, signature)])),
    field(10000, signed)
  ]);
  const start = Buffer.alloc(12);
  start.write('Cr24');
  start.writeUInt32LE(3, 4);
  start.writeUInt32LE(header.length, 8);
  return { id, data: Buffer.concat([start, header, body]) };
};

module.exports = { zip, crx };
