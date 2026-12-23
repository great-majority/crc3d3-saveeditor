import { SaveFormatError } from "./i18n/index.js";
import { Archive } from "./archive.js";
import { patch, read, unpackBytes } from "./wire.js";

export { Archive };
const latestTestedVersion = 1;
const globalPath = "gameplay/global/status.dat";
const statusPath = /^gameplay\/(player|maid|field_cast_npc|base)\/status_(\d+)\.dat$/;

export class Save extends Archive {
  #listeners = new Set();
  #revision = 0;

  subscribe = listener => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  getRevision = () => this.#revision;

  get changeCount() {
    return [...this.changes.values()].reduce((sum, edits) => sum + edits.size, 0);
  }

  get isNewerFormat() {
    return this.version > latestTestedVersion;
  }

  constructor(bytes) {
    super(bytes);
    const version = this.files.get("version.dat");
    this.version = version?.length >= 4 ? new DataView(version.buffer, version.byteOffset, 4).getInt32(0, true) : 0;
    this.records = [];
    this.docs = new Map();
    this.changes = new Map();
    for (const [path, blob] of this.files) {
      const match = path.match(statusPath);
      if (!match && path !== globalPath && path !== "metadata.dat") continue;
      const raw = unpackBytes(blob);
      const data = read(raw);
      if (!Array.isArray(data)) throw new SaveFormatError("error.directory");
      this.docs.set(path, { raw, data });
      if (match) this.records.push({ path, version: this.version, type: match[1], index: Number(match[2]),
        guid: data[3], name: [data[5], data[6]].filter(Boolean).join(" "), data });
    }
    if (!this.docs.has("metadata.dat")) throw new SaveFormatError("error.metadata");
    this.global = this.docs.has(globalPath) ? globalPath : null;
    this.main = this.records.find(r => r.type === "player" && r.guid === this.docs.get(globalPath)?.data[1]);
    if (this.version >= 1 && this.global) {
      const rank = { file: this.global, path: [10, 1], data: this.original(this.global, [10]) };
      for (const record of this.records) {
        if (record.type === "player") record.sharedRank = rank;
      }
    }
  }
  original(file, path) {
    return path.reduce((value, key) => value?.[key], this.docs.get(file).data);
  }
  get(file, path) {
    const edit = this.changes.get(file)?.get(JSON.stringify(path));
    return edit ? edit.value : this.original(file, path);
  }
  point(file, key) {
    return Number(this.get(file, [17, key]) ?? 0);
  }

  setPoint(file, key, value, { removeZero = false } = {}) {
    const path = [17, key];
    const original = this.original(file, path);
    // Returning to zero must also restore an originally absent point.
    if (value === Number(original ?? 0)) this.set(file, path, original);
    else this.set(file, path, removeZero && value === 0 ? undefined : value);
  }

  set(file, path, value) {
    const key = JSON.stringify(path);
    const base = this.original(file, path);
    const changes = this.changes.get(file);
    if (value === base || (typeof base === "bigint" && Number.isSafeInteger(value) && base === BigInt(value))) {
      if (!changes?.delete(key)) return;
      if (!changes.size) this.changes.delete(file);
    } else {
      if (changes?.has(key) && changes.get(key).value === value) return;
      const edits = changes ?? new Map();
      edits.set(key, { path, value });
      this.changes.set(file, edits);
    }
    this.#revision++;
    for (const listener of this.#listeners) listener();
  }
  editedBytes(path) {
    const edits = this.changes.get(path);
    return edits ? patch(this.docs.get(path).raw, [...edits.values()]) : this.files.get(path);
  }
  currentData(path) {
    return this.changes.has(path) ? read(this.editedBytes(path)) : this.docs.get(path).data;
  }
  build() {
    if (!this.changes.size) return this.bytes;
    return this.repack(path => this.editedBytes(path));
  }
}
