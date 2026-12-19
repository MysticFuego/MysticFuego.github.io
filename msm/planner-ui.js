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
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
function localInput(n) {
  if (!n) return "";
  return new Date(n - new Date(n).getTimezoneOffset() * MIN)
    .toISOString()
    .slice(0, 19);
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
let plannerPage = 0;
function watchlist(results, runs) {
  const counts = new Map();
  for (const { t } of results)
    for (const { egg, qty, delivered } of t.items) {
      if (qty <= delivered) continue;
      if (!counts.has(egg.key))
        counts.set(egg.key, { egg, need: 0, planned: 0, targets: [] });
      const row = counts.get(egg.key);
      row.need += qty - delivered;
      row.targets.push(label(t.m) + " × " + (qty - delivered));
    }
  for (const r of runs) counts.get(r.key).planned++;
  if (!counts.size) return "";
  const rows = [...counts.values()].sort(
    (a, b) =>
      b.need - b.planned - (a.need - a.planned) ||
      a.egg.name.localeCompare(b.egg.name),
  );
  return `<details><summary>Egg watchlist · ${counts.size} types · ${rows.reduce((n, r) => n + r.need - r.planned, 0)} eggs unscheduled</summary>
 <div class="schedule"><table><thead><tr><th>Egg</th><th>Remaining</th><th>Scheduled</th><th>For</th></tr></thead><tbody>
 ${rows.map((r) => `<tr><td>${esc(r.egg.name)}</td><td>${r.need}</td><td>${r.planned}</td><td>${esc(r.targets.join(", "))}</td></tr>`).join("")}
 </tbody></table></div></details>`;
}
function renderPlanner() {
  const o = planOptions(state, model),
    now = Date.now();
  const start = o.start && o.start < now ? o.start : now;
  const { results, runs } = makeSchedule(model, o, start);
  const available = catalog.targets
    .map(([m]) => model.targets[m])
    .filter((t) => !o.ids.includes(t.m));
  const box = $("planner");
  const expanded = box.querySelector("#structures")?.open;
  const settingsOpen = box.querySelector("#timing")?.open;
  const stale = results.some(
    (r) => !r.complete && r.end && r.end <= now && r.runs.length,
  );
  const safeRuns = stale ? [] : runs;
  plannerPage = Math.max(
    0,
    Math.min(plannerPage, Math.ceil(safeRuns.length / 50) - 1),
  );
  const selected = available
    .map(
      (t) =>
        '<option value="' +
        t.m +
        '">' +
        esc(label(t.m)) +
        " · " +
        island(t.i) +
        "</option>",
    )
    .join("");
  box.innerHTML = `
 <div class="bar"><select id="newTarget" aria-label="Inventory monster">${selected}</select>
 <button data-action="add" ${available.length ? "" : "disabled"}>Add target</button>
 <button data-action="active">Add active targets</button>
 <button data-action="clear">Clear plan</button>
 ${go("Completionist", "Island boosts")} ${go("Availability", "Availability")}
 </div>
 <p>Times are local and assume successful breeds. Zap as soon as an egg is ready unless the schedule says to hold it.</p>
 <details id="structures" ${(expanded ?? !Object.keys(o.lanes).length) ? "open" : ""}><summary>Islands & structures · ${Object.keys(o.lanes).length} islands · ${Object.values(o.lanes).reduce((a, b) => a + b, 0)} structures</summary>
 <p>Defaults to one structure on islands with owned monsters. Both structures use the boosts set on that island’s page.</p>
 <div class="bar"><button data-action="all">All islands</button><button data-action="none">None</button></div>
 <div class="lanes">${breedingIslands
   .map(
     (
       i,
     ) => `<div><label>${esc(island(i))} <select data-lane="${i}">${[0, 1, 2].map((n) => `<option ${(o.lanes[i] || 0) === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
 ${Array.from({ length: o.lanes[i] || 0 }, (_, j) => `<label>#${j + 1} busy until <input type="datetime-local" step="1" data-busy="${i}.${j + 1}" value="${localInput(o.busy[i + "." + (j + 1)])}"></label>`).join("")}</div>`,
   )
   .join("")}</div></details>
 <details id="timing" ${settingsOpen ? "open" : ""}><summary>Timing & offers ? ${o.gap} min between runs ? ${o.buffer} min to spare</summary>
 <div class="bar settings"><label>Minutes between runs <input type="number" min="0" max="1440" data-opt="gap" value="${o.gap}"></label>
 <label>Minutes to spare <input type="number" min="0" max="1440" data-opt="buffer" value="${o.buffer}"></label>
 <label>Limited breeding ends <input type="datetime-local" step="1" data-opt="until" value="${localInput(o.until)}"></label></div>
 <small>Offers checked ${when(Date.parse(state.availability?.checked || catalog.checked))}. For limited eggs, refresh availability and enter the earliest applicable breeding cutoff. Without it, only permanent sources are used.</small></details>
 <h2>Inventories · ${results.length}</h2>
 ${watchlist(results, safeRuns)}
 <div class="inventory">${results.map((r) => inventoryCard(r, o, now)).join("") || "Choose a monster above to see its requirements and breeding schedule."}</div>
 <div class="bar settings"><strong>Breeding runs · ${safeRuns.length}</strong><span>Planned from ${when(start)}</span>
 <button data-action="replan">Replan from now</button>
 <button data-action="csv" ${safeRuns.length ? "" : "disabled"}>Export runs</button></div>
 ${stale ? '<p class="warning">A deadline passed. Replan before starting another run.</p>' : ""}
 ${
   safeRuns.length
     ? `<div class="schedule"><table><thead><tr><th>Start breeding</th><th>Structure</th><th>Egg</th><th>Ready</th><th>Zap at</th><th>Target</th></tr></thead><tbody>${safeRuns
         .slice(plannerPage * 50, plannerPage * 50 + 50)
         .map(
           (r) =>
             `<tr><td>${when(r.start)}</td><td>${island(r.i)} #${r.lane.split(".")[1]}</td><td>${nameCell(r.m)}${r.limited ? " · limited" : ""}${typeof r.key === "string" ? " · " + esc(r.key) : ""}</td><td>${when(r.ready)}</td><td>${r.zap > r.ready ? "Hold until " : ""}${when(r.zap)}</td><td>${esc(label(r.target))}</td></tr>`,
         )
         .join("")}</tbody></table></div>
 <div class="bar"><button data-action="prev" ${plannerPage ? "" : "disabled"}>Previous</button> Page ${plannerPage + 1} of ${Math.ceil(safeRuns.length / 50)} <button data-action="next" ${(plannerPage + 1) * 50 >= safeRuns.length ? "disabled" : ""}>Next</button></div>`
     : ""
 }
 <p><a href="https://mysingingmonsters.fandom.com/wiki/Zapping">Wiki timer rules</a> · <a href="https://www.msmpokegamer.com/inventory-planner">Planner inspiration</a></p>`;
  box.querySelector('[data-action="csv"]').onclick = () =>
    downloadRuns(safeRuns);
}
function inventoryCard(r, o, now) {
  const { t, kind, end, issues, complete } = r,
    m = t.m,
    clock = o.clocks[m];
  const fresh = kind === "first" && !clock;
  const expired = !fresh && !complete && end && end <= now;
  const clockValue = kind === "month" ? clock || ascensionEnd(m, now) : clock;
  return `<article data-target="${m}">
 <div class="bar">${nameCell(m)}<button data-action="remove">Remove</button></div>
 <p>${island(t.i)} · ${timerLabel(t)} · ${t.done}/${t.total}</p>
 <progress value="${t.done}" max="${t.total}"></progress>
 ${t.ready ? "<label>" + tick("ready." + m) + " Base ready · " + esc(label(t.base)) + "</label>" : ""}
 ${
   kind !== "open"
     ? `<div class="bar"><label>${kind === "first" ? "Actual first zap" : "Event deadline"} <input data-clock type="datetime-local" step="1" value="${localInput(clockValue)}"></label>
 ${fresh ? '<button data-action="start">First zap now</button>' : ""}</div>
 <details><summary>Set time remaining</summary><div class="bar">${["Days", "Hours", "Minutes"].map((unit, j) => `<label>${unit} <input type="number" data-left min="0" max="${[365, 23, 59][j]}" value="0"></label>`).join("")}<button data-action="remaining">Set timer</button></div></details>`
     : ""
 }
 ${complete ? "<p>Complete</p>" : end && Number.isFinite(end) ? `<p>${fresh ? "Projected expiry" : "Expires"} ${when(end)} ${fresh ? "" : '<strong data-end="' + end + '">' + left(end - now) + "</strong>"}</p>` : ""}
 ${!complete && !expired && !issues.length ? `<p class="fits">${fresh ? "First zap " + when(r.first) + " · " : ""}Finish ${when(r.last)}${Number.isFinite(end) ? " · " + left(end - r.last) + " spare" : ""}</p>` : ""}
 ${issues.length ? `<details class="warning" open><summary>${r.runs.length ? "Partial plan" : "Unscheduled"} · ${issues.length} checks</summary>${issues.map(esc).join("<br>")}</details>` : ""}
 ${expired ? '<button data-action="restart">Reset expired attempt</button>' : ""}
 <details><summary>Update eggs · ${t.total - t.done} remaining</summary>
 <p>Saving activates this target and keeps its deliveries separate from the shared egg pool. Removing it from the plan keeps its progress.</p>
 <form>${t.items.map((a) => `<label class="egg-count">${esc(a.egg.name)} <span><input type="number" required min="0" max="${a.qty}" value="${a.delivered}"> / ${a.qty}</span></label>`).join("")}
 <button ${expired ? "disabled" : ""}>Save deliveries</button></form></details>
 <a href="${esc(t.url)}">Wiki inventory</a></article>`;
}
function downloadRuns(runs) {
  const data = [
    [
      "Start",
      "Island",
      "Structure",
      "Egg",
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
      typeof r.key === "string" ? r.key : label(r.key),
      new Date(r.ready).toISOString(),
      new Date(r.zap).toISOString(),
      label(r.target),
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
function storePlan(o, progress = state.progress) {
  o.start = Date.now();
  validatePlan(o);
  plannerPage = 0;
  update({ ...state, progress, plan: o });
}
function recordInventory(t, values, reset = false) {
  const o = editPlan(),
    p = { ...state.progress },
    now = Date.now();
  const end = cutoff(t, o);
  if (
    !reset &&
    !t.done &&
    values.some(Boolean) &&
    rule(t) === "first" &&
    !o.clocks[t.m]
  ) {
    if (
      !confirm(
        "Start the first-zap timer now? If you already started, cancel and set the actual timer first.",
      )
    )
      return;
    o.clocks[t.m] = now;
  }
  if (!reset && rule(t) === "month" && !o.clocks[t.m])
    o.clocks[t.m] = ascensionEnd(t.m, now);
  if (
    !reset &&
    values.some(Boolean) &&
    ((rule(t) === "first" && (!o.clocks[t.m] || o.clocks[t.m] > now)) ||
      (rule(t) === "month" &&
        (!ascensionEnd(t.m, now) || o.clocks[t.m] > ascensionEnd(t.m, now))) ||
      (rule(t) !== "month" && end <= now) ||
      (rule(t) === "month" && o.clocks[t.m] <= now))
  ) {
    notice("Check the actual timer before recording deliveries.");
    return;
  }
  if (reset) delete o.clocks[t.m];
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
  storePlan(o, p);
}
function targetOf(el) {
  return model.targets[el.closest("article")?.dataset.target];
}
document.addEventListener("submit", (e) => {
  if (!e.target.closest("#planner")) return;
  e.preventDefault();
  recordInventory(
    targetOf(e.target),
    [...e.target.querySelectorAll("input")].map((a) => a.valueAsNumber),
  );
});
document.addEventListener("change", (e) => {
  const el = e.target;
  if (!el.closest("#planner") || el.dataset.key !== undefined) return;
  const o = editPlan(),
    d = el.dataset;
  if (!el.checkValidity() || (el.type === "number" && !el.value)) return;
  if (d.lane) {
    if (+el.value) o.lanes[d.lane] = +el.value;
    else delete o.lanes[d.lane];
  } else if (d.busy) {
    if (el.value) o.busy[d.busy] = Date.parse(el.value);
    else delete o.busy[d.busy];
  } else if (d.opt)
    o[d.opt] = el.type === "number" ? +el.value : Date.parse(el.value) || 0;
  else if ("clock" in d) {
    const t = targetOf(el),
      value = Date.parse(el.value);
    if (value) o.clocks[t.m] = value;
    else delete o.clocks[t.m];
  } else return;
  storePlan(o);
});
document.addEventListener("click", (e) => {
  const el = e.target.closest("#planner [data-action]");
  if (!el) return;
  const o = editPlan(),
    t = targetOf(el);
  switch (el.dataset.action) {
    case "prev":
      plannerPage--;
      return renderPlanner();
    case "next":
      plannerPage++;
      return renderPlanner();
    case "add":
      o.ids.push(+$("newTarget").value);
      break;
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
      break;
    case "remove":
      o.ids = o.ids.filter((m) => m !== t.m);
      break;
    case "all":
      for (const i of breedingIslands) o.lanes[i] ??= 1;
      break;
    case "none":
      o.lanes = {};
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
      o.clocks[t.m] = Date.now() + ms - length;
      break;
    }
    case "start":
      o.clocks[t.m] = Date.now();
      break;
    case "restart":
      if (confirm("Clear deliveries and timer for " + label(t.m) + " only?"))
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
