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
  return { events, checked: new Date().toISOString() };
}
