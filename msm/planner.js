// Dates use epoch milliseconds. A structure stays occupied until the egg is zapped.
const DAY = 86400000,
  MIN = 60000;
// Template:MonsterQuery/Available switches Celestials at 15:00 UTC on the 1st.
const ascensions = [398, 402, 410, 415, 424, 429, 442, 363, 366, 374, 386, 390];
function ascensionEnd(m, now) {
  const year = new Date(now).getUTCFullYear(),
    month = ascensions.indexOf(m);
  for (const y of [year - 1, year]) {
    const start = Date.UTC(y, month, 1, 15),
      end = Date.UTC(y, month + 1, 1, 15);
    if (now >= start && now < end) return end;
  }
  return 0;
}
// Islands with a breeding structure. Eggs can't be zapped from Seasonal Shanty or
// Mythical Island, so the planner breeds only on the rest. Paironormal Carnival
// has no bonus structure, so it has one at most.
const structureIslands = catalog.Islands.map((a) => a[0]).filter((i) =>
  catalog.slots.some((r) => r[1] === i && r[3] === "Breed"),
);
const breedingIslands = structureIslands.filter((i) => !noZap(i));
const maxStructures = (i) => (i === 36 || i === 37 ? 1 : 2);
// How many of one inventory a plan can hold, counting the one in progress.
const maxCopies = 20;
function rule(t) {
  if (zapDays[t.m]) return "first";
  if (t.method === "Ascend") return "month";
  if (t.i === 26 && t.m !== 90) return "wave";
  if (t.m === 90 || (t.i === 10 && t.base)) return "open";
  return "unknown";
}
// Structures are set on each island's page. Every structure is taken to be free
// when the plan starts, so older saves' "busy until" times are dropped.
function planOptions(s, x) {
  const islands = structureIslands.filter((i) => x.stats[i].owned);
  const { busy, ...plan } = s.plan || {};
  const o = {
    ids: [],
    clocks: {},
    extra: {},
    lanes: Object.fromEntries(islands.map((i) => [i, 1])),
    copies: {},
    gap: 5,
    buffer: 30,
    until: 0,
    ...plan,
  };
  // Copies count only for inventories in the plan.
  o.copies = Object.fromEntries(
    Object.entries(o.copies).filter(([m]) => o.ids.includes(+m)),
  );
  // Older saves may hold more structures than an island can have.
  o.lanes = Object.fromEntries(
    Object.entries(o.lanes).map(([i, n]) => [
      i,
      Math.min(n, maxStructures(+i)),
    ]),
  );
  return o;
}
function validCopyKey(key) {
  const [id, copy] = key.split(".").map(Number);
  return key === id + "." + copy && Number.isInteger(copy) && copy >= 2 &&
    copy <= maxCopies && catalog.targets.some(([m]) => m === id);
}
function validExtra([key, data]) {
  if (!validCopyKey(key) || !data || typeof data !== "object" || Array.isArray(data) ||
      (data.ready !== undefined && typeof data.ready !== "boolean")) return false;
  const counts = data.counts ?? {};
  return typeof counts === "object" && !Array.isArray(counts) &&
    Object.entries(counts).every(([egg, n]) => Number.isInteger(n) && n >= 0 &&
      catalog.requirements.some(([m, k, qty]) => m === parseInt(key, 10) && String(k) === egg && n <= qty));
}
function inventoryCopy(t, o, copy = 1) {
  if (copy === 1) return { ...t, copy, clockKey: t.m };
  const id = t.m + "." + copy;
  const data = o.extra?.[id];
  const items = t.items.map(a => ({ ...a, delivered: data?.counts?.[a.egg.key] ?? 0 }));
  return { ...t, copy, id, items, baseReady: !!data?.ready,
    clockKey: rule(t) === "first" ? id : t.m,
    done: items.reduce((sum, a) => sum + a.delivered, 0) };
}
function validatePlan(o) {
  const date = (n) => Number.isSafeInteger(n) && n >= 0 && n < 8640000000000000;
  if (
    !o ||
    !Array.isArray(o.ids) ||
    new Set(o.ids).size !== o.ids.length ||
    o.ids.some((m) => !catalog.targets.some((t) => t[0] === m)) ||
    ![o.gap, o.buffer].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 1440,
    ) ||
    !date(o.until) ||
    !date(o.start ?? 0) ||
    !o.clocks ||
    !o.lanes ||
    [o.clocks, o.lanes].some(
      (a) => typeof a !== "object" || Array.isArray(a),
    ) ||
    (o.copies !== undefined &&
      (!o.copies ||
        typeof o.copies !== "object" ||
        Array.isArray(o.copies) ||
        Object.entries(o.copies).some(
          ([m, n]) =>
            !catalog.targets.some((t) => String(t[0]) === m) ||
            !Number.isInteger(n) ||
            n < 2 ||
            n > maxCopies,
        ))) ||
    (o.busy !== undefined &&
      (!o.busy || typeof o.busy !== "object" || Array.isArray(o.busy))) ||
    (o.extra !== undefined && (!o.extra || typeof o.extra !== "object" ||
      Array.isArray(o.extra) || !Object.entries(o.extra).every(validExtra))) ||
    Object.entries(o.clocks).some(
      ([m, n]) => (!catalog.targets.some((t) => String(t[0]) === m) && !validCopyKey(m)) || !date(n),
    ) ||
    Object.entries(o.lanes).some(
      ([i, n]) =>
        !structureIslands.map(String).includes(i) || ![1, 2].includes(n),
    )
  )
    throw Error("Invalid inventory planner settings");
}
function flexMatches(key, row) {
  const [, , , , , cls, variant, , ...rest] = row;
  const ids = rest.slice(0, 5).filter(Boolean);
  if (key === "Mythical Flex")
    return cls === "Mythical" && variant === "Common" && ids[0] === 21;
  const [, element, count] = key.split(" ");
  const id = catalog.Element.find((a) => a[2] === element)?.[0];
  return (
    variant === "Rare" &&
    ids.includes(id) &&
    ids.length === { Double: 2, Triple: 3, Quad: 4 }[count]
  );
}
const eggMonsters = (egg) =>
  egg.m
    ? [egg.m]
    : catalog.Monsters.filter((row) => flexMatches(egg.key, row)).map(
        (a) => a[0],
      );
// A limited egg can be started until its offer ends: the date set in the
// planner if there is one, otherwise the end the wiki lists for that offer.
function eggRoutes(egg, x, o, ends = {}) {
  return eggMonsters(egg)
    .flatMap((m) =>
      (x.groups[m] || [])
        .filter((r) => r.eggs && o.lanes[r.i] && !noZap(r.i))
        .map((r) => {
          let seconds = 0;
          for (const [, n, u] of r.time.matchAll(/(\d+)([dhms])/g))
            seconds += Number(n) * { s: 1, m: 60, h: 3600, d: 86400 }[u];
          return {
            m,
            i: r.i,
            breedTime: r.time,
            duration: seconds * 1000,
            limited: r.limited,
            until: r.limited ? o.until || ends[m] || 0 : Infinity,
          };
        }),
    )
    .filter((r) => r.duration > 0);
}
// Why an egg has no route: its breeding offer is off, it breeds only on islands
// without a planned structure, or it can't be bred at all.
function eggBlock(egg, x) {
  const rows = eggMonsters(egg).flatMap((m) =>
    (x.groups[m] || []).filter((r) => r.method === "Breed" && !noZap(r.i)),
  );
  const open = rows.filter((r) => r.eggs);
  if (open.length)
    return { reason: "islands", islands: [...new Set(open.map((r) => r.i))] };
  if (rows.some((r) => r.limited))
    return {
      reason: "offer",
      islands: [...new Set(rows.filter((r) => r.limited).map((r) => r.i))],
    };
  return { reason: "none", islands: [] };
}
function cutoff(t, o) {
  const kind = rule(t),
    value = o.clocks[t.clockKey ?? t.m];
  if (kind === "open") return Infinity;
  if (kind === "first") return value ? value + zapDays[t.m] * DAY : Infinity;
  return value || 0;
}
// Try alternative orderings. Discard an incomplete schedule without taking its slots.
function fitInventory(jobs, free, o, deadline, hold) {
  const lanes = { ...free },
    runs = [];
  const safeEnd = deadline - o.buffer * MIN;
  for (const job of jobs) {
    let best;
    for (const r of job.routes) {
      for (let n = 1; n <= o.lanes[r.i]; n++) {
        const lane = r.i + "." + n,
          start = lanes[lane],
          ready = start + r.duration;
        if (start >= r.until) continue;
        const zap = Math.max(hold, ready);
        if (!best || zap < best.zap || (zap === best.zap && ready < best.ready))
          best = { ...r, lane, start, ready, zap, key: job.key };
      }
    }
    if (!best || best.zap >= safeEnd) return null;
    lanes[best.lane] = best.zap + o.gap * MIN;
    runs.push(best);
  }
  const first = Math.min(...runs.map((a) => a.zap)),
    last = Math.max(...runs.map((a) => a.zap));
  return { runs, lanes, first, last };
}
// Alternate interchangeable eggs between copies without moving any breeding
// slot. Keep the original assignments if that would shorten a timer too far.
function shareRuns(parts, o) {
  const groups = new Map();
  for (const part of parts) {
    if (part.copies < 2 || !part.runs.length) continue;
    const key = part.t.m + ":" + cutoff(part.t, o);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(part);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const queues = new Map(), assigned = group.map(() => []);
    group.forEach((part, index) => {
      for (const run of part.runs) {
        if (!queues.has(run.key)) queues.set(run.key, new Map());
        const counts = queues.get(run.key);
        counts.set(index, (counts.get(index) || 0) + 1);
      }
    });
    let cursor = 0;
    const slots = group.flatMap(p => p.runs).sort((a, b) => a.zap - b.zap);
    for (const run of slots) {
      const counts = queues.get(run.key);
      while (!counts.get(cursor)) cursor = (cursor + 1) % group.length;
      counts.set(cursor, counts.get(cursor) - 1);
      assigned[cursor].push({ ...run, copy: group[cursor].t.copy });
      cursor = (cursor + 1) % group.length;
    }
    const proposed = assigned.map((runs, j) => {
      const part = group[j], first = runs[0].zap, last = runs.at(-1).zap;
      const end = part.kind === "first" && !o.clocks[part.t.clockKey]
        ? first + zapDays[part.t.m] * DAY : part.end;
      return { runs, first, last, end };
    });
    if (proposed.every(p => p.last < p.end - o.buffer * MIN))
      group.forEach((part, j) => Object.assign(part, proposed[j]));
  }
}
function makeSchedule(x, options, now, ends = {}) {
  const o = { ...options, clocks: { ...options.clocks } };
  for (const m of o.ids)
    if (ascensions.includes(m)) o.clocks[m] ||= ascensionEnd(m, now);
  let free = {};
  for (const [i, n] of Object.entries(o.lanes))
    for (let j = 1; j <= n; j++) free[i + "." + j] = now;
  const results = [],
    runs = [],
    cache = new Map();
  const rank = (t) =>
    cutoff(t, o) === Infinity ? (rule(t) === "first" ? 1 : 2) : 0;
  const targets = o.ids
    .flatMap(m => Array.from({ length: o.copies?.[m] || 1 },
      (_, j) => inventoryCopy(x.targets[m], o, j + 1)))
    .sort((a, b) => rank(a) - rank(b) || cutoff(a, o) - cutoff(b, o));
  // Copies share breeding lanes, but each competes by its own deadline.
  function planCopy(t, copy) {
    const kind = rule(t),
      clock = o.clocks[t.clockKey],
      end = cutoff(t, o);
    // issues need the player; waiting eggs can't be bred yet.
    const part = { end, issues: [], waiting: [], runs: [] };
    if (t.done === t.total) {
      part.complete = true;
      return part;
    }
    if (kind === "unknown") part.issues.push("No verified timer rule.");
    // Delivered eggs mean the base monster was ready.
    const baseWait = t.ready && !t.baseReady && !t.done;
    if (baseWait)
      part.issues.push(
        copy > 1
          ? "Confirm a base monster is ready for the next copy."
          : "Confirm the base monster is ready.",
      );
    if (kind === "first" && !clock && t.done)
      part.issues.push("Enter the actual first zap time.");
    if (!end)
      part.issues.push(
        kind === "month"
          ? "Outside the ascension month."
          : "Enter the in-game event deadline.",
      );
    if (
      kind === "month" &&
      end &&
      (!ascensionEnd(t.m, now) || end > ascensionEnd(t.m, now))
    )
      part.issues.push("Outside the verified ascension window.");
    if (end && end <= now)
      part.issues.push("Expired. Start a new attempt after resetting in-game.");
    if (kind === "first" && clock > now)
      part.issues.push("First zap cannot be in the future.");
    const jobs = [];
    for (const { egg, qty, delivered } of t.items) {
      if (delivered >= qty) continue;
      if (!cache.has(egg.key)) cache.set(egg.key, eggRoutes(egg, x, o, ends));
      const routes = cache.get(egg.key).filter((r) => r.until > now);
      if (!routes.length) {
        part.waiting.push({
          egg,
          n: qty - delivered,
          ...(cache.get(egg.key).length
            ? { reason: "end", islands: [] }
            : eggBlock(egg, x)),
        });
        continue;
      }
      const length = Math.min(...routes.map((r) => r.duration));
      for (let n = delivered; n < qty; n++)
        jobs.push({
          key: egg.key,
          routes,
          length,
          limited: routes.every((r) => r.limited),
        });
    }
    // Untimed evolutions can make progress while waiting for unavailable rare
    // eggs; a timed inventory is only started when every egg can be bred.
    if (
      !jobs.length ||
      baseWait ||
      (kind !== "open" && (part.issues.length || part.waiting.length))
    )
      return part;
    const fresh = kind === "first" && !clock,
      window = zapDays[t.m] * DAY;
    let best;
    for (const cmp of [
      (a, b) => a.routes.length - b.routes.length || b.length - a.length,
      (a, b) => b.length - a.length,
      (a, b) => a.length - b.length,
    ]) {
      jobs.sort((a, b) => Number(b.limited) - Number(a.limited) || cmp(a, b));
      // For a fresh statue, hold the first batch while long eggs finish on other islands.
      const holds = new Set([0]);
      if (fresh) {
        // Delay first zap until even the most constrained egg can have one batch ready.
        const earliest = jobs.map((j) =>
          Math.min(
            ...j.routes.flatMap((r) =>
              Array.from(
                { length: o.lanes[r.i] },
                (_, n) => free[r.i + "." + (n + 1)] + r.duration,
              ),
            ),
          ),
        );
        holds.add(Math.max(...earliest));
        holds.add(
          Math.max(...Object.values(free)) +
            Math.max(...jobs.map((j) => j.length)),
        );
      }
      for (const hold of holds) {
        const trial = fitInventory(jobs, free, o, end, hold);
        if (!trial) continue;
        const limit = fresh ? trial.first + window : end;
        if (trial.last >= limit - o.buffer * MIN) continue;
        if (
          !best ||
          trial.last < best.last ||
          (trial.last === best.last && trial.first > best.first)
        )
          best = { ...trial, end: limit };
      }
    }
    if (!best) {
      part.issues.push(
        "No safe schedule found. Add structures, free an island, or plan fewer targets.",
      );
      return part;
    }
    free = best.lanes;
    part.first = best.first;
    part.last = best.last;
    part.end = best.end;
    part.runs = best.runs.map((r) => ({ ...r, target: t.m, copy }));
    return part;
  }
  for (const t of targets) {
    const copies = o.copies?.[t.m] || 1;
    const part = planCopy(t, t.copy);
    const scheduled = part.runs.map(r => ({ ...r, copies }));
    results.push({ ...part, t, copies, kind: rule(t), runs: scheduled,
      togo: t.total - t.done, complete: !!part.complete, filled: !!part.complete });
  }
  shareRuns(results, o);
  for (const part of results) runs.push(...part.runs);
  return {
    results,
    runs: runs.sort((a, b) => a.start - b.start || a.zap - b.zap),
  };
}
