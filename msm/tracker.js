const $ = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const storageKey = "msm.collection.v2";
const sections = [
  "Overview",
  "Available monsters",
  "Costumes",
  "Inventory planner",
  "Zap targets",
  "Zap eggs",
  "Zap requirements",
  "Wubbox",
  "Wubbox sizes",
  "Island grid",
  "Monster-Island",
  "Monsters",
  "Islands",
  "Times",
  "Elements",
  "Classes",
  "Rarities",
];
let section = sections[0],
  state,
  model,
  refreshing = false;
const blank = () => ({ game: "MSM", version: 2, progress: {} });
function validate(s) {
  if (
    s?.game !== "MSM" ||
    s.version !== 2 ||
    !s.progress ||
    typeof s.progress !== "object" ||
    Array.isArray(s.progress)
  )
    throw Error("Expected a save exported from this tracker.");
  const keys = new Map();
  for (const [m, i, , , , , level, likes] of catalog.slots) {
    keys.set("owned." + m + "." + i, true);
    if (level) keys.set("level." + m + "." + i, true);
    if (likes) keys.set("likes." + m + "." + i, true);
  }
  for (const [i, ...opts] of catalog.boosts)
    opts.forEach((ok, j) => ok && keys.set("boost." + i + "." + j, true));
  for (const grid of ["CostumeGrid", "WubboxGrid"])
    for (const [m, name, , ids] of catalog[grid])
      for (const i of ids)
        keys.set(grid + "." + m + "." + name + "." + i, true);
  for (const [m, , , , , ready] of catalog.targets) {
    keys.set("active." + m, true);
    keys.set("pinned." + m, true);
    if (ready) keys.set("ready." + m, true);
  }
  for (const [, k] of catalog.eggs)
    keys.set("done." + k, Number.MAX_SAFE_INTEGER);
  for (const [m, k, n] of catalog.requirements)
    keys.set("manual." + m + "." + k, n);
  for (const [k, v] of Object.entries(s.progress)) {
    const limit = keys.get(k);
    if (
      limit === true
        ? typeof v !== "boolean"
        : !limit || !Number.isSafeInteger(v) || v < 0 || v > limit
    )
      throw Error("Invalid progress for " + k);
  }
  if (s.plan !== undefined) validatePlan(s.plan);
  if (s.availability) {
    const { events, checked, ends = {} } = s.availability;
    if (
      !ends ||
      typeof ends !== "object" ||
      Object.entries(ends).some(
        ([m, n]) => !monsters[m] || !Number.isSafeInteger(n) || n < 0,
      ) ||
      !Array.isArray(events) ||
      events.length !== catalog.events.length ||
      !Number.isFinite(Date.parse(checked)) ||
      events.some(
        ([m, method, v], j) =>
          m !== catalog.events[j][0] ||
          method !== catalog.events[j][1] ||
          typeof v !== "boolean",
      )
    )
      throw Error("Invalid availability snapshot");
  }
  return s;
}
function notice(message) {
  $("notice").toggleAttribute(
    "data-quiet",
    ["Local save", "Saved locally", "Synced with Dropbox"].includes(message),
  );
  $("notice").textContent = message;
}
let unreadableSave = false;
try {
  const saved = localStorage.getItem(storageKey);
  const seed = $("initial-progress")?.textContent;
  state = saved || seed ? validate(JSON.parse(saved || seed)) : blank();
  notice(
    saved
      ? "Saved locally"
      : seed
        ? "Loaded your Excel progress. Changes save in this browser. Export a copy to move devices."
        : "Local save",
  );
} catch (e) {
  unreadableSave = true;
  state = blank();
  notice("Could not load local progress. " + e.message);
}
const events = () => state.availability?.events || catalog.events;
function update(next, message = "Saved locally") {
  try {
    if (
      unreadableSave &&
      !confirm(
        "The existing save could not be read. Replace it with this collection?",
      )
    ) {
      render();
      return;
    }
    const calculated = calculate(
      next.progress,
      next.availability?.events || catalog.events,
    );
    localStorage.setItem(storageKey, JSON.stringify(next));
    unreadableSave = false;
    state = next;
    model = calculated;
    notice(message);
    cloudChanged();
  } catch (e) {
    notice("Change was not saved. " + e.message);
  }
  render();
}
$("load").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const next = validate(JSON.parse(await file.text()));
    if (
      (!Object.keys(state.progress).length && !state.plan) ||
      confirm("Replace current MSM progress with this save?")
    )
      update(next, "Imported " + file.name + " and saved locally.");
  } catch (error) {
    notice("Import failed. " + error.message);
  }
};
$("export").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }),
  );
  a.download = "MSM-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("reset").onclick = () => {
  if (
    confirm(
      cloudOn()
        ? "Clear your collection, including eggs and boosts? It's also cleared in your Dropbox and on your other synced devices. Export first to keep a copy."
        : "Clear this browser’s collection, including eggs and boosts? Export first to keep a copy.",
    )
  )
    update(blank());
};
const pct = (v) => Math.round(v * 1000) / 10 + "%";
function image(key) {
  const index = portraits[key];
  if (!Number.isInteger(index)) return "";
  const offset = index % 64;
  return `<span class="portrait" aria-hidden="true" style="background-image:var(--sheet-${Math.floor(index / 64)},url(icons-${Math.floor(index / 64)}.webp));background-position:-${(offset % 8) * 40}px -${Math.floor(offset / 8) * 40}px"></span>`;
}
// A monster's name opens its page, which shows it on every island.
function nameCell(m) {
  const [, , , icon, name, , variant] = monsters[m];
  const inner = `${image(icon)}<span>${esc(name)}<small class="${esc(variant)}">${esc(variant)}</small></span>`;
  return model.groups[m] && !(section === "Monster" && pageMonster === m)
    ? `<button class="name" data-go="Monster" data-mid="${m}" title="${esc(name)} on every island">${inner}</button>`
    : `<span class="name">${inner}</span>`;
}
const tick = (key, enabled = true, title = key) =>
  key
    ? '<input type="checkbox" aria-label="' +
      esc(title) +
      '" data-key="' +
      esc(key) +
      '" ' +
      (state.progress[key] ? "checked " : "") +
      (enabled ? "" : "disabled") +
      ">"
    : "—";
const number = (key, max = Number.MAX_SAFE_INTEGER) =>
  '<input type="number" aria-label="' +
  esc(key) +
  '" min="0" max="' +
  max +
  '" step="1" data-key="' +
  esc(key) +
  '" value="' +
  (state.progress[key] ?? 0) +
  '">';
const go = (name, text, i = "", m = "") =>
  '<button data-go="' +
  name +
  '" data-island="' +
  i +
  '" data-mid="' +
  m +
  '">' +
  esc(text) +
  "</button>";
const yes = (v) => (v ? "Yes" : "No");
const ratio = (a, b) => (b ? a + " / " + b : "—");
const list = (items, title) =>
  "<details><summary>" +
  esc(title) +
  "</summary>" +
  items.join("<br>") +
  "</details>";
function options(id, title, items) {
  const el = $(id),
    old = el.value;
  el.hidden = !items.length;
  el.innerHTML =
    '<option value="">' +
    title +
    "</option>" +
    [...new Set(items)]
      .map((v) => '<option value="' + esc(v) + '">' + esc(v) + "</option>")
      .join("");
  if ([...el.options].some((o) => o.value === old)) el.value = old;
}
// The address bar names the open page, so the browser's back and forward
// buttons, and a refresh, return to it: #costumes, #island/cold/rare, #monster/12.
const slug = (v) =>
  String(v)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const routeGroups = [
  "Common",
  "Rare",
  "Epic",
  "Likes",
  "Max level",
  "Obtainable",
];
function routeUrl() {
  const iid = catalog.Islands.find((a) => a[2] === $("island").value)?.[0];
  const parts =
    section === "Completionist"
      ? iid
        ? ["island", slug(island(iid))]
        : []
      : section === "Monster"
        ? ["monster", pageMonster]
        : section === "Overview"
          ? []
          : [
              slug(section),
              ...(iid ? [slug(island(iid))] : []),
              ...(pageMonster ? ["monster", pageMonster] : []),
            ];
  if (parts.length && islandGroup && /^(Completionist|Monster)$/.test(section))
    parts.push(slug(islandGroup));
  return (
    location.pathname.replace(/index\.html$/, "") +
    location.search +
    (parts.length ? "#" + parts.join("/") : "")
  );
}
function readRoute() {
  const [page, ...rest] = decodeURIComponent(location.hash.slice(1)).split("/");
  const islandOf = (v) => catalog.Islands.find((a) => slug(a[2]) === v)?.[0];
  const groupOf = (v) => routeGroups.find((g) => slug(g) === v) || "";
  if (page === "island" && islandOf(rest[0]))
    return ["Completionist", islandOf(rest[0]), "", groupOf(rest[1])];
  if (page === "monster" && model.groups[+rest[0]])
    return ["Monster", "", +rest[0], groupOf(rest[1])];
  const name = sections.find((v) => slug(v) === page);
  if (!name) return ["Overview", "", "", ""];
  const k = rest.indexOf("monster");
  return [
    name,
    islandOf(rest[0]) || "",
    k >= 0 && monsters[+rest[k + 1]] ? +rest[k + 1] : "",
    "",
  ];
}
// "push" adds a history entry, "replace" rewrites the current one, "pop" shows
// the entry the browser went back or forward to and "load" the page first opened.
function navigate(name, i = "", m = "", group = "", how = "push") {
  toggleMenu(false);
  // Islands are picked from the Overview's island cards: an island page
  // (Completionist) opens only for an island.
  const islands = name === "Completionist" && !i;
  // Remember where this page was scrolled, for coming back to it.
  if (how === "push")
    history.replaceState(
      { ...history.state, y: scrollY, t: $("table").scrollTop },
      "",
    );
  section = islands ? "Overview" : name;
  islandGroup = group;
  pageMonster = +m || 0;
  $("search").value = "";
  for (const id of ["variant", "status", "method", "island"]) $(id).value = "";
  if (i)
    options(
      "island",
      "All islands",
      catalog.Islands.map((a) => a[2]),
    );
  $("island").value = i ? island(+i) : "";
  $("table").scrollTop = 0;
  render();
  const url = routeUrl(),
    same = url === location.pathname + location.search + location.hash;
  if (how === "push" && !same)
    history.pushState({ depth: (history.state?.depth || 0) + 1 }, "", url);
  else if (!same) history.replaceState(history.state, "", url);
  if (how === "pop" || how === "load") return;
  if (islands) document.querySelector(".island-tools").scrollIntoView();
  else window.scrollTo(0, 0);
}
history.scrollRestoration = "manual";
addEventListener("popstate", (e) => {
  const [name, i, m, group] = readRoute();
  navigate(name, i, m, group, "pop");
  $("table").scrollTop = e.state?.t || 0;
  window.scrollTo(0, e.state?.y || 0);
});
// Filters change the list in place, and clearing them keeps the page open.
$("clear").onclick = () =>
  navigate(
    section,
    section === "Completionist" ? (pageIsland() ?? "") : "",
    section === "Monster" ? pageMonster : "",
    "",
    "replace",
  );
$("filters").oninput = () => {
  // Choosing "All islands" with no search goes back to the island cards.
  if (section === "Completionist" && !pageIsland() && !$("search").value.trim())
    return navigate("Completionist");
  $("table").scrollTop = 0;
  render();
  history.replaceState(history.state, "", routeUrl());
};
document.addEventListener("change", (e) => {
  const el = e.target,
    key = el.dataset.key;
  if (!key) return;
  if (!el.checkValidity() || (el.type === "number" && !el.value)) {
    notice("Enter a whole number within the allowed range.");
    render();
    return;
  }
  const progress = { ...state.progress };
  const value = el.type === "checkbox" ? el.checked : el.valueAsNumber;
  if (value || key.startsWith("manual.")) progress[key] = value;
  else delete progress[key];
  update({ ...state, progress });
});
document.addEventListener("click", async (e) => {
  if (!e.target.closest(".combo-pop, [data-combos]")) closeCombos();
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if ("combos" in d) return openCombos(b);
  if ("back" in d)
    return history.state?.depth ? history.back() : navigate("Overview");
  if (d.go) navigate(d.go, d.island, d.mid, d.group);
  else if (d.group) {
    islandGroup = islandGroup === d.group ? "" : d.group;
    $("table").scrollTop = 0;
    render();
    history.replaceState(history.state, "", routeUrl());
  }
  if (d.auto) {
    const progress = { ...state.progress };
    delete progress[d.auto];
    update({ ...state, progress });
  }
  if ("refresh" in d) refreshOffers();
});
// Offers come from the wiki. The planner refreshes them itself once they are
// six hours old; the Refresh offers buttons do it on demand.
async function refreshOffers() {
  if (refreshing) return;
  refreshing = true;
  for (const b of document.querySelectorAll("[data-refresh]"))
    b.disabled = true;
  notice("Checking the wiki…");
  try {
    const availability = await fetchAvailability();
    update({ ...state, availability }, "Offers refreshed.");
  } catch (error) {
    notice(
      "Refresh failed. Keeping the last successful offers. " + error.message,
    );
  } finally {
    refreshing = false;
    render();
  }
}
const offersChecked = () =>
  Date.parse(state.availability?.checked || catalog.checked);
let autoRefreshed = false;
function refreshStaleOffers() {
  if (autoRefreshed || Date.now() - offersChecked() < 6 * 3600000) return;
  autoRefreshed = true;
  refreshOffers();
}

// Island icons in a monster's row open that monster's page.
function islandButton(i, m, title) {
  title = esc(title);
  return `<button class="availability-island" data-go="Monster" data-mid="${m}" title="${title}" aria-label="${title}"><img src="art/${i}.webp" alt=""></button>`;
}
// An island's name and art, opening its page.
function islandCell(i) {
  return `<button class="island-link" data-go="Completionist" data-island="${i}"><img src="art/${i}.webp" alt="" loading="lazy">${esc(island(i))}</button>`;
}
// Offers come from the wiki; refreshing checks which are on now.
function refreshButton(dated = true) {
  const checked = new Date(state.availability?.checked || catalog.checked);
  return (
    `<button data-refresh ${refreshing ? "disabled" : ""} title="Check the wiki for what is offered now">Refresh offers</button>` +
    (dated
      ? `<span class="checked">Offers checked ${checked.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>`
      : "")
  );
}
function islandShortcut(r) {
  return islandButton(
    r.i,
    r.m,
    island(r.i) + " · " + r.way + (r.from ? " from " + r.from : ""),
  );
}
// The owned islands that can transfer this monster to the row's missing islands. Small
// island icons mark a source that reaches only some of them.
function transferCell(slots) {
  const from = new Map();
  for (const r of slots)
    for (const i of r.sources) {
      if (!from.has(i)) from.set(i, []);
      from.get(i).push(r.i);
    }
  if (!from.size) return methodIcon(false);
  const total = slots.filter((r) => r.sources.length).length;
  return [...from]
    .sort((a, b) => islands[a[0]][1] - islands[b[0]][1])
    .map(([i, to]) => {
      const button = islandButton(
        i,
        slots[0].m,
        "Transfer from " + island(i) + " to " + to.map(island).join(", "),
      );
      if (to.length === total) return button;
      return `<span class="transfer-source">${button}<span class="combo-islands" title="${esc("To " + to.map(island).join(", "))}">${to.map((d) => `<img src="art/${d}.webp" alt="${esc(island(d))}">`).join("")}</span></span>`;
    })
    .join("");
}
function methodIcon(value) {
  const answer = value ? "Yes" : "No";
  return `<img class="method-icon" src="art/${value ? "check" : "cross"}.webp" width="24" height="24" alt="${answer}" title="${answer}">`;
}
// Parent pairs from the wiki that breed a missing monster on these islands. Island icons
// mark a pair that works on only some of the row's islands.
function comboParent(m) {
  const [, , , icon, name, , variant] = monsters[m];
  const tag =
    variant === "Common"
      ? ""
      : ` <small class="${esc(variant)}">${esc(variant)}</small>`;
  return `<span class="combo-parent">${image(icon)}${esc(name)}${tag}</span>`;
}
function comboCell(slots) {
  const pairs = new Map();
  for (const r of slots)
    for (const [a, b] of combosFor(r.key)) {
      if (a === r.m || b === r.m) continue;
      if (!pairs.has(a + "." + b))
        pairs.set(a + "." + b, { a, b, islands: [] });
      pairs.get(a + "." + b).islands.push(r.i);
    }
  const items = [...pairs.values()]
    .map(({ a, b, islands }) => {
      const where =
        islands.length < slots.length
          ? `<span class="combo-islands">${islands.map((i) => `<img src="art/${i}.webp" alt="${esc(island(i))}" title="${esc(island(i))}">`).join("")}</span>`
          : "";
      return `<li>${comboParent(a)}<span class="combo-plus">+</span>${comboParent(b)}${where}</li>`;
    })
    .join("");
  return `<button class="combo-toggle" data-combos aria-expanded="false" title="Show breeding combos">${methodIcon(true)}</button><div class="combo-pop" hidden><strong>Breeding combos</strong><ul>${items}</ul></div>`;
}
function closeCombos() {
  for (const pop of document.querySelectorAll(".combo-pop:not([hidden])")) {
    pop.hidden = true;
    pop.previousElementSibling.setAttribute("aria-expanded", "false");
  }
}
// Fixed to the viewport so the scrolling table never clips it; opens upward near the bottom.
function openCombos(b) {
  const pop = b.nextElementSibling,
    wasOpen = !pop.hidden;
  closeCombos();
  if (wasOpen) return;
  pop.hidden = false;
  b.setAttribute("aria-expanded", "true");
  const r = b.getBoundingClientRect(),
    w = pop.offsetWidth,
    h = pop.offsetHeight;
  pop.style.left =
    Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px";
  pop.style.top =
    (r.bottom + h + 8 > innerHeight
      ? Math.max(8, r.top - h - 4)
      : r.bottom + 4) + "px";
}
document.addEventListener("scroll", closeCombos, true);
addEventListener("resize", closeCombos);
document.addEventListener(
  "keydown",
  (e) => e.key === "Escape" && closeCombos(),
);

// On an island's page the rows skip the Missing island column: it is that island.
function availableRows(m, groups, islands = true) {
  return groups
    .map(({ time, market, shop, breed, slots }, index) => {
      return `<tr class="${index === 0 ? "monster-start" : "monster-continued"}">
      ${index === 0 ? `<td class="monster-cell" rowspan="${groups.length}">${nameCell(m)}</td>` : ""}
      <td class="slot-time">${time === "0s" ? "" : esc(time)}</td>
      ${islands ? `<td><div class="slot-icons">${slots.map((r) => islandShortcut(r)).join("")}</div></td>` : ""}
      <td class="method-cell">${methodIcon(market)}</td>
      <td class="method-cell">${methodIcon(shop)}</td>
      <td class="method-cell">${breed ? comboCell(slots) : methodIcon(false)}</td>
      <td><div class="slot-icons">${transferCell(slots)}</div></td>
    </tr>`;
    })
    .join("");
}
// One <tbody> per monster so hovering any of its rows also lights the shared monster cell.
function availableGroup(m, groups, islands) {
  return `<tbody class="monster-group">${availableRows(m, groups, islands)}</tbody>`;
}

function render() {
  const p = state.progress,
    x = model;
  if (renderShell()) return;
  const rows = [],
    statuses = [],
    methods = [];
  let headers,
    info = "",
    byIsland = false,
    byVariant = false;
  const query = $("search").value.trim().toLowerCase();
  const iid = catalog.Islands.find((a) => a[2] === $("island").value)?.[0];
  function add(m, ids, status, method, search, cells) {
    if (ids) byIsland = true;
    if (m) byVariant = true;
    if (status) statuses.push(status);
    if (method) methods.push(method);
    if (ids && iid && !ids.includes(iid)) return;
    if (
      m != null &&
      $("variant").value &&
      (m ? monsters[m][6] : "Flex") !== $("variant").value
    )
      return;
    if (status && $("status").value && status !== $("status").value) return;
    if (method && $("method").value && method !== $("method").value) return;
    if (
      query &&
      ![m ? label(m) : "", search, status, method, ids?.map(island).join(" ")]
        .join(" ")
        .toLowerCase()
        .includes(query)
    )
      return;
    rows.push(cells);
  }
  // An island's or monster's page can list what is obtainable there now: the
  // Available monsters table for that one island or monster.
  const mine = section === "Monster";
  const obtainable =
    ((section === "Completionist" && iid) || mine) &&
    islandGroup === "Obtainable";
  const view = obtainable ? "Available monsters" : section;
  switch (view) {
    case "Available monsters": {
      const oneIsland = obtainable && !mine;
      headers = [
        "Monster",
        "Time",
        ...(oneIsland ? [] : ["Missing island"]),
        "Market",
        "StarShop",
        "Breeding",
        "Transfer from",
      ];
      info = oneIsland
        ? "What you can get on " +
          esc(island(iid)) +
          " now. Times include the boosts above. Transfer from lists the islands where you own the monster and can send it from."
        : mine
          ? "Where you can get it now. Times include each island's boosts. Transfer from lists the islands where you own it and can send it from."
          : "Times include the boosts set on each island's page. Select a monster to see it on every island. Transfer from lists the islands where you own the monster and can send it from. " +
            refreshButton();
      methods.push("Market", "StarShop", "Breeding", "Transfer");
      byIsland = byVariant = true;
      for (const { m, missing } of x.now) {
        if (mine && m !== pageMonster) continue;
        for (const r of missing)
          if (r.direct && r.direct !== "Market" && !r.shop && !r.breed)
            methods.push(r.direct);
        const groups = availableGroups(missing, iid, $("method").value);
        if (!groups.length) continue;
        const slots = groups.flatMap((g) => g.slots);
        add(
          m,
          slots.map((r) => r.i),
          null,
          null,
          slots
            .map((r) =>
              [
                r.time,
                r.way,
                r.breed ? "Breeding" : "",
                r.shop ? "StarShop" : "",
                r.sources.length ? "Transfer" : "",
              ].join(" "),
            )
            .join(" "),
          () => availableGroup(m, groups, !oneIsland),
        );
      }
      break;
    }
    case "Completionist":
    case "Monster":
    case "Monster-Island":
      const mapping = section === "Monster-Island";
      headers = mapping
        ? [
            "Monster",
            "Island",
            "MID / IID / TID",
            "Method",
            "Limited",
            "Market",
            "Breed now",
            "StarShop",
            "Direct",
            "Collect",
            "From",
          ]
        : [
            mine ? "Island" : "Monster",
            ...(iid || mine ? [] : ["Island"]),
            "Owned",
            "Max level",
            "Likes",
            "Boxed",
            "Costumes",
          ];
      // How to get each monster is on the island's "obtainable now" list, so
      // this table only tracks completion.
      info = mapping
        ? "Base methods and current acquisition routes."
        : mine
          ? "Select an island to open it. Own the monster there to track its level, likes and costumes."
          : "Own a monster to track its level, likes and costumes.";
      for (const r of mine
        ? x.groups[pageMonster] || []
        : Object.values(x.slots)) {
        const { m, i, key, owned, way } = r;
        if (
          !mapping &&
          (iid || mine) &&
          islandGroup &&
          !inGroup(r, islandGroup)
        )
          continue;
        add(
          m,
          [i],
          owned ? "Owned" : "Missing",
          mapping ? r.method : null,
          mapping ? r.from + " " + r.time : "",
          () => [
            mine ? islandCell(i) : nameCell(m),
            ...(mapping || (!iid && !mine) ? [island(i)] : []),
            ...(mapping
              ? [
                  [m, i, r.t].join(" / "),
                  r.method,
                  yes(r.limited),
                  yes(r.market),
                  yes(r.breed),
                  yes(r.shop),
                  r.direct || "—",
                  way,
                  r.from || "—",
                ]
              : [
                  tick("owned." + key),
                  tick(r.level && "level." + key, owned),
                  tick(r.likes && "likes." + key, owned),
                  tick(r.box),
                  r.styles
                    ? go("Costumes", ratio(r.styled, r.styles), i, m)
                    : "—",
                ]),
          ],
        );
      }
      // One monster's page has nothing to filter by variant.
      if (mine) byVariant = false;
      break;
    case "Costumes":
      headers = [];
      info =
        "Tick each island where you have the costume. Only islands where you own the monster count." +
        (pageMonster
          ? ` Showing ${esc(monsters[pageMonster][4])} only. ${go("Costumes", "Show every monster", iid || "")}`
          : "");
      for (const c of x.costumes) {
        const { m, name, how, options, done, eligible } = c;
        if (pageMonster && m !== pageMonster) continue;
        const status = !eligible
          ? "No owned islands"
          : done === eligible
            ? "Complete"
            : "In progress";
        add(
          m,
          options.map((a) => a.i),
          status,
          how,
          name,
          Object.assign(() => costumeTile(c, iid), { m }),
        );
      }
      break;
    case "Zap targets":
      headers = [
        "Target",
        "Island",
        "Method",
        "Active",
        "Base ready",
        "Timer",
        "Required eggs",
        "Source",
      ];
      info =
        go("Inventory planner", "Plan breeding runs") +
        go("Zap eggs", "Record deliveries") +
        " Activating a target redistributes pooled eggs in allocation order.";
      for (const [m] of catalog.targets) {
        const t = x.targets[m];
        add(
          m,
          [t.i],
          t.active ? "Active" : "Inactive",
          t.method,
          t.items.map((a) => a.egg.name).join(" "),
          () => [
            nameCell(m),
            island(t.i),
            t.method,
            tick("active." + m),
            tick(t.ready && "ready." + m) +
              (t.base ? " " + esc(label(t.base)) : ""),
            timerLabel(t),
            list(
              t.items.map(
                (a) => esc(a.egg.name) + " " + ratio(a.delivered, a.qty),
              ),
              ratio(t.done, t.total),
            ),
            '<a href="' + esc(t.url) + '">Wiki</a>',
          ],
        );
      }
      break;
    case "Zap eggs":
      headers = [
        "Egg",
        "Needed",
        "Pooled done",
        "Planner done",
        "To breed",
        "Can breed now",
        "For",
        "Status",
        "All targets",
      ];
      info =
        "Pooled eggs are shared across active targets. Planner deliveries stay with their target.";
      for (const [m, key] of catalog.eggs) {
        const a = x.eggs[key],
          remaining =
            Math.max(0, a.pooled - a.done) + a.needed - a.pooled - a.placed,
          status = !a.needed
            ? "Not needed"
            : remaining
              ? "Missing"
              : "Complete";
        const names = a.items.map((r) => label(r.target.m) + " × " + r.qty);
        add(
          m,
          null,
          status,
          a.sources.length ? "Breedable" : "Unavailable",
          a.name + " " + names.join(" "),
          () => [
            m ? nameCell(m) : esc(key),
            a.needed,
            number("done." + key),
            a.placed,
            remaining,
            a.sources.length ? list(a.sources, "Yes") : "No",
            names.length
              ? list(names.map(esc), names.length + " targets")
              : "—",
            status,
            a.all,
          ],
        );
      }
      break;
    case "Zap requirements":
      headers = [
        "Egg",
        "Target",
        "Island",
        "Active",
        "Quantity",
        "Delivered",
        "Remaining",
        "Can breed",
        "Order",
      ];
      info =
        "Fixed Excel entries can be switched to automatic allocation. Edit pooled totals in Zap eggs.";
      for (const {
        egg,
        target,
        qty,
        delivered,
        order,
        manual,
      } of x.requirements)
        add(
          egg.m,
          [target.i],
          target.active ? "Active" : "Inactive",
          manual in p ? "Fixed" : delivered === qty ? "Complete" : "Missing",
          egg.name + " " + label(target.m),
          () => [
            egg.m ? nameCell(egg.m) : esc(egg.key),
            esc(label(target.m)),
            island(target.i),
            yes(target.active),
            qty,
            target.pinned
              ? delivered
              : manual in p
                ? number(manual, qty) +
                  ' <button data-auto="' +
                  esc(manual) +
                  '">Use automatic</button>'
                : delivered,
            qty - delivered,
            yes(egg.sources.length),
            order,
          ],
        );
      break;
    case "Wubbox":
      headers = ["Monster", "Wubbox", "Island", "Boxed", "Capacity"];
      info =
        go("Wubbox sizes", "View capacities") +
        " Filled totals are capped per island and rarity.";
      for (const [m, v, , ids] of catalog.WubboxGrid)
        for (const i of ids) {
          const key = x.boxes[m + "." + i];
          add(m, [i], p[key] ? "Boxed" : "Not boxed", v, "", () => [
            nameCell(m),
            v,
            island(i),
            tick(key),
            ratio(...x.capacities[i + "." + v]),
          ]);
        }
      break;
    case "Wubbox sizes":
      headers = ["Island", ...variants, "Notes"];
      for (const [i, name, , , , note] of catalog.WubboxSizes)
        add(null, [i], null, null, note, () => [
          name,
          ...variants.map((v) => ratio(...x.capacities[i + "." + v])),
          esc(note),
        ]);
      break;
    case "Monsters":
      headers = [
        "Monster",
        "ID",
        "Order ID",
        "Class",
        "Elements",
        "Version",
        "Islands",
      ];
      const elements = indexById(catalog.Element);
      for (const row of catalog.Monsters) {
        const [m, oid, , , name, cls] = row,
          els = row
            .slice(8, 13)
            .filter(Boolean)
            .map((id) => elements[id]);
        add(
          m,
          (x.groups[m] || []).map((r) => r.i),
          cls,
          null,
          [m, name, ...els.map((a) => a[2])].join(" "),
          () => [
            nameCell(m),
            m,
            oid,
            cls,
            els.map((a) => image(a[3]) + esc(a[2])).join(" "),
            row[14],
            x.groups[m]
              ? go(
                  "Monster",
                  x.groups[m].length +
                    (x.groups[m].length === 1 ? " island" : " islands"),
                  "",
                  m,
                )
              : "—",
          ],
        );
      }
      break;
    case "Islands":
      headers = [
        "ID",
        "Order",
        "Island",
        "Normal",
        "Titan skin",
        "Seasonal skin",
      ];
      for (const [i, order, name, ...icons] of catalog.Islands)
        add(null, [i], null, null, name, () => [
          i,
          order,
          name,
          ...icons.map(image),
        ]);
      break;
    default:
      const [table, cols] = {
        Times: [
          "Times",
          [
            "ID",
            "Days",
            "Hours",
            "Minutes",
            "Seconds",
            "Total seconds",
            "S",
            "SI",
            "SB",
            "SIB",
            "E",
            "EI",
            "EB",
            "EIB",
          ],
        ],
        Elements: ["Element", ["ID", "Order", "Element", "Icon"]],
        Classes: ["Class", ["ID", "Order", "Class"]],
        Rarities: ["Rarity", ["ID", "Variant", "Icon"]],
      }[section];
      headers = cols;
      if (section === "Times")
        info =
          "S = Standard · E = Enhanced · I = Island skin · B = Titansoul boost";
      for (const row of catalog[table])
        add(null, null, null, null, row.join(" "), () =>
          row.map((v) => (Number.isInteger(portraits[v]) ? image(v) : esc(v))),
        );
  }
  options(
    "island",
    "All islands",
    byIsland ? catalog.Islands.map((a) => a[2]) : [],
  );
  options(
    "variant",
    "All variants",
    byVariant
      ? catalog.Monsters.map((a) => a[6]).concat(
          ["Zap eggs", "Zap requirements"].includes(section) ? ["Flex"] : [],
        )
      : [],
  );
  options("status", "All statuses", statuses);
  options("method", "All methods", methods);
  $("info").innerHTML = info;
  const available = view === "Available monsters",
    costumes = view === "Costumes";
  $("table").classList.toggle("available", available);
  $("table").classList.toggle("costumes", costumes);
  $("pages").textContent =
    rows.length.toLocaleString("en-US") +
    (available ? " monster" : costumes ? " costume" : " row") +
    (rows.length === 1 ? "" : "s");
  if (costumes) {
    $("table").innerHTML =
      costumeCards(rows) ||
      '<p class="costume-empty">No matches. Try clearing filters.</p>';
    return;
  }
  // Every table lists all its rows at once; the box scrolls under a fixed header.
  $("table").innerHTML =
    "<table><thead><tr>" +
    headers
      .map(
        (h) =>
          (available && ["Market", "StarShop", "Breeding"].includes(h)
            ? '<th class="method-cell">'
            : "<th>") +
          h +
          "</th>",
      )
      .join("") +
    "</tr></thead>" +
    (available ? "" : "<tbody>") +
    rows
      .map((fn) =>
        available
          ? fn()
          : "<tr>" +
            fn()
              .map((v) => "<td>" + v + "</td>")
              .join("") +
            "</tr>",
      )
      .join("") +
    (available ? "" : "</tbody>") +
    "</table>" +
    (rows.length ? "" : "<p>No matches. Try clearing filters.</p>");
}
// Costumes as cards: one per monster, with a tile per costume. A tile's island
// chips are the islands where you own the monster; ticking one collects it there.
function costumeTile({ m, name, how, options, done, eligible }, iid) {
  const shown = options.filter((a) => !iid || a.i === iid),
    owned = shown.filter((a) => a.enabled),
    other = shown.filter((a) => !a.enabled);
  const complete = eligible && done === eligible;
  const chips = owned
    .map(
      (a) =>
        `<label class="isle">${tick(a.key, true, name + " on " + island(a.i))}<img src="art/${a.i}.webp" alt="" loading="lazy"><span>${esc(island(a.i))}</span></label>`,
    )
    .join("");
  const where = other.map((a) => esc(island(a.i))).join(", ");
  return `<article class="costume${complete ? " done" : eligible ? "" : " locked"}">
 <div class="costume-head"><strong>${esc(name)}</strong><span class="costume-how">${esc(how)}</span>${
   eligible
     ? `<b class="costume-count">${complete ? "Collected" : done + " / " + eligible}</b>`
     : ""
 }</div>
 ${chips ? `<div class="isles">${chips}</div>` : ""}
 ${
   !other.length
     ? ""
     : other.length === 1 && !chips
       ? `<p class="costume-more">Own it on ${where} to collect this.</p>`
       : `<details class="costume-more"><summary>${chips ? "+" + other.length + " island" + (other.length === 1 ? "" : "s") + " you don't own it on" : "Own it on one of " + other.length + " islands to collect this"}</summary>${where}</details>`
 }
</article>`;
}
function costumeCards(rows) {
  const tiles = new Map(),
    sums = new Map();
  for (const fn of rows) {
    if (!tiles.has(fn.m)) tiles.set(fn.m, []);
    tiles.get(fn.m).push(fn());
  }
  for (const { m, done, eligible } of model.costumes) {
    const sum = sums.get(m) || [0, 0];
    sums.set(m, [sum[0] + done, sum[1] + eligible]);
  }
  // Monsters you own come first: those are the costumes you can collect.
  return [...tiles]
    .sort((a, b) => !sums.get(a[0])[1] - !sums.get(b[0])[1])
    .map(([m, list]) => {
      const [done, eligible] = sums.get(m),
        n = model.costumes.filter((c) => c.m === m).length;
      return `<section class="costume-card${eligible ? "" : " locked"}" style="--tone:${groupTones[rarity(m)]}">
 <header>${nameCell(m)}<span class="costume-sum">${
   eligible
     ? `<span><b>${done}</b> / ${eligible} collected</span>`
     : "<span>Not owned yet</span>"
 }<small>${n} costume${n === 1 ? "" : "s"}</small></span>${
   eligible
     ? `<progress value="${done}" max="${eligible}" aria-label="Costumes collected"></progress>`
     : ""
 }</header>
 <div class="costume-grid">${list.join("")}</div>
</section>`;
    })
    .join("");
}
initShell();
model = calculate(state.progress, events());
history.replaceState({ depth: 0, ...history.state }, "");
navigate(...readRoute(), "load");
cloudStart();
