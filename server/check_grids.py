"""Check offline previews and optimizer inputs against the same fixed grids."""
import hashlib
import json
from pathlib import Path
import subprocess

import grid_server as server
from msm.grid import find_axis

root = Path(__file__).resolve().parents[1]
script = """
const esc = String, glyph = String;
const state = {progress: {}, plan: {lanes: {}}};
const model = {stats: Object.fromEntries(catalog.Islands.map(([i]) => [i, {owned: 0}]))};
for (const [m, i] of catalog.slots) {
  if (!gridMonsterSizes.has(m) || !monsterBeds.has(m)) throw Error("Missing footprint " + m);
  if (m % 2) state.progress["owned." + m + "." + i] = true;
}
if (bedBudget(36, "full").used !== 128 || bedBudget(37, "full").used !== 128)
  throw Error("Carnival beds must include both modes");
state.progress["building.36.castle"] = 2;
if (bedBudget(37, "max").free !== 32) throw Error("Carnival castle tier");
delete state.progress["building.36.castle"];
for (const [name, {unit, extras}] of Object.entries(gridIslands)) {
  if (!gridStorage[unit] || !extras.length) continue;
  for (const h of [1, 2, 3, 4, 6, 8, 12, 24]) {
    const interval = unit === "coins/min" ? h * 60 : h;
    const options = recommendedExtras(name, h);
    const candidates = extras.concat(gridAlternatives[name.replace(/^Mirror /, "")] || []);
    for (const [monster, size, rate, beds, limit] of candidates) {
      const value = Math.min(rate, gridStorage[unit][monster] / interval);
      if (!options.some(([m,s,r,b,max]) => s <= size && b <= beds && r + 0.000006 >= value &&
          (limit ? m === monster && max === limit : !max)))
        throw Error("Missing collection option: " + name + " " + monster + " " + h);
    }
  }
}
const plasma = gridPreset("Plasma");
plasma.rateVersion = 2;
plasma.extras[0].name = "Rare Yooreek";
upgradeGridRates("Plasma", plasma);
const eightHours = gridPreset("Plasma", 8).extras;
if (plasma.extras[0].name !== "Rare Auglur" || plasma.extras[0].income !== 166 ||
    eightHours[0].income !== 710 / 8 || eightHours[1].income !== 946 / 8)
  throw Error("Plasma storage or preset migration");
if (monsterBeds.get(600) !== 2) throw Error("Epic Cataliszt bed cost");
for (const island of ["Bone", "Mirror Bone", "Shadow", "Ethereal", "Sanctum"]) {
  const [name, income] = island.endsWith("Bone") ? ["Epic Gnarl", 1140] :
    island === "Shadow" ? ["Rare Pentumbra", 250] : ["Royal Dipsters", 84];
  if (!gridIslands[island].extras.some(row => row[0] === name && row[2] === income))
    throw Error("Incorrect rate on " + island);
}
const old = gridPreset("Wublin");
delete old.rateVersion;
old.extras = old.extras.filter(e => ["Tympa", "Dwumrohl"].includes(e.name));
old.extras[0].income = 7.5;
old.extras[1].income = 8.8;
const custom = JSON.parse(JSON.stringify(old));
custom.extras[0].income = 5;
upgradeGridRates("Wublin", custom);
upgradeGridRates("Wublin", old);
if (custom.extras[0].income !== 5 || !custom.customRatesKept ||
    Math.abs(old.extras[0].income - 2 * 0.07204) > 1e-9)
  throw Error("Wublin rate migration failed");
for (const [shape, expected] of [["Original","Z13"], ["Oasis","AG17"], ["Mirror Bone","AD14"], ["Gold","Z10"]]) {
  const locks = [{at:"Z10"}];
  shiftGridLocks(shape, locks);
  if (locks[0].at !== expected) throw Error("Lock shift on " + shape);
}
const checks = Object.keys(gridIslands).flatMap(island => ["max", "owned", "full"].map(scenario => {
  gridStore.island = island;
  gridSettings().scenario = scenario;
  const s = gridSettings();
  const roster = gridRoster(gridIslands[island].id, scenario);
  if (scenario === "max" && roster.length) throw Error(island);
  if (roster.length !== Object.values(s.collection).reduce((n,c) => n+c.others,0))
    throw Error("Wrong roster for " + island);
  const payload = gridPayload(s);
  if (island === "Wublin" && scenario === "full") {
    const rare = payload.catalog.find(e => e.name === "Rare Tympa");
    if (rare.max !== 2 || Math.abs(rare.income - 3 * 0.0761) > 1e-9)
      throw Error("Wublin payouts or remaining copies");
  }
  for (const row of islandCounts(s.islandId)) {
    const sent = payload.structures.find(([name]) => name === row.label);
    if ((sent?.[2] ?? 0) !== row.count) throw Error(island + " missing " + row.label);
  }
  if (island === "Amber") {
    for (const count of [0, 1, 2]) {
      state.progress["building.26.nursery"] = count;
      const nursery = gridPayload(gridSettings()).structures.find(([name]) => name === "Nursery");
      if ((nursery?.[2] ?? 0) !== count) throw Error("Amber nursery count");
    }
    delete state.progress["building.26.nursery"];
    const crucibles = p => p.structures.filter(([name]) => name === "Crucible");
    if (JSON.stringify(crucibles(payload)) !== '[["Crucible",4,1]]')
      throw Error("Amber must place one 4x4 Crucible");
    state.progress["building.26.crucible"] = 0;
    if (crucibles(gridPayload(gridSettings())).length) throw Error("Crucible disabled");
    delete state.progress["building.26.crucible"];
    gridSettings();
  }
  if (s.budget && payload.catalog && (payload.beds !== s.budget.total - s.budget.used || !payload.beds_are_limit))
    throw Error("Wrong remaining beds on " + island);
  if (!s.budget && "beds" in payload) throw Error("Unexpected beds on " + island);
  if (gridProblem(s) || !gridAdvice(island) || !gridScene(island).svg)
    throw Error(island);
  return {island, settings: gridPayload(s), options: gridOptions(s), axis: gridAxisOf(gridMasks[s.shape], s.shape), rows: gridMasks[s.shape]};
}));
console.log(JSON.stringify(checks));
"""
source = "".join((root / "msm" / f).read_text(encoding="utf8") for f in ["catalog.js", "breeding.js", "model.js", "planner.js", "grid-data.js", "grid-island.js", "grid.js"])
checks = json.loads(subprocess.check_output(["node"], input=("const document = {getElementById: () => ({addEventListener(){}})};" + source + script).encode()))
assert {x["island"] for x in checks} == set(server.ISLANDS)
# Reviewed open tiles after reservations. Also pin platform positions, since
# moving either platform by one cell leaves the total unchanged.
counts = {
    "Original": 769, "Dotless": 768, "Gold": 769, "Haven": 747, "Oasis": 761,
    "Colossingum": 728, "Psychic": 788, "Mirror Magical": 791, "Mirror Bone": 770,
    "Mirror Faerie": 796, "Tribal": 382, "Wublin": 499, "Celestial": 564,
    "Paironormal": 606, "Composer": 535, "Crystal": 404, "Magical Nexus": 747,
    "Shadow": 398, "Plasma": 388, "Mech": 396,
}
for shape, pads in {
    "Original": [(22, 0), (35, 13)], "Dotless": [(22, 0), (35, 13)],
    "Haven": [(21, 0), (35, 14)], "Psychic": [(0, 11), (11, 0)],
    "Oasis": [(0, 14), (14, 0)], "Mirror Magical": [(0, 14), (14, 0)],
    "Mirror Faerie": [(0, 14), (14, 0)], "Mirror Bone": [(0, 14), (14, 0)],
}.items():
    rows = server.mask_rows(server.MASKS[shape])
    for x, y in pads:
        assert all(row[x:x+4] == "...." for row in rows[y:y+4]), shape
for shape in ("Original", "Dotless"):
    rows = server.mask_rows(server.MASKS[shape])
    assert all(rows[y+3][19:22] == "#.." for y in (1, 2))
    assert all(rows[y+3][33:35] == ".." for y in (14, 15))
    assert rows[19][33:35] == "##"
# Pin every coordinate of the reviewed boards, including the detached pads.
reviewed = {
    "Tribal": "9381c45e13db921ba7e52eed6eac9495457fa65fed0549b77be0250fa988322f",
    "Colossingum": "459076da8c0489dcec04f8cae35904d51d7bafc77b1dc3c5faaacb06da0442e6",
    "Crystal": "7ab3f6516b4a4af4a3abfb74f206acff9900d73caebab462dd23418f44c8e47c",
    "Celestial": "b4b732bf018a09e1792d0addc18d7cf55d051a9b476f2bdab087a0533e4dd617",
    "Composer": "259e0f01c5e341a8b2b3e428a7bd85a23de43dcc987a216a5933a80a00b1e527",
    "Paironormal": "dd147502ec24114e67860d2134520a846b50c6c0f2c1b375926ab11548cc5083",
    "Mirror Magical": "48b878af17c2fbdabf58d2d3ab32fcaba62b3b18500f2fec83a339ee219cfff9",
    # Checked against in-game screenshots.
    "Wublin": "30c726a27e617a9c87c55c57cd1dd70c14ae3bbdf2752a22d9122c1fec404447",
    "Oasis": "921d5cb462fe4cdfc2cd8a02240238f562c173599d3a1ce152bfb5648a441497",
    "Mirror Faerie": "a518be85a786131b5583ad4125666f43e9902a32abc33c161f95152651b6feca",
    "Mirror Bone": "59b95761fc41c74905fd38c09b69602a53d37d6e8a24e18fc00bad068c28b96e",
}
for shape, digest in reviewed.items():
    rows = server.mask_rows(server.MASKS[shape])
    assert hashlib.sha256("\n".join(rows).encode()).hexdigest() == digest, shape
# Tribal's front rim ends in three tiles. The tree top is occupied by Kayna.
tribal = server.mask_rows(server.MASKS["Tribal"])
assert {(x, y) for y, row in enumerate(tribal) for x, tile in enumerate(row)
        if tile == "." and x + y >= 42} == {(20, 22), (21, 21), (22, 20)}
# The Colossingum preset reserves three occupied building pads.
assert sum(row.count(".") for row in server.mask_rows(server.MASKS["Colossingum"])) + 3 * 16 == 776
for check in checks:
    try:
        job = server.prepare(check)
        assert job.options["time_limit"] is None and job.options["arrange_time_limit"] is None
        assert sum(row.count(".") for row in check["rows"]) == counts[job.mask]
        axis = find_axis(server.load_grid(job.settings["csv"]), job.options["orientation"])
        assert (axis.kind, axis.c) == (check["axis"]["kind"], check["axis"]["c"])
        assert server.mask_rows(server.MASKS[job.mask]) == check["rows"]
    except Exception as exc:
        raise RuntimeError(check["island"]) from exc
print(len(checks), "island and mode checks passed")
