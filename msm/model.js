// IDs, not row positions, identify progress when the catalogue is regenerated.
const indexById = (rows) =>
  Object.fromEntries(rows.map((row) => [row[0], row]));
const monsters = indexById(catalog.Monsters);
const islands = indexById(catalog.Islands);
const times = indexById(catalog.Times);
const label = (m) => monsters[m][6] + " " + monsters[m][4];
const island = (i) => islands[i][2];
const variants = ["Common", "Rare", "Epic"];
const noZap = (i) => i === 25 || i === 27;
const natural = [1, 2, 3, 4, 5, 11, 12, 13, 14, 15];
const home = [...natural, 17, 18, 19, 20, 21, 23, 30, 31, 32, 33];
function sourceAllowed(dest, src) {
  if (src === dest) return false;
  if ([8, 40, 6, 9].includes(dest)) return natural.includes(src);
  if (dest === 25) return home.includes(src) || src === 7;
  if ([34, 35, 38, 39].includes(dest)) return src === 28;
  if ([7, 27, 24, 29].includes(dest)) return home.includes(src);
  return dest === 22 && ![10, 16, 26].includes(src);
}

function calculate(p, events) {
  const offers = new Set(
    events.filter((e) => e[2]).map(([m, method]) => m + "." + method),
  );
  const groups = {},
    slots = {},
    stats = {},
    boxes = {},
    capacities = {};
  const totals = {
    Owned: [0, 0],
    "Level & likes": [0, 0],
    Costumes: [0, 0],
    Zapping: [0, 0],
    Wubbox: [0, 0],
  };
  for (const [i] of catalog.Islands)
    stats[i] = {
      owned: 0,
      count: 0,
      now: 0,
      checks: 0,
      checked: 0,
      styles: 0,
      styled: 0,
    };
  for (const [i, , ...sizes] of catalog.WubboxSizes) {
    variants.forEach((v, j) => (capacities[i + "." + v] = [0, sizes[j]]));
  }
  for (const [m, v, , ids] of catalog.WubboxGrid)
    for (const i of ids) {
      const key = "WubboxGrid." + m + "." + v + "." + i;
      boxes[m + "." + i] = key;
      if (p[key]) capacities[i + "." + v][0]++;
    }
  for (const [n, max] of Object.values(capacities)) {
    totals.Wubbox[0] += Math.min(n, max);
    totals.Wubbox[1] += max;
  }
  for (const [
    m,
    i,
    t,
    method,
    limited,
    market,
    level,
    likes,
  ] of catalog.slots) {
    const key = m + "." + i,
      owned = !!p["owned." + key],
      s = stats[i];
    const offer = (type) => offers.has(m + "." + type);
    const breed = method === "Breed" && (!limited || offer("Breeding"));
    const shop =
      ["Breed", "StarShop"].includes(method) &&
      ((method === "StarShop" && !limited) || offer("StarShop"));
    const event =
      { Harmonize: "Breeding", Ascend: "Ascension" }[method] || method;
    let direct = method;
    if (method === "Transfer") direct = "";
    else if (market) direct = "Market";
    else if (breed) direct = shop ? "Breed / StarShop" : "Breed";
    else if (shop) direct = "StarShop";
    else if (
      ["Breed", "StarShop"].includes(method) ||
      (limited && !offer(event))
    )
      direct = "";
    const boost = (j) => +!!p["boost." + i + "." + j];
    const time =
      times[t][5] === 0
        ? "0s"
        : times[t][6 + 4 * boost(0) + boost(1) + 2 * boost(2)];
    const row = (slots[key] = {
      key,
      m,
      i,
      t,
      method,
      limited,
      market,
      owned,
      level,
      likes,
      breed,
      shop,
      direct,
      time,
      box: boxes[key],
      styles: 0,
      styled: 0,
      checks: 0,
      checked: 0,
    });
    (groups[m] ??= []).push(row);
    s.count++;
    if (owned) {
      s.owned++;
      for (const name of ["level", "likes"])
        if (row[name]) {
          s.checks++;
          row.checks++;
          if (p[name + "." + key]) {
            s.checked++;
            row.checked++;
          }
        }
    }
  }
  const costumes = catalog.CostumeGrid.map(([m, name, how, ids]) => {
    let done = 0,
      eligible = 0;
    const options = ids.map((i) => {
      const key = "CostumeGrid." + m + "." + name + "." + i,
        row = slots[m + "." + i];
      if (row?.owned) {
        eligible++;
        row.styles++;
        stats[i].styles++;
        if (p[key]) {
          done++;
          row.styled++;
          stats[i].styled++;
        }
      }
      return { i, key, enabled: !!row?.owned };
    });
    return { m, name, how, options, done, eligible };
  });
  const targets = {},
    eggs = {};
  for (const [m, i, method, url, base, ready] of catalog.targets)
    targets[m] = {
      m,
      i,
      method,
      url,
      base,
      ready,
      baseReady: !!p["ready." + m],
      pinned: !!p["pinned." + m],
      active: !!p["active." + m],
      items: [],
      done: 0,
      total: 0,
    };
  for (const [m, key] of catalog.eggs)
    eggs[key] = {
      m,
      key,
      name: m ? label(m) : key,
      needed: 0,
      pooled: 0,
      placed: 0,
      all: 0,
      items: [],
      done: p["done." + key] || 0,
      sources: (groups[m] || [])
        .filter((r) => r.breed && !noZap(r.i))
        .map((r) => island(r.i)),
    };
  const requirements = [...catalog.requirements]
    .sort((a, b) => a[3] - b[3])
    .map(([mid, key, qty, order]) => {
      const egg = eggs[key],
        target = targets[mid];
      const manual = "manual." + mid + "." + key;
      const delivered =
        p[manual] ??
        (target.active && !target.pinned
          ? Math.min(qty, Math.max(0, egg.done - egg.pooled))
          : 0);
      const item = { egg, target, qty, delivered, order, manual };
      target.items.push(item);
      target.total += qty;
      target.done += delivered;
      egg.all += qty;
      if (target.active) {
        egg.needed += qty;
        if (target.pinned) egg.placed += delivered;
        else egg.pooled += qty;
        egg.items.push(item);
      }
      totals.Zapping[0] += delivered;
      totals.Zapping[1] += qty;
      return item;
    });
  const now = [];
  for (const rows of Object.values(groups)) {
    for (const r of rows) {
      const { i, owned, box, styles, styled, checked, checks } = r;
      const source =
        !owned &&
        !r.direct &&
        rows.find(
          (a) =>
            sourceAllowed(i, a.i) &&
            (a.direct || ([6, 9].includes(i) && a.owned)),
        );
      r.from = source ? island(source.i) : "";
      r.way =
        r.direct ||
        (source
          ? r.method === "Transfer"
            ? "Transfer"
            : "Teleport"
          : "Unavailable");
      r.now = !owned && r.way !== "Unavailable";
      if (r.now) stats[i].now++;
      r.progress =
        (+owned + checked + Number(!!p[box]) + (styles ? styled / styles : 0)) /
        (1 + checks + Number(!!box) + Number(!!styles));
    }
    const missing = rows
      .filter((r) => r.now)
      .sort((a, b) => islands[a.i][1] - islands[b.i][1]);
    if (!missing.length) continue;
    const { m, i, box, breed } = missing[0],
      egg = eggs[m];
    const needed = egg?.items.some((a) => a.delivered < a.qty);
    const type = rows.some((r) => r.breed)
      ? "Breed"
      : rows.some((r) => r.shop)
        ? "StarShop only"
        : "Other";
    const priority =
      needed && breed && !noZap(i)
        ? "1 Zapping"
        : box && !p[box]
          ? "2 Wubbox"
          : "3 Collection";
    const zap = !needed
      ? ""
      : type === "Breed"
        ? noZap(i)
          ? "Breed on another island for Zapping"
          : "Breed for Zapping"
        : type === "StarShop only"
          ? "StarShop only – can't supply eggs"
          : "Not breedable now";
    now.push({ m, missing, type, priority, zap });
  }
  now.sort(
    (a, b) =>
      a.priority.localeCompare(b.priority) ||
      monsters[a.m][1] - monsters[b.m][1],
  );
  for (const s of Object.values(stats)) {
    s.progress =
      (s.owned + s.checked + s.styled) / (s.count + s.checks + s.styles) || 0;
    totals.Owned[0] += s.owned;
    totals.Owned[1] += s.count;
    totals["Level & likes"][0] += s.checked;
    totals["Level & likes"][1] += s.checks;
    totals.Costumes[0] += s.styled;
    totals.Costumes[1] += s.styles;
  }
  return {
    totals,
    stats,
    now,
    slots,
    groups,
    costumes,
    capacities,
    boxes,
    targets,
    eggs,
    requirements,
  };
}
