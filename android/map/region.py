"""Build Maghagha village directory and a regional OSM road overlay."""
import html,json,re,sys,unicodedata,xml.etree.ElementTree as E
from collections import defaultdict
def norm(s):
 s=unicodedata.normalize('NFKC',s).translate(str.maketrans('أإآٱىة','اااايه'))
 return re.sub(r'[\u064B-\u065Fـ\s-]','',s)
def write(name,data): 
 with open(name,'w') as f:json.dump(data,f,ensure_ascii=False,separators=(',',':'))
coded=re.findall(r'<td>(2414\d\d)</td>\s*<td>([^<]+)</td>',open(sys.argv[1]).read())
assert [int(c) for c,n in coded]==list(range(241401,241443))
index=defaultdict(list); geonames={}
for l in open(sys.argv[2]):
 r=l.rstrip('\n').split('\t'); lat,lon=map(float,r[4:6])
 if r[6]!='P' or not(28.54<lat<28.78 and 30.60<lon<31.04):continue
 geonames[r[0]]=(lat,lon)
 for a in r[3].split(','):
  if re.search('[\u0600-\u06ff]',a):index[norm(a)].append(r[0])
aliases={
 '241402':['ابا','آبا الوقف','أبو الوقف'],'241404':['اشنين','أشنين الناصري'],
 '241405':['أطنية','إطنية','عزبة إطنية'],'241407':['قرية التحرير'],
 '241409':['شيخ زياد','الشيخ زايد','شيخ زايد','Sheikh Ziyad','El Sheikh Ziad'],
 '241410':['العباسية'],'241412':['برطباط','برطباط جبل'],'241419':['دهرط','دهرُوط'],
 '241420':['دهمور','دهمرو'],'241421':['دير الجرنس'],'241422':['زاوية الجدمي'],
 '241424':['شم البحرية','شم بحري'],'241425':['شم القبلية','شم قبلي'],
 '241426':['طنبدي','طمبدي','طمبدى','Tambadi'],'241428':['قفادة','قفاده'],'241432':['ملطية'],
 '241433':['منشأة لملوم'],'241434':['منشأة نيازي'],'241435':['ميانة','قرية ميانة'],
 '241437':['نزلة اولاد الشيخ'],'241438':['نزلة بلهاس'],'241441':['نزلة شيحة'],'241442':['التوفيق','قرية سبعة','التوفيق ٧']
}
display={'241404':'إشنين النصارى','241405':'أطنية','241414':'بني خالد','241415':'بني خلف','241416':'بني واللمس','241418':'حميدة الجندي','241422':'زاوية الجدامي','241426':'طنبدي','241428':'قفادة','241433':'منشأة لملوم','241434':'منشأة نيازي','241439':'نزلة بني خلف','241441':'نزلة شيحة','241442':'قرية ٧ التوفيق'}
# Matches from GeoNames alternate or transliterated names; OSM node is preferred if precise.
manual={'241405':'355424','241407':'433959','241430':'354601','241438':'351140','241440':'351137','241442':'12153352'}
osmOverrides={'241402':'10729839703','241409':'2718667345','241438':'768585070','241435':'2718667362'}
nodes={}; ways={}
for filename in sys.argv[3:]:
 root=E.parse(filename).getroot()
 for n in root.findall('node'):nodes[n.get('id')]=(float(n.get('lat')),float(n.get('lon')))
 for w in root.findall('way'):
  d={x.get('k'):x.get('v') for x in w.findall('tag')};h=d.get('highway','')
  if h.endswith('_link'):h=h[:-5]
  kind=('major' if h in {'motorway','trunk','primary','secondary','tertiary'} else 'road' if h in {'unclassified','residential','living_street'} else None)
  if d.get('waterway') in {'river','canal'}:kind='waterline'
  if d.get('railway')=='rail':kind='rail'
  if kind: ways[w.get('id')]=(kind,[nd.get('ref') for nd in w.findall('nd')])
villages=[]
for code,name in coded[1:]:
 name=html.unescape(name).strip()
 ids=index[norm(name)]; gid=manual.get(code) or (ids[0] if len(ids)==1 else None)
 p=geonames.get(gid)
 nid=osmOverrides.get(code); pt=nodes.get(nid)
 if pt and p and max(abs(pt[i]-p[i]) for i in (0,1))<.004:p=pt
 else:nid=None
 villages.append([display.get(code,name),'قرية · مركز مغاغة',*(list(p) if p else [None,None]),list(dict.fromkeys([name,*aliases.get(code,[])])),code,('osm/node/'+nid if nid else 'geonames/'+gid if gid else None)])
write('android/map/villages.json',villages)
anchors=[p[2:4] for p in villages if p[2] is not None]
roadbox=[28.55,30.62,28.735,30.94]
city=[28.635,30.839,28.655,30.863]
def inside(p,b):return b[0]<=p[0]<=b[2] and b[1]<=p[1]<=b[3]
def near_village(p):
 return any((p[0]-a)**2+(p[1]-b)**2<.007**2 for a,b in anchors)
def runs(points,ok):
 run=[]
 for a,b in zip(points,points[1:]):
  if ok(a) or ok(b):
   if not run:run.append(a)
   run.append(b)
  elif run:
   yield run;run=[]
 if run:yield run
def simplify(points,min_gap):
 out=[points[0]]
 for p in points[1:-1]:
  if max(abs(p[i]-out[-1][i]) for i in (0,1))>=min_gap:out.append(p)
 return out+[points[-1]] if points[-1]!=out[-1] else out
lines=[]
for kind,refs in ways.values():
 points=[nodes[id] for id in refs if id in nodes]
 def ok(p): return inside(p,roadbox) and not inside(p,city) and (kind!='road' or near_village(p))
 for run in runs(points,ok):
  points2=simplify(run,.00014 if kind!='road' else .00017)
  if len(points2)>1:lines.append([kind,[[round(x,5) for x in p] for p in points2]])
import gzip
with gzip.GzipFile('android/map/region-roads.json.gz','wb',mtime=0) as f:f.write(json.dumps(lines,separators=(',',':')).encode())
print('mapped',sum(p[2] is not None for p in villages),'of',len(villages),'villages;',len(lines),'road shapes;', [p[0] for p in villages if p[2] is None])
