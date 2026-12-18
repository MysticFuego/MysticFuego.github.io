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
const breedingIslands = catalog.Islands.map((a) => a[0]).filter(
  (i) => !noZap(i) && catalog.slots.some((r) => r[1] === i && r[3] === "Breed"),
);
function rule(t) {
  if (zapDays[t.m]) return "first";
  if (t.method === "Ascend") return "month";
  if (t.i === 26 && t.m !== 90) return "wave";
  if (t.m === 90 || (t.i === 10 && t.base)) return "open";
  return "unknown";
}
function planOptions(s, x) {
  const islands = breedingIslands.filter((i) => x.stats[i].owned);
  return {
    ids: [],
    clocks: {},
    busy: {},
    lanes: Object.fromEntries(islands.map((i) => [i, 1])),
    gap: 5,
    buffer: 30,
    until: 0,
    ...s.plan,
  };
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
    !o.busy ||
    typeof o.busy !== "object" ||
    Array.isArray(o.busy) ||
    Object.entries(o.busy).some(
      ([lane, n]) => !/^\d+\.[12]$/.test(lane) || !date(n),
    ) ||
    Object.entries(o.clocks).some(
      ([m, n]) => !catalog.targets.some((t) => String(t[0]) === m) || !date(n),
    ) ||
    Object.entries(o.lanes).some(
      ([i, n]) =>
        !breedingIslands.map(String).includes(i) || ![1, 2].includes(n),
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
function eggRoutes(egg, x, o) {
  const mids = egg.m
    ? [egg.m]
    : catalog.Monsters.filter((row) => flexMatches(egg.key, row)).map(
        (a) => a[0],
      );
  return mids
    .flatMap((m) =>
      (x.groups[m] || [])
        .filter((r) => r.breed && o.lanes[r.i] && !noZap(r.i))
        .map((r) => {
          let seconds = 0;
          for (const [, n, u] of r.time.matchAll(/(\d+)([dhms])/g))
            seconds += Number(n) * { s: 1, m: 60, h: 3600, d: 86400 }[u];
          return { m, i: r.i, duration: seconds * 1000, limited: r.limited };
        }),
    )
    .filter((r) => r.duration > 0);
}
function cutoff(t, o) {
  const kind = rule(t),
    value = o.clocks[t.m];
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
        if (r.limited && start >= o.until) continue;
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
function makeSchedule(x, options, now) {
  const o = { ...options, clocks: { ...options.clocks } };
  for (const m of o.ids)
    if (ascensions.includes(m)) o.clocks[m] ||= ascensionEnd(m, now);
  let free = {};
  for (const [i, n] of Object.entries(o.lanes))
    for (let j = 1; j <= n; j++)
      free[i + "." + j] = Math.max(now, o.busy?.[i + "." + j] || 0);
  const results = [],
    runs = [],
    cache = new Map();
  const rank = (t) =>
    cutoff(t, o) === Infinity ? (rule(t) === "first" ? 1 : 2) : 0;
  const targets = o.ids
    .map((m) => x.targets[m])
    .sort((a, b) => rank(a) - rank(b) || cutoff(a, o) - cutoff(b, o));
  for (const t of targets) {
    const kind = rule(t),
      clock = o.clocks[t.m],
      end = cutoff(t, o);
    const result = { t, end, kind, issues: [], runs: [] };
    results.push(result);
    if (t.done === t.total) {
      result.complete = true;
      continue;
    }
    if (kind === "unknown") result.issues.push("No verified timer rule.");
    if (t.ready && !t.baseReady)
      result.issues.push("Confirm the base monster is ready.");
    if (kind === "first" && !clock && t.done)
      result.issues.push("Enter the actual first zap time.");
    if (!end)
      result.issues.push(
        kind === "month"
          ? "Outside the ascension month."
          : "Enter the in-game event deadline.",
      );
    if (
      kind === "month" &&
      end &&
      (!ascensionEnd(t.m, now) || end > ascensionEnd(t.m, now))
    )
      result.issues.push("Outside the verified ascension window.");
    if (end && end <= now)
      result.issues.push(
        "Expired. Start a new attempt after resetting in-game.",
      );
    if (kind === "first" && clock > now)
      result.issues.push("First zap cannot be in the future.");
    const jobs = [];
    for (const { egg, qty, delivered } of t.items) {
      if (delivered >= qty) continue;
      if (!cache.has(egg.key)) cache.set(egg.key, eggRoutes(egg, x, o));
      const routes = cache
        .get(egg.key)
        .filter((r) => !r.limited || o.until > now);
      if (!routes.length) {
        result.issues.push(
          egg.name +
            " × " +
            (qty - delivered) +
            (cache.get(egg.key).length
              ? " needs a breeding offer cutoff"
              : " has no available breeding source on selected islands"),
        );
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
    // Untimed evolutions can make progress while waiting for unavailable rare eggs.
    if (
      !jobs.length ||
      (result.issues.length && (kind !== "open" || (t.ready && !t.baseReady)))
    )
      continue;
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
      result.issues.push(
        "No safe schedule found. Add structures, free an island, or plan fewer targets.",
      );
      continue;
    }
    free = best.lanes;
    result.first = best.first;
    result.last = best.last;
    result.end = best.end;
    result.runs = best.runs.map((r) => ({ ...r, target: t.m }));
    runs.push(...result.runs);
  }
  return {
    results,
    runs: runs.sort((a, b) => a.start - b.start || a.zap - b.zap),
  };
}
