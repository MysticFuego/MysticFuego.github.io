// Run with node msm/planner.test.cjs
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
const {
  catalog,
  calculate,
  makeSchedule,
  planOptions,
  zapDays,
  breedingIslands,
  ascensionEnd,
  DAY,
  MIN,
  rule,
  validatePlan,
  amberDeadlines,
  parseOfferLine,
} = vm.runInNewContext(
  ["catalog", "breeding", "model", "deadlines", "planner", "availability"]
    .map((n) => fs.readFileSync(path.join(__dirname, n + ".js"), "utf8"))
    .join("\n") +
    "\n;({catalog,calculate,makeSchedule,planOptions,zapDays,breedingIslands,ascensionEnd,DAY,MIN,rule,validatePlan,amberDeadlines,parseOfferLine})",
);
for (const value of ["True", "TrueTrue", "true TRUE true"])
  assert.equal(parseOfferLine("Yool\t" + value, "Yool"), true);
assert.equal(parseOfferLine("Yool\t", "Yool"), false);
for (const line of [undefined, "Yool", "Rare Yool\tTrue", "Yool\tTrueError", "Yool\tTrue\tError"])
  assert.throws(() => parseOfferLine(line, "Yool"), /Unexpected wiki response for Yool/);
const now = Date.UTC(2026, 11, 18, 16);
const wiki = `==Vessels==
===2026===
|-
|November 11th
|December 9th
|[[Glowl]]<br>[[Tring]]
|Quintessence
|-
|December 9th
|January 4th (2027)
|All Amber Island Monsters
|Amber Reprise
==Other==
===2026===
|-
|December 1st
|December 25th
|[[Glowl]]
|Unrelated`;
const wavesAt = time => amberDeadlines(wiki, new Map([["Common Glowl", 1]]),
  [[1,"Vessel",true],[2,"Vessel",true],[3,"Vessel",false],[90,"Vessel",true],[4,"Breeding",true]], time);
const change = Date.UTC(2026,11,9,15), end = Date.UTC(2027,0,4,15);
assert.deepEqual({...wavesAt(change - 1)}, {1: change});
assert.deepEqual({...wavesAt(change)}, {1: end, 2: end});
assert.deepEqual({...wavesAt(end)}, {});
const x = calculate({}, catalog.events),
  o = planOptions({}, x);
o.lanes = Object.fromEntries(breedingIslands.map((i) => [i, 1]));
o.ids = Object.keys(zapDays).map(Number);
validatePlan(o);
assert.equal(o.ids.length, 32);
assert.ok(Object.values(x.targets).every((t) => rule(t) !== "unknown"));
const all = makeSchedule(x, o, now);
assert.equal(
  all.runs.length,
  all.results.reduce((n, r) => n + r.t.total, 0),
);
const free = {};
for (const r of all.runs) {
  assert.equal(r.breedTime, x.slots[r.m + "." + r.i].time);
  assert.equal(r.ready - r.start, r.duration);
  assert.ok(r.start >= (free[r.lane] || now));
  assert.ok(r.zap >= r.ready && r.ready > r.start);
  assert.ok(x.slots[r.m + "." + r.i].eggs);
  free[r.lane] = r.zap + o.gap * MIN;
}
for (const a of all.results) {
  assert.equal(a.end, a.first + zapDays[a.t.m] * DAY);
  assert.ok(a.last < a.end - o.buffer * MIN);
  for (const b of a.t.items)
    assert.equal(a.runs.filter((r) => r.key === b.egg.key).length, b.qty);
}
const sim = (ids, extra = {}, model = x) =>
  makeSchedule(model, { ...o, ids, ...extra }, now);
assert.equal(sim([92], { clocks: { 92: now - 2 * DAY } }).runs.length, 0);
assert.equal(
  sim([92], { clocks: { 92: now - 2 * DAY + 31 * MIN } }).runs.length,
  0,
);
assert.equal(sim([92], { lanes: {} }).runs.length, 0);
assert.equal(sim([160]).runs.length, 0);
assert.equal(sim([90]).results[0].end, Infinity);
assert.equal(sim([343]).results[0].end, Infinity);
assert.equal(ascensionEnd(390, now), Date.UTC(2027, 0, 1, 15));
assert.equal(ascensionEnd(363, now), 0);
const p = calculate(
  { "pinned.92": true, "active.92": true, "manual.92.11": 4 },
  catalog.events,
);
assert.equal(sim([92], {}, p).runs.length, 0);
assert.equal(sim([92], { clocks: { 92: now } }, p).runs.length, 4);
// Older saves may hold "busy until" times; every structure starts free anyway.
assert.equal(
  sim([92], { lanes: { 1: 1 }, busy: { 1.1: now + DAY } }).runs[0].start,
  now,
);
validatePlan({ ...o, busy: { 1.1: now } });
assert.ok(!("busy" in planOptions({ plan: { ...o, busy: {} } }, x)));
// Shanty and Mythical keep a structure count, but no egg is planned there;
// Paironormal Carnival has one structure at most.
validatePlan({ ...o, lanes: { 25: 1, 27: 2 } });
assert.equal(sim([92], { lanes: { 25: 1, 27: 2 } }).runs.length, 0);
assert.equal(
  planOptions({ plan: { ...o, lanes: { 36: 2, 1: 2 } } }, x).lanes[36],
  1,
);
assert.equal(
  planOptions({ plan: { ...o, lanes: { 36: 2, 1: 2 } } }, x).lanes[1],
  2,
);
const one = sim([92], { lanes: { 1: 1 } });
const boosted = calculate({ "boost.1.0": true, "boost.1.1": true }, catalog.events);
const faster = sim([92], { lanes: { 1: 1 } }, boosted).runs[0];
assert.equal(faster.breedTime, boosted.slots[faster.m + ".1"].time);
assert.notEqual(faster.breedTime, one.runs[0].breedTime);
assert.ok(faster.duration < one.runs[0].duration);
const two = sim([92], { lanes: { 1: 2 } });
assert.ok(two.results[0].last < one.results[0].last);
assert.throws(() => validatePlan({ ...o, ids: [99999] }));
// Copies can be filled in either order, each with its own timer window.
const single = sim([92]),
  double = sim([92], { copies: { 92: 2 } });
assert.equal(double.runs.length, 2 * single.runs.length);
assert.deepEqual([...new Set(double.runs.map((r) => r.copy))].sort(), [1, 2]);
assert.equal(double.results.length, 2);
assert.ok(double.results.every(r => r.togo === x.targets[92].total));
assert.ok(double.results[1].first <= double.results[0].last);
for (const part of double.results) {
  for (const item of part.t.items)
    assert.equal(part.runs.filter(r => r.key === item.egg.key).length, item.qty);
}
const parallel = {
  copies: {92: 2}, clocks: {92: now, "92.2": now - DAY},
  extra: {"92.2": {counts: {11: 2}}},
};
validatePlan({...o, ...parallel});
const both = sim([92], parallel);
assert.equal(both.results[0].t.copy, 2);
assert.equal(both.results[0].t.done, 2);
assert.equal(both.results[1].t.done, 0);
assert.equal(both.results[1].end - both.results[0].end, DAY);
assert.equal(both.runs.length, double.runs.length - 2);
assert.throws(() => validatePlan({...o, extra: {"92.2": {counts: {11: 999}}}}));
const expired = sim([92], {...parallel, clocks: {"92.2": now - 3 * DAY}});
assert.equal(expired.runs.length, single.runs.length);
assert.ok(expired.runs.every(r => r.copy === 1));
const busyUntil = {};
for (const r of [...double.runs].sort((a, b) => a.start - b.start)) {
  assert.ok(r.start >= (busyUntil[r.lane] || now));
  busyUntil[r.lane] = r.zap;
}
for (const c of [1, 2]) {
  const zaps = double.runs.filter((r) => r.copy === c).map((r) => r.zap);
  assert.ok(Math.max(...zaps) - Math.min(...zaps) < zapDays[92] * DAY);
}
validatePlan({ ...o, copies: { 92: 3 } });
assert.throws(() => validatePlan({ ...o, copies: { 92: 1 } }));
assert.throws(() => validatePlan({ ...o, copies: { 92: 21 } }));
assert.equal(
  JSON.stringify(
    planOptions({ plan: { ...o, ids: [92], copies: { 92: 2, 93: 3 } } }, x)
      .copies,
  ),
  '{"92":2}',
);
console.log(
  "Verified",
  all.runs.length,
  "non-overlapping deliveries for",
  all.results.length,
  "timed targets",
);
