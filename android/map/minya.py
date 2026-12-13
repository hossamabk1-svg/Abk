"""Build the offline gazetteer from CAPMAS SECTION_CODE HTML and the HDX geojson ZIP.
Usage: python3 android/map/minya.py capmas.html egy_admin_boundaries.geojson.zip
Inputs and attribution are listed in NOTICE.md.
"""
import html,json,math,re,sys,zipfile
from pathlib import Path
p=Path(__file__).resolve().parent
rows=dict(re.findall(r'<td>(24[0-9]{4})</td>\s*<td>([^<]+)</td>',Path(sys.argv[1]).read_text()))
sources=zipfile.ZipFile(sys.argv[2])
features=json.load(sources.open('egy_adminpoints.geojson'))['features']
pts={f['properties']['srcid']:f for f in features if f['properties']['srcid'] in rows and f['properties']['pcode'].startswith('EGY.017.')}
assert len(rows)==386 and set(rows)==set(pts)
districts={'2401':'المنيا','2402':'المنيا','2403':'المنيا','2404':'المنيا','2405':'المنيا','2406':'أبو قرقاص','2407':'ملوي','2408':'ملوي','2409':'دير مواس','2410':'سمالوط','2411':'سمالوط','2412':'مطاي','2413':'بني مزار','2414':'مغاغة','2415':'العدوة'}
old={r[5]:r for r in json.loads((p/'villages.json').read_text())}
def tidy(s):
 return ' '.join(html.unescape(s).replace('ـ','').split())
def alts(*args):return list(dict.fromkeys(x for x in args if x))
directory=[]
for code,name in rows.items():
 point=pts[code]; lng,lat=point['geometry']['coordinates']; pp=point['properties']; alternate=tidy(pp['name'])
 district=districts[code[:4]]; name=tidy(name)
 if name=='?':name='مدينة أبو قرقاص (الفكرية)' if code=='240601' else alternate
 group='city' if name.startswith('مدينة ') or code=='240601' else 'urban' if code[:4] in ('2401','2402','2403','2407') else 'village'
 tag={'city':'مدينة','urban':'حي أو شياخة','village':'قرية أو تجمع'}[group]+' · مركز '+district
 prior=old.get(code); source='HDX/'+pp['pcode']
 if prior:
  name=prior[0]; alias=alts(*prior[4],name,alternate)
  if prior[2] is not None and prior[3] is not None:lat,lng=prior[2:4];source=prior[6]
 else:
  alias=alts(name,alternate,re.sub(r'^(مدينة|مدينه|قرية|قريه|شياخة|شياخه)\s+','',name),re.sub(r'^(مدينة|مدينه|قرية|قريه|شياخة|شياخه)\s+','',alternate))
 if code=='240601':alias+=['أبو قرقاص','الفكرية','أبوقرقاص']
 if code=='240701': name='قسم أول ملوي';alias+=['ملوي أول']
 if code=='240702': name='قسم ثان ملوي'
 if code=='240703': name='قسم ثالث ملوي'
 if code=='240704': name='قسم رابع ملوي'
 assert re.search('[\u0600-\u06ff]',name), (code,name)
 assert 26.8<lat<29.1 and 28.0<lng<32.5,(code,lat,lng)
 directory.append([name,tag,round(lat,6),round(lng,6),alias,code,source,district,group])
def city(name,src,district):
 f=next(f for f in features if f['properties']['srcid']==src and f['properties']['level']==2 and f['properties']['pcode'].startswith('EGY.017.'))
 lng,lat=f['geometry']['coordinates']
 return [name,'مدينة · محافظة المنيا',round(lat,6),round(lng,6),[district],src,f['properties']['pcode'],district,'city']
directory+= [city('مدينة المنيا','2401','المنيا'),city('مدينة ملوي','2407','ملوي')]
cairo=[
 ['القاهرة','سفر بين المحافظات · نقطة عامة',30.06263,31.24967,['القاهره','Cairo','العاصمة'],'cairo','GeoNames/360630','القاهرة','travel'],
 ['ميدان التحرير','سفر للقاهرة · وسط البلد',30.04533,31.23539,['التحرير القاهرة','وسط البلد','Tahrir'],'tahrir','GeoNames/6955473','القاهرة','travel']
]
area={'Minya':'المنيا','Cairo':'القاهرة','Beni Suef':'بني سويف','Giza':'الجيزة','Fayoum':'الفيوم'}
def simplify(coords,eps=.003):
 if len(coords)<3:return coords
 a,b=coords[0],coords[-1];dx,dy=b[0]-a[0],b[1]-a[1];den=dx*dx+dy*dy
 def dist(p):
  t=0 if not den else min(1,max(0,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/den))
  return math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t)
 v,i=max((dist(p),i) for i,p in enumerate(coords[1:-1],1))
 return simplify(coords[:i+1],eps)[:-1]+simplify(coords[i:],eps) if v>eps else [a,b]
polys=[]
for f in json.load(sources.open('egy_admin1.geojson'))['features']:
 n=f['properties']['adm1_name']
 if n not in area: continue
 g=f['geometry'];parts=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
 for poly in parts:
  if len(poly[0])<70:continue
  ring=[[round(lat,5),round(lng,5)] for lng,lat in simplify(poly[0])]
  if len(ring)>=5:polys.append([area[n],ring])
(p/'minya-directory.json').write_text(json.dumps({'places':directory,'cairo':cairo,'outline':polys},ensure_ascii=False,separators=(',',':'))+'\n')
print('CAPMAS codes:',len(rows),'searchable Minya entries:',len(directory),'by type:',{t:sum(p[8]==t for p in directory) for t in ['village','urban','city']},'overview outlines:',len(polys))
