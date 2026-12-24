// Island grid: island layouts from the MSM OIG solver (server/grid_server.py).
// The solver runs on the server. This page keeps each island's settings in
// this browser, sends them as a job, follows its log and draws the layout.
const gridStoreKey = "msm.grid.v1";
const gridSizes = [4, 3, 2, 1];
let gridTab = "setup";
let gridZoom = 100;

function gridBudget(s) {
  const total = gridOpen(gridMasks[s.shape]).length;
  const buildings = s.structures.reduce((sum, r) => sum + r.count * r.size ** 2, 0);
  const monsters = gridSizes.reduce((sum, z) => {
    const c = s.collection[z];
    return sum + z ** 2 * (3 * c.trios + Number(c.others));
  }, 0);
  const spare = total - buildings - monsters;
  const b = s.budget;
  return `${b ? `<div class="grid-space bed-space"><strong>${b.free < 0 ? -b.free + " beds over" : b.free + " beds left"}</strong>
    <span>${b.used} / ${b.total} required</span></div>` : ""}<div class="grid-space"><strong>${spare < 0 ? -spare + " tiles over" : spare + " tiles left"}</strong>
    <span>of ${total} before extras</span></div>
    <div class="grid-meter"><i style="width:${100 * buildings / total}%"></i><i style="width:${100 * monsters / total}%"></i></div>
    <div class="grid-key"><span>Structures <b>${buildings}</b></span><span>Monsters <b>${monsters}</b></span></div>`;
}

function gridAdvice(name) {
  const {extras, unit, note} = gridIslands[name];
  const tips = [note];
  if (extras.length && name !== "Wublin")
    tips.push(`Rates in ${unit} at level 20 with full happiness.`);
  return `<div class="grid-advice">${tips.filter(Boolean).map(t => `<p>${esc(t)}</p>`).join("")}</div>`;
}
function gridResult(saved, shape) {
  const result = saved?.result;
  return result?.grid?.join("/") === gridMasks[shape].join("/") ? result : null;
}
// The solver's own colours: lighter = smaller.
const gridShades = {
  structure: { 1: "#dce8f5", 2: "#a9c4e2", 3: "#6f9fd1", 4: "#3e79b2" },
  collection: { 1: "#f8d6d6", 2: "#f2a7a7", 3: "#e46f6f", 4: "#d64545" },
  fill: { 1: "#d9f0d2", 2: "#a9d99b", 3: "#78c266", 4: "#4aa64a" },
};
const gridExtraColors = [
  "#9467bd",
  "#f58518",
  "#17becf",
  "#eeca3b",
  "#ff9da6",
  "#8c564b",
  "#b5bd61",
  "#7f7f7f",
];
const gridLive = {}; // island -> what the server last said about its job
let gridStore = gridLoad(),
  gridInfo = null,
  gridChecked = 0,
  gridChecking = null,
  gridTimer = 0,
  gridCheckTimer = 0,
  gridRetry = 0;

function gridLoad() {
  const empty = {
    server: "",
    island: "Plant",
    islands: {},
    results: {},
    jobs: {},
  };
  try {
    const saved = JSON.parse(localStorage.getItem(gridStoreKey));
    if (saved && typeof saved === "object") {
      if (!saved.sidePlatforms) {
        for (const [name, settings] of Object.entries(saved.islands || {}))
          shiftGridLocks(gridIslands[name]?.shape, settings.locked || []);
      }
      return { ...empty, ...saved };
    }
  } catch {}
  return empty;
}
function gridSave() {
  try {
    gridStore.sidePlatforms = true;
    localStorage.setItem(gridStoreKey, JSON.stringify(gridStore));
  } catch (e) {
    notice("Island grid settings were not saved. " + e.message);
  }
}
function recommendedExtras(name, hours) {
  const {extras, unit} = gridIslands[name];
  if (!hours || !gridStorage[unit]) return extras;
  const interval = hours * (unit === "coins/min" ? 60 : 1);
  const options = extras.concat(gridAlternatives[name.replace(/^Mirror /, "")] || []);
  const rates = options.map(([monster, size, rate, beds, ...limits]) => [
    monster, size, Math.min(rate, gridStorage[unit][monster] / interval), beds, ...limits,
  ]);
  // A capped option cannot eliminate unlimited choices after its copies run out.
  return rates.filter(([, size, rate, beds, limit], i) => limit || !rates.some(
    ([, s, r, b, max], j) => !max && s <= size && b <= beds && r >= rate &&
      (s < size || b < beds || r > rate || j < i)
  )).map(([m, s, r, ...rest]) => [m, s, +r.toFixed(5), ...rest]);
}
function gridPreset(name, hours = 0) {
  const {shape} = gridIslands[name];
  const extras = recommendedExtras(name, hours);
  return {
    rateVersion: 3,
    hours,
    shape,
    scenario: "owned",
    structures: [],
    collection: {},
    mode: extras.length ? "income" : "fill",
    extras: extras.map(
      ([name, size, income, beds, max = ""]) => ({
        name,
        size,
        income,
        beds,
        min: "",
        max,
        back: true,
      }),
    ),
    fill: 2,
    locked: [],
    flipUp: false,
    symmetry: true,
    trioGap: 1,
  };
}
// Upgrade untouched lists only. A custom price, cap, ordering or lock can
// reflect a deliberate choice, including alternate Wublin scoring units.
function upgradeGridRates(name, settings) {
  if (settings.rateVersion === 3) return;
  const legacy = !settings.rateVersion;
  settings.rateVersion = 3;
  const replaced = {
    Plasma: [["Rare Auglur", "Rare Yooreek", 166]],
    Workshop: [["Rare Pentumbra", "Rare Whaill", 250]],
    Sanctum: [["Epic Clackula", "Rare Clackula", 84]],
    Mythical: [["Epic Knurv", "Epic Bleatnik", 418], ["Epic Cataliszt", "Rare Cataliszt", 166]],
  }[name];
  if (!legacy && !replaced) return;
  if (!replaced && !["Bone", "Mirror Bone", "Ethereal", "Shadow", "Wublin"].includes(name)) return;
  const next = gridPreset(name).extras;
  const previous = next.map(e => ({...e}));
  for (const [current, old, income] of replaced || [])
    Object.assign(previous.find(e => e.name === current), {name: old, income});
  if (name === "Wublin") {
    previous.splice(0, previous.length,
      {...next[0], income: 7.5}, {...next.find(e => e.name === "Dwumrohl"), income: 8.8});
  } else if (name === "Shadow") previous.pop();
  else if (name.endsWith("Bone"))
    Object.assign(previous.find(e => e.name === "Epic Gnarl"), {name: "Rare Gnarls", income: 946});
  else if (legacy && ["Ethereal", "Sanctum"].includes(name))
    previous.find(e => e.name === "Royal Dipsters").income = 82;
  if (previous.length === settings.extras.length &&
      previous.every((row, i) => Object.keys(row).every(k => row[k] === settings.extras[i][k])) &&
      !settings.locked.some(l => previous.some(e => e.name === l.what) && !next.some(e => e.name === l.what)))
    settings.extras = next;
  else settings.customRatesKept = true;
}
function gridSettings(name = gridStore.island) {
  if (!Object.hasOwn(gridIslands, name)) name = gridStore.island = "Plant";
  const settings = gridStore.islands[name] ??= gridPreset(name);
  upgradeGridRates(name, settings);
  const {id, shape, extras} = gridIslands[name];
  settings.shape = shape;
  settings.scenario ??= "owned";
  // Old saves used a manually entered exact number of spare beds.
  delete settings.beds;
  delete settings.timeLimit;
  delete settings.arrange;
  delete settings.optimal;
  settings.islandId = id;
  if (extras.length) settings.mode = "income";
  for (const extra of settings.extras) {
    const preset = extras.find(row => row[0] === extra.name);
    if (preset) extra.beds = preset[3];
  }
  settings.structures = islandCounts(id).map(r => ({
    name: r.label, size: r.size, count: r.count,
  }));
  const roster = gridRoster(id, settings.scenario);
  settings.budget = bedBudget(id, settings.scenario);
  if (catalog.slots.some(([m,i]) => i === id && monsters[m][4] === "Coloss-Eye" &&
      (settings.scenario === "full" || (settings.scenario === "owned" && state.progress[`owned.${m}.${i}`]))))
    settings.structures.push({name:"Coloss-Eye", size:1, count:1});
  settings.collection = Object.fromEntries(gridSizes.map(z => [z, {
    trios: 0, others: roster.filter(m => gridMonsterSizes.get(m[0]) === z).length,
    back: settings.collection[z]?.back ?? z === 4,
  }]));
  return settings;
}

function gridBase() {
  let s = (gridStore.server || "").trim().replace(/\/+$/, "");
  if (!s)
    s =
      location.protocol === "file:" || location.hostname.endsWith("github.io")
        ? "http://localhost:8080"
        : location.origin;
  if (!/^https?:\/\//i.test(s)) s = "http://" + s;
  return /\/api\/grid$/.test(s) ? s : s + "/api/grid";
}
async function gridApi(path, init = {}, base = gridBase()) {
  let r;
  try {
    r = await fetch(base + path, { cache: "no-store", ...init });
  } catch {
    throw Object.assign(
      Error("Can't reach the solver at " + base.replace(/\/api\/grid$/, "")),
      { offline: true },
    );
  }
  let body = null;
  try {
    body = await r.json();
  } catch {}
  if (!r.ok)
    throw Object.assign(
      Error(body?.error || "The solver answered " + r.status + "."),
      { status: r.status },
    );
  return body;
}
// A page from the web needs the browser's permission to reach this PC or its
// network (Chrome asks once). Returns "prompt", "denied", "granted" or "".
async function gridAccess(base) {
  let url;
  try {
    url = new URL(base);
  } catch {
    return "";
  }
  const h = url.hostname,
    loopback = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(h),
    lan = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
  if (
    !(loopback || lan) ||
    location.protocol === "file:" ||
    url.origin === location.origin ||
    !navigator.permissions
  )
    return "";
  for (const name of [
    loopback ? "loopback-network" : "local-network",
    "local-network-access",
  ])
    try {
      return (await navigator.permissions.query({ name })).state;
    } catch {}
  return "";
}
function gridCheck(force = false) {
  if (gridChecking) return gridChecking;
  if (
    !force &&
    gridInfo &&
    gridInfo.base === gridBase() &&
    Date.now() - gridChecked < (gridInfo.offline ? 4000 : 30000)
  )
    return Promise.resolve(gridInfo);
  const base = gridBase();
  gridChecking = gridApi("/info", {}, base)
    .then((info) => ({ ...info, base }))
    .catch(async (e) => ({
      offline: true,
      error: e.message,
      base,
      access: e.offline ? await gridAccess(base) : "",
    }))
    .then((info) => {
      const was = gridInfo,
        same =
          was?.offline &&
          info.offline &&
          was.base === info.base &&
          was.error === info.error &&
          was.access === info.access;
      gridInfo = info;
      gridChecked = Date.now();
      gridChecking = null;
      if (section === "Island grid" && !same) renderGrid();
      clearTimeout(gridRetry);
      // While it's offline, keep looking so the page connects by itself once
      // the solver starts (server/start-solver.cmd or Docker).
      if (info.offline)
        gridRetry = setTimeout(function retry() {
          if (section !== "Island grid") return; // opening it checks again
          if (document.hidden) gridRetry = setTimeout(retry, 5000);
          else gridCheck(true);
        }, 5000);
      return info;
    });
  return gridChecking;
}
function gridPayload(s) {
  const n = (v) => (v === "" || v == null ? 0 : +v);
  const out = {
    csv: s.shape,
    structures: s.structures
      .filter((r) => n(r.count) > 0)
      .map((r) => [r.name.trim(), +r.size, n(r.count)]),
    trios: {},
    individuals: {},
    back: [],
    locked: s.locked.filter(l => l.what !== "collection" || s.collection[l.size]?.others).map((l) => ({
      what: l.what,
      ...(l.size ? { size: l.size } : {}),
      at: l.at.trim().toUpperCase(),
    })),
    flip_up: s.flipUp,
  };
  for (const z of gridSizes) {
    const c = s.collection[z];
    if (n(c.trios)) out.trios[z] = n(c.trios);
    if (n(c.others)) out.individuals[z] = n(c.others);
    if (c.back) out.back.push(z);
  }
  if (s.mode === "income") {
    const roster = gridRoster(s.islandId, s.scenario);
    out.catalog = s.extras.map((e) => {
      const used = roster.filter(m => m[5] === "Dipster" ? e.name === m[6] + " Dipsters" :
        e.name === (m[6] === "Common" ? m[4] : label(m[0]))).length;
      return {
        name: e.name.trim(),
        size: +e.size,
        income: n(e.income),
        beds: n(e.beds),
        back: e.back,
        ...(e.min === "" ? {} : { min: n(e.min) }),
        ...(e.max === "" ? {} : { max: Math.max(0, n(e.max) - used) }),
      };
    });
    if (s.budget) {
      out.beds = Math.max(0, s.budget.free);
      out.beds_are_limit = true;
    }
  } else out.fill = +s.fill;
  return out;
}
function gridOptions(s) {
  return {
    time_limit: null,
    arrange_time_limit: null,
    symmetry: s.symmetry,
    trio_gap: Math.min(5, Math.max(0, Math.round(+s.trioGap || 0))),
  };
}
function gridProblem(s) {
  if (s.budget?.free < 0)
    return `The collection needs ${-s.budget.free} more beds. Check the castle tier or choose a smaller collection.`;
  const area = s.structures.reduce((n,r) => n + r.size ** 2 * r.count, 0)
    + gridSizes.reduce((n,z) => n + z ** 2 * s.collection[z].others, 0);
  if (area > gridOpen(gridMasks[s.shape]).length)
    return "The required pieces exceed the island area. Try another mode or reduce structures.";
  if (s.structures.some((r) => !r.name.trim()))
    return "Every structure needs a name.";
  if (s.mode === "income" && !s.extras.length)
    return "Add at least one monster on the Extras tab.";
  if (s.mode === "income" && s.extras.some((e) => !e.name.trim()))
    return "Every extra needs a name.";
  if (s.locked.some((l) => !/^\s*[a-z]{1,2}\d{1,3}\s*$/i.test(l.at)))
    return "Give every locked piece a cell like N3 (its top-left tile).";
  return "";
}
function gridSent(s) {
  const ids = gridRoster(s.islandId, s.scenario).map(m => m[0]);
  return JSON.stringify([s.scenario, ids, gridPayload(s), gridOptions(s)]);
}
async function gridRun() {
  const name = gridStore.island,
    s = gridSettings();
  const problem = gridProblem(s);
  if (problem) {
    gridLive[name] = { state: "invalid", error: problem, log: [] };
    return renderGrid();
  }
  const base = gridBase();
  gridLive[name] = { state: "sending", log: [], next: 0 };
  renderGrid();
  try {
    const sent = gridSent(s);
    const job = await gridApi(
      "/jobs",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          island: name,
          settings: gridPayload(s),
          options: gridOptions(s),
        }),
      },
      base,
    );
    gridStore.jobs[name] = { id: job.id, base, sent };
    gridLive[name] = { ...job, log: [], next: 0 };
    gridSave();
    gridPollSoon(800);
  } catch (e) {
    gridLive[name] = { state: "failed", error: e.message, log: [] };
    if (e.offline) gridInfo = { offline: true, error: e.message, base };
  }
  renderGrid();
}
async function gridStop() {
  const name = gridStore.island,
    job = gridStore.jobs[name];
  if (!job) return;
  try {
    await gridApi("/jobs/" + job.id, { method: "DELETE" }, job.base);
  } catch (e) {
    notice("Couldn't stop the solver. " + e.message);
  }
  gridPollSoon(300);
}
function gridPollSoon(ms = 1500) {
  clearTimeout(gridTimer);
  gridTimer = setTimeout(gridPoll, ms);
}
async function gridPoll() {
  for (const [name, job] of Object.entries(gridStore.jobs)) {
    const live = (gridLive[name] ??= { log: [], next: 0 });
    try {
      const v = await gridApi(
        "/jobs/" + job.id + "?since=" + (live.next || 0),
        {},
        job.base,
      );
      Object.assign(live, v, {
        log: [...(live.log || []), ...v.log],
        offline: false,
      });
      if (["done", "failed", "stopped"].includes(v.state)) {
        delete gridStore.jobs[name];
        if (v.result)
          gridStore.results[name] = {
            result: v.result,
            log: live.log,
            at: Date.now(),
            sent: job.sent,
          };
        gridSave();
        if (v.result)
          notice(
            name +
              " layout is ready" +
              (section === "Island grid" ? "." : " in Island grid."),
          );
      }
    } catch (e) {
      if (e.status === 404) {
        delete gridStore.jobs[name];
        Object.assign(live, {
          state: "failed",
          error:
            "The solver no longer has this job (it may have restarted). Run it again.",
        });
        gridSave();
      } else live.offline = true;
    }
  }
  if (section === "Island grid") gridUpdatePanel();
  if (Object.keys(gridStore.jobs).length)
    gridPollSoon(section === "Island grid" ? 1500 : 5000);
}
// ---- grid geometry (the solver's own rules, for the shape preview) -------- //
// The expanded masks add rows above the old board and sometimes columns on the left.
function shiftGridLocks(shape, locks) {
  const shift = {
    Original: [0, 3], Dotless: [0, 3], Haven: [0, 3], Psychic: [3, 3],
    Oasis: [7, 7], "Mirror Magical": [4, 4], "Mirror Bone": [4, 4], "Mirror Faerie": [4, 4],
  }[shape];
  if (!shift) return;
  for (const lock of locks) {
    const m = /^([A-Z]{1,2})([1-9]\d*)$/.exec(lock.at.trim().toUpperCase());
    if (!m) continue;
    let x = 0;
    for (const ch of m[1]) x = x * 26 + ch.charCodeAt(0) - 64;
    lock.at = gridCell(x - 1 + shift[0], +m[2] - 1 + shift[1]);
  }
}
function gridCell(x, y) {
  let col = "",
    n = x + 1;
  while (n) {
    const r = (n - 1) % 26;
    col = String.fromCharCode(65 + r) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col + (y + 1);
}
function gridOpen(rows) {
  const cells = [];
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => ch === "." && cells.push([x, y])),
  );
  return cells;
}
function gridAxisOf(rows, shape) {
  const orientation = ["Original", "Dotless", "Haven"].includes(shape) ? "anti" : "main";
  const cells = gridOpen(rows),
    open = new Set(cells.map(([x, y]) => x + "," + y)),
    H = rows.length,
    W = rows[0].length;
  let best = null;
  for (const [kind, from, to] of [
    ["anti", 0, H + W],
    ["main", -H, W + 1],
  ])
    if (kind === orientation) for (let c = from; c < to; c++) {
      let matched = 0;
      for (const [x, y] of cells)
        if (
          open.has(
            kind === "anti" ? c - y + "," + (c - x) : y + c + "," + (x - c),
          )
        )
          matched++;
      if (!best || matched > best.matched)
        best = { kind, c, matched, total: cells.length };
    }
  return best;
}
function gridUpOf(axis, flip) {
  const v = axis.kind === "anti" ? [0.7071, -0.7071] : [-0.7071, -0.7071];
  return flip ? [-v[0], -v[1]] : v;
}
function gridTopOf(rows, axis, flip) {
  const sign = flip ? -1 : 1,
    depth = ([x, y]) =>
      sign * (axis.kind === "anti" ? 2 * (y - x) : 2 * (x + y)),
    off = ([x, y]) =>
      Math.abs(axis.kind === "anti" ? x + y - axis.c : x - y - axis.c),
    cells = gridOpen(rows),
    best = Math.min(...cells.map(depth));
  return cells
    .filter((p) => depth(p) === best)
    .reduce((a, b) => (off(b) < off(a) ? b : a));
}

// ---- drawing -------------------------------------------------------------- //
function gridLockSize(l, s) {
  if (l.size) return +l.size;
  return +(
    s.structures.find((r) => r.name === l.what)?.size ||
    s.extras.find((e) => e.name === l.what)?.size ||
    1
  );
}
function gridMatches(l, p) {
  if (gridCell(p.x, p.y) !== l.at.trim().toUpperCase()) return false;
  if (l.what === "collection" || l.what === "structure")
    return p.group === l.what && p.s === +l.size;
  return p.kind === l.what;
}
function gridName(p) {
  if (p.monster) return label(p.monster[0]);
  if (p.group === "collection") return "Collection monster";
  if (p.group === "fill") return "Fill square";
  if (/^structure \d/.test(p.kind)) return "Structure";
  return p.kind;
}
function gridInk(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#17162b" : "#fff";
}
function gridDim(hex, f) {
  return (
    "#" +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(hex.slice(i, i + 2), 16) * f)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
function gridColors(r) {
  const colors = {};
  let extra = 0;
  for (const k of r.kinds)
    colors[k.name] =
      k.group === "extra"
        ? gridExtraColors[extra++ % gridExtraColors.length]
        : null;
  return (p) => colors[p.kind] || gridShades[p.group]?.[p.s] || "#888";
}
// Extras drawn with a monster portrait: the tracker's art for that name.
const gridPortraitNames = {
  "epic gnarl": "epic gnarls",
  "tonal dipsters": "do",
  "elemental dipsters": "aquatic fa",
  "royal dipsters": "king do",
  veveine: "viveine",
  dipster: "do",
  "e dipster": "mi",
  "r dipster": "re",
};
const gridPortraits = new Map();
// A sprite sheet's address: the page's --sheet-N image when it has one (the
// self-contained copy embeds them), else the file next to the page.
function gridSheet(n) {
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue("--sheet-" + n)
    .trim();
  return /^url\(/.test(v)
    ? v.replace(/^url\(\s*["']?|["']?\s*\)$/g, "")
    : "icons-" + n + ".webp";
}
function gridSprite(index) {
  if (!Number.isInteger(index)) return null;
  const offset = index % 64;
  return {sheet: Math.floor(index / 64), x: (offset % 8) * 40, y: Math.floor(offset / 8) * 40};
}
function gridPortrait(name) {
  const key = name.toLowerCase();
  if (!gridPortraits.has(key)) {
    const want = gridPortraitNames[key] || key,
      m = catalog.Monsters.find(r =>
        (["Epic", "Rare"].includes(r[6]) ? r[6] + " " + r[4] : r[4]).toLowerCase() === want
      ) || catalog.Monsters.find(r => r[4].toLowerCase() === want),
      index = m ? portraits[m[3]] : undefined;
    gridPortraits.set(key, gridSprite(index));
  }
  return gridPortraits.get(key);
}
function gridLabel(p, island) {
  if (p.trio) return "T" + p.trio;
  if (p.group === "collection" || p.group === "fill") return "";
  const name = gridName(p);
  if (name === "Structure") return "";
  if (p.s === 1) {
    const words = name.split(/\s+/);
    return words.length > 1
      ? words
          .map((w) => w[0])
          .join("")
          .slice(0, 2)
      : name.slice(0, 2);
  }
  const font = gridFont(p.s, island);
  return name.slice(
    0,
    Math.max(2, Math.floor((p.s * (island ? 1.25 : 1) - 0.2) / (0.56 * font))),
  );
}
const gridFont = (s, island) =>
  (island ? [0, 0.36, 0.5, 0.66, 0.8] : [0, 0.42, 0.6, 0.8, 0.95])[s];
// Back-to-front order for the raised pieces: a piece is drawn after every
// piece it stands in front of (pieces never overlap, so one grid axis
// separates any two of them).
function gridOrder(items, front) {
  const n = items.length,
    after = items.map(() => []),
    deg = new Array(n).fill(0),
    sep = (a0, a1, b0, b1, dir) =>
      a1 <= b0 ? (dir > 0 ? -1 : 1) : b1 <= a0 ? (dir > 0 ? 1 : -1) : 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const A = items[i],
        B = items[j];
      if (A.x1 <= B.x0 || B.x1 <= A.x0 || A.y1 <= B.y0 || B.y1 <= A.y0)
        continue;
      const ox = sep(A.p.x, A.p.x + A.p.s, B.p.x, B.p.x + B.p.s, front[0]),
        oy = sep(A.p.y, A.p.y + A.p.s, B.p.y, B.p.y + B.p.s, front[1]),
        o = ox && oy && ox !== oy ? 0 : ox || oy;
      if (o < 0) {
        after[i].push(j);
        deg[j]++;
      } else if (o > 0) {
        after[j].push(i);
        deg[i]++;
      }
    }
  const out = [],
    done = new Array(n).fill(false);
  for (let k = 0; k < n; k++) {
    let pick = -1;
    for (let i = 0; i < n; i++)
      if (
        !done[i] &&
        (pick < 0 ||
          (deg[i] === 0) > (deg[pick] === 0) ||
          ((deg[i] === 0) === (deg[pick] === 0) &&
            items[i].depth < items[pick].depth))
      )
        pick = i;
    done[pick] = true;
    out.push(items[pick]);
    for (const j of after[pick]) deg[j]--;
  }
  return out;
}
function gridScene(name) {
  const s = gridSettings(name),
    saved = gridStore.results[name],
    r = gridResult(saved, s.shape);
  const rows = gridMasks[s.shape];
  if (!rows) return null;
  const axis = r?.axis || gridAxisOf(rows, s.shape),
    up = r?.up || gridUpOf(axis, s.flipUp),
    top = r?.top || gridTopOf(rows, axis, s.flipUp),
    island = true,
    turn = island ? Math.atan2(-1, 0) - Math.atan2(up[1], up[0]) : 0,
    cos = Math.cos(turn),
    sin = Math.sin(turn),
    squash = island ? 0.5 : 1,
    front = [-up[0], -up[1]];
  const P = (x, y) => [x * cos - y * sin, (x * sin + y * cos) * squash];
  const f = (v) => +v.toFixed(3);
  const pts = (list) => list.map(([a, b]) => f(a) + "," + f(b)).join(" ");
  const corners = (x, y, w) => [
    P(x, y),
    P(x + w, y),
    P(x + w, y + w),
    P(x, y + w),
  ];
  const raise = (list, h) => list.map(([a, b]) => [a, b - h]);
  const open = gridOpen(rows);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const grow = ([a, b]) => {
    x0 = Math.min(x0, a);
    y0 = Math.min(y0, b);
    x1 = Math.max(x1, a);
    y1 = Math.max(y1, b);
  };
  for (const [x, y] of open) corners(x, y, 1).forEach(grow);
  const roster = gridRoster(gridIslands[name].id, s.scenario);
  const showRoster = r && saved.sent === gridSent(s);
  const placements = (r?.placements || []).map(p => {
    if (p.group !== "collection" || !showRoster) return p;
    const i = roster.findIndex(m => gridMonsterSizes.get(m[0]) === p.s);
    return i < 0 ? p : {...p, monster: roster.splice(i, 1)[0]};
  });
  const covered = new Set();
  for (const p of placements)
    for (let dy = 0; dy < p.s; dy++)
      for (let dx = 0; dx < p.s; dx++) covered.add(p.x + dx + "," + (p.y + dy));
  const color = r ? gridColors(r) : () => "#888";
  const locks = s.locked.filter((l) => l.at.trim());
  let items = placements.map((p, i) => {
    const c = corners(p.x, p.y, p.s),
      h = !island
        ? 0
        : p.group === "structure"
          ? 0.3 + 0.2 * p.s
          : p.group === "fill"
            ? 0.12
            : 0.18 + 0.08 * p.s,
      art = p.monster ? gridSprite(portraits[p.monster[3]]) : p.group === "extra" ? gridPortrait(p.kind) : null,
      t = raise(c, h),
      cx = t.reduce((n, q) => n + q[0], 0) / 4,
      cy = t.reduce((n, q) => n + q[1], 0) / 4,
      w = art ? (island ? 0.44 * p.s * 1.414 : 0.78 * p.s) : 0,
      depth = (p.x + p.s / 2) * front[0] + (p.y + p.s / 2) * front[1];
    c.forEach(grow);
    t.forEach(grow);
    if (art) grow([cx, island ? cy + 0.15 * w - w : cy - w / 2]);
    const ys = [...c, ...t].map((q) => q[1]),
      xs = c.map((q) => q[0]);
    return {
      p,
      i,
      c,
      t,
      h,
      art,
      w,
      cx,
      cy,
      depth,
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      y0: Math.min(...ys) - (art && island ? w : 0),
      y1: Math.max(...ys),
    };
  });
  if (island) items = gridOrder(items, front);
  const pad = 0.8,
    sheets = new Set();
  let svg = `<svg class="grid-map ${island ? "island" : "flat"}" viewBox="${f(x0 - pad)} ${f(y0 - pad)} ${f(x1 - x0 + 2 * pad)} ${f(y1 - y0 + 2 * pad)}" role="img" aria-label="${esc(name)} layout">
 <defs><pattern id="gridHatch" width="0.45" height="0.45" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.14" height="0.45" fill="#11101f" opacity="0.5"/></pattern>
 <marker id="gridArrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#f2b701"/></marker></defs>`;
  svg += `<g class="tiles">${open
    .filter(([x, y]) => !covered.has(x + "," + y))
    .map(
      ([x, y]) =>
        `<polygon points="${pts(corners(x, y, 1))}"><title>${gridCell(x, y)}</title></polygon>`,
    )
    .join("")}</g>`;
  const W = rows[0].length,
    line =
      axis.kind === "anti"
        ? [P(-3, axis.c + 4), P(W + 3, axis.c - 2 - W)]
        : [P(-3, -3 - axis.c), P(W + 3, W + 3 - axis.c)];
  svg += `<line class="axis" x1="${f(line[0][0])}" y1="${f(line[0][1])}" x2="${f(line[1][0])}" y2="${f(line[1][1])}"/>`;
  svg += items
    .map(({ p, i, c, t, h, art, w, cx, cy }) => {
      const fill = color(p),
        locked = locks.some((l) => gridMatches(l, p)),
        text =
          art && !p.trio
            ? ""
            : island && p.s === 1 && !art
              ? ""
              : gridLabel(p, island),
        title = `${gridName(p)} · ${p.s}×${p.s} at ${gridCell(p.x, p.y)}${p.trio ? " · trio T" + p.trio : ""}${locked ? " · locked" : ""}`;
      let sides = "";
      if (h) {
        const b = c.reduce((best, q, k) => (q[1] > c[best][1] ? k : best), 0),
          [l, rr] = [c[(b + 3) % 4], c[(b + 1) % 4]].sort(
            (u, v) => u[0] - v[0],
          ),
          B = c[b];
        sides = `<polygon class="side" points="${pts([l, B, ...raise([B, l], h)])}" fill="${gridDim(fill, 0.76)}"/><polygon class="side" points="${pts([B, rr, ...raise([rr, B], h)])}" fill="${gridDim(fill, 0.6)}"/>`;
      }
      const image = art
        ? (() => {
            // the portrait's 40px cell of its sprite sheet, scaled to w and clipped
            const X = cx - w / 2,
              Y = island ? cy + 0.15 * w - w : cy - w / 2,
              k = w / 40;
            sheets.add(art.sheet);
            return `<clipPath id="gridArt${i}"><rect x="${f(X)}" y="${f(Y)}" width="${f(w)}" height="${f(w)}" rx="${f(w * 0.14)}"/></clipPath><g class="grid-art" clip-path="url(#gridArt${i})"><use href="#gridSheet${art.sheet}" transform="translate(${f(X - art.x * k)} ${f(Y - art.y * k)}) scale(${f(k)})"/></g>`;
          })()
        : "";
      return `<g class="piece${locked ? " locked" : ""}" data-p="${i}" tabindex="0" role="button" aria-label="${esc(title)}. ${locked ? "Unlock" : "Lock it here"}"><title>${esc(title)} — click to ${locked ? "unlock" : "lock it here"}</title>${sides}<polygon class="top" points="${pts(t)}" fill="${fill}"/>${locked ? `<polygon class="hatch" points="${pts(t)}"/>` : ""}${image}${text ? `<text x="${f(cx)}" y="${f(art ? cy + 0.25 : cy)}" font-size="${gridFont(p.s, island)}" fill="${gridInk(fill)}">${esc(text)}</text>` : ""}</g>`;
    })
    .join("");
  svg += locks
    .filter((l) => !placements.some((p) => gridMatches(l, p)))
    .map((l) => {
      const m = /^([a-z]+)(\d+)$/i.exec(l.at.trim());
      if (!m) return "";
      let x = 0;
      for (const ch of m[1].toUpperCase()) x = x * 26 + ch.charCodeAt(0) - 64;
      return `<polygon class="pending" points="${pts(corners(x - 1, +m[2] - 1, gridLockSize(l, s)))}"><title>${esc(l.what === "collection" ? "Collection monster" : l.what)} locked at ${esc(l.at.toUpperCase())} (next run)</title></polygon>`;
    })
    .join("");
  if (!island) {
    const [tx, ty] = [top[0] + 0.5, top[1] + 0.5],
      [ax, ay] = P(tx - 6 * up[0], ty - 6 * up[1]),
      [bx, by] = P(tx - 1.2 * up[0], ty - 1.2 * up[1]);
    svg += `<line class="up" x1="${f(ax)}" y1="${f(ay)}" x2="${f(bx)}" y2="${f(by)}" marker-end="url(#gridArrow)"/><text class="up-label" x="${f(ax)}" y="${f(ay + 0.9)}">in-game up</text>`;
  }
  svg += `<defs>${[...sheets].map((n) => `<image id="gridSheet${n}" href="${gridSheet(n)}" width="320" height="320" preserveAspectRatio="xMinYMin meet"/>`).join("")}</defs>`;
  return { svg: svg + "</svg>", tiles: open.length, pieces: placements.length };
}
function gridLegend(r, s) {
  const chip = (bg, text, cls = "") =>
    `<span class="${cls}"><i style="background:${bg}"></i>${esc(text)}</span>`;
  const items = [];
  if (r) {
    const color = gridColors(r);
    items.push(
      chip(
        `linear-gradient(90deg,${Object.values(gridShades.structure).join(",")})`,
        "Structures",
      ),
      chip(
        `linear-gradient(90deg,${Object.values(gridShades.collection).join(",")})`,
        "Collection",
      ),
    );
    for (const k of r.kinds)
      if (k.group === "extra" && k.count)
        items.push(chip(color({ kind: k.name }), k.name + " ×" + k.count));
      else if (k.group === "fill" && k.count)
        items.push(
          chip(gridShades.fill[k.size], `Fill ${k.size}×${k.size} ×${k.count}`),
        );
  }
  if (s.locked.length) items.push(chip("", "Locked", "hatched"));
  items.push(chip("", "Mirror axis", "axis-key"));
  return `<div class="grid-legend">${items.join("")}</div>`;
}
const gridTime = (sec) => {
  sec = Math.round(sec || 0);
  if (sec < 60) return sec + "s";
  const m = Math.floor(sec / 60);
  return m < 60
    ? m + "m " + String(sec % 60).padStart(2, "0") + "s"
    : Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m";
};
const gridNum = (n) =>
  n == null
    ? "—"
    : Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
function gridTiles(r) {
  const tiles = [];
  if (r.mode === "income")
    tiles.push([
      gridSettings().scenario === "max" ? "Income" : "Extra income",
      gridNum(r.income),
      r.packing_optimal
        ? "Optimal for these rates"
        : "Upper bound " + gridNum(r.income_bound),
    ]);
  else
    tiles.push([
      `Fill ${r.fill_size}×${r.fill_size}`,
      gridNum(r.fill),
      r.packing_optimal
        ? "Proven best"
        : "Best possible " + gridNum(r.fill_bound),
    ]);
  if (r.mode === "income") {
    const mix = Object.entries(r.mix).filter(([, n]) => n);
    tiles.push([
      "Extras",
      mix.map(([k, n]) => n + " " + k).join(" · ") || "None",
      r.beds != null
        ? `Extras use ${r.beds_used} / ${r.beds} beds`
        : r.beds_used + " beds",
    ]);
  }
  if (r.mirrored != null)
    tiles.push([
      "Mirrored structures",
      r.mirrored + " / " + r.structures_total,
      (r.symmetry_optimal ? "Proven best" : "Up to " + r.mirrored_bound) +
        (r.same_type != null ? ` · ${r.same_type} same type opposite` : ""),
    ]);
  const trios = Object.entries(r.trios).sort((a, b) => b[0] - a[0]);
  if (trios.length)
    tiles.push([
      "Trios kept together",
      trios.map(([z, [f, w]]) => `${z}×${z} ${f}/${w}`).join(" · "),
      r.trio_gap
        ? `Within ${r.trio_gap} tile${r.trio_gap > 1 ? "s" : ""}`
        : "Touching",
    ]);
  tiles.push([
    "Free tiles",
    r.free_cells,
    "Solved in " + gridTime(r.seconds?.total),
  ]);
  return `<div class="grid-tiles">${tiles.map(([k, v, sub]) => `<div><span>${esc(k)}</span><strong>${esc(v)}</strong><small>${esc(sub)}</small></div>`).join("")}</div>`;
}
function gridLog(lines, open) {
  if (!lines?.length) return "";
  return `<details class="grid-log"${open ? " open" : ""}><summary>Solver log</summary><ol>${lines.map(([t, m]) => `<li><time>${gridTime(t)}</time>${esc(m)}</li>`).join("")}</ol></details>`;
}

// ---- page ----------------------------------------------------------------- //
function gridRunBox(name) {
  const job = gridStore.jobs[name],
    live = gridLive[name];
  if (job || live?.state === "sending") {
    const last = live?.log?.at(-1)?.[1];
    const head = live?.offline
      ? "Lost contact with the solver, retrying…"
      : live?.state === "running"
        ? "Optimizing · " + gridTime(live.elapsed)
        : live?.state === "sending"
          ? "Sending…"
          : live?.position > 1
            ? "Waiting in line · " + (live.position - 1) + " ahead"
            : "Starting…";
    return `<div class="grid-run busy"><span class="spinner" aria-hidden="true"></span><div><b>${esc(head)}</b><small>${esc(last || "The solver packs the island first, then mirrors and tidies it.")}</small></div>${job ? '<button data-grid="stop">Stop</button>' : ""}</div>`;
  }
  if (live?.error)
    return `<div class="grid-run failed"><div><b>${live.state === "stopped" ? "Stopped" : live.state === "invalid" ? "Check the settings" : "Couldn't finish"}</b><small>${esc(live.error)}</small></div></div>`;
  return "";
}
function gridPanel() {
  const name = gridStore.island,
    s = gridSettings(),
    saved = gridStore.results[name],
    r = gridResult(saved, s.shape),
    live = gridLive[name],
    busy = !!gridStore.jobs[name];
  let html = gridRunBox(name);
  if (r) html += gridTiles(r);
  const scene = gridScene(name);
  if (scene) {
    const changed = r && saved.sent !== gridSent(s),
      chips = [
        r?.mode === "income"
          ? glyph("bed") +
            r.beds_used +
            (r.beds != null ? "/" + r.beds : "") +
            " extra beds"
          : "",
        r ? glyph("pin") + scene.pieces + " placed" : "",
        glyph("Overview") + scene.tiles + " tiles",
      ].filter(Boolean);
    html += `<div class="grid-view">
 <div class="grid-tools"><span>${r ? `Layout from ${esc(new Date(saved.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}${changed ? ' · <b class="stale">settings changed since</b>' : ""}` : `Island preview · select Optimize to place pieces`}</span>
 </div>
 <div class="grid-scene"><div class="grid-scene-head"><h2>${esc(name)}</h2><div class="grid-chips">${chips.map((c) => `<span>${c}</span>`).join("")}</div></div>
 <div class="grid-canvas" style="--zoom:${gridZoom}%">${scene.svg}</div>
 <div class="grid-zoom"><button data-grid="smaller" aria-label="Zoom out" ${gridZoom <= 100 ? "disabled" : ""}>&minus;</button>
 <button data-grid="fit" aria-label="Fit island">${gridZoom}%</button>
 <button data-grid="larger" aria-label="Zoom in" ${gridZoom >= 250 ? "disabled" : ""}>+</button></div></div>${gridLegend(r, s)}
 <p class="grid-hint">${r ? "Click a piece to lock it where it is for the next run; click it again to unlock. " : ""}Hover a tile to see its cell name.</p></div>`;
  }
  if (gridInfo?.access === "denied")
    html += `<div class="grid-empty"><b>Your browser is blocking this page from reaching the solver</b><p>A page from the web needs your permission to connect to this PC. Click the site settings icon at the left of the address bar, allow this site to reach your local network or the apps on this device, and the page connects by itself.</p></div>`;
  else if (gridInfo?.offline)
    html += `<details class="grid-log"><summary>Solver offline &middot; How to connect</summary><p>${esc(gridInfo.error)}.</p><p>To run it on this PC, double-click <code>server\\start-solver.cmd</code> in the website folder and leave its window open. This page connects by itself once it's up. Change the address under <i>Solver server</i> if it runs somewhere else.</p>${gridInfo.access === "prompt" ? "<p>If the browser asks whether this site may connect to devices on your network or apps on this device, choose <b>Allow</b>: that's how it reaches the solver.</p>" : ""}</details>`;
  else if (!gridInfo)
    html += `<div class="grid-empty"><span class="spinner" aria-hidden="true"></span> Connecting to the solver…</div>`;
  if (busy || !r) html += gridLog(live?.log, busy);
  else html += gridLog(saved.log, false);
  if (r?.summary?.length)
    html += `<details class="grid-log"><summary>Details</summary><table>${r.summary.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table></details>`;
  return html;
}
function gridUpdatePanel() {
  const el = document.getElementById("gridPanel");
  if (!el) return;
  const open = [...el.querySelectorAll("details")].map((d) => d.open);
  el.innerHTML = gridPanel();
  el.querySelectorAll("details").forEach((d, i) => {
    if (open[i] != null && !gridStore.jobs[gridStore.island]) d.open = open[i];
  });
  const run = document.querySelector('#grid [data-grid="run"]');
  if (run) run.disabled = !!gridStore.jobs[gridStore.island];
}
function gridStatus() {
  if (!gridInfo) return ["checking", "Checking the solver…"];
  if (gridInfo.access === "denied")
    return ["offline", "Blocked by the browser"];
  if (gridInfo.offline) return ["offline", "Solver offline"];
  return [
    "online",
    `Solver online · ${gridInfo.workers} workers${gridInfo.queue ? ` · ${gridInfo.queue} in line` : ""}`,
  ];
}
function gridForm(s) {
  const num = (path, v, extra = "") =>
    `<input type="number" min="0" step="1" data-f="${path}" value="${esc(v)}" ${extra}>`;
  const size = (path, v, sizes = gridSizes) =>
    `<select data-f="${path}" data-num>${sizes.map((z) => `<option value="${z}"${+v === z ? " selected" : ""}>${z}×${z}</option>`).join("")}</select>`;
  const del = (list, i, what) =>
    `<button class="grid-del" data-grid="del" data-list="${list}" data-i="${i}" aria-label="Remove ${esc(what)}">×</button>`;
  const lockOptions = (l) => {
    const opts = [
      ...new Set(s.structures.map((r) => r.name.trim()).filter(Boolean)),
    ].map((n) => ["name:" + n, n]);
    if (s.mode === "income")
      for (const e of s.extras)
        if (e.name.trim() && !opts.some(([v]) => v === "name:" + e.name.trim()))
          opts.push(["name:" + e.name.trim(), e.name.trim()]);
    for (const z of gridSizes)
      opts.push(["collection:" + z, `Collection ${z}×${z}`]);
    const value =
      l.what === "collection" || l.what === "structure"
        ? l.what + ":" + l.size
        : "name:" + l.what;
    if (!opts.some(([v]) => v === value))
      opts.unshift([
        value,
        l.what === "structure" ? `Structure ${l.size}×${l.size}` : l.what,
      ]);
    return opts
      .map(
        ([v, t]) =>
          `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(t)}</option>`,
      )
      .join("");
  };
  const {id, extras} = gridIslands[gridStore.island];
  const controls = islandControls(id);
  const roster = gridRoster(id, s.scenario);
  return `<details class="grid-card" data-pane="setup" open><summary>Monsters <small>${roster.length} required</small></summary>
 <p>${s.scenario === "max" ? "All available space goes to extras." : s.scenario === "owned" ? "One of each monster marked owned on this island." : "One of each monster on this island, including missing variants."}</p>
 <div class="grid-roster">${roster.map(m => `<span title="${esc(label(m[0]))}${s.budget ? " - " + gridBedCost(m, id) + " beds" : ""}">${image(m[3])}</span>`).join("")}</div>
 ${roster.length ? `<div class="grid-footprints">${gridSizes.filter(z => s.collection[z].others).map(z => `<span>${z}&times;${z} <b>${s.collection[z].others}</b></span>`).join("")}</div>` : ""}</details>
 ${controls ? `<details class="grid-card" data-pane="setup" open><summary>Island structures</summary>${controls}</details>` : ""}
 <details class="grid-card" data-pane="extras" open><summary>Fill remaining space</summary>
 ${extras.length ? "" : `<div class="seg grid-mode" role="radiogroup" aria-label="Use the space left over for">
 <label><input type="radio" name="gridMode" value="income" data-f="mode"${s.mode === "income" ? " checked" : ""}>Income extras</label>
 <label><input type="radio" name="gridMode" value="fill" data-f="mode"${s.mode === "fill" ? " checked" : ""}>Fill squares</label></div>`}
 ${
   s.mode === "income"
     ? `${s.customRatesKept ? '<p>Updated recommendations available. Your saved list and units were kept. Check locks before replacing it.</p>' : ""}
 <p>Income covers extras only. Each Max limit includes required copies.</p>
 ${gridStorage[gridIslands[gridStore.island].unit] ? `<label class="grid-field">Collect every
 <select data-collect>${[0,1,2,3,4,6,8,12,24].map(h => `<option value="${h}" ${h === (s.hours || 0) ? "selected" : ""}>${h ? h + (h === 1 ? " hour" : " hours") : "Before storage fills"}</option>`).join("")}</select></label>
 <p>Load rates to apply the interval. ${s.hours ? "Current recommendations average " + esc(gridIslands[gridStore.island].unit) + " over " + s.hours + "h." : "Full production rates assume storage never fills."} <a href="https://mysingingmonsters.fandom.com/wiki/Monster_Resource_Generation_Tables" target="_blank" rel="noopener">Wiki tables</a></p>` : ""}
 ${extras.length ? '<button data-grid="rates">Load recommended rates</button>' : ""}
 ${s.budget ? `<p>${Math.max(0, s.budget.free)} beds available for extras after reserving ${s.budget.used} for monsters.</p>` : ""}
 ${s.extras.map((e, i) => `<div class="grid-extra">
 <div><input data-f="extras.${i}.name" value="${esc(e.name)}" maxlength="30" aria-label="Extra name" placeholder="Monster name">${del("extras", i, e.name)}</div>
 <label>Size${size(`extras.${i}.size`, e.size)}</label>
 <label>Income<input type="number" min="0" step="any" data-f="extras.${i}.income" data-dec value="${esc(e.income)}"></label>
 ${s.budget ? `<label>Beds${extras.some(r => r[0] === e.name) ? `<output>${e.beds}</output>` : num(`extras.${i}.beds`, e.beds, 'max="99"')}</label>` : ""}
 <label>Min${num(`extras.${i}.min`, e.min, 'placeholder="0"')}</label>
 <label>Max${num(`extras.${i}.max`, e.max, 'placeholder="Any"')}</label>
 <label class="grid-check"><input type="checkbox" data-f="extras.${i}.back"${e.back ? " checked" : ""}>Back</label>
 </div>`).join("")}
 <button data-grid="add" data-list="extras">Add extra</button>`
     : `<p>As many fill squares as fit in the space left over.</p><label class="grid-field">Fill square size ${size("fill", s.fill)}</label>`
 }</details>
 <details class="grid-card" data-pane="setup"${s.locked.length ? " open" : ""}><summary>Locked pieces <small>${s.locked.length}</small></summary>
 <p>Click a piece on the layout to lock it where it is, or add one here by its top-left cell (e.g. N3).</p>
 ${s.locked.length ? `<table class="grid-table"><tbody>${s.locked.map((l, i) => `<tr><td><select data-f="locked.${i}.pick" aria-label="Locked piece">${lockOptions(l)}</select></td><td><input data-f="locked.${i}.at" value="${esc(l.at)}" placeholder="N3" maxlength="5" size="5" aria-label="Cell"></td><td>${del("locked", i, "lock")}</td></tr>`).join("")}</tbody></table>` : ""}
 <button data-grid="add" data-list="locked">Add lock</button></details>
 <details class="grid-card" data-pane="solver" open><summary>Optimization</summary>
 <p>Runs until finished or stopped. Large layouts can take a long time and queue other islands.</p>
 <label class="grid-check"><input type="checkbox" data-f="symmetry"${s.symmetry ? " checked" : ""}>Mirror structures across the island</label>
 <label class="grid-check"><input type="checkbox" data-f="flipUp"${s.flipUp ? " checked" : ""}>The back of the island is at the other end</label>
 <button data-grid="reset">Reset ${esc(gridStore.island)} to its preset</button></details>
 <details class="grid-card" data-pane="solver"${gridInfo?.offline ? " open" : ""}><summary>Solver server</summary>
 <label class="grid-field">Address <input data-grid-server value="${esc(gridStore.server)}" placeholder="${esc(gridBase().replace(/\/api\/grid$/, ""))}" spellcheck="false"></label>
 <p>Run the solver on this PC by double-clicking <code>server\\start-solver.cmd</code> in the website folder (no Docker needed), or with <code>docker compose up -d --build</code>. Either way this page finds it at <code>http://localhost:8080</code>.</p>
 <button data-grid="check">Check again</button></details>`;
}
function renderGrid() {
  const box = document.getElementById("grid"),
    name = gridStore.island,
    s = gridSettings(),
    focus = document.activeElement,
    key = box.contains(focus)
      ? focus.dataset.f
        ? `[data-f="${focus.dataset.f}"]` +
          (focus.type === "radio" ? `[value="${focus.value}"]` : "")
        : focus.matches("[data-grid-server]")
          ? "[data-grid-server]"
          : ""
      : "";
  let caret = null;
  try {
    caret = key ? [focus.selectionStart, focus.selectionEnd] : null;
  } catch {}
  const [state, status] = gridStatus();
  const open = [...box.querySelectorAll(".grid-settings > details")].map(
    (d) => d.open,
  );
  box.innerHTML = `<div class="grid-head">
 ${name === "Composer" ? "" : `<img src="art/${gridIslands[name].id}.webp" alt="">`}
 <label><span>Island</span><select data-grid-island aria-label="Island">${Object.keys(
   gridIslands,
 )
   .map((n) => `<option${n === name ? " selected" : ""}>${esc(n)}</option>`)
   .join("")}</select></label>
 <span class="grid-status ${state}">${esc(status)}</span>
 <button class="grid-go" data-grid="run"${gridStore.jobs[name] ? " disabled" : ""}>${glyph("Island grid")}Optimize</button></div>
 <div class="grid-scenarios" role="group" aria-label="Optimization mode">
 ${[["max", gridIslands[name].extras.length ? "Max income" : "Max space", "No collection required"],
    ["owned", "My collection", "Owned monsters + extras"],
    ["full", "Full collection", "All monsters + extras"]].map(([key, title, text]) =>
    `<button data-grid="scenario" data-scenario="${key}" aria-pressed="${s.scenario === key}"><b>${title}</b><small>${text}</small></button>`).join("")}</div>
 <div class="grid-body">
 <div class="grid-board"><div class="grid-panel" id="gridPanel">${gridPanel()}</div>
 ${gridAdvice(name)}</div>
 <div class="grid-settings" data-tab="${gridTab}">
 <div id="gridBudget" aria-live="polite">${gridBudget(s)}</div>
 <div class="grid-tabs" role="group" aria-label="Planning controls">
 ${["setup", "extras", "solver"].map(tab => `<button data-grid="tab" data-tab="${tab}" aria-pressed="${gridTab === tab}">${tab}</button>`).join("")}</div>
 ${gridForm(s)}</div></div>`;
  if (open.length === box.querySelectorAll(".grid-settings > details").length)
    box
      .querySelectorAll(".grid-settings > details")
      .forEach((d, i) => (d.open = open[i]));
  if (key) {
    const el = box.querySelector(key);
    if (el) {
      el.focus();
      try {
        if (caret?.[0] != null) el.setSelectionRange(...caret);
      } catch {}
    }
  }
  gridCheck();
}
function gridField(el) {
  const s = gridSettings(),
    path = el.dataset.f;
  let v;
  if (el.type === "checkbox") v = el.checked;
  else if (el.type === "radio") {
    if (!el.checked) return;
    v = el.value;
  } else if (el.type === "number")
    v =
      el.value === "" || Number.isNaN(el.valueAsNumber)
        ? ""
        : "dec" in el.dataset
          ? Math.max(0, el.valueAsNumber)
          : Math.max(0, Math.round(el.valueAsNumber));
  else if ("num" in el.dataset) v = Number(el.value);
  else v = el.value;
  const keys = path.split("."),
    last = keys.pop();
  let o = s;
  for (const k of keys) o = o[k];
  if (last === "pick") {
    const [kind, value] = v.split(/:(.*)/s);
    if (kind === "name") {
      o.what = value;
      delete o.size;
    } else Object.assign(o, { what: kind, size: +value });
  } else o[last] = v;
  gridSave();
}
function gridLockToggle(i) {
  const s = gridSettings(),
    p = gridStore.results[gridStore.island]?.result?.placements[i];
  if (!p) return;
  if (p.group === "fill")
    return notice(
      "Fill squares can't be locked; the solver puts them wherever room is left.",
    );
  const at = gridCell(p.x, p.y),
    j = s.locked.findIndex((l) => gridMatches(l, p));
  if (j >= 0) s.locked.splice(j, 1);
  else
    s.locked.push(
      p.group === "collection" || /^structure \d/.test(p.kind)
        ? { what: p.group, size: p.s, at }
        : { what: p.kind, at },
    );
  gridSave();
  renderGrid();
  document.querySelector(`#grid [data-p="${i}"]`)?.focus();
}
(() => {
  const box = document.getElementById("grid");
  box.addEventListener("input", (e) => {
    const el = e.target;
    if (el.matches("[data-grid-server]")) {
      gridStore.server = el.value.trim();
      gridSave();
      clearTimeout(gridCheckTimer);
      gridCheckTimer = setTimeout(() => {
        gridInfo = null;
        gridCheck(true);
      }, 700);
    } else if (el.dataset.f && el.type !== "radio" && el.tagName !== "SELECT")
      gridField(el);
  });
  box.addEventListener("change", (e) => {
    const el = e.target;
    if (el.matches("[data-grid-island]")) {
      gridZoom = 100;
      gridStore.island = el.value;
      gridSave();
      return renderGrid();
    }
    if (!el.dataset.f) return;
    gridField(el);
    // Typed values only refresh the layout side: redrawing the form would
    // move the focus while tabbing to the next box.
    if (el.tagName === "SELECT" || ["radio", "checkbox"].includes(el.type))
      renderGrid();
    else gridUpdatePanel();
  });
  box.addEventListener("click", (e) => {
    const piece = e.target.closest("[data-p]");
    if (piece) return gridLockToggle(+piece.dataset.p);
    const b = e.target.closest("[data-grid]");
    if (!b) return;
    const name = gridStore.island,
      s = gridSettings(),
      d = b.dataset;
    switch (d.grid) {
      case "tab":
        gridTab = d.tab;
        box.querySelector(".grid-settings").dataset.tab = gridTab;
        for (const tab of box.querySelectorAll(".grid-tabs button"))
          tab.setAttribute("aria-pressed", String(tab === b));
        return;
      case "smaller":
      case "larger":
      case "fit": {
        gridZoom = d.grid === "fit" ? 100 : gridZoom + (d.grid === "larger" ? 25 : -25);
        const canvas = box.querySelector(".grid-canvas");
        const center = (canvas.scrollLeft + canvas.clientWidth / 2) / canvas.scrollWidth;
        canvas.style.setProperty("--zoom", gridZoom + "%");
        canvas.scrollLeft = canvas.scrollWidth * center - canvas.clientWidth / 2;
        box.querySelector('[data-grid="fit"]').textContent = gridZoom + "%";
        box.querySelector('[data-grid="smaller"]').disabled = gridZoom <= 100;
        box.querySelector('[data-grid="larger"]').disabled = gridZoom >= 250;
        return;
      }
      case "rates":
        if (confirm("Replace the extras list with this island’s recommended production rates?")) {
          const hours = Number(box.querySelector("[data-collect]")?.value || 0);
          const next = gridPreset(name, hours).extras;
          if (s.locked.some(l => s.extras.some(e => e.name === l.what) && !next.some(e => e.name === l.what)))
            return notice("Unlock the extras that would be replaced before loading rates.");
          s.hours = hours;
          s.extras = next;
          delete s.customRatesKept;
        }
        break;
      case "run":
        return gridRun();
      case "stop":
        return gridStop();
      case "check":
        gridInfo = null;
        gridCheck(true);
        break;
      case "scenario":
        s.scenario = d.scenario;
        break;
      case "add":
        s[d.list].push(
          d.list === "structures"
            ? { name: "Decoration", size: 1, count: 1 }
            : d.list === "extras"
              ? {
                  name: "",
                  size: 2,
                  income: 0,
                  beds: 1,
                  min: "",
                  max: "",
                  back: true,
                }
              : s.structures[0]
                ? { what: s.structures[0].name, at: "" }
                : { what: "collection", size: 2, at: "" },
        );
        break;
      case "del":
        s[d.list].splice(+d.i, 1);
        break;
      case "reset":
        if (
          !confirm(
            `Reset ${name} to its preset? This resets planning options, extras and locks. Your collection and shared structures stay unchanged.`,
          )
        )
          return;
        delete gridStore.islands[name];
        break;
      default:
        return;
    }
    gridSave();
    renderGrid();
  });
  box.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-p]")) {
      e.preventDefault();
      gridLockToggle(+e.target.dataset.p);
    }
  });
  if (Object.keys(gridStore.jobs).length) gridPollSoon(500);
})();
