"""Convert an OpenStreetMap XML city extract to app map and search data."""
import json, sys, xml.etree.ElementTree as ET
root=ET.parse(sys.argv[1]).getroot()
bounds=(28.635,30.839,28.655,30.863)
def inside(p): return bounds[0]<=p[0]<=bounds[2] and bounds[1]<=p[1]<=bounds[3]
nodes={n.attrib['id']:(round(float(n.attrib['lat']),6),round(float(n.attrib['lon']),6)) for n in root.findall('node')}
def tags(e): return {t.attrib['k']:t.attrib['v'] for t in e.findall('tag')}
lines=[]; places=[]
for w in root.findall('way'):
 d=tags(w); points=[nodes[nd.attrib['ref']] for nd in w.findall('nd') if nd.attrib['ref'] in nodes]
 if len(points)<2 or not any(map(inside,points)): continue
 h=d.get('highway')
 kind=('major' if h in {'trunk','primary','secondary','tertiary'} else 'road' if h in {'residential','unclassified','living_street','service'} else 'walk') if h else None
 if d.get('railway')=='rail': kind='rail'
 if d.get('waterway') in {'river','canal','stream'}: kind='waterline'
 if d.get('natural')=='water' or d.get('landuse') in {'farmland','grass','orchard'} or d.get('leisure')=='park':
  if points[0]==points[-1]: kind='water' if d.get('natural')=='water' else 'land'
 if kind:
  if kind in {'water','land'} and len(points)>850: continue
  if kind not in {'water','land'}:
   runs=[]; run=[]
   for a,b in zip(points,points[1:]):
    if inside(a) or inside(b):
     if not run: run.append(a)
     run.append(b)
    elif run: runs.append(run);run=[]
   if run:runs.append(run)
  else:runs=[points]
  lines.extend([kind,r] for r in runs)
 name=d.get('name:ar',d.get('name',''))
 if name and (h or d.get('place') not in (None,'town')):
  pos=next((p for p in points[len(points)//3:] if inside(p)),None)
  if pos: places.append([name,'شارع أو منطقة',*pos])
for n in root.findall('node'):
 d=tags(n); pos=nodes[n.attrib['id']]
 name=d.get('name:ar',d.get('name',''))
 if d.get('railway')=='station' and name=='مغاغة':
  places.append(['محطة قطار مغاغة','معلم على الخريطة',*pos])
 elif inside(pos) and name and 'amenity' in d: places.append([name,'معلم على الخريطة',*pos])
places.append(['وسط مغاغة','المدينة',28.646183,30.840812])
uniq={p[0]:p for p in places}
print(json.dumps({'lines':lines,'places':list(uniq.values())},ensure_ascii=False,separators=(',',':')))
