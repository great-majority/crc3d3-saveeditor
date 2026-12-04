import { SaveFormatError } from "./i18n/index.js";
import { layout } from "./preset-layout.js";

const utf8 = new TextDecoder("utf-8", { fatal: true });

class Reader {
  constructor(bytes) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.pos = 0;
  }

  take(size) {
    const start = this.pos;
    if (size < 0 || start + size > this.bytes.length) throw new SaveFormatError("error.binaryLength");
    this.pos += size;
    return start;
  }

  readBytes(size) {
    const start = this.take(size);
    return this.bytes.subarray(start, this.pos);
  }

  readString() {
    let size = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      const byte = this.view.getUint8(this.take(1));
      size += (byte & 127) * 2 ** shift;
      if (byte < 128) return utf8.decode(this.readBytes(size));
    }
    throw new SaveFormatError("error.stringLength");
  }

  expectHeader(expected) {
    const header = this.readString();
    if (header !== expected) throw new SaveFormatError("error.binaryHeader");
    return header;
  }

  readArray(itemType, count) {
    if (count < 0 || count > this.bytes.length - this.pos) throw new SaveFormatError("error.arrayLength");
    return Array.from({ length: count }, () => this.read(itemType));
  }

  readFields(fields) {
    return Object.fromEntries(Object.entries(fields).map(([name, type]) => [name, this.read(type)]));
  }

  read(type) {
    if (type.startsWith("=")) return this.expectHeader(type.slice(1));
    if (type.startsWith("?")) return this.read("bool") ? this.read(type.slice(1)) : null;
    if (type.startsWith("*")) return this.readArray(type.slice(1), this.read("i"));
    if (/^[2-4][fi]$/.test(type)) return this.readArray(type[1], Number(type[0]));
    switch (type) {
      case "i": return this.view.getInt32(this.take(4), true);
      case "Q": return this.view.getBigUint64(this.take(8), true);
      case "f": return this.view.getFloat32(this.take(4), true);
      case "str": return this.readString();
      case "blob": return this.readBytes(this.read("i"));
      case "bool": {
        const byte = this.view.getUint8(this.take(1));
        if (byte > 1) throw new SaveFormatError("error.boolean");
        return Boolean(byte);
      }
      case "Attachment": {
        const base = this.readFields(layout.Attachment);
        if (base.version === 2001) return base;
        if (base.version !== 2002) throw new SaveFormatError("error.attachmentVersion");
        return { ...base, ...this.readFields({ boneChildMode: "bool", boneChildBoneName: "?str" }) };
      }
      default:
        if (Object.hasOwn(layout, type)) return this.readFields(layout[type]);
        throw new SaveFormatError("error.binaryType");
    }
  }

  readScript() {
    this.expectHeader("CM3D2_SCRIPT");
    const version = this.read("i");
    this.expectHeader("CM3D2_KAG");
    return { version, ...this.readFields({ kagVersion: "i", kag: "blob", fadeWait: "bool", enabled: "bool" }) };
  }
}

export function readBinary(bytes, type) {
  const reader = new Reader(bytes);
  const value = type === "script" ? reader.readScript() : reader.read(type);
  if (reader.pos !== bytes.length) throw new SaveFormatError("error.trailingBytes");
  return value;
}
