const strokes = {
  Overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "Available monsters": "M13 2 4 14h7l-1 8 10-13h-8z",
  Costumes: "M8 3 2 6l2 6 3-1v10h10V11l3 1 2-6-6-3a4 4 0 0 1-8 0z",
  "Inventory planner": "M8 5H5v16h14V5h-3M9 3h6v4H9zM9 14l2 2 4-5",
  Wubbox: "M5 6h14l2 3v10l-3 2H6l-3-2V9zM12 6V2M8 11v2m8-2v2M9 17h6",
  "Wubbox sizes": "M3 15 15 3l6 6L9 21zM7 11l3 3m1-7 3 3",
  "Island grid": "M12 2 22 12 12 22 2 12zM7 7l10 10M17 7 7 17",
  bed: "M3 19V6m0 8h18v5m0-5v-2a3 3 0 0 0-3-3h-8v5M7 11h.01",
  pin: "M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11zM12 10h.01",
  Reference: "M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15",
  save: "M4 3h13l4 4v14H3V3zM8 3v6h8V3M8 21v-7h8v7",
  down: "m6 9 6 6 6-6",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7-7-7 7 7 7",
  plus: "M12 5v14M5 12h14",
  done: "M5 12.5l4.5 4.5L19 7.5",
  list: "M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
};
function glyph(key) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    (strokes[key] || strokes.Reference) +
    '"/></svg>'
  );
}
function toggleMenu(open) {
  document.body.classList.toggle("menu-open", open);
  $("shade").hidden = !open;
  $("menu").setAttribute("aria-expanded", String(open));
  if (open) document.querySelector("nav [aria-pressed=true]")?.focus();
}
function initShell() {
  const nav = document.querySelector("nav");
  matchMedia("(min-width:1051px)").addEventListener("change", () =>
    toggleMenu(false),
  );
  const links = (names) =>
    names
      .map((n) => `<button data-go="${n}">${glyph(n)}${esc(n)}</button>`)
      .join("");
  nav.innerHTML = `<h3>Collection</h3>${links(sections.slice(0, 3))}
 <h3>Zapping</h3>${links(sections.slice(3, 4))}
 <h3>Wubbox</h3>${links(sections.slice(4, 6))}
 <h3>Layout</h3>${links(sections.slice(6, 7))}
 <details><summary>${glyph("Reference")}Reference ${glyph("down")}</summary>${links(sections.slice(7))}</details>`;
  $("menu").onclick = () => toggleMenu(true);
  $("shade").onclick = () => toggleMenu(false);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (document.body.classList.contains("menu-open")) {
        toggleMenu(false);
        $("menu").focus();
      }
      $("saves").open = false;
    }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#saves summary")) $("saves").open = false;
  });
  $("saves").querySelector("summary").innerHTML =
    glyph("save") + "Manage save" + glyph("down");
  document
    .querySelector(".finder")
    .insertAdjacentHTML("afterbegin", glyph("search"));
  $("findIsland").oninput = $("sort").onchange = renderIslands;
  for (const b of $("layouts").children) {
    b.innerHTML = glyph(b.dataset.layout === "cards" ? "Overview" : "list");
    b.onclick = () => {
      islandLayout = b.dataset.layout;
      renderIslands();
    };
  }
}
let islandLayout = "cards";
const islandColors = [
  "#74da85",
  "#76d7ff",
  "#f5b0e3",
  "#4eacff",
  "#ff8b62",
  "#caa468",
  "#62d8db",
  "#e3aa80",
  "#f9d369",
  "#ad8afa",
];
function renderIslands() {
  const query = $("findIsland").value.toLowerCase().trim();
  const by = $("sort").value;
  const items = catalog.Islands.map(([i, order, name], j) => ({
    i,
    order,
    name,
    color: islandColors[j % 10],
    ...model.stats[i],
  })).filter((s) => s.name.toLowerCase().includes(query));
  items.sort(
    (a, b) =>
      ({
        progress: b.progress - a.progress,
        remaining: a.progress - b.progress,
        now: b.now - a.now,
        name: a.name.localeCompare(b.name),
      })[by] || a.order - b.order,
  );
  $("islandCount").textContent = items.length;
  for (const b of $("layouts").children)
    b.setAttribute("aria-pressed", b.dataset.layout === islandLayout);
  const view = $("islandsView");
  view.className = islandLayout;
  view.innerHTML =
    items
      .map(
        ({
          i,
          name,
          color,
          progress,
          owned,
          count,
          now,
          checked,
          checks,
          styled,
          styles,
        }) => `
 <article style="--tone:${color}">
 <button class="island-main" data-go="Completionist" data-island="${i}" aria-label="Open ${esc(name)} collection">
  <span class="scenery"><img src="art/${i}.webp" loading="lazy" alt=""></span>
  <span class="island-data">
   <strong>${esc(name)}</strong>
   <span class="percent">${pct(progress)}</span>
   <progress value="${progress}" max="1" aria-label="Island progress"></progress>
   <span class="count">${owned} / ${count} owned</span>
  </span>
 </button>
 ${islandLayout === "list" ? `<span>Level & likes <b>${ratio(checked, checks)}</b></span><span>Costumes <b>${ratio(styled, styles)}</b></span>` : ""}
 <button class="island-now" data-go="Completionist" data-island="${i}" data-group="Obtainable" aria-label="${now} obtainable on ${esc(name)}">${glyph("Available monsters")}${now} now</button>
 </article>`,
      )
      .join("") || "<p>No matching islands.</p>";
}
// The island whose page is open. Completionist is an island's page, opened
// from the Overview; with only a monster it lists that monster on every island.
function pageIsland() {
  if (section !== "Completionist") return undefined;
  return catalog.Islands.find((a) => a[2] === $("island").value)?.[0];
}
// Every monster counts as Common, Rare or Epic. Seasonal monsters keep their own
// rarity; Elemental Dipsters and Adult Celestials count as Rare, Royal Dipsters as
// Epic, and Tonal and Astral Dipsters and Young Celestials as Common.
const rarities = {
  Rare: "Rare",
  Epic: "Epic",
  Elemental: "Rare",
  Adult: "Rare",
  Royal: "Epic",
};
const rarity = (m) => rarities[monsters[m][6]] || "Common";
const slotGroup = (r) => rarity(r.m);
const inGroup = (r, g) =>
  g === "Likes" ? r.likes : g === "Max level" ? r.level : slotGroup(r) === g;
// The stat picked on an island's or monster's page: its rows are the only ones
// listed. "Obtainable" lists what can be got there now instead.
let islandGroup = "";
// The monster whose page is open, or whose costumes alone are listed.
let pageMonster = 0;
const groupTones = {
  Common: "#d4d3e8",
  Rare: "#77dafe",
  Epic: "#e7a3ff",
  Costumes: "#6bd6f7",
  Likes: "#ff88ae",
  "Max level": "#caf584",
  Zapping: "#ffa77d",
  Wubbox: "#9fb2ff",
};
// Stats for one island, or summed over every island when i is left out.
function islandStats(i) {
  const p = state.progress;
  // Groups keep the game's order; ones an island lacks are dropped below.
  const groups = new Map(
    statGroups.map((name) => [name, { name, done: 0, total: 0 }]),
  );
  const tally = (name, done) => {
    if (!groups.has(name)) groups.set(name, { name, done: 0, total: 0 });
    groups.get(name).total++;
    groups.get(name).done += +!!done;
  };
  // Likes and Max level come last, in that order, after Costumes.
  const likes = [],
    levels = [];
  for (const r of Object.values(model.slots))
    if (i == null || r.i === i) {
      tally(slotGroup(r), r.owned);
      if (r.likes) likes.push(p["likes." + r.key]);
      if (r.level) levels.push(p["level." + r.key]);
    }
  for (const [m, name, , ids] of catalog.CostumeGrid)
    for (const j of ids)
      if (i == null || j === i)
        tally("Costumes", p["CostumeGrid." + m + "." + name + "." + j]);
  for (const done of likes) tally("Likes", done);
  for (const done of levels) tally("Max level", done);
  return [...groups.values()]
    .filter((g) => g.total)
    .map((g) => ({ ...g, tone: groupTones[g.name] || "#b59afa" }));
}
// One stat as a labelled bar: a button when it does something, a plain row otherwise.
function statRow({ name, done, total, tone }, action = "") {
  const tag = action ? "button" : "div",
    n = (v) => v.toLocaleString("en-US");
  return `<${tag} class="stat" style="--tone:${tone}" ${action}><span>${esc(name)}</span>
 <progress value="${done}" max="${total || 1}" aria-label="${esc(name)}"></progress>
 <strong>${n(done)} <small>/ ${n(total)}</small></strong><b>${pct(done / total || 0)}</b></${tag}>`;
}
// Completion over island stats or slots: monsters owned, levels and likes
// ticked, and costumes collected, out of everything there is to do.
function completion(list) {
  let done = 0,
    total = 0;
  for (const s of list) {
    done += s.owned + s.checked + s.styled;
    total += (s.count ?? 1) + s.checks + s.styles;
  }
  return done / total || 0;
}
// The overall bar on top, then every stat's bar one below the other: owned
// monsters first, then the rest.
const statGroups = ["Common", "Rare", "Epic"];
function statPanel(share, stats, row = statRow) {
  return (
    `<div class="overall"><span>Overall completion</span><b>${pct(share)}</b><progress value="${share}" max="1" aria-label="Overall completion"></progress></div>` +
    [true, false]
      .map(
        (first) =>
          `<div class="stat-group">${stats
            .filter(
              (g) => [...statGroups, "Islands"].includes(g.name) === first,
            )
            .map((g) => row(g))
            .join("")}</div>`,
      )
      .join("")
  );
}
// One monster on every island it lives on.
function monsterStats(m) {
  const p = state.progress,
    rows = model.groups[m] || [];
  const stat = (name, list, tone = groupTones[name]) => ({
    name,
    done: list.filter(Boolean).length,
    total: list.length,
    tone,
  });
  return [
    stat(
      "Islands",
      rows.map((r) => r.owned),
      groupTones[rarity(m)],
    ),
    stat(
      "Costumes",
      catalog.CostumeGrid.filter((c) => c[0] === m).flatMap(([, name, , ids]) =>
        ids.map((i) => p["CostumeGrid." + m + "." + name + "." + i]),
      ),
    ),
    stat(
      "Likes",
      rows.filter((r) => r.likes).map((r) => p["likes." + r.key]),
    ),
    stat(
      "Max level",
      rows.filter((r) => r.level).map((r) => p["level." + r.key]),
    ),
  ].filter((g) => g.total);
}
const boostNames = ["Enhanced structure", "Island skin", "Titansoul boost"];
function renderIslandPage(i) {
  const j = catalog.Islands.findIndex((a) => a[0] === i);
  const s = model.stats[i],
    name = island(i);
  const boosts = (catalog.boosts.find((b) => b[0] === i) || []).slice(1),
    breeds = structureIslands.includes(i),
    structures = planOptions(state, model).lanes[i] || 0;
  // Each stat filters the list below; Costumes opens this island's costumes.
  const stat = (g) =>
    statRow(
      g,
      g.name === "Costumes"
        ? `data-go="Costumes" data-island="${i}" title="Open ${esc(name)} costumes"`
        : `data-group="${esc(g.name)}" aria-pressed="${islandGroup === g.name}" title="List only ${esc(g.name)}"`,
    );
  $("islandPage").innerHTML = `
 <div class="island-hero" style="--tone:${islandColors[j % 10]}">
  <span class="scenery"><img src="art/${i}.webp" alt=""></span>
  <div class="island-summary">
   <button class="back" data-go="Completionist">${glyph("back")}All islands</button>
   <h2>${esc(name)}</h2>
   <p>${s.owned} of ${s.count} monsters owned</p>
   <button class="island-go" data-group="Obtainable" aria-pressed="${islandGroup === "Obtainable"}" title="List what you can get here now" ${s.now ? "" : "disabled"}>${glyph("Available monsters")}${s.now} obtainable now</button>
  </div>
 </div>
 <div class="stats" style="--tone:${islandColors[j % 10]}">${statPanel(s.progress, islandStats(i), stat)}</div>
 ${
   breeds || boosts.some(Boolean)
     ? `<div class="island-boosts"><strong>Breeding</strong>${
         breeds
           ? `<label>Structures <select data-structures="${i}" aria-label="Breeding structures on ${esc(name)}">${[
               0, 1, 2,
             ]
               .slice(0, maxStructures(i) + 1)
               .map(
                 (n) =>
                   `<option ${structures === n ? "selected" : ""}>${n}</option>`,
               )
               .join("")}</select></label>`
           : ""
       }${boosts
         .map((ok, b) =>
           ok
             ? `<label>${tick("boost." + i + "." + b, true, boostNames[b])}${boostNames[b]}</label>`
             : "",
         )
         .join("")}<small>${
         !breeds
           ? ""
           : noZap(i)
             ? `Eggs can't be zapped from ${esc(name)}, so the inventory planner doesn't use these structures. `
             : "The inventory planner breeds on these structures. "
       }Obtainable times include the boosts you turn on.</small></div>`
     : ""
 }`;
}
// A monster's page: its stats summed over every island it lives on, above a
// list of those islands.
function renderMonsterPage(m) {
  const [, , , icon, name, cls, variant] = monsters[m];
  const rows = model.groups[m] || [],
    owned = rows.filter((r) => r.owned).length,
    now = rows.filter((r) => r.now).length,
    tone = groupTones[rarity(m)];
  const stat = (g) =>
    g.name === "Islands"
      ? statRow(g)
      : statRow(
          g,
          g.name === "Costumes"
            ? `data-go="Costumes" data-mid="${m}" title="Open ${esc(name)} costumes"`
            : `data-group="${esc(g.name)}" aria-pressed="${islandGroup === g.name}" title="List only islands with ${esc(g.name.toLowerCase())}"`,
        );
  $("islandPage").innerHTML = `
 <div class="island-hero monster-hero" style="--tone:${tone}">
  <span class="scenery">${image(icon)}</span>
  <div class="island-summary">
   <button class="back" data-back>${glyph("back")}Back</button>
   <h2>${esc(name)}</h2>
   <p><span class="variant ${esc(variant)}">${esc(variant)}</span>${cls === "None" ? "" : " · " + esc(cls)} · owned on ${owned} of ${rows.length} island${rows.length === 1 ? "" : "s"}</p>
   <button class="island-go" data-group="Obtainable" aria-pressed="${islandGroup === "Obtainable"}" title="List the islands where you can get it now" ${now ? "" : "disabled"}>${glyph("Available monsters")}${now ? `Get it now on ${now} island${now === 1 ? "" : "s"}` : "Not obtainable now"}</button>
  </div>
 </div>
 <div class="stats" style="--tone:${tone}">${statPanel(completion(rows), monsterStats(m), stat)}</div>`;
}
function renderShell() {
  const overview = section === "Overview",
    planning = section === "Inventory planner",
    gridding = section === "Island grid",
    onIsland = pageIsland(),
    // Island pages belong to the Overview, where their cards are.
    islandPages = section === "Completionist",
    monsterPage = section === "Monster" && pageMonster,
    title = islandPages
      ? "My islands"
      : section === "Monster"
        ? "My monsters"
        : section;
  $("title").textContent = title;
  document.title =
    (onIsland
      ? island(onIsland) + " · "
      : monsterPage
        ? monsters[pageMonster][4] + " · "
        : "") +
    title +
    " · MSM Tracker";
  for (const b of document.querySelectorAll("nav button"))
    b.setAttribute(
      "aria-pressed",
      b.dataset.go === (islandPages ? "Overview" : section),
    );
  if (sections.indexOf(section) >= 7)
    document.querySelector("nav details").open = true;
  for (const id of ["filters", "info", "table", "pages"])
    $(id).hidden = overview || planning || gridding;
  $("dashboard").hidden = !overview;
  $("islandPage").hidden = !onIsland && !monsterPage;
  $("planner").hidden = !planning;
  $("grid").hidden = !gridding;
  if (onIsland) renderIslandPage(onIsland);
  if (monsterPage) renderMonsterPage(pageMonster);
  if (planning) renderPlanner();
  if (gridding) renderGrid();
  if (!overview) return planning || gridding;
  const [n, total] = model.totals.Owned;
  $("owned").textContent =
    n.toLocaleString("en-US") +
    " of " +
    total.toLocaleString("en-US") +
    " monster slots filled across " +
    catalog.Islands.length +
    " islands";
  $("obtain").innerHTML =
    glyph("Available monsters") +
    "Available monsters <b>" +
    model.now.length +
    "</b>" +
    glyph("arrow");
  // Every island's stats added up, plus zapping and Wubbox progress.
  $("totals").innerHTML = statPanel(completion(Object.values(model.stats)), [
    ...islandStats(),
    ...["Zapping", "Wubbox"].map((name) => ({
      name,
      done: model.totals[name][0],
      total: model.totals[name][1],
      tone: groupTones[name],
    })),
  ]);
  renderIslands();
  return true;
}
