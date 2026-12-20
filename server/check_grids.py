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
const checks = Object.keys(gridIslands).flatMap(island => ["max", "owned", "full"].map(scenario => {
  gridStore.island = island;
  gridSettings().scenario = scenario;
  const s = gridSettings();
  const roster = gridRoster(gridIslands[island].id, scenario);
  if (scenario === "max" && roster.length) throw Error(island);
  if (roster.length !== Object.values(s.collection).reduce((n,c) => n+c.others,0))
    throw Error("Wrong roster for " + island);
  const payload = gridPayload(s);
  if (island === "Amber") {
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
    "Original": 737, "Dotless": 736, "Gold": 769, "Haven": 715, "Oasis": 729,
    "Colossingum": 728, "Psychic": 756, "Mirror Magical": 759, "Mirror Bone": 738,
    "Mirror Faerie": 764, "Tribal": 382, "Wublin": 499, "Celestial": 564,
    "Paironormal": 606, "Composer": 535, "Crystal": 404, "Magical Nexus": 747,
    "Shadow": 398, "Plasma": 388, "Mech": 396,
}
for shape in ("Original", "Dotless"):
    rows = server.mask_rows(server.MASKS[shape])
    assert all(rows[y][19:22] == "#.." for y in (1, 2))
    assert all(rows[y][33:35] == ".." for y in (14, 15))
    assert rows[16][33:35] == "##"
# Pin every coordinate of the reviewed boards, including the detached pads.
reviewed = {
    "Tribal": "9381c45e13db921ba7e52eed6eac9495457fa65fed0549b77be0250fa988322f",
    "Colossingum": "459076da8c0489dcec04f8cae35904d51d7bafc77b1dc3c5faaacb06da0442e6",
    "Crystal": "7ab3f6516b4a4af4a3abfb74f206acff9900d73caebab462dd23418f44c8e47c",
    "Celestial": "b4b732bf018a09e1792d0addc18d7cf55d051a9b476f2bdab087a0533e4dd617",
    "Composer": "259e0f01c5e341a8b2b3e428a7bd85a23de43dcc987a216a5933a80a00b1e527",
    "Paironormal": "dd147502ec24114e67860d2134520a846b50c6c0f2c1b375926ab11548cc5083",
    "Mirror Magical": "b8013996ec7184100141afed6d95d35ee2f32c691507a285a2905d4cbcd6956b",
    # Checked against in-game screenshots.
    "Wublin": "30c726a27e617a9c87c55c57cd1dd70c14ae3bbdf2752a22d9122c1fec404447",
    "Oasis": "2471c31a24e8a25d44089445ed684f21fffe2bee878973ac4553fa5b59aae08d",
    "Mirror Faerie": "e1df8f6aead2470af459dd33a69c20bf94829cbd5082c57d98961f7571d5f244",
    "Mirror Bone": "88642ad93ea1a47454614117344cc6b0923444e1ffb9a4ff1a6837fabc329dcd",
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
