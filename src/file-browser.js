import { read, unpackBytes } from "./wire.js";
import { fileTypes, presetTypes } from "./status-fields.js";
import { recordTypes } from "./structure.js";
import { readBinary } from "./binary-reader.js";

function decodePreset(bytes, path) {
  const value = read(unpackBytes(bytes));
  if (path === "maiddata") {
    for (const [index, type] of ["propData", "colorData", "bodyData"].entries()) {
      const data = value[index + 1];
      if (data instanceof Uint8Array && data.length) value[index + 1] = readBinary(data, type);
    }
  }
  return { value, type: presetTypes[path] };
}

export function decodeEntry(save, archive, path) {
  const bytes = archive.files.get(path);
  if (archive !== save && Object.hasOwn(presetTypes, path)) return decodePreset(bytes, path);
  if (archive !== save) return { value: read(unpackBytes(bytes)) };
  if (save.docs.has(path)) {
    const record = save.records.find(r => r.path === path);
    let type = record ? recordTypes[record.type] : fileTypes[path];
    if (save.version === 0 && record?.type === "player") type = "playerV0";
    if (save.version === 0 && path === save.global) type = "globalV0";
    return { value: save.currentData(path), type };
  }
  if (path === "version.dat" && bytes.length === 4)
    return { value: new DataView(bytes.buffer, bytes.byteOffset, 4).getInt32(0, true) };
  if (path === "common/script_manager.dat") return { value: readBinary(bytes, "script") };
  const value = read(unpackBytes(bytes));
  return Object.hasOwn(fileTypes, path) ? { value, type: fileTypes[path] } : { value };
}

const imageSignatures = [
  ["image/jpeg", [255, 216, 255]],
  ["image/png", [137, 80, 78, 71, 13, 10, 26, 10]],
];

export function filePreview(save, { archive, path }) {
  const bytes = archive.files.get(path);
  const image = imageSignatures.find(([, signature]) => signature.every((byte, index) => bytes[index] === byte));
  if (image) return { kind: "image", bytes, mime: image[0] };
  try {
    return { kind: "json", ...decodeEntry(save, archive, path) };
  } catch {
    const sample = bytes.subarray(0, 256);
    const hex = Array.from(sample, n => n.toString(16).padStart(2, "0")).join(" ");
    return { kind: "binary", size: bytes.length, hex, truncated: bytes.length > sample.length };
  }
}
