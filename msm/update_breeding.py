"""Refresh breeding combinations from every monster page on the wiki. Python 3, no dependencies.

Reads the BreedingCombo templates in each Common, Rare and Epic monster's Breeding section and
keeps a combo on every breeding island where the result and both parents live. An island named
in the template limits it to that island and its Mirror. Shugabush, bbli$zard and Mythical Island
only breed with their own catalyst monster. Writes breeding.js as [result, parentA, parentB,
island, island, ...] rows of catalogue IDs.
"""
import itertools
import json
import re
import time
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

root = Path(__file__).resolve().parent
catalog = json.loads((root / "catalog.js").read_text(encoding="utf8").split("=", 1)[1].strip().rstrip(";"))
monsters = {r[0]: r for r in catalog["Monsters"]}
variants = ("Common", "Rare", "Epic")
title = lambda m: (monsters[m][6] + " " if monsters[m][6] != "Common" else "") + monsters[m][4]
ids = defaultdict(set)
for m, r in monsters.items():
    if r[6] in variants:
        ids[title(m).lower()].add(m)
lives = defaultdict(set)
for m, i, *_ in catalog["slots"]:
    lives[m].add(i)
breeding_islands = {i for m, i, t, method, *_ in catalog["slots"] if method == "Breed"}
# Wiki island names, with each Mirror island following the island it mirrors.
named_islands = {
    "Plant Island": [1, 11], "Cold Island": [2, 12], "Air Island": [3, 13], "Water Island": [4, 14],
    "Earth Island": [5, 15], "Shugabush Island": [8], "bbli$zard Island": [40],
    "Ethereal Island": [7], "Fire Haven": [17], "Fire Oasis": [18], "Fire Islands": [17, 18],
    "Mythical Island": [27], "Light Island": [23, 30], "Psychic Island": [19, 31],
    "Faerie Island": [20, 32], "Bone Island": [21, 33], "Magical Sanctum": [24], "Seasonal Shanty": [25],
}
catalysts = {8: "shugabush", 40: "bbli$zard", 27: "cataliszt"}
typos = {"epic gnarl": "epic gnarls"}  # result names misspelled on the wiki


def templates(text):
    """Yield (name, positional, named) for each top-level {{template}} in text."""
    i = 0
    while (i := text.find("{{", i)) >= 0:
        depth, j = 0, i
        while j < len(text):
            if text.startswith("{{", j):
                depth, j = depth + 1, j + 2
            elif text.startswith("}}", j):
                depth, j = depth - 1, j + 2
                if not depth:
                    break
            else:
                j += 1
        parts, buf, nest, k, body = [], "", 0, 0, text[i + 2:j - 2]
        while k < len(body):
            pair = body[k:k + 2]
            if pair in ("{{", "[[", "}}", "]]"):
                nest += 1 if pair in ("{{", "[[") else -1
                buf, k = buf + pair, k + 2
            elif body[k] == "|" and nest == 0:
                parts.append(buf)
                buf, k = "", k + 1
            else:
                buf, k = buf + body[k], k + 1
        parts.append(buf)
        positional, named = [], {}
        for part in parts[1:]:
            match = re.match(r"\s*([A-Za-z_ ]+?)\s*=(.*)", part, re.S)
            if match:
                named[match[1].strip().lower()] = match[2].strip()
            elif part.strip() not in ("Top", "End"):
                positional.append(part.strip())
        yield parts[0].strip(), positional, named
        i = j


def breeding_section(text):
    match = re.search(r"^==\s*Breeding\s*==\s*$", text, re.M)
    if not match:
        return ""
    rest = text[match.end():]
    end = re.search(r"^==[^=].*?==\s*$|^===\s*Used in Breeding", rest, re.M)
    return rest[:end.start()] if end else rest


def fetch(titles):
    pages, aliases = {}, {}
    for start in range(0, len(titles), 50):
        params = dict(action="query", prop="revisions", rvprop="content", rvslots="main", format="json",
                      formatversion=2, redirects=1, titles="|".join(titles[start:start + 50]))
        req = Request("https://mysingingmonsters.fandom.com/api.php?" + urlencode(params),
                      headers={"User-Agent": "MSM collection tracker / wiki breeding refresh"})
        with urlopen(req, timeout=60) as response:
            query = json.load(response)["query"]
        for kind in ("normalized", "redirects"):
            for alias in query.get(kind, []):
                aliases[alias["from"]] = alias["to"]
        for page in query["pages"]:
            if "revisions" in page:
                pages[page["title"]] = page["revisions"][0]["slots"]["main"]["content"]
        time.sleep(1)
    return pages, aliases


titles = sorted({title(m) for m, r in monsters.items() if r[6] in variants})
pages, aliases = fetch(titles)
if len(pages) < len(titles) * 0.95:
    raise SystemExit(f"Only {len(pages)} of {len(titles)} pages loaded. Keeping the previous combos.")


def resolve(name):
    for candidate in (name, aliases.get(name, name)):
        key = typos.get(candidate.lower(), candidate.lower())
        if key in ids:
            return ids[key]
    return set()


combos = defaultdict(set)  # (result, parentA, parentB) -> islands
for page_title, text in pages.items():
    for name, positional, named in templates(breeding_section(text)):
        if not name.startswith("BreedingCombo"):
            continue
        positional = [p.replace("{{PAGENAME}}", page_title) for p in positional]
        result = named.get("result", page_title).replace("{{PAGENAME}}", page_title)
        # A Rare Single entry lists three Triples: any two of them work together.
        pairs = itertools.combinations(positional, 2) if "RareSingle" in name else [tuple(positional[:2])]
        allowed = named_islands.get(named.get("island"), breeding_islands)
        for a, b in pairs:
            for r, x, y in itertools.product(resolve(result), resolve(a), resolve(b)):
                for i in breeding_islands & set(allowed) & lives[r] & lives[x] & lives[y]:
                    if i in catalysts and catalysts[i] not in (monsters[x][4].lower(), monsters[y][4].lower()):
                        continue
                    combos[(r,) + tuple(sorted((x, y)))].add(i)

rows = sorted([*key, *sorted(found)] for key, found in combos.items())
bred = {(r[0], i) for r in rows for i in r[3:]}
unmatched = [(title(m), i) for m, i, t, method, *_ in catalog["slots"]
             if method == "Breed" and monsters[m][6] in variants and (m, i) not in bred]
if len(rows) < 1000 or len(unmatched) > 30:
    raise SystemExit(f"Incomplete wiki result ({len(rows)} combos). Keeping the previous combos.")
(root / "breeding.js").write_text("const breeding = " + json.dumps(rows, separators=(",", ":")) + ";\n", encoding="utf8")
print("Updated", len(rows), "breeding combos from", len(pages), "pages")
print("Workbook breeding slots with no wiki combo:", unmatched)
