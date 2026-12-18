"""Run python msm/convert.py WORKBOOK PRIVATE_SAVE.json with a recalculated MSM workbook."""
import base64, datetime, json, re, sys, zipfile
from pathlib import Path
import xml.etree.ElementTree as ET
from pack_images import pack

root = Path(__file__).resolve().parent
save = Path(sys.argv[2]).resolve()
if save.suffix != '.json' or root.parent in save.parents or save.exists():
    sys.exit("Choose a new JSON file outside the site repository.")
z = zipfile.ZipFile(sys.argv[1])
def xml(name):
    return ET.fromstring(z.read('xl/'+name+'.xml'))

strings = [''.join(t.text or '' for t in a.findall('.//{*}t')) for a in xml('sharedStrings')]
rich = xml('richData/rdrichvalue')
rels = {a.get('Id'):a.get('Target') for a in ET.fromstring(z.read('xl/richData/_rels/richValueRel.xml.rels'))}
images = [rels[next(iter(a.attrib.values()))] for a in xml('richData/richValueRel')]
metadata = xml('metadata')
future = metadata.find('{*}futureMetadata')
values = metadata.find('{*}valueMetadata')
icons = {}
def value(c):
    if c.get('vm'):
        idx = int(values[int(c.get('vm'))-1][0].get('v'))
        rv = rich[int(future[idx].find('.//{*}rvb').get('i'))]
        path = images[int(rv[0].text)]
        key = Path(path).stem
        if key not in icons:
            raw = z.read('xl/media/'+Path(path).name)
            assert raw.startswith(b'\x89PNG')
            icons[key] = base64.b64encode(raw).decode()
        return key
    v = c.findtext('{*}v')
    if not v: return None
    t = c.get('t','n')
    if t == 's': return strings[int(v)]
    if t == 'b': return bool(int(v))
    if t == 'n': return int(v) if v.isdigit() else float(v)
    return v

tables = {}
for n in z.namelist():
    if n.startswith('xl/tables/table'):
        a = ET.fromstring(z.read(n))
        tables[a.get('name')] = list(map(int,re.findall(r'\d+',a.get('ref'))))
def rows(sheet):
    result = {}
    for row in xml(f'worksheets/sheet{sheet}').findall('.//{*}row'):
        result[int(row.get('r'))] = {c.get('r').rstrip('0123456789'):value(c) for c in row.findall('{*}c')}
    return result

data, progress = {}, {}
def table(name,cols):
    first,last = tables[name]
    return [[sheet[r].get(k) for k in cols] for r in range(first+1,last+1)]
def flag(key,v):
    if v is True or type(v) is int and v>0:
        assert key not in progress,key
        progress[key] = v
    return isinstance(v,bool)

sheet = rows(8)
for name,cols in [('Monsters','ABCDEFGHIJKLMNOP'),('Islands','ABCDEF'),('Times','ABCDEFGHIJKLMN'),
                  ('Element','ABCD'),('Class','FGH'),('Rarity','JKL'),('WubboxSizes','NOPQRS')]:
    data[name] = table(name,cols)
islands = {name:i for i,_,name,*rest in data['Islands']}
sheet = rows(9)
data['slots'] = table('MonsterIslands','ABCHIM')
sheet = rows(2)
checks = {}
for m,i,own,level,likes in table('Collection','OPEHI'):
    key = f'{m}.{i}'
    flag('owned.'+key,own)
    checks[m,i] = [flag('level.'+key,level),flag('likes.'+key,likes)]
for slot in data['slots']:
    slot.extend(checks.pop(tuple(slot[:2])))
assert not checks
data['boosts'] = [[i,*[flag(f'boost.{i}.{j}',v) for j,v in enumerate(opts)]] for i,*opts in table('IslandBoosts','XUVW')]
for number,name in [(3,'CostumeGrid'),(6,'WubboxGrid')]:
    sheet = rows(number)
    header,end = tables[name]
    cols = {k:islands[v] for k,v in sheet[header].items() if v in islands}
    assert len(cols)==(40 if number==3 else 15)
    data[name] = []
    for r in range(header+1,end+1):
        row = sheet[r]
        m,label = row['A'],row['D']
        eligible = [i for k,i in cols.items() if flag(f'{name}.{m}.{label}.{i}',row.get(k))]
        data[name].append([m,label,row.get('E') if number==3 else None,eligible])
sheet = rows(4)
data['events'] = [[m,method,v=='Available'] for m,method,v in table('AvailabilityEvents','ADE')]
data['checked'] = (datetime.datetime(1899,12,30)+datetime.timedelta(days=sheet[tables['AvailabilityEvents'][0]+1]['F'])).isoformat()+'Z'
sheet = rows(5)
data['targets'] = []
for m,i,method,url,base,active,ready in table('ZapTargets','JKFLNDI'):
    flag(f'active.{m}',active)
    data['targets'].append([m,i,method,url,base,flag(f'ready.{m}',ready)])
data['eggs'] = []
for m,key,done in table('ZapEggs','IJE'):
    flag(f'done.{key}',done)
    data['eggs'].append([m,key])
sheet = rows(10)
data['requirements'] = table('ZapRequirements','MKER')
# Preserve manual Delivered cells separately so users can restore automatic allocation.
first = tables['ZapRequirements'][0]
for c in xml('worksheets/sheet10').findall('.//{*}c'):
    if re.fullmatch(r'F\d+',c.get('r')) and c.find('{*}f') is None:
        j = int(c.get('r')[1:])-first-1
        if 0 <= j < len(data['requirements']):
            m,key,*_ = data['requirements'][j]
            progress[f'manual.{m}.{key}'] = value(c)
pack(root,icons)
(root/'catalog.js').write_text('const catalog = '+json.dumps(data,separators=(',',':'))+';\n',encoding='utf8')
save.write_text(json.dumps(dict(game='MSM',version=2,progress=progress),indent=2),encoding='utf8')
print(len(icons),'images,',len(progress),'saved values')
