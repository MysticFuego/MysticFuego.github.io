// Same MediaWiki source and method mapping as the workbook's WikiAvailability query.
async function fetchAvailability() {
  async function api(params) {
    const query = new URLSearchParams({
      ...params,
      format: "json",
      origin: "*",
    });
    const response = await fetch(
      "https://mysingingmonsters.fandom.com/api.php?" + query,
      { signal: AbortSignal.timeout(30000), cache: "no-store" },
    );
    if (!response.ok) throw Error("Wiki returned " + response.status);
    const data = await response.json();
    if (data.error) throw Error(data.error.info);
    return data;
  }
  const result = await api({
    action: "query",
    prop: "revisions",
    rvprop: "content",
    rvslots: "main",
    titles: "Template:MonsterQuery/Available",
  });
  const raw = Object.values(result.query.pages)[0].revisions[0].slots.main["*"];
  const fire = raw.match(
    /<!--Fire Expansion Monsters-->([\s\S]*?)<!--Adult Celestials-->/,
  )?.[1];
  if (!fire) throw Error("Wiki section names changed");
  const names = new Map(
    catalog.Monsters.map(([m, , , , name, , v]) => [v + " " + name, m]),
  );
  const mapping = new Map();
  for (const match of raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .matchAll(/^\s*\|\s*([^#=\n]+?)\s*=/gm)) {
    const key = match[1].trim(),
      full = key.replace(/ \((StarShop|Vessel)\)$/, "");
    const variant = full.match(/^(Rare|Epic|Adult) /)?.[1] || "Common";
    const m = names.get(
      (variant === "Common" ? "Common " : "") +
        full.replace(/\bGnarl$/, "Gnarls"),
    );
    const expansion = fire
      .split("\n")
      .some((line) => line.split("=")[0].replace("|", "").trim() === key);
    const method =
      key.endsWith("(StarShop)") || (expansion && variant === "Rare")
        ? "StarShop"
        : key.endsWith("(Vessel)")
          ? "Vessel"
          : variant === "Adult"
            ? "Ascension"
            : expansion && variant === "Common"
              ? "Market"
              : "Breeding";
    if (m) mapping.set(m + "." + method, key);
  }
  const keys = catalog.events.map(([m, method]) =>
    mapping.get(m + "." + method),
  );
  if (keys.some((k) => !k))
    throw Error(
      "Wiki is missing " + keys.filter((k) => !k).length + " expected offers",
    );
  const events = [];
  for (let j = 0; j < keys.length; j += 30) {
    const batch = keys.slice(j, j + 30);
    const text = batch
      .map((k) => k + "\t{{MonsterQuery/Available|" + k + "}}")
      .join("\n");
    const data = await api({
      action: "expandtemplates",
      text,
      prop: "wikitext",
    });
    const lines = data.expandtemplates.wikitext.split("\n");
    batch.forEach((k, n) => {
      const [name, value] = lines[n]?.split("\t") || [];
      if (name !== k || value == null || !/^(true)?$/i.test(value.trim()))
        throw Error("Unexpected wiki response for " + k);
      events.push([...catalog.events[j + n].slice(0, 2), !!value.trim()]);
    });
  }
  const checked = new Date().toISOString();
  return { events, checked, ends: await offerEnds(api, names, events) };
}
const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
// The promotions running now, from the wiki's Rare, Epic and Seasonal
// availability tables: From | To | Monster(s) | Occasion, under a year heading.
// A promotion is taken to end at 00:00 UTC on its "To" day, the earliest it can.
function activePromotions(text, names, now) {
  const rows = [];
  for (const [, year, body] of text.matchAll(
    /===\s*(\d{4})\s*===([\s\S]*?)(?====\s*\d{4}\s*===|$)/g,
  ))
    for (const row of body.split(/\n\|-/)) {
      const cells = row.split("\n|").map((c) => c.trim());
      const [from, to] = [cells[1], cells[2]].map((c) => {
        const [, month, day] =
          c?.match(/^([A-Z][a-z]+) (\d{1,2})(?:st|nd|rd|th)?\b/) || [];
        const j = monthNames.indexOf(month);
        return j < 0 ? null : [j, +day];
      });
      if (!from || !to) continue;
      const start = Date.UTC(+year, from[0], from[1]),
        end = Date.UTC(+year + (to[0] < from[0]), to[0], to[1]);
      if (start > now || end <= now) continue;
      const monsters = [...(cells[3] || "").matchAll(/\[\[([^\]|]+)/g)]
        .map(([, link]) =>
          names.get(/^(Rare|Epic) /.test(link) ? link : "Common " + link),
        )
        .filter(Boolean);
      rows.push({ end, monsters });
    }
  return rows;
}
async function offerEnds(api, names, events) {
  const pages = ["Rare", "Epic", "Seasonal"];
  const texts = await Promise.all(
    pages.map((page) =>
      api({
        action: "parse",
        page: "Availability/" + page,
        prop: "wikitext",
      }).then((data) => data.parse.wikitext["*"]),
    ),
  );
  const now = Date.now(),
    rows = Object.fromEntries(
      pages.map((page, j) => [page, activePromotions(texts[j], names, now)]),
    );
  const all = Object.values(rows).flat(),
    ends = {};
  for (const [m, method, on] of events) {
    if (!on || method !== "Breeding") continue;
    // A promotion that names the monster; otherwise the earliest-ending one
    // that covers a group ("All Shadow Rares") on its rarity's table.
    const named = all.filter((r) => r.monsters.includes(m));
    const [, , , , , cls, variant] = monsters[m];
    const page = cls === "Seasonal" ? "Seasonal" : variant;
    const groups = (rows[page] || []).filter((r) => !r.monsters.length);
    const end = named.length
      ? Math.max(...named.map((r) => r.end))
      : groups.length
        ? Math.min(...groups.map((r) => r.end))
        : 0;
    if (end) ends[m] = end;
  }
  return ends;
}
