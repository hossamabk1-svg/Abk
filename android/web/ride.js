'use strict';
const $=id=>document.getElementById(id),shell=$('shell'),sheet=$('sheet'),nav=$('nav');
const icons={
  search:'<circle cx="10.5" cy="10.5" r="5.8"/><path d="m15 15 5 5"/>',
  home:'<path d="m3 10 9-7 9 7v10H5V10m5 10v-6h4v6"/>',
  activity:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  user:'<circle cx="12" cy="8" r="3.4"/><path d="M4 20c0-4 3-6 8-6s8 2 8 6"/>',
  pin:'<path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  map:'<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2Zm6-2v16m6-14v16"/>',
  dot:'<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  square:'<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>',
  back:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
  car:'<path d="m4 11 2-5h12l2 5M4 11h16v7H4Zm2 7v2m12-2v2M7 14h2m6 0h2"/>',
  moto:'<circle cx="6" cy="16" r="3"/><circle cx="18" cy="16" r="3"/><path d="M8 16h5l3-8h-3M9 10h4l-3 4"/>',
  travel:'<path d="m5 10 2-5h10l2 5m-14 0h14v8H5Zm2 8v2m10-2v2M8 14h2m4 0h2"/>',
  delivery:'<path d="m4 7 8-4 8 4v10l-8 4-8-4Zm0 0 8 4 8-4m-8 4v10m-4-16 8 4"/>',
  cash:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.4"/>'
};
function icon(name,size=20){const w=make('span');w.setAttribute('aria-hidden','true');w.innerHTML='<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';return w;}
function make(tag,cls,label){const n=document.createElement(tag);if(cls)n.className=cls;if(label!=null)n.textContent=label;return n;}
function box(cls,...kids){const n=make('div',cls);n.append(...kids);return n;}
function button(label,cls,handler,iconName){const b=make('button',cls);b.type='button';if(iconName)b.append(icon(iconName));if(label)b.append(document.createTextNode(label));b.onclick=async()=>{if(b.disabled)return;try{await handler();}catch(e){toast(e.message||'حصل خطأ، جرّب تاني.');}};return b;}
function iconBox(name){return box('iconbox',icon(name));}
const statuses={requested:'بندور على سائق',accepted:'السائق في الطريق ليك',arrived:'السائق وصل',active:'في الطريق للوجهة',completed:'المشوار خلص',cancelled:'المشوار اتلغى'};
const isCurrent=t=>['requested','accepted','arrived','active'].includes(t.status);
const order=['requested','accepted','arrived','active','completed'];
const roleName={rider:'العميل',driver:'السائق',admin:'الإدارة'};
const vehicles=[
 ['car','مشوار عادي','سيارة خاصة · حتى ٤ ركاب','car'],
 ['moto','مشوار موتوسيكل','راكب واحد','moto'],
 ['travel','مشوار سفر','رحلات خارج المدينة','travel'],
 ['delivery','مشوار توصيل','طرود وأغراض صغيرة','delivery']
];
const center=[28.6465,30.8432];
const minyaPlaces=MINYA_DIRECTORY.places,cairoPlaces=MINYA_DIRECTORY.cairo;
const mappedPlaces=[...CITY_MAP.places,...minyaPlaces,...cairoPlaces];
const cairoArea=p=>!!p&&p.lat>=29.88&&p.lat<=30.22&&p.lng>=31.17&&p.lng<=31.66;
const tripServices=(a,b)=>cairoArea(a)!==cairoArea(b)?vehicles.filter(v=>v[0]==='travel'):vehicles;
const distanceKm=(a,b)=>{const r=Math.PI/180,x=Math.sin((a.lat-b.lat)*r*.5)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((a.lng-b.lng)*r*.5)**2;return 12742*Math.asin(Math.sqrt(Math.min(1,x)));};
const seed={lat:28.646183,lng:30.840812,label:'وسط مغاغة'};
const connected=window.ABK_APP||null;
const state={screen:connected?'login':'home',role:connected?.role||'rider',token:'',loginMode:'password',driverRequests:[],profile:null,from:{...seed},to:null,pick:'to',pending:null,pickLabel:'',query:'',villageOnly:false,centerFilter:'',cairoOnly:false,searchFor:'to',driverPosition:null,deskFilter:'all',reviewFilter:'all',quotes:{},service:'car',key:null,rides:[],activeId:null,busy:false};
const money=n=>new Intl.NumberFormat('ar-EG').format(n)+' ج.م.';
async function request(p,d){
 if(!connected)return abkOfflineRequest(p,state.role,d);
 let response;
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),50000);
 try{
   response=await fetch(connected.origin+'/api/pilot'+p,{method:d?'POST':'GET',headers:{...(state.token?{Authorization:'Bearer '+state.token}:{}),...(d?{'Content-Type':'application/json'}:{})},body:d?JSON.stringify(d):undefined,signal:c.signal,credentials:'omit',redirect:'error',cache:'no-store'});
 }catch(e){throw Error('السيرفر التجريبي مش متاح دلوقتي. اتأكد من الإنترنت وجرب تاني.');}
 finally{clearTimeout(timer);}
 let body;try{body=await response.json();}catch{throw Error('السيرفر التجريبي لسه بيبدأ. جرّب تاني.');}
 if(!response.ok)throw Error(body.error||'الطلب ما تمش');
 return body;
}
let noticeTimer;
function confirmAction(title,apply){
 const existing=$('abk-confirm');if(existing)existing.remove();
 const overlay=box('confirmOverlay');overlay.id='abk-confirm';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label',title);
 const close=()=>overlay.remove();
 const back=button('رجوع','light',close);
 const go=button('تأكيد','big',async()=>{close();await apply();});
 overlay.append(box('confirmPanel',make('h2','',title),box('row',back,go)));
 shell.append(overlay);back.focus();
 overlay.onkeydown=e=>{if(e.key==='Escape')close();};
}
function toast(msg){clearTimeout(noticeTimer);$('notice').textContent=msg;$('notice').hidden=false;noticeTimer=setTimeout(()=>$('notice').hidden=true,3800);}
const map=L.map('map',{zoomControl:false,attributionControl:true,minZoom:7,maxZoom:19,maxBounds:[[26.9,28.9],[30.55,32.15]],maxBoundsViscosity:.8,preferCanvas:true}).setView(center,15);
map.attributionControl.remove();
const provinces=L.layerGroup().addTo(map),terrain=L.layerGroup().addTo(map), overlay=L.layerGroup().addTo(map), villageLabels=L.layerGroup(),cityLabels=L.layerGroup();
const provinceShapes=MINYA_DIRECTORY.outline.map(([name,ring])=>L.polygon(ring,{color:'#9cae9c',weight:1,fillColor:'#e3e9df',fillOpacity:.6,interactive:false}).addTo(provinces));
const lines=[...REGION_ROADS,...CITY_MAP.lines], terrainLayers=[];
const night={land:'#273139',water:'#253b4b',waterline:'#435b70',walk:'#3a444d',road:'#3b4652',major:'#657485',rail:'#7b8896'};
const styles={land:{fillColor:'#cee1c3',fillOpacity:.8,stroke:false},water:{fillColor:'#b7d9e3',fillOpacity:.9,stroke:false},waterline:{color:'#a0cdd9',weight:3},walk:{color:'#d1d6c9',weight:1},road:{color:'#fff',weight:2.4},major:{color:'#e0c58f',weight:4},rail:{color:'#909a8c',weight:1.5,dashArray:'4 3'}};
for(const kind of Object.keys(styles))for(const row of lines)if(row[0]===kind){
 const layer=(kind==='land'||kind==='water'?L.polygon:L.polyline)(row[1],{...styles[kind],interactive:false}).addTo(terrain);
 terrainLayers.push([kind,layer]);
}
for(const p of [...minyaPlaces,...cairoPlaces]){
  const city=['city','travel'].includes(p[8]);
  const title=make('span','villageLabel'+(city?' cityLabel':''),p[0].replace(/^مدينة /,''));
  L.marker([p[2],p[3]],{interactive:false,keyboard:false,icon:L.divIcon({className:'villageMarker',html:title,iconSize:[0,0]})}).addTo(city?cityLabels:villageLabels);
}
function villageVisibility(){
 const z=map.getZoom(),bounds=map.getBounds();
 const cities=z>=8&&z<=15, villages=z>=12&&z<=16;
 if(cities&&!map.hasLayer(cityLabels))map.addLayer(cityLabels);
 else if(!cities&&map.hasLayer(cityLabels))map.removeLayer(cityLabels);
 if(villages&&!map.hasLayer(villageLabels))map.addLayer(villageLabels);
 else if(!villages&&map.hasLayer(villageLabels))map.removeLayer(villageLabels);
 if(z<13&&!map.hasLayer(provinces))map.addLayer(provinces);
 else if(z>=13&&map.hasLayer(provinces))map.removeLayer(provinces);
}
map.on('zoomend',villageVisibility);
// Local overview only: offline roads have no turn restrictions or traffic feed.
const roadDist=(a,b)=>Math.hypot(a[0]-b[0],(a[1]-b[1])*.88);
let roadGraph, lastRoadKey, lastRoadPath;
function routePreview(from,to){
 const start=[from.lat,from.lng],end=[to.lat,to.lng],key=JSON.stringify([start,end]);
 if(lastRoadKey===key)return lastRoadPath;
 lastRoadKey=key;lastRoadPath=null;
 if(!roadGraph){
  const nodes=new Map(),node=p=>{
   const k=p.map(n=>Number(n).toFixed(6)).join(',');
   if(!nodes.has(k))nodes.set(k,{p,edges:[]});
   return nodes.get(k);
  };
  for(const [kind,points] of lines)if(kind==='road'||kind==='major'){
   for(let i=1;i<points.length;i++){
    const a=node(points[i-1]),b=node(points[i]);if(a===b)continue;
    const d=roadDist(a.p,b.p);a.edges.push([b,d]);b.edges.push([a,d]);
   }
  }
  roadGraph=[...nodes.values()];
 }
 const closest=(p)=>{
  let result=null,best=.0025;
  for(const n of roadGraph){const d=roadDist(p,n.p);if(d<best){best=d;result=n;}}
  return result;
 };
 const a=closest(start),b=closest(end);if(!a||!b||a===b)return null;
 const heap=[],push=entry=>{
  let i=heap.length;heap.push(entry);
  while(i>0){const p=(i-1)>>1;if(heap[p][0]<=entry[0])break;heap[i]=heap[p];i=p;}
  heap[i]=entry;
 },pop=()=>{
  const top=heap[0],tail=heap.pop();if(!heap.length)return top;
  let i=0;
  while(i*2+1<heap.length){
   let c=i*2+1;if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++;
   if(tail[0]<=heap[c][0])break;heap[i]=heap[c];i=c;
  }
  heap[i]=tail;return top;
 };
 const g=new Map([[a,0]]),parents=new Map();
 push([roadDist(a.p,b.p),a,0]);
 while(heap.length){
  const [,n,dist]=pop();if(dist!==g.get(n))continue;
  if(n===b){
   if(dist>roadDist(start,end)*2.4)return null;
   const out=[end];let at=b;
   while(at){out.push(at.p);at=parents.get(at);}
   out.push(start);lastRoadPath=out.reverse();return lastRoadPath;
  }
  for(const [next,w] of n.edges){
   const d=dist+w;if(d>=(g.get(next)??Infinity))continue;
   g.set(next,d);parents.set(next,n);push([d+roadDist(next.p,b.p),next,d]);
  }
 }
 return null;
}
let lastMode=false;
let mapStamp;
function drawMap(){
 const owns=t=>state.role==='driver'&&t.driverId===state.profile?.id&&['accepted','arrived','active'].includes(t.status);
 const tracked=state.screen==='track'?state.rides.find(t=>t.id===state.activeId):state.screen==='home'&&state.role==='driver'?state.rides.find(owns):null;
 const pickupFocus=tracked&&owns(tracked)&&tracked.status!=='active';
 const from=tracked?tracked.from:state.role==='driver'?null:state.from,to=pickupFocus?null:tracked?tracked.to:state.role==='driver'?null:state.to;
 const hint=state.screen==='pick'?state.pending:null;
 const showPins=['home','pick','options','track'].includes(state.screen);
 const isRiderMap=state.role==='rider'&&['options','track'].includes(state.screen);
 const correctRole=state.role;
 if(lastMode!==isRiderMap){
  lastMode=isRiderMap;
  for(const shape of provinceShapes)shape.setStyle(isRiderMap?{color:'#647687',fillColor:'#2c3944'}:{color:'#9cae9c',fillColor:'#e3e9df'});
  for(const [kind,layer] of terrainLayers){
   const paint=isRiderMap?(kind==='land'||kind==='water'?{fillColor:night[kind]}:{color:night[kind]}):styles[kind];
   layer.setStyle(paint);
  }
 }
 const fresh=JSON.stringify([correctRole,state.screen,from,to,hint,tracked?.location,state.driverPosition,state.pickLabel,sheet.clientHeight,innerWidth,innerHeight]);
 if(fresh===mapStamp)return;mapStamp=fresh;
 overlay.clearLayers();
 const coords=p=>[p.lat,p.lng];
 const marker=(p,text,mode='')=>L.marker(coords(p),{interactive:false,keyboard:false,icon:L.divIcon({className:'route-pin '+mode,html:text,iconSize:[24,24],iconAnchor:[12,12]})}).addTo(overlay);
 const preview=isRiderMap&&from&&to?routePreview(from,to):null;
 const route=from&&to?(preview||[coords(from),coords(to)]):null;
 if(showPins&&route&&isRiderMap)L.polyline(route,{weight:7,color:'#101821',opacity:.89,interactive:false,className:'rideRouteOutline'}).addTo(overlay);
 if(showPins&&route)L.polyline(route,{weight:isRiderMap?4:3,color:isRiderMap?'#eff7ff':'#273b2a',dashArray:preview?null:'5 7',opacity:.95,interactive:false,className:'rideRoute'}).addTo(overlay);
 if(showPins&&from)marker(from,'●',pickupFocus?'customerPickup':'');
 if(showPins&&to)marker(to,'■','dest');
 if(isRiderMap){
  const hud=$('routeHud');hud.hidden=false;
  const dest=box('destinationChip',iconBox('pin'),box('grow',make('small','',preview?'المسار التقريبي':'خط تقريبي مباشر'),make('strong','',to?.label||'الوجهة')));
  const back=button('','mapBack',()=>state.screen==='track'?open('home'):search('to'),'back');back.setAttribute('aria-label','رجوع من الخريطة');
  hud.replaceChildren(dest,back);
 }else $('routeHud').hidden=true;
 if(hint)marker(hint,'+','driver');
 if(tracked?.location&&state.role!=='driver')marker(tracked.location,isRiderMap?icon('car',16):'◉','driver');
 if(pickupFocus&&state.driverPosition){
  marker(state.driverPosition,icon('car',16),'driver');
  L.polyline([coords(state.driverPosition),coords(from)],{color:'#526e31',weight:3,dashArray:'7 6',interactive:false}).addTo(overlay);
 }
 requestAnimationFrame(()=>{
  if(innerWidth<650){
   const top=sheet.getBoundingClientRect().top;
   $('map').style.bottom=Math.max(0,innerHeight-Math.max(130,top+10))+'px';
  }else $('map').style.bottom='';
  map.invalidateSize({pan:false});
  if(state.screen==='pick'){
   if(hint)map.panInside(coords(hint),{padding:[30,32],animate:false});
  }else if(pickupFocus){
   if(state.driverPosition)map.fitBounds([coords(from),coords(state.driverPosition)],{maxZoom:17,padding:[36,37],animate:false});
   else map.setView(coords(from),16,{animate:false});
  }
  else if(showPins&&route){map.fitBounds(route,{maxZoom:17,paddingTopLeft:isRiderMap?[34,85]:[54,45],paddingBottomRight:[34,31],animate:false});}
  else if(state.screen==='home')map.setView(center,15,{animate:false});
  villageVisibility();
 });
}
map.on('click',({latlng})=>{
 if(state.screen!=='pick')return;
 const near=mappedPlaces.find(p=>Math.hypot(p[2]-latlng.lat,p[3]-latlng.lng)<.00016);
 state.pending={lat:+latlng.lat.toFixed(6),lng:+latlng.lng.toFixed(6),label:state.pick==='driver'?'موقعي على الخريطة':(state.pickLabel||near?.[0]||(state.pick==='from'?'نقطة ركوب على الخريطة':'وجهة على الخريطة'))};
 render();
});
function heading(title,lead,back){
 const h=box('head',box('',make('p','kicker',lead),make('h1','',title)));
 if(back){const b=button('','back',back,'back');b.setAttribute('aria-label','رجوع');h.append(b);}
 return h;
}
function open(view){state.screen=view;render();}
function search(kind='to',villages=false,cairo=false){state.searchFor=kind;state.query='';state.villageOnly=villages;state.centerFilter='';state.cairoOnly=cairo;open('search');}
function chooseMap(kind,label='',initial=null){
 state.pick=kind;state.pickLabel=label;
 const current=initial||(kind==='driver'?state.driverPosition:state[kind]);
 state.pending=current?{...current}:null;
 open('pick');if(current)map.setView([current.lat,current.lng],kind==='driver'?15:16,{animate:false});
}
function renderHome(){
 if(state.role!=='rider')return renderDesk();
 const h=heading('رايح فين؟','مغاغة · المنيا');h.append(make('span','tag','وضع التجربة'));
 const existing=state.rides.find(isCurrent);
 const find=button('إلى أين؟','searchButton',()=>search('to'),'search');
 const nearby=button('محطة قطار مغاغة','place',()=>choose('to',asPoint(CITY_MAP.places.find(p=>p[0]==='محطة قطار مغاغة'))),'pin');
 const go=existing?button(statuses[existing.status]+' · تفاصيل المشوار','big accent',()=>{state.activeId=existing.id;open('track');}):nearby;
 const villages=button('مدن وقرى المنيا','light',()=>search('to',true),'map');
 sheet.append(h,box('stack',existing?go:find,existing?find:box('row quick',go,villages)));
 if(!existing)sheet.append(button('السفر إلى القاهرة','light cairoShortcut',()=>search('to',false,true),'travel'));
 const recent=recentPlaces();
 if(!existing&&recent.length){
  const quick=box('recentPlaces',make('h2','','وجهاتك الأخيرة'));
  for(const p of recent)quick.append(button(p.label,'place recentPlace',()=>choose('to',{...p}),'pin'));
  sheet.append(quick);
 }
 sheet.append(make('p','footerNote','مواعيد وأسعار المحاكاة فقط'));
}
function recentPlaces(){
 const out=[],seen=new Set();
 for(const t of state.rides){
  const p=t.to;
  if(t.status!=='completed'||!p?.label||!Number.isFinite(p.lat)||!Number.isFinite(p.lng))continue;
  const key=p.lat.toFixed(5)+','+p.lng.toFixed(5);
  if(seen.has(key))continue;
  seen.add(key);out.push(p);
  if(out.length===3)break;
 }
 return out;
}
function asPoint(p){return {lat:p[2],lng:p[3],label:p[0]};}
const norm=s=>s.normalize('NFKC').replace(/[\u064B-\u065F\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').trim().toLowerCase();
function renderSearch(){
 const fromField=make('input','field');fromField.placeholder='مكان الركوب';fromField.setAttribute('aria-label','مكان الركوب');fromField.value=state.searchFor==='from'?state.query:state.from.label;
 const toField=make('input','field');toField.placeholder='اختار وجهتك';toField.setAttribute('aria-label','الوجهة');toField.value=state.searchFor==='to'?state.query:state.to?.label||'';
 const items=box('places');
 let limit=30;
 const toggle=button('مدن وقرى المنيا','filter',()=>{state.villageOnly=!state.villageOnly;state.cairoOnly=false;limit=30;show();});
 const cairoButton=button('السفر للقاهرة','filter',()=>{state.cairoOnly=!state.cairoOnly;state.villageOnly=false;limit=30;show();});
 const centerSelect=make('select','field');centerSelect.setAttribute('aria-label','مركز داخل المنيا');
 for(const name of ['','العدوة','مغاغة','بني مزار','مطاي','سمالوط','المنيا','أبو قرقاص','ملوي','دير مواس']){
  const option=make('option','',name||'كل مراكز المنيا');option.value=name;centerSelect.append(option);
 }
 centerSelect.value=state.centerFilter;
 centerSelect.onchange=()=>{state.centerFilter=centerSelect.value;state.villageOnly=true;state.cairoOnly=false;limit=30;show();};
 const show=()=>{
  const text=norm(state.query),preferred=['الشيخ زياد','طنبدي','محطة قطار مغاغة','شارع الجمهورية','شارع صلاح سالم','وسط مغاغة'];
  cairoButton.hidden=state.searchFor==='from';cairoButton.setAttribute('aria-pressed',String(state.cairoOnly));
  centerSelect.hidden=state.cairoOnly;
  const all=state.cairoOnly?cairoPlaces:state.villageOnly||state.centerFilter?minyaPlaces.filter(p=>!state.centerFilter||p[7]===state.centerFilter):[...minyaPlaces,...CITY_MAP.places,...(state.searchFor==='to'?cairoPlaces:[])];
  const score=p=>Math.min(...[p[0],...(p[4]||[])].map(x=>{const v=norm(x);return v===text?0:v.startsWith(text)?1:v.includes(text)?2:9;}));
  const matches=text?all.filter(p=>score(p)<9).sort((a,b)=>score(a)-score(b)):
   (state.villageOnly||state.centerFilter||state.cairoOnly)?[...all].sort((a,b)=>Number(b[8]==='city')-Number(a[8]==='city')||a[0].localeCompare(b[0],'ar')):
    preferred.map(s=>all.find(p=>norm(p[0])===norm(s))).filter(Boolean);
  items.replaceChildren();
  toggle.setAttribute('aria-pressed',String(state.villageOnly));
  if(!matches.length)items.append(make('p','empty','مفيش نتيجة في النطاق ده. جرّب مركز تاني أو اختار نقطة على الخريطة.'));
  for(const p of matches.slice(0,limit)){
   const located=Number.isFinite(p[2])&&Number.isFinite(p[3]);
   const b=button('','place',()=>located?choose(state.searchFor,asPoint(p)):chooseMap(state.searchFor,p[0]));
   const sub=located?p[1]+(p[8]?' · نقطة تقريبية':''):p[1]+' · حدد موقعها على الخريطة';
   b.append(iconBox('pin'),box('grow',make('strong','',p[0]),make('small','muted',sub)));items.append(b);
  }
  if(matches.length>limit)items.append(button('عرض المزيد','light',()=>{limit+=30;show();}));
  mapButton.textContent=state.searchFor==='from'?'حدد مكان الركوب على الخريطة':'حدد الوجهة على الخريطة';
 };
 const mapButton=button('','light',()=>chooseMap(state.searchFor,'',state.cairoOnly?asPoint(cairoPlaces[0]):null),'map');
 for(const [el,key] of [[fromField,'from'],[toField,'to']]){
  el.onfocus=()=>{if(state.searchFor!==key){state.searchFor=key;state.query='';state.cairoOnly=false;limit=30;el.select();show();}};
  el.oninput=()=>{state.searchFor=key;state.query=el.value;limit=30;show();};
  el.onkeydown=e=>{if(e.key==='Enter'){const first=items.querySelector('button');first?.click();}};
 }
 const fields=box('stack',box('row',iconBox('dot'),fromField),box('row',iconBox('square'),toField),mapButton);
 sheet.append(heading('خطط لمشوارك','نقطة الركوب والوجهة',()=>open('home')),fields,box('row filterRow',toggle,cairoButton),centerSelect,items);show();
}
async function choose(kind,point){
 state[kind]=point;state.quotes={};state.key=null;
 if(state.to&&state.from)await getOptions();else search('to');
}
function renderPick(){
 const driver=state.pick==='driver',from=state.pick==='from';
 const h=heading(driver?'حدد موقعك':from?'حدد مكان الركوب':'حدد الوجهة',state.pickLabel||'اضغط على الخريطة',()=>driver?open('home'):search(state.pick));
 const b=button(driver?'احفظ موقعي':from?'تأكيد مكان الركوب':'تأكيد الوجهة','big',()=>{
  if(driver){state.driverPosition={...state.pending};open('home');}
  else return choose(state.pick,state.pending);
 });
 b.disabled=!state.pending;
 sheet.append(h,box('stack',make('p','muted',state.pending?.label||'اضغط على نقطة لتحديدها'),b));
}
let quoteEpoch=0;
async function getOptions(){
 const epoch=++quoteEpoch, from=state.from, to=state.to;
 const allowed=tripServices(from,to);
 if(allowed.length===1)state.service='travel';
 else if(state.service==='travel')state.service='car';
 state.busy=true; open('options');
 try {
  const result=await Promise.allSettled(allowed.map(async ([id])=>[id,await request('/quotes',{from,to,service:id})]));
  if(epoch!==quoteEpoch||state.from!==from||state.to!==to)return;
  state.quotes=Object.fromEntries(result.filter(r=>r.status==='fulfilled').map(r=>r.value));
  const first=Object.keys(state.quotes)[0];
  if(!first){toast('السعر مش متاح دلوقتي. جرّب تحسبه تاني.');return;}
  if(!state.quotes[state.service])state.service=first;
  state.key=abkDemoUuid();
 }finally{if(epoch===quoteEpoch){state.busy=false;if(state.screen==='options')render();}}
}
async function book(){
 if(state.busy||!state.quotes[state.service]||!state.key)return;
 state.busy=true;render();
 try{
  const t=await request('/rides',{quoteId:state.quotes[state.service].id,key:state.key});
  state.rides=[t,...state.rides.filter(x=>x.id!==t.id)];state.activeId=t.id;open('track');
 }finally{state.busy=false;render();}
}
function renderOptions(){
 const q=state.quotes[state.service];
 const [,title,note,vehicleIcon]=vehicles.find(v=>v[0]===state.service)||vehicles[0];
 const h=box('head checkoutHeading',box('',make('p','kicker',cairoArea(state.to)?'سفر من المنيا إلى القاهرة':'مشوار · المنيا'),make('h1','','اختار مشوارك')),make('span','tag','نسخة تجريبية'));
 const chosen=box('chosenRide',box('chosenVehicle',icon(vehicleIcon,35)),
   box('grow',make('strong','chosenTitle',title),make('p','muted',note),make('small','estimate',q?q.minutes+' د · '+q.km+' كم تقديريًا':'الوقت والمسافة بعد حساب السعر')),
   make('strong','chosenFare',q?money(q.price):'—'));
 const list=box('vehicleRail');list.setAttribute('role','group');list.setAttribute('aria-label','اختيارات المشوار');
 for(const [id,name,,key] of tripServices(state.from,state.to)){
  const b=button('','vehicleChip',()=>{state.service=id;render();});const one=state.quotes[id];
  b.setAttribute('aria-pressed',String(id===state.service));b.disabled=state.busy||!one;
  b.append(icon(key,19),box('',make('strong','',name),make('span','',one?money(one.price):(state.busy?'…':'غير متاح'))));list.append(b);
 }
 const price=button(state.busy?'بنحسب السعر…':q?'تأكيد الطلب · '+money(q.price):'احسب السعر تاني','big',q?book:getOptions);price.disabled=state.busy;
 const pay=box('row payment',iconBox('cash'),box('grow',make('strong','','نقدي تجريبي'),make('p','muted','مفيش خصم حقيقي من حسابك')));
 const edit=box('row pickupAdjustment',button('ظبّط مكان الركوب','light',()=>chooseMap('from',state.from.label,state.from),'pin'),button('ظبّط الوجهة','light',()=>chooseMap('to',state.to.label,state.to),'pin'));
 sheet.append(h,chosen,list,edit,box('checkoutBar riderCheckout',pay,price));
}
async function refresh(){state.rides=await request('/rides');}
async function act(t,action,pin){
 if(state.busy)return;state.busy=true;
 try{await request('/rides/'+t.id+'/action',{action,pin});await refresh();render();}finally{state.busy=false;}
}
async function position(t){await request('/rides/'+t.id+'/location',{lat:t.from.lat+.001,lng:t.from.lng+.001});await refresh();render();}
function progress(t){
 const bar=box('stepbar');bar.setAttribute('aria-hidden','true');const i=order.indexOf(t.status);
 for(let n=0;n<order.length;n++)bar.append(make('i',n<i?'done':n===i?'now':''));
 return bar;
}
function routeSummary(t){
 return box('routeSummary',
  box('routeStop',iconBox('dot'),box('grow',make('small','muted','الركوب'),make('strong','',t.from.label||'منطقة الركوب'))),
  box('routeStop',iconBox('square'),box('grow',make('small','muted','الوجهة'),make('strong','',t.to.label||'منطقة الوجهة'))));
}
function driverDistance(t){
 if(!state.driverPosition||!t.from)return null;
 const km=distanceKm(state.driverPosition,t.from);
 if(t.status==='requested')return (km<1?'أقل من ١ كم':Math.max(1,Math.round(km))+' كم')+' تقريبًا لمنطقة الركوب';
 return (km<1?Math.round(km*1000)+' م':km.toFixed(1)+' كم')+' مسافة مباشرة لدبوس الركوب';
}
function locateDriver(){
 const manual=()=>chooseMap('driver');
 if(!navigator.geolocation){manual();return;}
 navigator.geolocation.getCurrentPosition(({coords})=>{
  if(state.role!=='driver')return;
  state.driverPosition={lat:coords.latitude,lng:coords.longitude,label:'موقعي الحالي'};render();
 },()=>{toast('الموقع التلقائي مش متاح. حدد مكانك على الخريطة.');manual();},{enableHighAccuracy:true,maximumAge:10000,timeout:7000});
}
function details(t){
 const card=box('tripCard',box('row apart',make('strong','',statuses[t.status]),make('strong','price',money(t.price))),
  routeSummary(t),progress(t));
 if(Number.isFinite(t.km)&&Number.isFinite(t.minutes))card.append(make('p','muted',t.km+' كم · '+t.minutes+' د تقديريًا'));
 if(t.driverName&&state.role!=='driver')card.append(box('line',iconBox('car'),box('',make('strong','',t.driverName),make('p','muted','حساب سائق تجريبي'))));
 if(t.pin){const pin=make('strong','pin',t.pin);pin.id='booking-pin';card.append(box('line',box('grow',make('strong','','رمز بدء المشوار'),make('p','muted','ادي الرمز للسائق وقت الركوب بس.')),pin));}
 if(t.location)card.append(make('p','muted','موقع السائق التجريبي متحدّث'));
 if(t.receipt)card.append(box('line',iconBox('cash'),box('',make('strong','','إيصال الرحلة · '+money(t.receipt.paidInCash)),make('p','muted','دفع نقدي تجريبي · '+t.receipt.number.slice(0,8)))));
 const controls=box('controls');
 if(state.role==='driver'&&['requested','accepted','arrived','active'].includes(t.status)){
  const proximity=driverDistance(t);
  card.append(box('line driverProximity',iconBox('pin'),box('grow',make('strong','',proximity||'حدد موقعك عشان تعرف المسافة'),make('p','muted',t.status==='requested'?'تقدير فقط؛ الدبوس الدقيق يظهر بعد القبول':'دبوس الركوب اللي اختاره العميل، مش تتبّع مباشر'))));
  if(t.status!=='requested'&&t.driverId===state.profile?.id&&state.screen!=='track')controls.append(button('مكان العميل على الخريطة','light',()=>{state.activeId=t.id;open('track');},'map'));
 }
 if(state.role==='driver'&&t.status==='requested')controls.append(button('اقبل المشوار','big accent',()=>act(t,'accept')));
 if(state.role==='driver'&&t.driverId===state.profile?.id){
  if(t.status==='accepted')controls.append(button('وصلت للراكب','big',()=>act(t,'arrive')));
  if(t.status==='arrived'){
   const pin=make('input','field');pin.placeholder='رمز الراكب';pin.setAttribute('aria-label','رمز الراكب');pin.inputMode='numeric';pin.maxLength=4;
   controls.append(pin,button('ابدأ المشوار','big',()=>act(t,'start',pin.value.trim().replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x)))));
  }
  if(t.status==='active')controls.append(button('إنهاء المشوار','big',()=>act(t,'complete')));
  if(['accepted','arrived','active'].includes(t.status))controls.append(button('تحديث موقع السائق التجريبي','light',()=>position(t)));
 }
 if(t.cancellation)card.append(make('p','muted','الإلغاء بواسطة: '+roleName[t.cancellation.role]));
 if(order.slice(0,3).includes(t.status)&&
  (['rider','admin'].includes(state.role)||state.role==='driver'&&t.driverId===state.profile?.id&&t.status!=='requested')){
   controls.append(button('إلغاء المشوار','danger',()=>confirmAction('تلغي المشوار التجريبي ده؟',()=>act(t,'cancel'))));
 }
 if(state.role==='rider'&&t.status==='completed'&&!t.rating){
  const select=make('select','field');select.setAttribute('aria-label','تقييم السائق');
  for(let i=5;i>=1;i--){const op=make('option','',i+' / 5');op.value=i;select.append(op);}
  controls.append(select,button('احفظ التقييم','big',async()=>{await request('/rides/'+t.id+'/rating',{stars:+select.value});await refresh();render();}));
 }
 if(t.rating)card.append(make('p','', 'التقييم: '+t.rating+'/5'));
 if(controls.childNodes.length)card.append(controls);
 return card;
}
function renderTrack(){
 const t=state.rides.find(x=>x.id===state.activeId);if(!t){open('home');return;}
 sheet.append(heading(statuses[t.status],isCurrent(t)?'تفاصيل المشوار الجاري':'تفاصيل المشوار',()=>open('home')),details(t));
 if(state.role==='rider'&&t.status==='completed')sheet.append(button('اطلب نفس الوجهة تاني','light rebook',()=>choose('to',{...t.to}),'pin'));
}
function renderHistory(){
 sheet.append(heading('مشاويري','سجل الرحلات'),make('p','muted',connected?'سجل حسابك على خادم التجربة':'سجل الرحلات على الجهاز'));
 if(!state.rides.length)sheet.append(make('p','empty','لسه مفيش مشاوير.'));
 for(const t of state.rides.slice(0,20)){
  const b=button('','place',()=>{state.activeId=t.id;open('track');});
  b.append(iconBox('activity'),box('grow',make('strong','',t.to.label||'مشوار على الخريطة'),make('small','muted',statuses[t.status])),make('strong','price',money(t.price)));
  sheet.append(b);
 }
}
const deskRank={active:0,arrived:1,accepted:2,requested:3,completed:4,cancelled:5};
function filterRow(label,items,current,select){
 const group=box('deskFilters');group.setAttribute('role','group');group.setAttribute('aria-label',label);
 for(const [value,title,count] of items){
  const b=button(title+(count==null?'':' · '+count),'filter',()=>select(value));
  b.setAttribute('aria-pressed',String(value===current));group.append(b);
 }
 return group;
}
function metric(label,value){return box('metric',make('strong','',value),make('span','',label));}
function renderDesk(){
 const isDriver=state.role==='driver';
 const rides=[...state.rides].sort((a,b)=>(deskRank[a.status]??9)-(deskRank[b.status]??9));
 const own=rides.filter(t=>t.driverId===state.profile?.id);
 const scope=isDriver?own:rides;
 const count=(list,p)=>list.filter(p).length;
 const waiting=t=>t.status==='requested', complete=t=>t.status==='completed';
 const moving=t=>isCurrent(t)&&!waiting(t);
 const cash=scope.filter(complete).reduce((sum,t)=>sum+(Number.isFinite(t.receipt?.paidInCash)?t.receipt.paidInCash:0),0);
 sheet.append(heading(isDriver?'طلبات المشاوير':'لوحة الإدارة',isDriver?'مساحة السائق · نسخة تجريبية':'متابعة التشغيل · نسخة تجريبية'),
  box('metrics',metric('طلبات جديدة',count(rides,waiting)),metric('على الطريق',count(scope,moving)),metric('نقدي تجريبي',money(cash))));
 const actions=box('deskActions',button('تحديث المشاوير','light',async()=>{await refresh();render();}));
 if(isDriver)actions.prepend(box('row driverLocate',button('استخدم موقعي','light',locateDriver,'dot'),button('حدد موقعي على الخريطة','light',()=>chooseMap('driver'),'map')));
 if(connected&&!isDriver)actions.prepend(button('طلبات السائقين','big accent',openDriverReview));
 sheet.append(actions);
 const tabs=[['all','الكل',rides.length],['new','طلبات',count(rides,waiting)],['moving','جارية',count(scope,moving)],['done','مكتملة',count(scope,complete)]];
 if(!isDriver)tabs.push(['cancelled','ملغاة',count(rides,t=>t.status==='cancelled')]);
 sheet.append(filterRow('تصفية المشاوير',tabs,state.deskFilter,k=>{state.deskFilter=k;render();}));
 const filters={all:()=>true,new:waiting,moving,done:complete,cancelled:t=>t.status==='cancelled'};
 const visible=rides.filter(filters[state.deskFilter]||filters.all);
 if(!visible.length)sheet.append(make('p','empty',state.deskFilter==='all'?'مفيش مشاوير دلوقتي.':'مفيش مشاوير بالحالة دي.'));
 for(const t of visible.slice(0,25))sheet.append(details(t));
}
async function switchRole(role){
 const who=await abkOfflineRequest('/me',role);
 state.role=role;state.driverPosition=null;state.deskFilter='all';state.profile=who;state.screen='home';state.quotes={};state.activeId=null;
 await refresh();render();
}
let poll;
async function login(token){
 if(state.busy)return;state.busy=true;
 try{
  state.token=token.trim();
  const account=await request('/me');
  if(account.role!==connected.role)throw Error('المفتاح ده لدور تاني. استخدم مفتاح '+roleName[connected.role]+'.');
  state.profile=account;
  await refresh();
  sessionStorage.setItem('abk.pilot.session',state.token);
  open('home');
  clearInterval(poll);
  poll=setInterval(async()=>{
   if(document.visibilityState!=='visible'||state.busy||!state.profile)return;
   try{
    const before=JSON.stringify(state.rides);
    await refresh();
    if(before!==JSON.stringify(state.rides)&&!document.activeElement.matches('input,select')&&['home','track','history'].includes(state.screen))render();
   }catch{}
  },5000);
 }catch(e){state.token='';state.profile=null;sessionStorage.removeItem('abk.pilot.session');throw e;}
 finally{state.busy=false;}
}
const docLabels={record:'الفيش الجنائي',license:'صورة الرخصة',identity:'صورة البطاقة'};
function encodeFile(file){
 if(!file||file.size>450*1024||!['image/jpeg','image/png'].includes(file.type))throw Error('اختار صورة JPG أو PNG أقل من ٤٥٠ كيلوبايت لكل مستند.');
 return file.arrayBuffer().then(buf=>{
  const bytes=new Uint8Array(buf);let str='';
  for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(str);
 });
}
function renderLogin(){
 const rider=connected.role==='rider', driver=connected.role==='driver';
 const useKey=connected.role==='admin'||state.loginMode==='key';
 if(useKey){
  const input=make('input','field');input.type='password';input.autocomplete='off';input.placeholder='مفتاح حساب '+roleName[state.role];input.setAttribute('aria-label','مفتاح حساب التجربة');
  const submit=button('دخول','big accent',()=>submitForm());
  const form=make('form','stack');
  const submitForm=async()=>{
   if(!input.value.trim())throw Error('اكتب مفتاح حساب التجربة.');
   submit.disabled=true;submit.textContent='جاري الدخول…';
   try{await login(input.value);}finally{submit.disabled=false;submit.textContent='دخول';}
  };
  form.onsubmit=e=>{e.preventDefault();if(!submit.disabled)submitForm().catch(err=>toast(err.message));};
  form.append(input,submit);
  if(rider||driver)form.append(button('الدخول باسم المستخدم','light',()=>{state.loginMode='password';render();}));
  sheet.append(heading('مشوار '+roleName[state.role],'تجربة خاصة · مغاغة'),form,make('p','footerNote','مفيش حجز أو دفع حقيقي.'));
  return;
 }
 const registering=state.loginMode==='register';
 const attachments={};
 const fields=make('form','stack');
 function field(label,placeholder,kind,autofill,limit){
  const l=make('label','authField',label), i=make('input','field');
  i.type=kind;i.placeholder=placeholder;i.autocomplete=autofill;i.maxLength=limit;
  i.required=true;i.spellcheck=false;l.append(i);fields.append(l);return i;
 }
 const name=registering?field('اسم العرض','الاسم اللي هيظهر في حسابك','text','nickname',50):null;
 const user=field('اسم المستخدم','حروف إنجليزية أو أرقام','text','username',30);
 user.dir='ltr';user.autocapitalize='none';
 const pass=field('كلمة المرور','١٠ حروف على الأقل','password',registering?'new-password':'current-password',128);
 let samples;
 if(registering&&driver){
  fields.append(make('p','muted','ارفع صور وهمية للتجربة فقط. ما ترفعش بطاقة أو رخصة أو فيش حقيقي.'));
  for(const [kind,word] of Object.entries(docLabels)){
   const l=make('label','authField',word),i=make('input','field');i.type='file';i.accept='image/jpeg,image/png';i.required=true;l.append(i);fields.append(l);attachments[kind]=i;
  }
  const label=make('label','authField','الصور وهمية ومش فيها بيانات شخصية');samples=make('input');samples.type='checkbox';samples.required=true;label.prepend(samples);fields.append(label);
 }
 const submit=make('button','big accent',registering?(driver?'إرسال الطلب للمراجعة':'إنشاء الحساب'):'دخول');submit.type='submit';fields.append(submit);
 fields.onsubmit=async e=>{
  e.preventDefault();if(submit.disabled)return;
  submit.disabled=true;const label=submit.textContent;submit.textContent='جاري الاتصال…';
  try{
   const username=user.value.trim();
   if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,29}$/.test(username))throw Error('اسم المستخدم من ٣ لـ٣٠ حرف إنجليزي أو رقم.');
   if(pass.value.length<10)throw Error('اكتب كلمة مرور من ١٠ حروف على الأقل.');
   if(registering&&name.value.trim().length<2)throw Error('اكتب اسم عرض من حرفين على الأقل.');
   const payload={username,password:pass.value,...(registering?{name:name.value.trim()}:{})};
   if(registering&&driver){
    payload.sampleOnly=samples.checked;
    payload.documents=await Promise.all(Object.entries(attachments).map(async([kind,input])=>({kind,data:await encodeFile(input.files[0])})));
   }
   const out=await request('/auth/'+(registering?(driver?'driver-register':'register'):'login'),payload);
   if(out.status==='pending'){state.loginMode='password';render();toast('تم إرسال الطلب. حساب السائق هيتفعّل بعد موافقة الإدارة.');}
   else await login(out.token);
  }catch(e){toast(e.message);}finally{submit.disabled=false;submit.textContent=label;}
 };
 const alt=button(registering?'عندي حساب':'إنشاء حساب','light',()=>{state.loginMode=registering?'password':'register';render();});
 sheet.append(heading(registering?(driver?'طلب انضمام كسائق':'إنشاء حساب عميل'):(driver?'مشوار السائق':'مشوار العميل'),'تجربة خاصة · مغاغة'),fields,box('stack authAlt',alt));
 if(!registering)sheet.append(button('عندي مفتاح تجريبي','authLink',()=>{state.loginMode='key';render();}));
 sheet.append(make('p','footerNote',registering&&driver?'التشغيل بعد موافقة الإدارة.':registering?'استخدم اسم وكلمة مرور للتجربة فقط. مش محتاج رقم تليفون.':'مفيش حجز أو دفع حقيقي.'));
}
async function openDriverReview(){
 state.driverRequests=await request('/driver-review');
 open('driverReview');
}
function renderDriverReview(){
 sheet.append(heading('طلبات السائقين','لوحة الإدارة · مستندات تجريبية',()=>open('home')));
 const requests=state.driverRequests;
 const tabs=[['all','الكل',requests.length],['pending','للمراجعة',requests.filter(t=>t.status==='pending').length],['approved','مقبولة',requests.filter(t=>t.status==='approved').length],['rejected','مرفوضة',requests.filter(t=>t.status==='rejected').length]];
 sheet.append(filterRow('حالة طلبات السائقين',tabs,state.reviewFilter,k=>{state.reviewFilter=k;render();}));
 const visible=requests.filter(t=>state.reviewFilter==='all'||t.status===state.reviewFilter);
 if(!visible.length)sheet.append(make('p','empty','مفيش طلبات تسجيل سائقين.'));
 const status={pending:'تحت المراجعة',approved:'تم القبول',rejected:'تم الرفض',expired:'انتهت المهلة'};
 for(const item of visible){
  const card=box('tripCard',box('row apart',make('strong','',item.name),make('small','tag',status[item.status]||'غير معروف')),make('p','muted','اسم المستخدم: '+item.username));
  if(item.status==='pending'){
   const preview=box('stack'),reviewed=new Set();
   const approve=button('الموافقة على السائق','big accent',()=>decide('approved'));approve.disabled=true;
   const decide=decision=>confirmAction(decision==='approved'?'تفعّل حساب السائق؟':'ترفض طلب السائق؟',async()=>{
    await request('/driver-review/'+item.id,{decision});await openDriverReview();
   });
   for(const [kind,title] of Object.entries(docLabels)){
    card.append(button('عرض '+title,'light',async()=>{
     const doc=await request('/driver-review/'+item.id+'/'+kind);
     if(!['image/png','image/jpeg'].includes(doc.mime))throw Error('صيغة الصورة غير صالحة.');
     const img=make('img','reviewImage');img.alt=title;
     img.onload=()=>{reviewed.add(kind);approve.disabled=reviewed.size!==3;};
     img.onerror=()=>toast('الصورة ما اتفتحتش.');
     img.src='data:'+doc.mime+';base64,'+doc.data;
     preview.replaceChildren(img);
    }));
   }
   card.append(preview,box('controls',approve,button('رفض الطلب','danger',()=>decide('rejected'))));
  }
  sheet.append(card);
 }
}
function renderProfile(){
 sheet.append(heading('حسابي','مشوار · مغاغة'),box('row line',iconBox('user'),box('',make('strong','',state.profile?.name||'حساب التجربة'),make('small','muted',roleName[state.role]))),
  make('p','muted','بدّل الدور عشان تجرب نفس الرحلة على الجهاز ده.'));
 if(connected){
  sheet.append(button('تسجيل الخروج','light',async()=>{if(state.role==='rider')try{await request('/auth/logout',{});}catch{} state.token='';state.profile=null;state.driverPosition=null;state.rides=[];sessionStorage.removeItem('abk.pilot.session');clearInterval(poll);open('login');}),
    make('p','muted','الحساب ده مخصص لـ '+roleName[state.role]+'.'),
    box('line',make('strong','','تحديثات مشوار'),make('p','muted','إصدار الواجهة: '+(document.documentElement.dataset.release||'الأساسي')+' · التحديثات بتنزل تلقائيًا مع الإنترنت.')));
  return;
 }
 const list=box('roleList');
 for(const r of Object.keys(roleName))list.append(button(r===state.role?roleName[r]+' · الحساب الحالي':'التبديل إلى '+roleName[r],r===state.role?'big accent':'light',()=>switchRole(r)));
 sheet.append(make('p','muted','مشوار بيتحقق من تحديثات الخريطة والواجهة لما تفتحه ومعاك إنترنت.'));
 sheet.append(list,make('p','muted','الخريطة: © OpenStreetMap · ODbL 1.0. نقاط المنيا: CAPMAS / UN OCHA / HDX (CC BY-IGO) وGeoNames (CC BY 4.0).'),button('مسح بيانات التجربة','light',abkResetDemo));
}
function render(){
 shell.dataset.view=state.screen;
 shell.dataset.role=state.role;
 sheet.replaceChildren();
 const screen=state.screen,views={driverReview:renderDriverReview,login:renderLogin,home:renderHome,search:renderSearch,pick:renderPick,options:renderOptions,track:renderTrack,history:renderHistory,profile:renderProfile};
 views[screen]();
 nav.replaceChildren();
 if(connected&&screen==='login')return drawMap();
 for(const [view,label,key] of [['home','الرئيسية','home'],['history','مشاويري','activity'],['profile','حسابي','user']]){
  const b=button('','',()=>open(view));b.append(box('ico',icon(key)),make('span','',label));
  if(view===screen||view==='home'&&['search','pick','options','track','driverReview'].includes(screen))b.setAttribute('aria-current','page');
  nav.append(b);
 }
 $('profile').textContent=state.role==='driver'?'س':state.role==='admin'?'إ':'ح';
 drawMap();
}
$('profile').onclick=()=>{if(!connected||state.profile)open('profile');};
if(connected)$('profile').setAttribute('aria-label','حساب '+roleName[state.role]);
window.addEventListener('resize',drawMap);
render();
if(connected){
 const token=sessionStorage.getItem('abk.pilot.session');
 if(token)login(token).catch(e=>toast(e.message));
}else switchRole('rider').catch(e=>toast('مش قادر أفتح التجربة: '+e.message));
