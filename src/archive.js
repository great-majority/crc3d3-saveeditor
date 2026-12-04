import { SaveFormatError } from "./i18n/index.js";
import { encode } from "@msgpack/msgpack";
import { join, read, unpackBytes } from "./wire.js";

const signature = [0xbb, 0xc3, 0xaa, 0x9a, 0xa6, 0x4d, 0xad];
const footer = [0xed, 0xfb, 0xaa, 0x55];

function invalidDirectory() {
  throw new SaveFormatError("error.directory");
}

function directoryBounds(bytes) {
  if (bytes.length < 12 || !signature.every((v, i) => bytes[i] === v)) invalidDirectory();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const legacy = bytes[7] === 0x8e;
  const end = bytes.length - (legacy ? 4 : 12);
  const headerSize = legacy ? 8 : 7 + view.getUint16(10, true);
  if (!legacy) {
    const validHeader = bytes.length >= 29 && bytes[7] === 255 && view.getUint16(8, true) === 1 &&
      headerSize >= 17 && bytes[12] === 1;
    if (!validHeader || !footer.every((v, i) => bytes[end + 8 + i] === v)) invalidDirectory();
  }
  const size = legacy ? view.getInt32(end, true) : Number(view.getBigInt64(end, true));
  const start = end - size;
  if (size <= 0 || start < headerSize) invalidDirectory();
  return { legacy, headerSize, start, end };
}

function* directoryEntries(tree, prefix = "") {
  if (!Array.isArray(tree) || tree.length !== 3) invalidDirectory();
  const [, directories, files] = tree;
  for (const map of [directories, files]) {
    if (!map || typeof map !== "object" || Array.isArray(map)) invalidDirectory();
    if (Object.keys(map).some(name => !name || name.includes("/"))) invalidDirectory();
  }
  for (const [name, extent] of Object.entries(files)) yield [prefix + name, extent];
  for (const [name, child] of Object.entries(directories)) yield* directoryEntries(child, prefix + name + "/");
}

function readFiles(bytes, tree, bounds) {
  const files = new Map();
  const spans = [];
  for (const [path, extent] of directoryEntries(tree)) {
    if (!Array.isArray(extent) || extent.length !== 2) invalidDirectory();
    const [offset, length] = extent.map(Number);
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 ||
        offset + length > bounds.start || (length && offset < bounds.headerSize) || files.has(path)) invalidDirectory();
    if (length) spans.push([offset, offset + length]);
    files.set(path, bytes.subarray(offset, offset + length));
  }
  spans.sort(([a], [b]) => a - b);
  if (spans.some(([start], i) => i > 0 && start < spans[i - 1][1])) invalidDirectory();
  return files;
}

function directoryFooter(size, legacy) {
  const tail = new Uint8Array(legacy ? 4 : 12);
  const view = new DataView(tail.buffer);
  if (legacy) view.setInt32(0, size, true);
  else {
    view.setBigInt64(0, BigInt(size), true);
    tail.set(footer, 8);
  }
  return tail;
}

export class Archive {
  constructor(bytes) {
    const bounds = directoryBounds(bytes);
    this.legacy = bounds.legacy;
    this.bytes = bytes;
    this.header = bytes.subarray(0, bounds.headerSize);
    this.tree = read(unpackBytes(bytes.subarray(bounds.start, bounds.end)));
    this.files = readFiles(bytes, this.tree, bounds);
  }

  repack(fileBytes) {
    const tree = structuredClone(this.tree);
    const parts = [this.header];
    let offset = this.header.length;
    for (const [path, extent] of directoryEntries(tree)) {
      const blob = fileBytes(path);
      extent[0] = blob.length ? offset : 0;
      extent[1] = blob.length;
      parts.push(blob);
      offset += blob.length;
    }
    const index = encode(tree);
    return join([...parts, index, directoryFooter(index.length, this.legacy)]);
  }
}
