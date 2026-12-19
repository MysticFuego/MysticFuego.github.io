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
  "Availability",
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
  page = 0,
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
    const { events, checked } = s.availability;
    if (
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
function nameCell(m) {
  const [, , , icon, name, , variant] = monsters[m];
  return `<span class="name">${image(icon)}<span>${esc(name)}<small class="${esc(variant)}">${esc(variant)}</small></span></span>`;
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
function navigate(name, i = "", m = "") {
  toggleMenu(false);
  // Islands are picked from the Overview's island cards: an island page
  // (Completionist) opens only for an island or a monster.
  const islands = name === "Completionist" && !i && !m;
  section = islands ? "Overview" : name;
  page = 0;
  islandGroup = "";
  $("search").value = m ? label(m) : "";
  for (const id of ["variant", "status", "method", "island"]) $(id).value = "";
  if (i)
    options(
      "island",
      "All islands",
      catalog.Islands.map((a) => a[2]),
    );
  $("island").value = i ? island(i) : "";
  $("table").scrollTop = 0;
  render();
  if (islands) document.querySelector(".island-tools").scrollIntoView();
  else window.scrollTo(0, 0);
}
// On an island's page, clearing filters keeps that island open.
$("clear").onclick = () =>
  navigate(section, section === "Completionist" ? (pageIsland() ?? "") : "");
$("filters").oninput = () => {
  // Choosing "All islands" with no search goes back to the island cards.
  if (section === "Completionist" && !pageIsland() && !$("search").value.trim())
    return navigate("Completionist");
  page = 0;
  $("table").scrollTop = 0;
  render();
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
  if (d.go) navigate(d.go, d.island, d.mid);
  if (d.group) {
    islandGroup = islandGroup === d.group ? "" : d.group;
    page = 0;
    render();
  }
  if (d.page) {
    page += Number(d.page);
    $("table").scrollTop = 0;
    render();
  }
  if (d.auto) {
    const progress = { ...state.progress };
    delete progress[d.auto];
    update({ ...state, progress });
  }
  if (b.id === "refresh" && !refreshing) {
    refreshing = true;
    b.disabled = true;
    notice("Checking the wiki…");
    try {
      const availability = await fetchAvailability();
      update({ ...state, availability }, "Availability refreshed.");
    } catch (error) {
      notice(
        "Refresh failed. Keeping the last successful offers. " + error.message,
      );
    } finally {
      refreshing = false;
      render();
    }
  }
});

function islandButton(i, m, title) {
  title = esc(title);
  return `<button class="availability-island" data-go="Completionist" data-island="${i}" data-mid="${m}" title="${title}" aria-label="${title}"><img src="art/${i}.webp" alt=""></button>`;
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
  // An island's page can list what is obtainable there now: the Available
  // monsters table for that one island.
  const obtainable =
    section === "Completionist" && iid && islandGroup === "Obtainable";
  const view = obtainable ? "Available monsters" : section;
  switch (view) {
    case "Available monsters": {
      headers = [
        "Monster",
        "Time",
        ...(obtainable ? [] : ["Missing island"]),
        "Market",
        "StarShop",
        "Breeding",
        "Transfer from",
      ];
      info = obtainable
        ? "What you can get on " +
          esc(island(iid)) +
          " now. Times include the boosts above. Transfer from lists the islands where you own the monster and can send it from."
        : "Times include the boosts set on each island's page. Select an island to open it. Transfer from lists the islands where you own the monster and can send it from.";
      methods.push("Market", "StarShop", "Breeding", "Transfer");
      byIsland = byVariant = true;
      for (const { m, missing } of x.now) {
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
          () => availableGroup(m, groups, !obtainable),
        );
      }
      break;
    }
    case "Completionist":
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
            "Monster",
            ...(iid ? [] : ["Island"]),
            "Owned",
            "Obtainable",
            "Time",
            "Max level",
            "Likes",
            "Boxed",
            "Costumes",
            "Progress",
          ];
      info = mapping
        ? "Base methods and current acquisition routes."
        : "Own a monster to track its level, likes and costumes.";
      for (const r of Object.values(x.slots)) {
        const { m, i, key, owned, way } = r;
        if (!mapping && iid && islandGroup && !inGroup(r, islandGroup))
          continue;
        add(
          m,
          [i],
          owned ? "Owned" : "Missing",
          mapping ? r.method : way,
          r.from + " " + r.time,
          () => [
            nameCell(m),
            ...(mapping || !iid ? [island(i)] : []),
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
                  way + (r.from ? " from " + r.from : ""),
                  r.time,
                  tick(r.level && "level." + key, owned),
                  tick(r.likes && "likes." + key, owned),
                  tick(r.box),
                  r.styles
                    ? go("Costumes", ratio(r.styled, r.styles), i, m)
                    : "—",
                  pct(r.progress),
                ]),
          ],
        );
      }
      break;
    case "Costumes":
      headers = [
        "Monster",
        "Costume",
        "Obtained by",
        "Owned islands",
        "Collected on",
      ];
      info =
        "Only owned islands count. Disabled boxes unlock when you own the monster.";
      for (const { m, name, how, options, done, eligible } of x.costumes) {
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
          () => [
            nameCell(m),
            esc(name),
            esc(how),
            status + " " + ratio(done, eligible),
            '<div class="choices">' +
              options
                .filter((a) => !iid || a.i === iid)
                .map(
                  (a) =>
                    "<label>" +
                    tick(a.key, a.enabled) +
                    island(a.i) +
                    "</label>",
                )
                .join("") +
              "</div>",
          ],
        );
      }
      break;
    case "Availability":
      headers = ["Monster", "Method", "Offer"];
      info =
        '<button id="refresh" ' +
        (refreshing ? "disabled" : "") +
        ">Refresh offers</button> Last checked " +
        new Date(state.availability?.checked || catalog.checked).toUTCString() +
        ' · <a href="https://mysingingmonsters.fandom.com/wiki/Availability">Wiki</a>';
      for (const [m, method, on] of events())
        add(m, null, on ? "Available" : "Not available", method, "", () => [
          nameCell(m),
          method,
          on ? "Available" : "Not available",
        ]);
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
            go("Completionist", "Collection", "", m),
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
  const size = 60,
    last = Math.max(0, Math.ceil(rows.length / size) - 1);
  page = Math.min(last, Math.max(0, page));
  const available = view === "Available monsters";
  $("table").classList.toggle("available", available);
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
      .slice(page * size, page * size + size)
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
  $("pages").innerHTML =
    '<button data-page="-1" ' +
    (!page ? "disabled" : "") +
    ">Previous</button> " +
    rows.length +
    (available
      ? rows.length === 1
        ? " monster · Page "
        : " monsters · Page "
      : " rows · Page ") +
    (page + 1) +
    " of " +
    (last + 1) +
    ' <button data-page="1" ' +
    (page === last ? "disabled" : "") +
    ">Next</button>";
}
initShell();
model = calculate(state.progress, events());
render();
cloudStart();
