import { translateJapanese } from "./i18n/index.js";
import { Tables } from "./tables.js";

const fixedGroups = [
  ["base", Tables.BASE_KEYS, Tables.BASE_STEPS],
  ["romanceStats", Tables.DISPLAY_VALUE_KEYS, Tables.BASE_STEPS],
  ["sensitivity", Tables.BODY_KEYS, Tables.BODY],
  ["rank", ["__guestRank"], Tables.GUEST],
];
const fixedParameters = new Map(fixedGroups.flatMap(([group, keys, steps]) =>
  keys.map(key => [key, { group, steps }])
));

// Keys in these families contain an ID after the first "|".
const skillFamily = {
  group: "romanceSkill", steps: Tables.PLAY_SKILL,
  label: (id, names, t) => Tables.PLAY_SKILL_KEYS.includes(id) ? t("skill." + id) : t("levels.unknownSkill", { id }),
};
const families = new Map([
  ["__kizuna", { group: "bond", steps: Tables.BOND, label: (id, names) => names.get(id) ?? id }],
  ["__playSkill", skillFamily],
  ["__sexPersonality", { group: "personality", steps: Tables.PERSONALITY, label: id => id }],
]);

function parameterDefinition(key, data, names, t) {
  if (fixedParameters.has(key)) return { ...fixedParameters.get(key), name: t("stat." + key) };
  const separator = key.indexOf("|");
  const family = separator < 0 ? undefined : families.get(key.slice(0, separator));
  if (family) {
    const name = family.label(key.slice(separator + 1), names, t);
    return { group: family.group, steps: family.steps, name };
  }
  return { group: "other", name: key, steps: data?.[3] };
}

function levelRow({ group, name, steps, data, path, skillKey, file }) {
  if (!Array.isArray(data) || !steps?.length) return null;
  let total = 0n;
  const thresholds = steps.map(cost => total += BigInt(cost));
  return { group, name, file, path, data, steps, thresholds, skillKey };
}

export function levelRows(record, names, t = translateJapanese) {
  const parameters = record.data[15] ?? {};
  const stored = [];
  for (const [key, data] of Object.entries(parameters)) {
    if (record.version >= 1 && key === "__guestRank") continue;
    const definition = parameterDefinition(key, data, names, t);
    const row = levelRow({ ...definition, data, path: [15, key, 1] });
    if (row) stored.push(row);
  }
  if (record.sharedRank) {
    const rank = levelRow({ ...record.sharedRank, group: "rank", name: t("stat.__guestRank"), steps: Tables.GUEST });
    if (rank) stored.push(rank);
  }
  if (!["maid", "field_cast_npc"].includes(record.type)) return stored;

  const classes = (record.data[51] ?? []).map((entry, index) => {
    const classId = entry[2];
    const steps = Tables.CLASS_STEPS[classId];
    if (!steps) return null;
    const name = t("class." + classId);
    return levelRow({ group: "cast", name, steps, data: entry[1], path: [51, index, 1, 1] });
  }).filter(Boolean);

  const missing = Tables.PLAY_SKILL_KEYS
    .filter(id => !parameters["__playSkill|" + id])
    .map(id => {
      const name = t("skill." + id);
      const skillKey = "__playSkill|" + id;
      return levelRow({ ...skillFamily, name, skillKey, path: [15, skillKey], data: [0, 0, 0] });
    });
  return [...stored, ...classes, ...missing];
}

export function levelAt(row, xp) {
  return row.thresholds.filter(n => n <= BigInt(xp)).length;
}
export function levelOptions(row) {
  const levels = row.thresholds.filter(x => x >= 0n && x < 2n ** 63n).map(x => levelAt(row, x));
  return [...new Set([levelAt(row, 0), levelAt(row, row.data[1]), ...levels])].sort((a,b) => a-b);
}
export function xpAt(row, level) {
  if (level === levelAt(row, row.data[1])) return row.data[1];
  const xp = row.thresholds[level - 1] ?? 0n;
  return xp <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(xp) : xp;
}

// A learned parameter edits its XP field. An unplayed skill creates or restores the whole record.
export function storedXP(row, stored) {
  return row.skillKey ? stored?.[1] ?? 0 : stored;
}
export function levelEdit(row, level, original) {
  const xp = xpAt(row, level);
  if (!row.skillKey) return xp;
  return xp === row.data[1] ? original : [0, xp, 0];
}
