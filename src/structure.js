import { ExtData } from "@msgpack/msgpack";
import { statusFields } from "./status-fields.js";

const base = statusFields["CRC.Status.BaseStatus"];
export const recordTypes = {
  player: "CRC.Status.PlayerStatus",
  maid: "CRC.Status.MaidStatus",
  field_cast_npc: "CRC.Status.MaidStatus",
  base: "CRC.Status.BaseStatus",
};

function fieldDescriptor(type, index) {
  const own = statusFields[type]?.[index];
  if (own !== undefined) return own;
  if (type === recordTypes.maid || type === recordTypes.player) return base[index];
}

export function scalar(value) {
  if (value instanceof Uint8Array) return JSON.stringify("Binary (" + value.byteLength + " bytes)");
  if (value instanceof ExtData) return JSON.stringify("Extension " + value.type + " (" + value.data.byteLength + " bytes)");
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (typeof value === "number" && !Number.isFinite(value)) return JSON.stringify(String(value));
  if (value === null || typeof value !== "object")
    return typeof value === "string" ? JSON.stringify(value) : String(value);
}

export function children(value, type) {
  const named = Array.isArray(value) && typeof type === "string" && Object.hasOwn(statusFields, type);
  const list = Array.isArray(value) && !named;
  const entries = Object.entries(value).map(([index, child]) => {
    const field = named ? fieldDescriptor(type, index) : undefined;
    const key = Array.isArray(field) ? field[0] : field ?? index;
    const childType = Array.isArray(type) ? type[1] : Array.isArray(field) ? field[1] : undefined;
    return [list ? Number(index) : key, child, childType];
  });
  return {list, entries};
}

// Emit integer literals directly so 64-bit game values retain all digits.
export function prettyJson(value, type, indent = "") {
  const text = scalar(value);
  if (text !== undefined) return text;
  const {list, entries} = children(value, type);
  const [open, close] = list ? ["[", "]"] : ["{", "}"];
  if (!entries.length) return open + close;
  const inner = indent + "  ";
  const lines = entries.map(([key, child, childType]) =>
    inner + (list ? "" : JSON.stringify(key) + ": ") + prettyJson(child, childType, inner));
  return open + "\n" + lines.join(",\n") + "\n" + indent + close;
}
