// Run with node msm/model.test.cjs. All progress here is synthetic.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { catalog, calculate, availableGroups } = vm.runInNewContext(
  ["catalog", "breeding", "model"]
    .map((f) => fs.readFileSync(path.join(__dirname, f + ".js"), "utf8"))
    .join("\n") + "\n;({catalog,calculate,availableGroups})",
);
const compute = (p) => calculate(p, catalog.events);
const empty = compute({});
assert.equal(Object.keys(empty.slots).length, catalog.slots.length);
assert.equal(Object.keys(empty.eggs).length, catalog.eggs.length);
assert.equal(Object.keys(empty.targets).length, catalog.targets.length);
assert.equal(empty.totals.Owned[0], 0);
assert.equal(empty.totals.Costumes[1], 0);
assert.equal(empty.totals.Zapping[0], 0);
const costume = empty.costumes[0],
  option = costume.options[0];
const slot = costume.m + "." + option.i;
const p = {
  ["owned." + slot]: true,
  [option.key]: true,
  ["likes." + slot]: true,
};
const owned = compute(p);
assert.equal(owned.totals.Costumes[0], 1);
assert.equal(owned.slots[slot].checked, 1);
assert.equal(owned.costumes[0].done, 1);
const r = owned.slots[slot];
const enhanced = compute({ ...p, ["boost." + option.i + ".0"]: true });
assert.equal(
  enhanced.slots[slot].time,
  catalog.Times.find((t) => t[0] === r.t)[10],
);

const [a, b] = empty.requirements.filter((item) => item.egg.key === 16);
const active = {
  ["active." + a.target.m]: true,
  ["active." + b.target.m]: true,
  "done.16": a.qty + 1,
};
assert.equal(compute(active).eggs[16].items[1].delivered, 1);
assert.equal(
  compute({ ...active, [b.manual]: 0 }).eggs[16].items[1].delivered,
  0,
);
assert.equal(
  compute({ ...active, ["active." + a.target.m]: false }).eggs[16].items[0]
    .delivered,
  Math.min(a.qty + 1, b.qty),
);
const full = compute(
  Object.fromEntries(Object.values(empty.boxes).map((k) => [k, true])),
);
assert.equal(full.totals.Wubbox[0], full.totals.Wubbox[1]);
for (const item of empty.now)
  assert.ok(item.missing.every((r) => !r.owned && r.way !== "Unavailable"));
// Transfers require the same variant on a valid source. A destination may
// support both breeding and transfer, and disappears once collected.
assert.equal(empty.slots["11.6"].now, false);
assert.equal(empty.slots["11.8"].sources.length, 0);
const plant = compute({ "owned.11.1": true, "boost.2.0": true });
const furcorn = plant.now.find((a) => a.m === 11).missing;
assert.equal(plant.slots["11.6"].now, true);
// Furcorn can't be bred on Shugabush Island: it only arrives by teleport.
assert.equal(plant.slots["11.8"].breed, false);
assert.equal(plant.slots["11.8"].now, true);
assert.equal(plant.slots["11.8"].sources[0], 1);
assert.equal(availableGroups(furcorn, 2)[0].time, "6h");
assert.equal(availableGroups(furcorn, 5)[0].time, "8h");
assert.equal(availableGroups(furcorn, 1).length, 0);
assert.equal(availableGroups(furcorn, 6, "Breeding").length, 0);
assert.equal(availableGroups(furcorn, 6, "Transfer").length, 1);
assert.equal(compute({ "owned.11.23": true }).slots["11.6"].now, false);
assert.equal(
  compute({ "owned.11.1": true, "owned.11.6": true }).slots["11.6"].sources
    .length,
  0,
);
assert.equal(compute({ "owned.280.25": true }).slots["280.6"].now, true);
assert.equal(compute({ "owned.396.28": true }).slots["396.34"].sources[0], 28);
const shop = calculate({}, [
  [364, "StarShop", true],
  [321, "Market", true],
]);
assert.equal(availableGroups([shop.slots["364.19"]])[0].shop, true);
assert.equal(availableGroups([shop.slots["321.19"]])[0].market, true);
// A Natural single is bought, not bred fresh, but once owned it still breeds eggs.
assert.equal(availableGroups([shop.slots["16.2"]])[0].breed, false);
assert.equal(shop.slots["16.2"].eggs, true);
assert.equal(availableGroups([shop.slots["16.2"]])[0].market, true);
// Seasonal Shanty sells for diamonds only, and Viveine and Monculus breed there
// all year: they are bred, not bought.
for (const key of ["298.25", "303.25"]) {
  assert.equal(empty.slots[key].market, false);
  assert.equal(empty.slots[key].direct, "Breed");
  assert.equal(availableGroups([empty.slots[key]])[0].market, false);
}
// Coin and relic market listings still count.
assert.equal(empty.slots["298.8"].market, false);
assert.equal(empty.slots["16.2"].market, true);
for (const { missing } of plant.now) {
  for (const group of availableGroups(missing)) {
    for (const r of group.slots) {
      assert.equal(group.time, r.time);
      assert.ok(!r.owned);
      assert.ok(r.sources.every((i) => plant.slots[r.m + "." + i].owned));
    }
  }
}
// Wiki combos decide breeding. Commons with no combo that avoids themselves can't be bred
// fresh: Natural and Magical singles are bought, teleported-in monsters arrive by teleport.
const fresh = (k) => empty.slots[k].breed;
const name = (m) => catalog.Monsters.find((r) => r[0] === m)[4];
const noFreshBreed = (i) =>
  catalog.slots
    .filter(
      (r) => r[1] === i && r[3] === "Breed" && !r[4] && !fresh(r[0] + "." + i),
    )
    .map((r) => name(r[0]))
    .sort()
    .join(", ");
assert.equal(noFreshBreed(25), "Blabbit, Hoola, Punkleton, Schmoochle, Yool");
assert.equal(
  noFreshBreed(8),
  "Deedge, Furcorn, Mammott, Oaktopus, PomPom, Potbelly, Quibble, Shugabush",
);
assert.equal(
  noFreshBreed(40),
  "Drumpler, Fwog, Mammott, Pango, Riff, Spunge, Tweedle, bbli$zard",
);
assert.equal(noFreshBreed(7), "Ghazt, Grumpyre, Humbug, Jeeode, Reebro");
assert.equal(noFreshBreed(27).split(", ").length, 8); // 7 Mythicals + Cataliszt
assert.equal(noFreshBreed(24), "Clackula, Floot Fly, Fluoress, Theremind");
assert.equal(noFreshBreed(1), "Mammott, Noggin, Potbelly, Toe Jammer");
// Doubles and up breed fresh on their islands; owned singles still breed eggs.
assert.equal(empty.slots["11.1"].breed, true);
assert.equal(empty.slots["11.8"].eggs, true);
// Single Paironormals are transposed from their Magical island, never bred there.
const transposed = compute({ "owned.528.23": true });
assert.equal(transposed.slots["528.36"].breed, false);
assert.equal(transposed.slots["528.36"].now, true);
assert.equal(transposed.slots["528.36"].sources.join(), "23");
// A transfer-only island never shares a row with breeding islands.
for (const { missing } of plant.now)
  for (const group of availableGroups(missing))
    assert.ok(
      group.slots.every(
        (r) => r.sources.length > 0 === group.slots[0].sources.length > 0,
      ),
    );
// Tribal Island is joined, not transferred to, so it never appears as available.
const tribal = compute({ "owned.11.1": true, "owned.11.2": true });
assert.equal(tribal.slots["11.6"].now, true);
for (const r of Object.values(tribal.slots))
  if (r.i === 9) assert.equal(r.now, false);
console.log("MSM model checks passed");
