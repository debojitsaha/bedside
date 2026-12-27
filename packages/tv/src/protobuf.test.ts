import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { decode, frame, FrameReader, num, readVarint, str, varint, Writer } from './protobuf.ts';
import { hex, sha256 } from './sha256.ts';

test('varints round-trip, including negative int32', () => {
  assert.deepEqual(varint(0), [0]);
  assert.deepEqual(varint(150), [0x96, 0x01]);
  assert.deepEqual(varint(200), [0xc8, 0x01]);
  assert.equal(varint(-1).length, 10);
  for (const n of [0, 1, 127, 128, 300, 2 ** 31 - 1, 2 ** 32, -1, -(2 ** 31)]) {
    assert.equal(readVarint(Uint8Array.from(varint(n)), 0)?.value, n);
  }
  assert.equal(readVarint(Uint8Array.of(0x96), 0), null);
});

test('writer and decoder agree', () => {
  const inner = new Writer().string(1, 'héllo').int(2, 7);
  const msg = new Writer().int(1, 0).int(2, 0, true).bytesField(3, inner).string(4, '').finish();
  // Field 1 (zero) and field 4 (empty) are skipped; field 2 is forced.
  assert.equal(hex(msg), '1000' + '1a0a' + '0a0668c3a96c6c6f' + '1007');
  const fields = decode(msg);
  assert.equal(num(fields, 2), 0);
  assert.equal(str(decode(fields.get(3)![0] as Uint8Array), 1), 'héllo');
  assert.equal(fields.has(1), false);
});

test('frame reader splits a stream cut anywhere', () => {
  const a = frame(new Uint8Array(200).fill(1));
  const b = frame(Uint8Array.of(9, 9, 9));
  const stream = Uint8Array.from([...a, ...b]);
  for (const cut of [1, 2, 3, 150, a.length, a.length + 1]) {
    const reader = new FrameReader();
    const got = [...reader.push(stream.slice(0, cut)), ...reader.push(stream.slice(cut))];
    assert.equal(got.length, 2);
    assert.equal(got[0].length, 200);
    assert.deepEqual([...got[1]], [9, 9, 9]);
  }
});

test('sha256 matches node:crypto', () => {
  for (const len of [0, 3, 55, 56, 63, 64, 65, 1000]) {
    const data = Uint8Array.from({ length: len }, (_, i) => (i * 31 + 7) & 0xff);
    assert.equal(hex(sha256(data)), createHash('sha256').update(data).digest('hex'));
  }
});
