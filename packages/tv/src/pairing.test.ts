import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, X509Certificate } from 'node:crypto';
import { rsaPublicKey, selfSignedCertificate, type RsaPublicKey } from './cert.ts';
import {
  decodePairingMessage,
  nextPairingStep,
  pairingConfiguration,
  pairingOptions,
  pairingRequest,
  pairingSecret,
  pairingSecretMessage,
} from './pairing.ts';
import { Writer } from './protobuf.ts';
import { hex } from './sha256.ts';
import { clientCertificate } from './transport.ts';

function keyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' });
  const key: RsaPublicKey = {
    modulus: Buffer.from(jwk.n!, 'base64url'),
    exponent: Buffer.from(jwk.e!, 'base64url'),
  };
  return { privateKey, publicKey, key };
}

function certificateFor(pair: ReturnType<typeof keyPair>, commonName = 'atvremote') {
  return selfSignedCertificate({
    ...pair.key,
    commonName,
    serial: Uint8Array.of(0x9a, 1, 2),
    notBefore: new Date('2026-12-27T00:00:00Z'),
    notAfter: new Date('2036-12-25T00:00:00Z'),
    sign: async (tbs) => sign('sha256', tbs, pair.privateKey),
  });
}

test('self-signed certificate parses, verifies and gives the key back', async () => {
  const pair = keyPair();
  const der = await certificateFor(pair);
  const cert = new X509Certificate(der);
  assert.ok(cert.verify(pair.publicKey));
  assert.equal(cert.subject, 'CN=atvremote');
  assert.equal(cert.serialNumber.toLowerCase(), '9a0102');
  assert.equal(cert.validToDate.toISOString(), '2036-12-25T00:00:00.000Z');
  const key = rsaPublicKey(der);
  assert.equal(hex(key.modulus), hex(pair.key.modulus));
  assert.equal(hex(key.exponent), '010001');
});

test('clientCertificate builds once, then reuses the saved one', async () => {
  const pair = keyPair();
  let saved: Uint8Array | null = null;
  const native = {
    publicKey: async () => pair.key,
    sign: async (data: Uint8Array) => sign('sha256', data, pair.privateKey),
    certificate: async () => saved,
    saveCertificate: async (der: Uint8Array) => {
      saved = der;
    },
  };
  const first = await clientCertificate(native);
  assert.ok(new X509Certificate(first).verify(pair.publicKey));
  assert.equal(await clientCertificate(native), first);
});

test('pairing secret follows the protocol and checks the code', async () => {
  const client = keyPair();
  const server = keyPair();
  const tail = 'a1b2';
  // The same formula, written out with node:crypto.
  const expected = createHash('sha256')
    .update(client.key.modulus)
    .update(client.key.exponent)
    .update(server.key.modulus)
    .update(server.key.exponent)
    .update(Buffer.from(tail, 'hex'))
    .digest();
  const code = expected.subarray(0, 1).toString('hex') + tail;

  // Keys as read back from the certificates, the way the app will get them.
  const clientKey = rsaPublicKey(await certificateFor(client));
  const serverKey = rsaPublicKey(await certificateFor(server, 'tv'));
  assert.equal(hex(pairingSecret(clientKey, serverKey, code)!), expected.toString('hex'));
  assert.equal(hex(pairingSecret(clientKey, serverKey, ` ${code.toUpperCase()} `)!), expected.toString('hex'));

  const wrongFirst = ((expected[0] + 1) % 256).toString(16).padStart(2, '0') + tail;
  assert.equal(pairingSecret(clientKey, serverKey, wrongFirst), null);
  assert.equal(pairingSecret(clientKey, serverKey, '12345'), null);
  assert.equal(pairingSecret(clientKey, serverKey, 'zzzzzz'), null);
});

test('pairing messages encode as polo OuterMessage', () => {
  // protocol_version 2, status 200, pairing_request { service_name, client_name }.
  assert.equal(
    hex(pairingRequest('Bedside')),
    '0802' + '10c801' + '5214' + '0a0961747672656d6f7465' + '120742656473696465',
  );
  // options { input_encodings { type HEX, symbol_length 6 }, preferred_role INPUT }.
  assert.equal(hex(pairingOptions()), '0802' + '10c801' + 'a20108' + '0a0408031006' + '1801');
  // configuration { encoding { HEX, 6 }, client_role INPUT }.
  assert.equal(hex(pairingConfiguration()), '0802' + '10c801' + 'f20108' + '0a0408031006' + '1001');
  assert.equal(hex(pairingSecretMessage(Uint8Array.of(1, 2))), '0802' + '10c801' + 'c20204' + '0a020102');
});

test('pairing steps follow the TV', () => {
  const tv = (field: number, body = new Writer()) =>
    new Writer().int(1, 2, true).int(2, 200, true).bytesField(field, body).finish();

  const ack = decodePairingMessage(tv(11, new Writer().string(1, 'BRAVIA')));
  assert.deepEqual(ack, { type: 'request_ack', serverName: 'BRAVIA' });
  assert.deepEqual(nextPairingStep(ack), pairingOptions());
  assert.deepEqual(nextPairingStep(decodePairingMessage(tv(20))), pairingConfiguration());
  assert.equal(nextPairingStep(decodePairingMessage(tv(31))), 'enter_code');
  assert.equal(nextPairingStep(decodePairingMessage(tv(41, new Writer().bytesField(1, Uint8Array.of(1))))), 'paired');

  const bad = new Writer().int(1, 2, true).int(2, 402, true).finish();
  assert.deepEqual(nextPairingStep(decodePairingMessage(bad)), { error: 'wrong code' });
});
