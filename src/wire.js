import { SaveFormatError } from "./i18n/index.js";
// Rewrite just the edited MessagePack paths. Sibling tokens (including maps with
// integer keys, float32 values, extensions and 64-bit ticks) stay byte-exact.
import { decode, decodeMulti, encode, ExtData } from "@msgpack/msgpack";

export const read = bytes => decode(bytes, { useBigInt64: true });
export function join(parts) {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function inflateBlock(src, size) {
  const out = new Uint8Array(size);
  let i = 0, pos = 0;
  function length(n) {
    if (n === 15) {
      let extra;
      do {
        if (i >= src.length) throw new SaveFormatError("error.lz4Length");
        extra = src[i++];
        n += extra;
      } while (extra === 255);
    }
    return n;
  }
  while (i < src.length) {
    const token = src[i++];
    const literals = length(token >> 4);
    if (i + literals > src.length || pos + literals > size) throw new SaveFormatError("error.lz4Data");
    out.set(src.subarray(i, i + literals), pos);
    i += literals;
    pos += literals;
    if (i === src.length) break;
    const offset = src[i] | (src[i + 1] << 8);
    i += 2;
    const count = 4 + length(token & 15);
    if (i > src.length || !offset || offset > pos || pos + count > size) throw new SaveFormatError("error.lz4Offset");
    for (let end = pos + count; pos < end; pos++) out[pos] = out[pos - offset];
  }
  if (pos !== size) throw new SaveFormatError("error.lz4Size");
  return out;
}

export function unpackBytes(bytes) {
  const envelope = read(bytes);
  if (!(Array.isArray(envelope) && envelope[0] instanceof ExtData && envelope[0].type === 98)) return bytes;
  const sizes = [...decodeMulti(envelope[0].data)];
  if (sizes.length !== envelope.length - 1 || sizes.some(n => !Number.isSafeInteger(n) || n < 0) ||
      sizes.reduce((a, b) => a + b, 0) > 256 * 1024 ** 2) throw new SaveFormatError("error.blockSize");
  return join(sizes.map((size, i) => {
    if (!(envelope[i + 1] instanceof Uint8Array)) throw new SaveFormatError("error.block");
    return inflateBlock(envelope[i + 1], size);
  }));
}

// MessagePack scalar payload sizes, including the type byte of fixed extensions.
const fixedWidths = {
  0xca: 4, 0xcb: 8,                                      // float
  0xcc: 1, 0xcd: 2, 0xce: 4, 0xcf: 8,                    // unsigned integer
  0xd0: 1, 0xd1: 2, 0xd2: 4, 0xd3: 8,                    // signed integer
  0xd4: 2, 0xd5: 3, 0xd6: 5, 0xd7: 9, 0xd8: 17,           // fixed extension
};
const lengthWidths = {
  0xc4: 1, 0xc5: 2, 0xc6: 4,    // binary
  0xc7: 1, 0xc8: 2, 0xc9: 4,    // extension
  0xd9: 1, 0xda: 2, 0xdb: 4,    // string
  0xdc: 2, 0xdd: 4,             // array
  0xde: 2, 0xdf: 4,             // map
};
const lengthReaders = { 1: "getUint8", 2: "getUint16", 4: "getUint32" };

// For a container, at points to its first child. For a scalar it points past the value.
function token(view, start) {
  const tag = view.getUint8(start);
  const payload = start + 1;
  if ((tag & 0xf0) === 0x80) return { at: payload, count: tag & 15, map: true };
  if ((tag & 0xf0) === 0x90) return { at: payload, count: tag & 15, map: false };
  if ((tag & 0xe0) === 0xa0) return { at: payload + (tag & 31) };

  const width = lengthWidths[tag];
  if (!width) return { at: payload + (fixedWidths[tag] ?? 0) };

  const size = view[lengthReaders[width]](payload);
  const body = payload + width;
  if (tag >= 0xdc) return { at: body, count: size, map: tag >= 0xde };
  const typeBytes = tag >= 0xc7 && tag <= 0xc9 ? 1 : 0;
  return { at: body + typeBytes + size };
}

function skip(view, at) {
  let pending = 1;
  while (pending > 0) {
    const t = token(view, at);
    at = t.at;
    pending += (t.count ?? 0) * (t.map ? 2 : 1) - 1;
  }
  return at;
}

function mapHeader(n) {
  if (n < 16) return Uint8Array.of(0x80 | n);
  if (n <= 65535) return Uint8Array.of(0xde, n >> 8, n);
  return Uint8Array.of(0xdf, n >>> 24, n >>> 16, n >>> 8, n);
}

function editsByChild(edits) {
  const groups = new Map();
  for (const { path: [key, ...path], value } of edits) {
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ path, value });
  }
  return groups;
}

// Keep both the raw key and the raw value so untouched entries can be copied verbatim.
function* childSpans(bytes, view, container) {
  let start = container.at;
  for (let index = 0; index < container.count; index++) {
    const valueStart = container.map ? skip(view, start) : start;
    const key = container.map ? read(bytes.subarray(start, valueStart)) : index;
    const end = skip(view, valueStart);
    yield { key, start, valueStart, end };
    start = end;
  }
}

// changes is an array of {path, value}; undefined removes a map entry.
export function patch(bytes, changes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  function visit(start, edits) {
    if (!edits[0].path.length) {
      const value = edits[0].value;
      return encode(value, { useBigInt64: typeof value === "bigint" });
    }
    const container = token(view, start);
    const nilMap = bytes[start] === 0xc0 && edits.every(edit => typeof edit.path[0] === "string");
    if (container.count === undefined && !nilMap) throw new SaveFormatError("error.fieldType");
    const isMap = container.map || nilMap;
    const pending = editsByChild(edits);
    const parts = [];
    let count = container.count ?? 0;
    for (const entry of childSpans(bytes, view, container)) {
      const child = pending.get(entry.key);
      if (!child) {
        parts.push(bytes.subarray(entry.start, entry.end));
        continue;
      }
      pending.delete(entry.key);
      if (isMap && !child[0].path.length && child[0].value === undefined) {
        count--;
        continue;
      }
      parts.push(bytes.subarray(entry.start, entry.valueStart), visit(entry.valueStart, child));
    }
    for (const [key, child] of pending) {
      if (!isMap || child.length !== 1 || child[0].path.length) throw new SaveFormatError("error.missingField");
      if (child[0].value !== undefined) {
        parts.push(encode(key), encode(child[0].value));
        count++;
      }
    }
    const header = isMap ? mapHeader(count) : bytes.subarray(start, container.at);
    return join([header, ...parts]);
  }
  return changes.length ? visit(0, changes) : bytes;
}
