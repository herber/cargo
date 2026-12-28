'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const phone = require('../src/main/phone');

test('hybrid QR advertises only the supported WebSocket transport', () => {
  const { code } = phone.invite('create', 1800000000000);
  assert.match(code, /^FIDO:\//);
  const size = { 17: 7, 3: 1, 5: 2, 8: 3, 10: 4, 13: 5, 15: 6 };
  const data = Buffer.concat(
    code
      .slice(6)
      .match(/.{1,17}/g)
      .map(part => {
        const bytes = Buffer.alloc(8);
        bytes.writeBigUInt64LE(BigInt(part));
        return bytes.subarray(0, size[part.length]);
      })
  );
  const payload = phone.decode(data);
  assert.equal(payload.get(5), 'mc');
  assert.deepEqual(payload.get(6), [0]);
});
