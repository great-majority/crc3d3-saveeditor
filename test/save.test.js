import test from "node:test";
import assert from "node:assert/strict";
import { encode, ExtData } from "@msgpack/msgpack";
import { Save } from "../src/save.js";
import { join, patch, read, unpackBytes } from "../src/wire.js";
import { levelAt, levelOptions, levelRows, xpAt } from "../src/levels.js";

const statusFile = "gameplay/maid/status_0.dat";
function slot(legacy) {
  const header = Uint8Array.from([0xbb,0xc3,0xaa,0x9a,0xa6,0x4d,0xad,
    ...(legacy ? [0x8e] : [255,1,0,10,0,1,0,0,0,0])]);
  const fields = Array(52).fill(null);
  fields[3] = "heroine";
  fields[15] = { "__playSkill|10": [0,123,7] };
  const status = encode(fields), meta = encode([0]), opaque = Uint8Array.of(32,47,88,21);
  const tree = [0,{gameplay:[0,{maid:[0,{},{"status_0.dat":[header.length,status.length]}]},{}]},
    {"metadata.dat":[header.length+status.length,meta.length],
      "unknown.bin":[header.length+status.length+meta.length,opaque.length]}];
  const index = encode(tree), tail = new Uint8Array(legacy ? 4 : 12);
  new DataView(tail.buffer).setUint32(0,index.length,true);
  if (!legacy) tail.set([0xed,0xfb,0xaa,0x55],8);
  return join([header,status,meta,opaque,index,tail]);
}
for (const legacy of [true,false]) {
  test("Archive round trip, insert missing skill and nil point map: legacy=" + legacy, () => {
    const bytes = slot(legacy), save = new Save(bytes);
    assert.equal(save.build(),bytes);
    save.set(statusFile,[15,"__playSkill|130"],[0,300,0]);
    save.set(statusFile,[15,"__playSkill|10",1],700);
    save.set(statusFile,[17,"test"],99999999999);
    const after = new Save(save.build());
    assert.deepEqual(after.original(statusFile,[15]),{"__playSkill|10":[0,700,7],"__playSkill|130":[0,300,0]});
    assert.equal(after.original(statusFile,[17,"test"]),99999999999n);
    assert.deepEqual(after.files.get("unknown.bin"),save.files.get("unknown.bin"));
    save.set(statusFile,[15,"__playSkill|10",1],123);
    save.set(statusFile,[15,"__playSkill|130"],undefined);
    save.set(statusFile,[17,"test"],undefined);
    assert.equal(save.build(),bytes);
  });
}
test("Untouched sibling tokens retain 64-bit, float and integer map-key representations", () => {
  const sibling = Uint8Array.from([0x82,0x01,0xcf,0xff,0xff,0xff,0xff,0xff,0xff,0xff,0xfe,0x02,0xca,0x3f,0x80,0,0]);
  const original = join([Uint8Array.of(0x92),sibling,encode({one:1,two:2})]);
  const edited = patch(original,[{path:[1,"two"],value:undefined},{path:[1,"other"],value:3}]);
  assert.deepEqual(edited,join([Uint8Array.of(0x92),sibling,encode({one:1,other:3})]));
});
test("Point edits notify even when the edit count stays the same, and undo restores an absent key", () => {
  const save = new Save(slot(false));
  const updates = [];
  const unsubscribe = save.subscribe(() => updates.push([save.changeCount, save.point(statusFile, "test")]));
  const start = save.getRevision();
  save.setPoint(statusFile, "test", 0);
  assert.equal(save.getRevision(), start);
  save.setPoint(statusFile, "test", 100);
  save.setPoint(statusFile, "test", 200);
  save.setPoint(statusFile, "test", 200);
  save.setPoint(statusFile, "test", 0);
  assert.deepEqual(updates, [[1, 100], [1, 200], [0, 0]]);
  assert.equal(save.get(statusFile, [17, "test"]), undefined);
  assert.equal(save.build(), save.bytes);
  unsubscribe();
  save.setPoint(statusFile, "test", 300);
  assert.equal(updates.length, 3);
});
test("MessagePack-CSharp LZ4 multiple blocks, overlapping match and invalid offset", () => {
  const lengths = new ExtData(98,Uint8Array.of(8,1));
  const first = Uint8Array.of(0x22,0xa7,65,1,0);
  const second = Uint8Array.of(0x10,0);
  const raw = unpackBytes(encode([lengths,first,second]));
  assert.deepEqual(raw,Uint8Array.of(0xa7,65,65,65,65,65,65,65,0));
  first[3] = 9;
  assert.throws(() => unpackBytes(encode([lengths,first,second])),/LZ4/);
});
test("Level selection retains partial XP and handles unplayed and repeated thresholds", () => {
  const save = new Save(slot(false));
  const rows = levelRows(save.records[0],new Map());
  const stored = rows.find(r => r.path[1] === "__playSkill|10");
  assert.equal(xpAt(stored,2),123);
  assert.equal(xpAt(stored,5),1300);
  const missing = rows.find(r => r.skillKey === "__playSkill|130");
  assert.equal(levelAt(missing,0),1);
  assert.equal(xpAt(missing,3),300);
  assert.deepEqual(levelOptions({...stored,thresholds:[0n,100n,100n,800n]}),[1,3,4]);
});

test("File preview uses field names, full-width integers and pending edits", async () => {
  const {decodeEntry} = await import("../src/file-browser.js");
  const {prettyJson} = await import("../src/structure.js");
  const save = new Save(slot(false));
  save.set(statusFile, [15,"__playSkill|10",1], 700);
  const {value, type} = decodeEntry(save, save, statusFile);
  const json = JSON.parse(prettyJson(value, type));
  assert.equal(json.levelParameters["__playSkill|10"].totalXP, 700);
  assert.equal(save.original(statusFile, [15,"__playSkill|10",1]), 123);
  assert.equal(prettyJson(9223372036854775807n), "9223372036854775807");
  const meta = decodeEntry(save, save, "metadata.dat");
  assert.deepEqual(JSON.parse(prettyJson(meta.value, meta.type)), {version: 0});
});
