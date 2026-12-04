import test from "node:test";
import assert from "node:assert/strict";
import { catalogs, translator } from "../src/i18n/index.js";
import { levelEdit, levelRows } from "../src/levels.js";

test("Japanese and English define the same messages and placeholders", () => {
  const keys = Object.keys(catalogs.ja).sort();
  assert.deepEqual(Object.keys(catalogs.en).sort(), keys);
  const placeholders = message => [...message.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
  for (const key of keys) {
    assert.deepEqual(placeholders(catalogs.en[key]), placeholders(catalogs.ja[key]), key);
    assert.ok(catalogs.en[key].trim(), key);
  }
});

test("Localizing skill labels leaves edit addresses, missing skills and XP values identical", () => {
  const record = { type: "maid", data: { 15: { "__playSkill|10": [0, 123, 7], "__kizuna|a": [0, 0, 0] } } };
  const names = new Map([["a", "Alice"]]);
  const ja = levelRows(record, names, translator("ja"));
  const en = levelRows(record, names, translator("en"));
  const edits = rows => rows.map(({ name, ...row }) => [row, levelEdit(row, 3, undefined)]);
  assert.deepEqual(edits(ja), edits(en));
  assert.equal(en.find(row => row.group === "bond").name, "Alice");
  assert.equal(en.find(row => row.skillKey === "__playSkill|130").name, "Kiss");
  assert.equal(translator("en")("levels.total", { value: 9223372036854775807n }), "Total XP: 9,223,372,036,854,775,807");
});
