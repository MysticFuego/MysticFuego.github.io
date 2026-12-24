function timerLabel(t) {
  return {
    first: zapDays[t.m] + " days from first zap",
    month: "Ascension month",
    wave: "Amber wave ends",
    open: "No time limit",
    unknown: "Unverified",
  }[rule(t)];
}
const when = (n) =>
  new Date(n).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
function localInput(n) {
  if (!n) return "";
  return new Date(n - new Date(n).getTimezoneOffset() * MIN)
    .toISOString()
    .slice(0, 19);
}
function eventFields(title, deadline) {
  const local = localInput(deadline);
  return `<div data-event-fields>
    <label>${title} <input type="date" data-event-date value="${local.slice(0, 10)}"></label>
    <label>Local time <input type="time" step="1" required data-event-time value="${local.slice(11) || "11:00"}"></label>
  </div>`;
}
function left(ms) {
  if (ms <= 0) return "Expired";
  return (
    Math.floor(ms / DAY) +
    "d " +
    Math.floor((ms / 3600000) % 24) +
    "h " +
    Math.floor((ms / MIN) % 60) +
    "m " +
    Math.floor((ms / 1000) % 60) +
    "s"
  );
}
const plural = (n, word, many = word + "s") =>
  n + " " + (n === 1 ? word : many);
// "Brump" for a Common, "Rare Brump" otherwise.
const shortName = (m) =>
  monsters[m][6] === "Common" ? monsters[m][4] : label(m);
// Inventories are added from tiles that show by themselves while the plan is empty.
let pickerOpen = null,
  pickerQuery = "",
  pickerPlace = 0,
  lastRuns = [];
const places = catalog.Islands.filter(([i]) => [26, 10, 16].includes(i))
  .map(([i, , name]) => [i, name]);
const inventoryOrder = new Map(catalog.targets.map(([m], index) => [m, index]));
function renderPlanner() {
  const o = planOptions(state, model),
    now = Date.now();
  // Keep automatic dates out of manual overrides so later waves can refresh.
  o.clocks = { ...state.availability?.vesselEnds, ...o.clocks };
  const start = o.start && o.start < now ? o.start : now;
  const { results, runs } = makeSchedule(
    model,
    o,
    start,
    state.availability?.ends,
  );
  const box = $("planner");
  const settingsOpen = box.querySelector("#planSettings")?.open;
  const stale = results.some(
    (r) => !r.complete && r.end && r.end <= now && r.runs.length,
  );
  lastRuns = stale ? [] : runs;
  if (pickerOpen === null) pickerOpen = !o.ids.length;
  const waiting = waitingEggs(results),
    waitN = waiting.reduce((n, w) => n + w.n, 0),
    togo = results.reduce((n, r) => n + r.togo, 0),
    on = events().filter((e) => e[2]).length;
  box.innerHTML = `
 <div class="plan-summary">
  ${
    o.ids.length
      ? `<div class="plan-stats">
   ${planStat(
     "Inventories",
     results.length,
     results.filter((r) => r.complete).length + " complete",
   )}
   ${planStat("Eggs to go", togo, "across the plan")}
   ${planStat("Breed now", lastRuns.length, lastRuns.length === 1 ? "run planned" : "runs planned", "#caf584")}
   ${planStat("Waiting for offers", waitN, waitN === 1 ? "egg" : "eggs", "#ffc78f")}
  </div>`
      : `<p class="plan-intro">Pick the Wublins, Celestials and Amber vessels you're filling. The planner schedules their eggs on your breeding structures, and lists the ones that aren't on offer yet.</p>`
  }
  <div class="plan-actions">
   ${o.ids.length ? `<button class="plan-add" data-action="adding">${glyph("plus")}Add inventories</button>` : ""}
   <span class="plan-offers">${plural(on, "offer")} on · checked ${when(offersChecked())}</span>
   ${refreshButton(false)}
  </div>
 </div>
 ${o.ids.length ? breedNow(lastRuns, stale, start, waitN) : ""}
 ${inventories(o, results, now)}
 ${o.ids.length && waiting.length ? waitingBlock(waiting) : ""}
 ${planSettings(o, settingsOpen)}
 <p class="plan-links"><a href="https://mysingingmonsters.fandom.com/wiki/Zapping">Wiki timer rules</a> · <a href="https://www.msmpokegamer.com/inventory-planner">Planner inspiration</a></p>`;
  filterPicker();
  refreshStaleOffers();
}
function planStat(name, n, note, tone = "#b59afa") {
  return `<div class="plan-stat" style="--tone:${tone}"><span>${name}</span><b>${n.toLocaleString("en-US")}</b><small>${esc(note)}</small></div>`;
}
// Every inventory in one list, by place: the planned ones as cards, and while
// adding, the rest as tiles above them. Search and the place buttons filter both.
function inventories(o, results, now) {
  const active = Object.values(model.targets).filter(
    (t) => t.active && !o.ids.includes(t.m),
  ).length;
  const groups = places.map(([place, name]) => {
    const cards = results
      .filter((r) => r.t.i === place)
      .sort((a, b) => inventoryOrder.get(a.t.m) - inventoryOrder.get(b.t.m) || a.t.copy - b.t.copy)
      .map((r) => inventoryCard(r, o, now))
      .join("");
    const tiles = pickerOpen
      ? catalog.targets
          .filter((a) => a[1] === place && !o.ids.includes(a[0]))
          .map(([m]) => {
            const t = model.targets[m],
              [, , , icon, title, , variant] = monsters[m];
            return `<button class="pick" data-action="toggle" data-m="${m}" data-find="${esc(label(m).toLowerCase())}" title="Add to the plan">${image(icon)}<span><b>${esc(title)}</b><small class="${esc(variant)}">${esc(variant)}${t.active ? " · active" : ""}</small></span><span class="pick-count${t.done === t.total ? " done" : ""}">${t.done}/${t.total}</span></button>`;
          })
          .join("")
      : "";
    if (!cards && !tiles) return "";
    const both = cards && tiles;
    return `<div class="pick-group" data-place="${place}"><h3><img src="art/${place}.webp" alt="">${name}</h3>
 ${tiles ? `${both ? '<h4 class="pick-sub">Add to the plan</h4>' : ""}<div class="pick-grid">${tiles}</div>` : ""}
 ${cards ? `${both ? '<h4 class="pick-sub">In the plan</h4>' : ""}<div class="plan-cards">${cards}</div>` : ""}</div>`;
  });
  const planned = results.length;
  return `<section class="plan-block plan-inventories">
 <header><h2>Inventories${planned ? ` <small>${planned}</small>` : ""}</h2>
  <button class="plan-add" data-action="picker" aria-expanded="${pickerOpen}">${glyph(pickerOpen ? "done" : "plus")}${pickerOpen ? "Done adding" : "Add inventories"}</button>
  ${o.ids.length ? '<button data-action="clear">Clear plan</button>' : ""}
 </header>
 <div class="picker-bar">
  <input id="pickerSearch" type="search" placeholder="Search inventories" aria-label="Search inventories" value="${esc(pickerQuery)}">
  <div class="picker-places">${places.map(([place, name]) => `<button data-action="place" data-place="${place}" aria-pressed="false">${name}</button>`).join("")}</div>
  ${pickerOpen && active ? `<button data-action="active">Add active inventories (${active})</button>` : ""}
 </div>
 ${groups.join("")}
 <p class="picker-none" hidden>No inventories match.</p>
</section>`;
}
// Search and the island buttons hide tiles in place, so typing keeps focus.
function filterPicker() {
  const q = pickerQuery.trim().toLowerCase();
  let shown = 0;
  for (const g of document.querySelectorAll(".pick-group")) {
    let any = 0;
    for (const b of g.querySelectorAll(".pick, .plan-card")) {
      b.hidden = !b.dataset.find.includes(q);
      any += !b.hidden;
    }
    g.hidden = !any || (pickerPlace && +g.dataset.place !== pickerPlace);
    shown += !g.hidden;
  }
  for (const b of document.querySelectorAll(
    '.picker-places [data-action="place"]',
  ))
    b.setAttribute("aria-pressed", +b.dataset.place === pickerPlace);
  const none = document.querySelector(".picker-none");
  if (none) none.hidden = !!shown;
}
function eggCell(egg) {
  return egg.m
    ? nameCell(egg.m)
    : `<span class="name"><span>${esc(egg.name)}<small>Any match</small></span></span>`;
}
// The runs on each structure, in order: start the first one now.
function breedNow(runs, stale, start, waitN) {
  const lanes = new Map();
  for (const [index, r] of runs.entries()) {
    if (!lanes.has(r.lane)) lanes.set(r.lane, []);
    lanes.get(r.lane).push({ ...r, index });
  }
  return `<section class="plan-block">
 <header><h2>Breed now <small>${runs.length}</small></h2><span class="plan-from">Planned from ${when(start)}</span>
 <button data-action="replan">Replan from now</button>
 <button data-action="csv" ${runs.length ? "" : "disabled"}>Export runs</button></header>
 ${stale ? '<p class="plan-warning">A deadline passed. Replan before starting another run.</p>' : ""}
 ${
   runs.length
     ? `<p class="plan-note">Compare the breed time with the starting timer in-game. It includes your island boosts. Different monsters can share a time. Zap when ready unless a later time is shown.</p>
 <div class="plan-lanes">${[...lanes]
   .sort(([a, left], [b, right]) =>
     islands[left[0].i][1] - islands[right[0].i][1] || +a.split(".")[1] - +b.split(".")[1])
   .map(([lane, list]) => {
     const [i, n] = lane.split(".");
     return `<article class="plan-lane"><h3><img src="art/${i}.webp" alt="">${esc(island(+i))}<small>Structure ${n} · ${plural(list.length, "run")}</small></h3>
 <ol>${list
   .map(
     (r, j) => `<li${j ? "" : ' class="next"'}>
  ${nameCell(r.m)}
  <span class="run-duration">Breed time<strong>${esc(r.breedTime)}</strong></span>
  <time><b>${j ? "Start" : "Next start"}</b> ${when(r.start)}</time>
  <span class="run-when">Ready ${when(r.ready)}${r.zap > r.ready ? " · zap " + when(r.zap) : ""}${r.limited ? " · on offer" : ""}</span>
  <span class="run-for">For ${esc(shortName(r.target))}${r.copies > 1 ? " #" + r.copy : ""}${typeof r.key === "string" ? " · " + esc(r.key) : ""}</span>
  ${runDeliveryButton(r)}
 </li>`,
   )
   .join("")}</ol></article>`;
   })
   .join("")}</div>`
     : `<p class="plan-empty">${
         waitN
           ? "Nothing to breed right now: the eggs left are waiting for offers. Offers refresh by themselves, so check back when a promotion starts."
           : "Nothing to breed right now."
       }</p>`
 }
</section>`;
}
function runDeliveryButton(r) {
  const name = esc(label(r.m) + " for " + label(r.target) + (r.copies > 1 ? " #" + r.copy : ""));
  return `<button type="button" class="run-add" data-action="deliver" data-run="${r.index}" aria-label="Add one ${name} to inventory">+ Add to inventory</button>`;
}
function waitingEggs(results) {
  const eggs = new Map();
  for (const r of results)
    for (const w of r.waiting) {
      if (!eggs.has(w.egg.key)) eggs.set(w.egg.key, { ...w, n: 0, for: [] });
      const e = eggs.get(w.egg.key);
      e.n += w.n;
      e.for.push(r.t.m);
    }
  return [...eggs.values()].sort(
    (a, b) => b.n - a.n || a.egg.name.localeCompare(b.egg.name),
  );
}
const waitReasons = {
  offer: [
    "Not on offer now",
    "These breed again when a promotion offers them.",
  ],
  islands: [
    "No structure where they breed",
    "Give one of their islands a breeding structure on its island page.",
  ],
  end: [
    "On offer, but the end isn't known",
    "Set when offers end in the settings below.",
  ],
  none: ["Can't be bred", "Get these another way."],
};
function waitingBlock(list) {
  const total = list.reduce((n, w) => n + w.n, 0);
  return `<section class="plan-block">
 <header><h2>Waiting <small>${total}</small></h2></header>
 ${Object.entries(waitReasons)
   .map(([reason, [title, note]]) => {
     const eggs = list.filter((w) => w.reason === reason);
     if (!eggs.length) return "";
     return `<h3 class="wait-title">${title} <small>${note}</small></h3><div class="wait-grid">${eggs
       .map((w) => {
         const names = w.for.map(shortName);
         return `<div class="wait-egg">${eggCell(w.egg)}<b class="wait-n">×${w.n}</b>
 <small>For ${esc(names.slice(0, 3).join(", "))}${names.length > 3 ? " +" + (names.length - 3) : ""}${
   w.islands.length && reason !== "offer"
     ? "<br>Breeds on " + esc(w.islands.map(island).join(", "))
     : ""
 }</small></div>`;
       })
       .join("")}</div>`;
   })
   .join("")}
</section>`;
}
function inventoryCard(r, o, now) {
  const { t, kind, end, issues, waiting, complete, filled, copies, runs } = r,
    m = t.m,
    clock = o.clocks[t.clockKey];
  const fresh = kind === "first" && !clock;
  const expired = !fresh && !filled && end && end <= now;
  const clockValue = kind === "month" ? clock || ascensionEnd(m, now) : clock;
  const waitN = waiting.reduce((n, w) => n + w.n, 0);
  const [tone, status] = complete
    ? ["done", "Complete"]
    : expired
      ? ["warn", "Timer expired"]
      : issues.length
        ? ["warn", issues[0]]
        : runs.length
          ? [
              "ok",
              (fresh && !filled ? "First zap " + when(r.first) + " · " : "") +
                (waitN
                  ? "Planned eggs done "
                  : "Done ") +
                when(r.last),
            ]
          : waitN
            ? ["wait", "Waiting for " + plural(waitN, "egg")]
            : ["warn", "Nothing to plan"];
  return `<article class="plan-card ${tone}" data-target="${m}" data-copy="${t.copy}" data-find="${esc(label(m).toLowerCase())}">
 <header>${nameCell(m)}${copies > 1 ? `<b>#${t.copy}</b>` : ""}${t.copy === 1 ? `<button class="plan-remove" data-action="remove" title="Remove all copies from the plan" aria-label="Remove ${esc(label(m))} from the plan">×</button>` : ""}</header>
 <div class="plan-line"><p class="plan-meta">${esc(island(t.i))} · ${timerLabel(t)}</p>
 ${t.copy === 1 ? `<span class="plan-copies" role="group" aria-label="How many ${esc(label(m))} to fill"><button title="Remove last copy" data-action="fewer" aria-label="One fewer" ${copies < 2 ? "disabled" : ""}>−</button><b>×${copies}</b><button data-action="more" aria-label="One more" ${copies >= maxCopies ? "disabled" : ""}>+</button></span>` : ""}</div>
 <div class="plan-progress"><progress value="${t.done}" max="${t.total}" aria-label="Eggs delivered"></progress><span><b>${t.done}</b> / ${t.total}</span></div>
 <p class="plan-status">${esc(status)}</p>
 ${
   issues.length > 1
     ? `<ul class="plan-issues">${issues
         .slice(1)
         .map((a) => `<li>${esc(a)}</li>`)
         .join("")}</ul>`
     : ""
 }
 ${
   waiting.length && !complete
     ? `<p class="plan-waits">${waiting.map((w) => `<span>${esc(w.egg.name)} ×${w.n}</span>`).join("")}</p>`
     : ""
 }
 ${t.ready && !t.done ? `<label class="plan-check">${t.copy === 1 ? tick("ready." + m) : `<input type="checkbox" data-copy-ready ${t.baseReady ? "checked" : ""}>`}${esc(label(t.base))} is ready</label>` : ""}
 ${
   !filled && end && Number.isFinite(end)
     ? `<p class="plan-timer">${fresh ? "Would expire" : "Expires"} ${when(end)}${fresh ? "" : ' <strong data-end="' + end + '">' + left(end - now) + "</strong>"}</p>`
     : ""
 }
 ${expired ? '<button data-action="restart">Reset expired attempt</button>' : ""}
 ${
   kind !== "open" && !complete
     ? `<details class="plan-more"><summary>Timer</summary>
 ${kind === "wave" || kind === "unknown"
   ? eventFields(kind === "wave" ? "Amber wave ends" : "Event deadline", clockValue)
   : `<label>${kind === "first" ? "Actual first zap" : "Event deadline"} <input data-clock type="datetime-local" step="1" value="${localInput(clockValue)}"></label>`}
 ${kind === "wave" && clockValue && !state.plan?.clocks?.[m]
   ? '<small>Date from <a href="https://mysingingmonsters.fandom.com/wiki/Availability#Vessels" target="_blank" rel="noopener">the wiki</a> · Assumes 15:00 UTC. Edit if the game differs.</small>' : ""}
 ${kind === "wave" && state.plan?.clocks?.[m] && clockValue > now && o.ids.some(id => !o.clocks[id] && rule(model.targets[id]) === "wave")
   ? '<button data-action="share-wave">Use for other planned Vessels without a deadline</button>' : ""}
 ${fresh ? '<button data-action="start">First zap now</button>' : ""}
 <div class="plan-left">${["Days", "Hours", "Minutes"].map((unit, j) => `<label>${unit} <input type="number" data-left min="0" max="${[365, 23, 59][j]}" value="0"></label>`).join("")}<button data-action="remaining">Set time left</button></div></details>`
     : ""
 }
 <details class="plan-more"><summary>Update eggs · ${t.total - t.done} left</summary>
 <p>Saving activates this inventory and keeps its eggs apart from the shared egg pool. Removing it from the plan keeps its progress.</p>
 <form>${t.items.map((a) => `<label class="egg-count">${esc(a.egg.name)} <span><input type="number" required min="0" max="${a.qty}" value="${a.delivered}"> / ${a.qty}</span></label>`).join("")}
 <button ${expired ? "disabled" : ""}>Save eggs</button></form></details>
 <a class="plan-wiki" href="${esc(t.url)}">Wiki inventory</a></article>`;
}
// Structures are set on each island's page; timing has defaults. Both sit at the
// bottom, folded away.
function planSettings(o, open) {
  const lanes = Object.entries(o.lanes).filter(([i]) => !noZap(+i))
      .sort(([a], [b]) => islands[a][1] - islands[b][1]),
    structures = lanes.reduce((n, [, a]) => n + a, 0);
  return `<details id="planSettings" class="plan-settings" ${open ? "open" : ""}>
 <summary>Settings · ${plural(lanes.length, "island")} · ${plural(structures, "structure")} · ${o.gap} min between runs</summary>
 <h3>Breeding structures</h3>
 <p>Set how many each island has on its island page, next to its boosts. Every structure is taken to be free when you plan.</p>
 <div class="plan-structures">${
   lanes.length
     ? lanes
         .map(([i, n]) => `<span>${islandCell(+i)}<b>×${n}</b></span>`)
         .join("")
     : "<span>None yet.</span>"
 }</div>
 <h3>Timing</h3>
 <div class="plan-fields">
  <label>Minutes between runs <input type="number" min="0" max="1440" data-opt="gap" value="${o.gap}"></label>
  <label>Minutes to spare before a deadline <input type="number" min="0" max="1440" data-opt="buffer" value="${o.buffer}"></label>
  ${eventFields("Offers end", o.until)}
 </div>
 <small>${
   o.until
     ? "Every offer is planned to end at this time. Clear it to use the end dates listed on the wiki."
     : "Leave Offers end empty to use wiki dates at 15:00 UTC. Set it if the game shows a different time."
 }</small>
</details>`;
}
function downloadRuns(runs) {
  const data = [
    [
      "Start",
      "Island",
      "Structure",
      "Egg",
      "Breed time",
      "Requirement",
      "Ready",
      "Zap",
      "Target",
    ],
    ...runs.map((r) => [
      new Date(r.start).toISOString(),
      island(r.i),
      r.lane.split(".")[1],
      label(r.m),
      r.breedTime,
      typeof r.key === "string" ? r.key : label(r.key),
      new Date(r.ready).toISOString(),
      new Date(r.zap).toISOString(),
      label(r.target) + (r.copies > 1 ? " #" + r.copy : ""),
    ]),
  ];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        data
          .map((row) =>
            row
              .map((v) => '"' + String(v).replaceAll('"', '""') + '"')
              .join(","),
          )
          .join("\r\n"),
      ],
      { type: "text/csv" },
    ),
  );
  a.download = "MSM-breeding-runs.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function editPlan() {
  return structuredClone(planOptions(state, model));
}
function storePlan(o, progress = state.progress, message) {
  o.start = Date.now();
  validatePlan(o);
  update({ ...state, progress, plan: o }, message);
}
function recordInventory(t, values, reset = false, message) {
  const o = editPlan(),
    p = { ...state.progress },
    now = Date.now();
  // Keep an in-progress inventory tied to its original wave across refreshes.
  if (!reset && values.some(Boolean) && rule(t) === "wave" && state.availability?.vesselEnds?.[t.m])
    o.clocks[t.clockKey] ||= state.availability.vesselEnds[t.m];
  const end = cutoff(t, o);
  if (
    !reset &&
    !t.done &&
    values.some(Boolean) &&
    rule(t) === "first" &&
    !o.clocks[t.clockKey]
  ) {
    if (
      !confirm(
        "Start the first-zap timer now? If you already started, cancel and set the actual timer first.",
      )
    )
      return;
    o.clocks[t.clockKey] = now;
  }
  if (!reset && rule(t) === "month" && !o.clocks[t.clockKey])
    o.clocks[t.clockKey] = ascensionEnd(t.m, now);
  if (
    !reset &&
    values.some(Boolean) &&
    ((rule(t) === "first" && (!o.clocks[t.clockKey] || o.clocks[t.clockKey] > now)) ||
      (rule(t) === "month" &&
        (!ascensionEnd(t.m, now) || o.clocks[t.clockKey] > ascensionEnd(t.m, now))) ||
      (rule(t) !== "month" && end <= now) ||
      (rule(t) === "month" && o.clocks[t.clockKey] <= now))
  ) {
    notice("Check the actual timer before recording deliveries.");
    return;
  }
  if (reset && (rule(t) === "first" || (o.copies[t.m] || 1) === 1))
    delete o.clocks[t.clockKey];
  if (t.copy > 1) {
    const data = o.extra[t.id] ??= {};
    data.counts = Object.fromEntries(t.items.flatMap((item, j) =>
      values[j] ? [[item.egg.key, values[j]]] : []));
    return storePlan(o, p, message);
  }
  p["active." + t.m] = true;
  p["pinned." + t.m] = true;
  t.items.forEach((a, j) => {
    if (!t.pinned && t.active) {
      const key = "done." + a.egg.key;
      const used = a.egg.items
        .filter((b) => b.order < a.order && !b.target.pinned)
        .reduce((n, b) => n + b.qty, 0);
      const allocated = Math.min(a.qty, Math.max(0, (p[key] || 0) - used));
      if (allocated) p[key] -= allocated;
    }
    delete p[a.manual];
    if (values[j]) p[a.manual] = values[j];
  });
  storePlan(o, p, message);
}
function targetOf(el) {
  const card = el.closest("[data-target]");
  if (card) return inventoryCopy(model.targets[card.dataset.target], state.plan, +card.dataset.copy);

}
document.addEventListener("submit", (e) => {
  if (!e.target.closest("#planner")) return;
  e.preventDefault();
  recordInventory(
    targetOf(e.target),
    [...e.target.querySelectorAll("input")].map((a) => a.valueAsNumber),
  );
});
document.addEventListener("input", (e) => {
  if (e.target.id !== "pickerSearch") return;
  pickerQuery = e.target.value;
  filterPicker();
});
// Both island views write to the same collection save.
document.addEventListener("click", e => {
  const button = e.target.closest("button[data-building]");
  if (!button) return;
  const {building, on} = button.dataset;
  const n = Number(button.value);
  const host = button.closest("#grid, #islandPage");
  const before = button.parentElement.querySelector("i")?.getBoundingClientRect().left;
  if (building === "breed") {
    const o = editPlan();
    if (n) o.lanes[on] = n;
    else delete o.lanes[on];
    storePlan(o);
  } else {
    const progress = {...state.progress, [`building.${on}.${building}`]: n};
    update({...state, progress});
  }
  if (building === "castle") {
    host.querySelector(`[data-building="castle"][aria-label="${button.getAttribute("aria-label")}"]:enabled`)?.focus({preventScroll:true});
    return;
  }
  const selected = host.querySelector(`[data-building="${building}"][data-on="${on}"][value="${n}"]`);
  selected?.focus({preventScroll:true});
  if (selected && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const indicator = selected.parentElement.querySelector("i");
    const dx = before - indicator.getBoundingClientRect().left;
    indicator.animate?.([{translate: dx + "px"}, {translate: "0px"}], {duration: 175, easing: "ease-out"});
  }
});
document.addEventListener("change", (e) => {
  const el = e.target;
  if (!el.closest("#planner") || el.dataset.key !== undefined) return;
  const o = editPlan(),
    d = el.dataset;
  if (!el.checkValidity() || (el.type === "number" && !el.value)) return;
  const fields = el.closest("[data-event-fields]");
  if ("copyReady" in d) {
    const target = targetOf(el);
    (o.extra[target.id] ??= {}).ready = el.checked;
  } else if (fields) {
    const date = fields.querySelector("[data-event-date]").value;
    const time = fields.querySelector("[data-event-time]").value;
    if (!date && "eventTime" in d) return;
    if (date && !time) return;
    const value = date ? Date.parse(date + "T" + time) : 0;
    if (!Number.isFinite(value)) return;
    const target = targetOf(el);
    if (!target) o.until = value;
    else if (value) o.clocks[target.clockKey] = value;
    else delete o.clocks[target.clockKey];
  } else if (d.opt)
    o[d.opt] = el.type === "number" ? +el.value : Date.parse(el.value) || 0;
  else if ("clock" in d) {
    const t = targetOf(el),
      value = Date.parse(el.value);
    if (value) o.clocks[t.clockKey] = value;
    else delete o.clocks[t.clockKey];
  } else return;
  storePlan(o);
});
document.addEventListener("click", (e) => {
  const el = e.target.closest("#planner [data-action]");
  if (!el) return;
  const o = editPlan(),
    t = targetOf(el);
  switch (el.dataset.action) {
    case "deliver": {
      const run = lastRuns[+el.dataset.run];
      if (!run || run.copy > (o.copies[run.target] || 1) || !o.ids.includes(run.target)) return;
      const target = inventoryCopy(model.targets[run.target], o, run.copy);
      const item = target.items.find(a => a.egg.key === run.key);
      if (!item || item.delivered >= item.qty) return;
      const counts = target.items.map(a => a.delivered + Number(a === item));
      return recordInventory(target, counts, false,
        `Added ${label(run.m)} to ${label(run.target)}${run.copies > 1 ? " #" + run.copy : ""} · ${item.delivered + 1}/${item.qty}`);
    }
    case "share-wave":
      if (rule(t) !== "wave" || !(o.clocks[t.clockKey] > Date.now())) return;
      for (const id of o.ids)
        if (rule(model.targets[id]) === "wave" && !state.availability?.vesselEnds?.[id])
          o.clocks[id] ||= o.clocks[t.clockKey];
      break;
    case "picker":
      pickerOpen = !pickerOpen;
      return renderPlanner();
    case "adding":
      pickerOpen = true;
      renderPlanner();
      return document
        .querySelector(".plan-inventories")
        .scrollIntoView({ block: "start", behavior: "smooth" });
    case "place":
      pickerPlace = +el.dataset.place === pickerPlace ? 0 : +el.dataset.place;
      return filterPicker();
    case "csv":
      return downloadRuns(lastRuns);
    case "toggle": {
      const m = +el.dataset.m;
      o.ids = o.ids.includes(m) ? o.ids.filter((a) => a !== m) : [...o.ids, m];
      delete o.copies[m];
      break;
    }
    case "active":
      o.ids = [
        ...new Set([
          ...o.ids,
          ...Object.values(model.targets)
            .filter((a) => a.active)
            .map((a) => a.m),
        ]),
      ];
      break;
    case "clear":
      o.ids = [];
      o.copies = {};
      break;
    case "remove":
      o.ids = o.ids.filter((m) => m !== t.m);
      delete o.copies[t.m];
      break;
    case "remaining": {
      const inputs = [...el.closest("details").querySelectorAll("[data-left]")];
      if (inputs.some((a) => !a.checkValidity() || !a.value))
        return notice("Enter whole days, hours and minutes.");
      const ms = inputs.reduce(
        (n, a, j) => n + a.valueAsNumber * [DAY, 60 * MIN, MIN][j],
        0,
      );
      const length = rule(t) === "first" ? zapDays[t.m] * DAY : 0;
      if (ms <= 0 || (length && ms > length))
        return notice("Enter a positive duration within the inventory limit.");
      o.clocks[t.clockKey] = Date.now() + ms - length;
      break;
    }
    case "start":
      o.clocks[t.clockKey] = Date.now();
      break;
    case "more":
      o.copies[t.m] = Math.min(maxCopies, (o.copies[t.m] || 1) + 1);
      break;
    case "fewer": {
      const n = (o.copies[t.m] || 1) - 1;
      const id = t.m + "." + (n + 1);
      if ((o.extra[id] || o.clocks[id]) &&
          !confirm("Delete progress for " + label(t.m) + " #" + (n + 1) + "?")) return;
      delete o.extra[id];
      delete o.clocks[id];
      if (n > 1) o.copies[t.m] = n;
      else delete o.copies[t.m];
      break;
    }
    case "restart":
      if (confirm("Clear deliveries and timer for " + label(t.m) + " #" + t.copy + " only?"))
        recordInventory(t, [], true);
      return;
    case "replan":
      break;
    default:
      return;
  }
  storePlan(o);
});
setInterval(() => {
  if (section !== "Inventory planner") return;
  const now = Date.now();
  for (const el of $("planner").querySelectorAll("[data-end]")) {
    if (+el.dataset.end <= now && el.textContent !== "Expired") {
      renderPlanner();
      return;
    }
    el.textContent = left(+el.dataset.end - now);
  }
}, 1000);
