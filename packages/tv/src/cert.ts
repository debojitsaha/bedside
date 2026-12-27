// The two certificate jobs the protocol needs, in DER:
// - read the RSA modulus and exponent out of a certificate (ours and the TV's),
//   because the pairing secret hashes them;
// - build the phone's self-signed client certificate around a key pair that
//   stays in the Keychain / Android Keystore. The native side only hands over
//   the public key and signs the bytes it is given.

export type RsaPublicKey = { modulus: Uint8Array; exponent: Uint8Array };

type Node = { tag: number; content: Uint8Array; end: number };

function readNode(buf: Uint8Array, pos: number): Node {
  const tag = buf[pos];
  let len = buf[pos + 1];
  let start = pos + 2;
  if (len & 0x80) {
    const count = len & 0x7f;
    len = 0;
    for (let i = 0; i < count; i++) len = len * 256 + buf[start + i];
    start += count;
  }
  if (tag === undefined || start + len > buf.length) throw new Error('bad DER');
  return { tag, content: buf.subarray(start, start + len), end: start + len };
}

function children(content: Uint8Array): Node[] {
  const out: Node[] = [];
  for (let pos = 0; pos < content.length; pos = out[out.length - 1].end) out.push(readNode(content, pos));
  return out;
}

/** Big-endian bytes without leading zeros, like Python's int.to_bytes(minimal). */
function unsigned(integer: Uint8Array): Uint8Array {
  let i = 0;
  while (i < integer.length - 1 && integer[i] === 0) i++;
  return integer.slice(i);
}

/** The RSA public key of an X.509 certificate (DER). */
export function rsaPublicKey(certificate: Uint8Array): RsaPublicKey {
  const tbs = children(readNode(certificate, 0).content)[0];
  const fields = children(tbs.content);
  // tbsCertificate: [0] version?, serial, signature, issuer, validity, subject, subjectPublicKeyInfo.
  const spki = fields[fields[0].tag === 0xa0 ? 6 : 5];
  const bitString = children(spki.content)[1];
  // First byte of a BIT STRING counts unused bits; then RSAPublicKey ::= SEQUENCE { n, e }.
  const [n, e] = children(readNode(bitString.content, 1).content);
  return { modulus: unsigned(n.content), exponent: unsigned(e.content) };
}

// Building

function der(tag: number, ...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, p) => sum + p.length, 0);
  const lenBytes: number[] = [];
  for (let l = length; l > 0; l = Math.floor(l / 256)) lenBytes.unshift(l % 256);
  const header = length < 0x80 ? [tag, length] : [tag, 0x80 | lenBytes.length, ...lenBytes];
  const out = new Uint8Array(header.length + length);
  out.set(header);
  let pos = header.length;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

const seq = (...parts: Uint8Array[]) => der(0x30, ...parts);
const NULL = Uint8Array.of(0x05, 0x00);

function integer(value: Uint8Array): Uint8Array {
  const v = unsigned(value);
  // A leading 1 bit would read as negative: pad with a zero byte.
  return der(0x02, v[0] & 0x80 ? Uint8Array.of(0, ...v) : v);
}

function oid(dotted: string): Uint8Array {
  const [a, b, ...rest] = dotted.split('.').map(Number);
  const out = [a * 40 + b];
  for (const n of rest) {
    const groups = [n & 0x7f];
    for (let v = n >>> 7; v > 0; v >>>= 7) groups.unshift((v & 0x7f) | 0x80);
    out.push(...groups);
  }
  return der(0x06, Uint8Array.from(out));
}

function time(date: Date): Uint8Array {
  const iso = date.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z';
  // UTCTime (YYMMDDhhmmssZ) through 2049, GeneralizedTime after, as RFC 5280 asks.
  const year = date.getUTCFullYear();
  return year < 2050
    ? der(0x17, new TextEncoder().encode(iso.slice(2)))
    : der(0x18, new TextEncoder().encode(iso));
}

const RSA_ENCRYPTION = '1.2.840.113549.1.1.1';
const SHA256_WITH_RSA = '1.2.840.113549.1.1.11';
const COMMON_NAME = '2.5.4.3';

export type CertificateRequest = RsaPublicKey & {
  commonName: string;
  /** Random positive serial number bytes. */
  serial: Uint8Array;
  notBefore: Date;
  notAfter: Date;
  /** Signs the bytes with the private key: RSA PKCS#1 v1.5 with SHA-256. */
  sign: (tbs: Uint8Array) => Promise<Uint8Array>;
};

/** A self-signed X.509 v3 certificate (DER), signed with SHA-256 and RSA. */
export async function selfSignedCertificate(req: CertificateRequest): Promise<Uint8Array> {
  const name = seq(der(0x31, seq(oid(COMMON_NAME), der(0x0c, new TextEncoder().encode(req.commonName)))));
  const algorithm = seq(oid(SHA256_WITH_RSA), NULL);
  const publicKey = seq(integer(req.modulus), integer(req.exponent));
  const tbs = seq(
    der(0xa0, integer(Uint8Array.of(2))), // v3
    integer(req.serial),
    algorithm,
    name,
    seq(time(req.notBefore), time(req.notAfter)),
    name,
    seq(seq(oid(RSA_ENCRYPTION), NULL), der(0x03, Uint8Array.of(0), publicKey)),
  );
  const signature = await req.sign(tbs);
  return seq(tbs, algorithm, der(0x03, Uint8Array.of(0), signature));
}
