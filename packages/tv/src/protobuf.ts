// Just enough protobuf for the Android TV Remote protocol: varints and
// length-delimited fields, plus the varint length prefix every message on the
// wire carries. Field values decode to numbers (varints) or bytes (everything
// length-delimited: strings, bytes, sub-messages).

export type Field = number | Uint8Array;
/** Field number → values in wire order (repeated fields keep every value). */
export type Fields = Map<number, Field[]>;

const VARINT = 0;
const FIXED64 = 1;
const BYTES = 2;
const FIXED32 = 5;

export function varint(value: number): number[] {
  // Negative int32 values go out as ten bytes of 64-bit two's complement.
  let n = value < 0 ? BigInt.asUintN(64, BigInt(value)) : BigInt(value);
  const out: number[] = [];
  while (n > 0x7fn) {
    out.push(Number(n & 0x7fn) | 0x80);
    n >>= 7n;
  }
  out.push(Number(n));
  return out;
}

/** Reads a varint at `pos`. Null when the bytes end before it does. */
export function readVarint(buf: Uint8Array, pos: number): { value: number; next: number } | null {
  let value = 0n;
  for (let i = pos; i < buf.length && i < pos + 10; i++) {
    value |= BigInt(buf[i] & 0x7f) << BigInt(7 * (i - pos));
    // Read as signed 64-bit, so a negative int32 comes back as itself.
    if (buf[i] < 0x80) return { value: Number(BigInt.asIntN(64, value)), next: i + 1 };
  }
  if (buf.length >= pos + 10) throw new Error('varint too long');
  return null;
}

export class Writer {
  private bytes: number[] = [];

  /** Writes a varint field. Zero is skipped, as proto3 does, unless `always`. */
  int(field: number, value: number, always = false): this {
    if (value === 0 && !always) return this;
    this.bytes.push(...varint((field << 3) | VARINT), ...varint(value));
    return this;
  }

  bool(field: number, value: boolean): this {
    return this.int(field, value ? 1 : 0);
  }

  /** Writes a length-delimited field: bytes, a string or a nested message. */
  bytesField(field: number, value: Uint8Array | string | Writer): this {
    const data = typeof value === 'string' ? utf8(value) : value instanceof Writer ? value.finish() : value;
    this.bytes.push(...varint((field << 3) | BYTES), ...varint(data.length), ...data);
    return this;
  }

  /** A string field, skipped when empty as proto3 does. */
  string(field: number, value: string): this {
    return value ? this.bytesField(field, value) : this;
  }

  finish(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

export function decode(buf: Uint8Array): Fields {
  const fields: Fields = new Map();
  let pos = 0;
  while (pos < buf.length) {
    const key = must(readVarint(buf, pos));
    pos = key.next;
    const field = Math.floor(key.value / 8);
    const type = key.value % 8;
    let value: Field;
    if (type === VARINT) {
      const v = must(readVarint(buf, pos));
      value = v.value;
      pos = v.next;
    } else if (type === BYTES) {
      const len = must(readVarint(buf, pos));
      if (len.next + len.value > buf.length) throw new Error('truncated field');
      value = buf.subarray(len.next, len.next + len.value);
      pos = len.next + len.value;
    } else if (type === FIXED64 || type === FIXED32) {
      // Not used by these protocols; skip over it.
      pos += type === FIXED64 ? 8 : 4;
      continue;
    } else {
      throw new Error(`unsupported wire type ${type}`);
    }
    const list = fields.get(field);
    if (list) list.push(value);
    else fields.set(field, [value]);
  }
  return fields;
}

export function num(fields: Fields, field: number): number {
  const v = fields.get(field)?.[0];
  return typeof v === 'number' ? v : 0;
}

export function bytes(fields: Fields, field: number): Uint8Array | undefined {
  const v = fields.get(field)?.[0];
  return v instanceof Uint8Array ? v : undefined;
}

export function str(fields: Fields, field: number): string {
  const v = bytes(fields, field);
  return v ? fromUtf8(v) : '';
}

export function sub(fields: Fields, field: number): Fields | undefined {
  const v = bytes(fields, field);
  return v ? decode(v) : undefined;
}

/** Prefixes a message with its length, as both services expect on the wire. */
export function frame(message: Uint8Array): Uint8Array {
  const prefix = varint(message.length);
  const out = new Uint8Array(prefix.length + message.length);
  out.set(prefix);
  out.set(message, prefix.length);
  return out;
}

/** Splits a TLS byte stream back into messages; chunks can break anywhere. */
export class FrameReader {
  private buf = new Uint8Array(0);

  push(chunk: Uint8Array): Uint8Array[] {
    const joined = new Uint8Array(this.buf.length + chunk.length);
    joined.set(this.buf);
    joined.set(chunk, this.buf.length);
    const messages: Uint8Array[] = [];
    let pos = 0;
    for (;;) {
      const len = readVarint(joined, pos);
      if (!len || len.next + len.value > joined.length) break;
      messages.push(joined.slice(len.next, len.next + len.value));
      pos = len.next + len.value;
    }
    this.buf = joined.slice(pos);
    return messages;
  }
}

export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function fromUtf8(data: Uint8Array): string {
  // Hermes has TextEncoder but not always TextDecoder.
  const escaped = Array.from(data, (b) => '%' + b.toString(16).padStart(2, '0')).join('');
  try {
    return decodeURIComponent(escaped);
  } catch {
    return String.fromCharCode(...data);
  }
}

function must<T>(v: T | null): T {
  if (v == null) throw new Error('truncated message');
  return v;
}
