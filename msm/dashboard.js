const strokes = {
  Overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "Available monsters": "M13 2 4 14h7l-1 8 10-13h-8z",
  Costumes: "M8 3 2 6l2 6 3-1v10h10V11l3 1 2-6-6-3a4 4 0 0 1-8 0z",
  Availability: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 15h3",
  "Inventory planner": "M8 5H5v16h14V5h-3M9 3h6v4H9zM9 14l2 2 4-5",
  "Zap targets":
    "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 12l9-9",
  "Zap eggs": "M20 14a8 8 0 0 1-16 0C4 9 9 2 12 2s8 7 8 12zM8 14l2-2 3 3 3-3",
  "Zap requirements": "M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11",
  Wubbox: "M5 6h14l2 3v10l-3 2H6l-3-2V9zM12 6V2M8 11v2m8-2v2M9 17h6",
  "Wubbox sizes": "M3 15 15 3l6 6L9 21zM7 11l3 3m1-7 3 3",
  "Island grid": "M12 2 22 12 12 22 2 12zM7 7l10 10M17 7 7 17",
  bed: "M3 19V6m0 8h18v5m0-5v-2a3 3 0 0 0-3-3h-8v5M7 11h.01",
  pin: "M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11zM12 10h.01",
  Reference: "M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15",
  save: "M4 3h13l4 4v14H3V3zM8 3v6h8V3M8 21v-7h8v7",
  down: "m6 9 6 6 6-6",
  arrow: "M4 12h16m-7-7 7 7-7 7",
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
  nav.innerHTML = `<h3>Collection</h3>${links(sections.slice(0, 4))}
 <h3>Zapping</h3>${links(sections.slice(4, 8))}
 <h3>Wubbox</h3>${links(sections.slice(8, 10))}
 <h3>Layout</h3>${links(sections.slice(10, 11))}
 <details><summary>${glyph("Reference")}Reference ${glyph("down")}</summary>${links(sections.slice(11))}</details>`;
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
    b.innerHTML = glyph(
      b.dataset.layout === "cards" ? "Overview" : "Zap requirements",
    );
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
// Collection stats as the game counts them: Seasonal, Dipster and Celestial
// monsters have their own groups, everything else counts by rarity.
const slotGroup = (r) =>
  ({ Seasonal: "Seasonal", Dipster: "Dipsters", Celestial: "Celestials" })[
    monsters[r.m][5]
  ] || monsters[r.m][6];
const inGroup = (r, g) =>
  g === "Likes" ? r.likes : g === "Max level" ? r.level : slotGroup(r) === g;
// The stat card picked on an island's page: its rows are the only ones listed.
let islandGroup = "";
const groupTones = {
  Common: "#d4d3e8",
  Rare: "#77dafe",
  Epic: "#e7a3ff",
  Seasonal: "#ffca67",
  Dipsters: "#87e3ad",
  Celestials: "#ffd682",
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
// Completion for one island or, with no island, all of them together.
function overallRow(i) {
  let done = 0,
    total = 0;
  for (const s of i == null ? Object.values(model.stats) : [model.stats[i]]) {
    done += s.owned + s.checked + s.styled;
    total += s.count + s.checks + s.styles;
  }
  const share = done / total || 0;
  return `<div class="overall"><span>Overall completion</span><b>${pct(share)}</b><progress value="${share}" max="1" aria-label="Overall completion"></progress></div>`;
}
// The overall bar on top, then every stat's bar one below the other: monster
// groups first, then the rest.
const statGroups = [
  "Common",
  "Rare",
  "Epic",
  "Seasonal",
  "Dipsters",
  "Celestials",
];
function statPanel(i, stats, row = statRow) {
  return (
    overallRow(i) +
    [true, false]
      .map(
        (first) =>
          `<div class="stat-group">${stats
            .filter((g) => statGroups.includes(g.name) === first)
            .map((g) => row(g))
            .join("")}</div>`,
      )
      .join("")
  );
}
const boostNames = ["Enhanced structure", "Island skin", "Titansoul boost"];
function renderIslandPage(i) {
  const j = catalog.Islands.findIndex((a) => a[0] === i);
  const s = model.stats[i],
    name = island(i);
  const boosts = (catalog.boosts.find((b) => b[0] === i) || []).slice(1);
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
   <button class="back" data-go="Completionist">← All islands</button>
   <h2>${esc(name)}</h2>
   <p>${s.owned} of ${s.count} monsters owned</p>
   <button class="island-go" data-group="Obtainable" aria-pressed="${islandGroup === "Obtainable"}" title="List what you can get here now" ${s.now ? "" : "disabled"}>${glyph("Available monsters")}${s.now} obtainable now</button>
  </div>
 </div>
 <div class="stats" style="--tone:${islandColors[j % 10]}">${statPanel(i, islandStats(i), stat)}</div>
 ${
   boosts.some(Boolean)
     ? `<div class="island-boosts"><strong>Boosts</strong>${boosts
         .map((ok, b) =>
           ok
             ? `<label>${tick("boost." + i + "." + b, true, boostNames[b])}${boostNames[b]}</label>`
             : "",
         )
         .join(
           "",
         )}<small>Obtainable times include the boosts you turn on.</small></div>`
     : ""
 }`;
}
function renderShell() {
  const overview = section === "Overview",
    planning = section === "Inventory planner",
    gridding = section === "Island grid",
    onIsland = pageIsland(),
    // Island pages belong to the Overview, where their cards are.
    islandPages = section === "Completionist",
    title = islandPages ? "My islands" : section;
  $("title").textContent = title;
  document.title =
    (onIsland ? island(onIsland) + " · " : "") + title + " · MSM Tracker";
  for (const b of document.querySelectorAll("nav button"))
    b.setAttribute(
      "aria-pressed",
      b.dataset.go === (islandPages ? "Overview" : section),
    );
  if (sections.indexOf(section) >= 11)
    document.querySelector("nav details").open = true;
  for (const id of ["filters", "info", "table", "pages"])
    $(id).hidden = overview || planning || gridding;
  $("dashboard").hidden = !overview;
  $("islandPage").hidden = !onIsland;
  $("planner").hidden = !planning;
  $("grid").hidden = !gridding;
  if (onIsland) renderIslandPage(onIsland);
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
  $("totals").innerHTML = statPanel(undefined, [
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
