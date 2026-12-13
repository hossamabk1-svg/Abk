'use strict';
const crypto = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const err = (code, error) => Object.assign(new Error(error), {code});
const routePoint = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
const point = p => {
  if (!routePoint(p) || (p.label != null && (typeof p.label !== 'string' || p.label.length > 120)))
    throw err(400, 'نقطة على الخريطة غير صالحة');
  return {lat:p.lat,lng:p.lng,label:p.label?.trim() || ''};
};
const near = (a,b) => {
  const d = Math.PI/180, f = Math.sin((a.lat-b.lat)*d/2)**2+
    Math.cos(a.lat*d)*Math.cos(b.lat*d)*Math.sin((a.lng-b.lng)*d/2)**2;
  return 12742*Math.asin(Math.min(1,Math.sqrt(f)));
};
function createPilot({file, users, router, fixture=false, clock=Date.now, hash=sha, enableCustomerAuth=false}) {
  const auth = new Map();
  const byId = new Map();
  for (const u of users) {
    if (!/^[a-z0-9_-]{1,40}$/i.test(u.id) || !['rider','driver','admin'].includes(u.role) ||
      typeof u.token !== 'string' ||  !/^[A-Za-z0-9_-]{24,256}$/.test(u.token) || byId.has(u.id) || auth.has(hash(u.token)))
      throw Error('Invalid pilot account configuration');
    const info = {id:u.id,role:u.role,name:String(u.name||u.id).slice(0,60)};
    byId.set(u.id,info); auth.set(hash(u.token),info);
  }
  if (!['rider','driver','admin'].every(role=>[...byId.values()].some(u=>u.role===role)))
    throw Error('Pilot requires a rider, driver and admin');
  let endpoint;
  if(router) {
    endpoint=new URL(router);
    if(endpoint.protocol!=='https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
      throw Error('Pilot routing endpoint must be HTTPS');
  }
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS pilot_quotes(id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS pilot_rides(id TEXT PRIMARY KEY, owner TEXT NOT NULL, request_key TEXT NOT NULL, quote_id TEXT NOT NULL UNIQUE, data TEXT NOT NULL, UNIQUE(owner,request_key));`);
  const customers=enableCustomerAuth?require('./customer-auth').customerAuth(db,{clock}):null;
  const read = id => {
    const row=db.prepare('SELECT data FROM pilot_rides WHERE id=?').get(id);
    if (!row) throw err(404,'الرحلة مش موجودة');
    return JSON.parse(row.data);
  };
  const save = t => db.prepare('UPDATE pilot_rides SET data=? WHERE id=?').run(JSON.stringify(t),t.id);
  const tx = fn => {
    db.exec('BEGIN IMMEDIATE');
    try {const r=fn();db.exec('COMMIT');return r;} catch(e){db.exec('ROLLBACK');throw e;}
  };
  const addEvent = (t, type, at) => t.events.push({type,at});
  const view = (t,u) => {
    const {pin, badPins, pinLockUntil, ...out}=t;
    if (u.id===t.riderId && !['active','completed','cancelled'].includes(t.status)) out.pin=pin;
    if (u.role==='driver' && t.status==='requested') {
      out.from={lat:+t.from.lat.toFixed(2),lng:+t.from.lng.toFixed(2),label:''};
      out.to={lat:+t.to.lat.toFixed(2),lng:+t.to.lng.toFixed(2),label:''};
      out.riderId=undefined;
    }
    if (t.status==='completed') out.receipt={number:t.id,paidInCash:t.price,currency:'EGP',completedAt:t.events.at(-1)?.at};
    return out;
  };
  const can = (t,u) => u.role==='admin' || u.id===t.riderId || u.id===t.driverId ||
    (u.role==='driver' && t.status==='requested');
  const requireRole = (u,role) => {if(u.role!==role) throw err(403,'الحساب لا يملك الصلاحية');};
  const routes = async (a,b) => {
    if (fixture) {
      const distance=near(a,b)*1.27;
      return {km:distance,minutes:distance/32*60,source:'fixture'};
    }
    if(!endpoint) throw err(503,'مزوّد مسارات الطرق مش متصل');
    const out=new URL(endpoint);
    out.pathname=out.pathname.replace(/\/$/,'')+'/route/v1/driving/'+[a,b].map(p=>p.lng+','+p.lat).join(';');
    out.searchParams.set('overview','false');
    let data;
    try {
      const r=await fetch(out,{redirect:'error',signal:AbortSignal.timeout(6000)});
      if(!r.ok) throw Error('routing');
      data=await r.json();
    } catch {throw err(503,'خدمة مسار الطريق غير متاحة دلوقتي');}
    const q=data.routes?.[0];
    if(data.code!=='Ok'||!Number.isFinite(q?.distance)||!Number.isFinite(q?.duration)||q.distance<=0||q.duration<=0)
      throw err(422,'مفيش مسار طريق متاح للنقطتين');
    return {km:q.distance/1000,minutes:q.duration/60,source:'road'};
  };
  async function handle(req, pathname, body, config) {
    const token=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{24,256})$/)?.[1];
    const method=req.method;
    if(customers&&method==='POST'&&['/api/pilot/auth/register','/api/pilot/auth/driver-register','/api/pilot/auth/login'].includes(pathname)){
      const action=pathname.split('/').at(-1);
      return [action==='login'?200:201,await customers.action(action,await body(req))];
    }
    const u=token && (auth.get(hash(token))||customers?.verify(token));
    if(!u) throw err(401,'جلسة الدخول أو مفتاح حساب الاختبار غير صالح');
    if(customers&&method==='POST'&&pathname==='/api/pilot/auth/logout'){customers.logout(token);return [200,{ok:true}];}
    if(customers&&pathname.startsWith('/api/pilot/driver-review')){
      requireRole(u,'admin');
      if(method==='GET'&&pathname==='/api/pilot/driver-review')return [200,customers.reviewList()];
      const route=pathname.match(/^\/api\/pilot\/driver-review\/(driver-[a-f0-9-]{36})(?:\/(record|license|identity))?$/);
      if(route&&method==='GET'&&route[2])return [200,customers.readDocument(route[1],route[2])];
      if(route&&method==='POST'&&!route[2])return [200,customers.decide(route[1],(await body(req)).decision)];
      throw err(404,'الطلب مش موجود');
    }
    const now=clock();
    const url=new URL(req.url,'http://localhost');
    if (method==='GET'&&pathname==='/api/pilot/me') return [200,{...u,fixture}];
    if (method==='POST'&&pathname==='/api/pilot/quotes') {
      requireRole(u,'rider'); const b=await body(req),from=point(b.from),to=point(b.to);
      const service=[...config().services,{id:'moto',name:'موتوسيكل',base:10,km:3.5}].find(s=>s.id===b.service);
      if(!service || near(from,to)<0.08 || near(from,to)>1500) throw err(400,'راجع المسار ونوع الرحلة');
      const route=await routes(from,to);
      if(route.km>1800) throw err(422,'مسافة الرحلة خارج نطاق الاختبار');
      const q={id:crypto.randomUUID(),from,to,km:+route.km.toFixed(2),minutes:Math.max(1,Math.ceil(route.minutes)),
        routeSource:route.source,service:service.id,serviceName:service.name,price:Math.round(service.base+service.km*route.km),currency:'EGP',expires:now+900000};
      db.prepare('DELETE FROM pilot_quotes WHERE expires<?').run(now);
      db.prepare('INSERT INTO pilot_quotes VALUES(?,?,?,?)').run(q.id,u.id,JSON.stringify(q),q.expires);
      return [201,q];
    }
    if (method==='GET'&&pathname==='/api/pilot/rides') {
      const all=db.prepare('SELECT data FROM pilot_rides ORDER BY rowid DESC LIMIT 200').all().map(r=>JSON.parse(r.data));
      return [200,all.filter(t=>can(t,u)).map(t=>view(t,u))];
    }
    if (method==='POST'&&pathname==='/api/pilot/rides') {
      requireRole(u,'rider'); const b=await body(req);
      if(typeof b.key!=='string' || !/^[\w-]{12,80}$/.test(b.key) || typeof b.quoteId!=='string')
        throw err(400,'بيانات طلب الرحلة ناقصة');
      return tx(()=>{
        const prior=db.prepare('SELECT data FROM pilot_rides WHERE owner=? AND request_key=?').get(u.id,b.key);
        if(prior) {
          const trip=JSON.parse(prior.data);
          if(trip.quoteId!==b.quoteId) throw err(409,'رمز الطلب استُخدم بالفعل');
          return [200,view(trip,u)];
        }
        const used=db.prepare('SELECT data FROM pilot_rides WHERE owner=? AND quote_id=?').get(u.id,b.quoteId);
        if(used) return [200,view(JSON.parse(used.data),u)];
        const q=db.prepare('SELECT data FROM pilot_quotes WHERE id=? AND owner=? AND expires>?').get(b.quoteId,u.id,now);
        if(!q) throw err(409,'عرض السعر انتهى، احسبه من جديد');
        const active=db.prepare(`SELECT id FROM pilot_rides WHERE owner=? AND json_extract(data,'$.status') NOT IN ('completed','cancelled') LIMIT 1`).get(u.id);
        if(active) throw err(409,'عندك رحلة مفتوحة بالفعل');
        const {id:quoteId, expires, ...ride}=JSON.parse(q.data);
        const t={...ride,id:crypto.randomUUID(),quoteId,riderId:u.id,driverId:null,pin:String(crypto.randomInt(1000,10000)),status:'requested',events:[]};
        addEvent(t,'requested',now);
        db.prepare('INSERT INTO pilot_rides VALUES(?,?,?,?,?)').run(t.id,u.id,b.key,quoteId,JSON.stringify(t));
        return [201,view(t,u)];
      });
    }
    const m=pathname.match(/^\/api\/pilot\/rides\/([a-f\d-]{36})(?:\/(action|location|rating))?$/);
    if(!m) throw err(404,'المسار غير موجود');
    const [,id,operation]=m;
    if(method==='GET'&&!operation) {
      const t=read(id);
      if(!can(t,u)) throw err(404,'الرحلة مش موجودة');
      return [200,view(t,u)];
    }
    if(method!=='POST'||!operation) throw err(405,'الطلب غير متاح');
    const b=await body(req);
    return tx(()=>{
      const t=read(id);
      if(!can(t,u)) throw err(404,'الرحلة مش موجودة');
      if(operation==='location') {
        if(u.id!==t.driverId || !['accepted','arrived','active'].includes(t.status)) throw err(403,'موقع الرحلة غير متاح');
        if (t.location && now-t.location.at<1500) throw err(429,'الموقع بيتحدّث، جرّب بعد لحظة');
        const p=point(b); t.location={lat:p.lat,lng:p.lng,at:now};
      } else if(operation==='rating') {
        if(u.id!==t.riderId || t.status!=='completed') throw err(403,'التقييم بعد إكمال الرحلة فقط');
        if(t.rating!=null) throw err(409,'تم تقييم الرحلة');
        if(!Number.isInteger(b.stars)||b.stars<1||b.stars>5) throw err(400,'التقييم من ١ إلى ٥');
        t.rating=b.stars;
      } else {
        let next;
        if(b.action==='accept'&&t.status==='requested'&&u.role==='driver') {
          if(db.prepare(`SELECT id FROM pilot_rides WHERE json_extract(data,'$.driverId')=? AND json_extract(data,'$.status') IN ('accepted','arrived','active') LIMIT 1`).get(u.id))
            throw err(409,'عندك رحلة مفتوحة بالفعل');
          t.driverId=u.id; t.driverName=u.name; next='accepted';
        } else if(b.action==='arrive'&&t.status==='accepted'&&u.id===t.driverId) next='arrived';
        else if(b.action==='start'&&t.status==='arrived'&&u.id===t.driverId) {
          if ((t.pinLockUntil||0)>now) throw err(429,'محاولات كتير، جرّب بعد خمس دقايق');
          if(String(b.pin)!==t.pin) {
            t.badPins=(t.badPins||0)+1;
            if(t.badPins%5===0)t.pinLockUntil=now+300000;
            save(t);return [422,{error:'رمز الركوب مش صحيح'}];
          }
          next='active';
        } else if(b.action==='complete'&&t.status==='active'&&u.id===t.driverId) next='completed';
        else if(b.action==='cancel'&&['requested','accepted','arrived'].includes(t.status)&&
          (u.id===t.riderId||u.role==='admin'||(u.role==='driver'&&t.driverId===u.id&&t.status!=='requested'))) {
          t.cancellation={role:u.role,at:now}; next='cancelled';
        }
        else throw err(409,'الخطوة دي مش متاحة دلوقتي');
        t.status=next; addEvent(t,next,now);
        if(['cancelled','completed'].includes(next)) delete t.location;
      }
      save(t);
      return [200,view(t,u)];
    });
  }
  return {handle,close:()=>db.close()};
}
module.exports={createPilot};
