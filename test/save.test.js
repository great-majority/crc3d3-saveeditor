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

function playerSlot(version) {
  const header = new Save(slot(false)).header;
  const player = Array(59).fill(null);
  player[3] = "player";
  player[15] = { "__kizuna|a": [0, 2310, 0] };
  player[58] = [0, [], [], version ? [] : [7], {}];
  const global = [0, "player", 1000, {}, {}, [], {}, {}, [0, [1], 0, [], [], []], {}];
  if (version === 0) player[15].__guestRank = [0, 12, 5];
  else {
    global.push([0, 12, 5]);
    global[8].push([], [], [7]);
  }
  if (version >= 2) {
    global.push({ extra: [1, 2, 3] });
    player.push("unknown player field");
  }
  const versionBytes = new Uint8Array(4);
  new DataView(versionBytes.buffer).setInt32(0, version, true);
  const parts = [header];
  let offset = header.length;
  function add(bytes) {
    const extent = [offset, bytes.length];
    parts.push(bytes);
    offset += bytes.length;
    return extent;
  }
  const tree = [0, { gameplay: [0, {
    global: [0, {}, { "status.dat": add(encode(global)) }],
    player: [0, {}, { "status_0.dat": add(encode(player)) }],
  }, {}] }, {
    "version.dat": add(versionBytes),
    "metadata.dat": add(encode([0])),
  }];
  const index = encode(tree);
  const tail = new Uint8Array(12);
  new DataView(tail.buffer).setUint32(0, index.length, true);
  tail.set([0xed, 0xfb, 0xaa, 0x55], 8);
  return new Save(join([...parts, index, tail]));
}

for (const version of [2, 257]) {
  test("Newer formats allow edits without changing version or unknown fields, version " + version, () => {
    const save = playerSlot(version);
    assert.equal(save.isNewerFormat, true);
    assert.equal(save.build(), save.bytes);
    const rows = levelRows(save.main, new Map());
    const rank = rows.find(row => row.group === "rank");
    const bond = rows.find(row => row.group === "bond");
    save.set(rank.file, rank.path, xpAt(rank, 2));
    save.set(save.main.path, bond.path, xpAt(bond, 12));
    const after = new Save(save.build());
    assert.equal(after.version, version);
    assert.equal(after.isNewerFormat, true);
    assert.deepEqual(after.original(after.global, [10]), [0, 100, 5]);
    assert.deepEqual(after.original(after.global, [11]), { extra: [1, 2, 3] });
    assert.deepEqual(after.main.data[15]["__kizuna|a"], [0, 3700, 0]);
    assert.equal(after.main.data[59], "unknown player field");
  });
}

for (const version of [0, 1]) {
  test("Guest rank edits preserve the source format and inventory, version " + version, () => {
    const save = playerSlot(version);
    assert.equal(save.isNewerFormat, false);
    const rows = levelRows(save.main, new Map());
    const rank = rows.find(row => row.group === "rank");
    const file = rank.file ?? save.main.path;
    save.set(file, rank.path, xpAt(rank, 2));
    const after = new Save(save.build());
    assert.equal(after.version, version);
    const shared = after.original(after.global, [10]);
    const personal = after.main.data[15].__guestRank;
    assert.deepEqual(version ? shared : personal, [0, 100, 5]);
    assert.equal(version ? personal : shared, undefined);
    assert.deepEqual(after.main.data[15]["__kizuna|a"], [0, 2310, 0]);
    assert.deepEqual(after.original(after.global, [8]), save.original(save.global, [8]));
    assert.deepEqual(after.main.data[58], save.main.data[58]);
    save.set(file, rank.path, xpAt(rank, 1));
    assert.equal(save.build(), save.bytes);
  });

  test("Bond levels use the current table and preserve partial XP, version " + version, () => {
    const save = playerSlot(version);
    const bond = levelRows(save.main, new Map()).find(row => row.group === "bond");
    assert.equal(levelOptions(bond).at(-1), 12);
    assert.equal(levelAt(bond, 2706), 10);
    assert.deepEqual([9, 10, 11, 12].map(level => xpAt(bond, level)), [2310, 2700, 3200, 3700]);
    save.set(save.main.path, bond.path, xpAt(bond, 12));
    const after = new Save(save.build());
    assert.equal(after.version, version);
    assert.deepEqual(after.main.data[15]["__kizuna|a"], [0, 3700, 0]);
    save.set(save.main.path, bond.path, xpAt(bond, 9));
    assert.equal(save.build(), save.bytes);
  });

  test("All 70 skills and only learned classes are listed, version " + version, () => {
    const data = { 15: { "__playSkill|650": [0, 123, 7] }, 51: [[0, [0, 0, 0], 60], [0, [0, 0, 0], 1050]] };
    const rows = levelRows({ type: "maid", version, data }, new Map());
    const skills = rows.filter(row => row.group === "romanceSkill");
    assert.equal(skills.length, 70);
    assert.equal(new Set(skills.map(row => row.path[1])).size, 70);
    assert.equal(skills.filter(row => row.skillKey).length, 69);
    assert.equal(xpAt(skills.find(row => row.skillKey === "__playSkill|860"), 5), 1300);
    assert.deepEqual(rows.filter(row => row.group === "cast").map(row => xpAt(row, 10)), [5400, 1250]);
  });
}
