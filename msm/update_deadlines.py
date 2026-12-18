"""Refresh compact first-zap durations from the wiki. Python 3, no dependencies."""
import json
import re
from pathlib import Path
from urllib.parse import urlencode, unquote
from urllib.request import Request, urlopen

root = Path(__file__).resolve().parent
catalog = json.loads((root / "catalog.js").read_text().split("=",1)[1].strip().rstrip(";"))
names = {unquote(url.split("/")[-1]).replace("_"," "):mid
         for mid,iid,method,url,base,_ in catalog["targets"]
         if iid in (10,16) and not base and method=="Zap"}
durations = {}
for start in range(0,len(names),12):
    params = dict(action="query",prop="revisions",rvprop="content",rvslots="main",
                  titles="|".join(list(names)[start:start+12]),format="json")
    req = Request("https://mysingingmonsters.fandom.com/api.php?"+urlencode(params),
                  headers={"User-Agent":"MSM collection tracker / wiki inventory refresh"})
    with urlopen(req,timeout=30) as response:
        pages = json.load(response)["query"]["pages"]
    for page in pages.values():
        source = page["revisions"][0]["slots"]["main"]["*"]
        match = re.search(r"allotted time to fill [^\n.]{1,120}?\bis (\d+) days?",source,re.I)
        if match:
            durations[names[page["title"]]] = int(match[1])
        else:
            print(page["title"], [s[:160] for s in source.splitlines() if "days" in s][:2])
if len(durations)!=len(names) or not durations or not all(0<n<=60 for n in durations.values()):
    raise SystemExit("Incomplete wiki result. Keeping the previous limits.")
(root/"deadlines.js").write_text("const zapDays = "+json.dumps(durations,sort_keys=True)+";\n")
print("Updated",len(durations),"first-zap timers")
