import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Writer } from './protobuf.ts';
import {
  APPS,
  appLinkMessage,
  BEDSIDE_FEATURES,
  decodeRemoteMessage,
  digitKey,
  Direction,
  Feature,
  Key,
  keyMessage,
  RemoteSession,
} from './remote.ts';
import { hex } from './sha256.ts';

const fromTv = (field: number, body: Writer) => new Writer().bytesField(field, body).finish();

test('key presses encode as remote_key_inject', () => {
  // field 10 { key_code 19, direction SHORT }
  assert.equal(hex(keyMessage(Key.DPAD_UP)), '5204' + '0813' + '1003');
  assert.equal(hex(keyMessage(Key.MUTE)), '5205' + '08a401' + '1003');
  assert.equal(hex(keyMessage(Key.DPAD_CENTER, Direction.START_LONG)), '5204' + '0817' + '1001');
  assert.equal(digitKey(0), Key.NUM_0);
  assert.equal(digitKey(9), Key.NUM_9);
  assert.throws(() => digitKey(10));
});

test('app links encode as remote_app_link_launch_request', () => {
  const msg = appLinkMessage(APPS.youtube.link);
  // field 90 → tag 0xd2 0x05.
  assert.equal(hex(msg.slice(0, 3)), 'd20519');
  assert.equal(Buffer.from(msg.slice(5)).toString(), 'https://www.youtube.com');
});

test('session answers configure, set_active and pings', () => {
  const session = new RemoteSession();
  const tvFeatures = Feature.PING | Feature.KEY | Feature.VOLUME | Feature.IME;
  const configure = fromTv(
    1,
    new Writer().int(1, tvFeatures).bytesField(2, new Writer().string(1, 'BRAVIA 4K').string(2, 'Sony').string(6, '5.2')),
  );
  const first = session.receive(configure);
  assert.deepEqual(first.message, {
    type: 'configure',
    features: tvFeatures,
    model: 'BRAVIA 4K',
    vendor: 'Sony',
    appVersion: '5.2',
  });
  // Only what both sides support: PING | KEY | VOLUME = 67.
  assert.equal(session.features, BEDSIDE_FEATURES & tvFeatures);
  assert.equal(
    hex(first.reply!),
    '0a1b' + '0843' + '1217' + '1801' + '220131' + '2a0961747672656d6f7465' + '3205312e302e30',
  );

  assert.equal(hex(session.receive(fromTv(2, new Writer().int(1, 611))).reply!), '1202' + '0843');

  const ping = session.receive(fromTv(8, new Writer().int(1, 42).int(2, 3)));
  assert.deepEqual(ping.message, { type: 'ping', val1: 42 });
  assert.equal(hex(ping.reply!), '4a02' + '082a');
  // Negative int32 values come back unchanged.
  assert.deepEqual(session.receive(fromTv(8, new Writer().int(1, -7))).message, { type: 'ping', val1: -7 });
});

test('state messages decode without replies', () => {
  const session = new RemoteSession();
  const start = session.receive(fromTv(40, new Writer().bool(1, true)));
  assert.deepEqual(start, { message: { type: 'start', started: true }, reply: null });

  const volume = fromTv(50, new Writer().int(6, 100).int(7, 15).bool(8, false));
  assert.deepEqual(decodeRemoteMessage(volume), { type: 'volume', level: 15, max: 100, muted: false });

  const app = fromTv(20, new Writer().bytesField(1, new Writer().string(12, 'com.netflix.ninja')));
  assert.deepEqual(decodeRemoteMessage(app), { type: 'app', packageName: 'com.netflix.ninja' });

  assert.deepEqual(decodeRemoteMessage(fromTv(61, new Writer())), { type: 'unknown', field: 61 });
});
