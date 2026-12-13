const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {URL}=require('node:url');
const {DatabaseSync}=require('node:sqlite');
const db=new DatabaseSync(process.env.ABK_DB || (require.main===module?path.join(__dirname,'abk.sqlite'):':memory:'));
db.exec('CREATE TABLE IF NOT EXISTS trips (id TEXT PRIMARY KEY, data TEXT NOT NULL)');
const trips={
 values:()=>db.prepare('SELECT data FROM trips ORDER BY rowid DESC').all().map(x=>JSON.parse(x.data)),
 get:id=>{const row=db.prepare('SELECT data FROM trips WHERE id=?').get(String(id));return row?JSON.parse(row.data):undefined},
 set:(id,t)=>db.prepare('INSERT INTO trips(id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(id,JSON.stringify(t))
};
const pilot=process.env.ABK_PILOT==='1' ? require('./pilot').createPilot({
  file:process.env.ABK_PILOT_DB || path.join(__dirname,'abk-pilot.sqlite'),
  users:JSON.parse(process.env.ABK_PILOT_USERS || '[]'), router:process.env.ABK_ROUTER_URL,
  fixture:process.env.ABK_PILOT_FIXTURE==='1', enableCustomerAuth:process.env.ABK_CONNECTED_DEMO==='1' && process.env.ABK_PILOT_FIXTURE==='1'
}):null;
const connectedDemo=process.env.ABK_CONNECTED_DEMO==='1';
if(connectedDemo&&(!pilot||process.env.ABK_PILOT_FIXTURE!=='1'||process.env.ABK_PREVIEW==='1'))
  throw Error('Connected demo requires an explicit synthetic pilot and role credentials');
const webviewOrigin='https://appassets.androidplatform.net';
const config=()=>JSON.parse(fs.readFileSync(path.join(__dirname,'config.json'),'utf8'));
const send=(r,s,d)=>{r.writeHead(s,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});r.end(JSON.stringify(d))};
const body=async(q,limit=8192)=>{
  if(Number(q.headers['content-length'])>limit)throw Object.assign(new Error('الملفات أكبر من الحجم المسموح'),{code:413});
  const chunks=[];let size=0;
  for await(const c of q){size+=c.length;if(size>limit)throw Object.assign(new Error('الملفات أكبر من الحجم المسموح'),{code:413});chunks.push(c);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');
};
const server=http.createServer(async(q,r)=>{try{const u=new URL(q.url,'http://localhost');const p=u.pathname;
if(connectedDemo){
  if(p==='/health'&&q.method==='GET')return send(r,200,{ok:true,mode:'connected-demo',fixture:true});
  if(!p.startsWith('/api/pilot/'))return send(r,404,{error:'Private demo'});
  const origin=q.headers.origin;
  if(origin&&origin!==webviewOrigin)return send(r,403,{error:'Origin not allowed'});
  if(origin===webviewOrigin){
    r.setHeader('Access-Control-Allow-Origin',webviewOrigin);
    r.setHeader('Vary','Origin');
    r.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
    r.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    r.setHeader('Access-Control-Max-Age','300');
  }
  r.setHeader('X-Content-Type-Options','nosniff');
  if(q.method==='OPTIONS'){r.writeHead(origin===webviewOrigin?204:403);return r.end();}
}
if(q.method==='GET'&&p==='/'){r.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline' https://unpkg.com; script-src 'self' 'unsafe-inline' https://unpkg.com; img-src 'self' data: https://tile.openstreetmap.org https://unpkg.com"});return r.end(fs.readFileSync(path.join(__dirname,'index.html')))}
if(process.env.ABK_PREVIEW==='1' && p.startsWith('/api/') && p!=='/api/config')return send(r,403,{error:'Preview only'});
if(q.method==='GET'&&p==='/pilot' && pilot && process.env.ABK_PREVIEW!=='1'){
  r.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline' https://unpkg.com; script-src 'self' 'unsafe-inline' https://unpkg.com; img-src 'self' data: https://tile.openstreetmap.org https://unpkg.com; frame-ancestors 'none'; base-uri 'none'"});
  return r.end(fs.readFileSync(path.join(__dirname,'pilot.html')));
}
if(p.startsWith('/api/pilot/')) {
  if(!pilot)return send(r,404,{error:'Pilot disabled'});
  try {const [status,value]=await pilot.handle(q,p,q=>body(q,p==='/api/pilot/auth/driver-register'&&connectedDemo?1_900_000:8192),config);return send(r,status,value);}
  catch(e){return send(r,Number.isInteger(e.code)?e.code:400,{error:Number.isInteger(e.code)?e.message:'Invalid request'});}
}
if(pilot && p.startsWith('/api/') && p!=='/api/config')return send(r,404,{error:'Legacy demo disabled'});
if(q.method==='GET'&&p==='/health')return send(r,200,{ok:true,preview:process.env.ABK_PREVIEW==='1'});
if(q.method==='GET'&&p==='/api/config')return send(r,200,config());
if(q.method==='GET'&&p==='/api/trips')return send(r,200,[...trips.values()]);
if(q.method==='POST'&&p==='/api/trips'){const b=await body(q),s=config().services.find(x=>x.id===b.service),km=Number(b.km);if(!s||!Number.isFinite(km)||km<=0||km>1500||typeof b.from!=='string'||typeof b.to!=='string'||!b.from.trim()||!b.to.trim()||b.from.length>200||b.to.length>200)return send(r,400,{error:'بيانات غير صالحة'});const t={id:crypto.randomUUID(),from:b.from,to:b.to,service:s.name,price:Math.round(s.base+s.km*km),status:'pending'};trips.set(t.id,t);return send(r,201,t)}
if(q.method==='POST'&&p==='/api/transition'){const b=await body(q),t=trips.get(b.id),next={pending:'accepted',accepted:'arrived',arrived:'active',active:'completed'};if(!t||next[t.status]!==b.status)return send(r,409,{error:'انتقال غير مسموح'});t.status=b.status;trips.set(t.id,t);return send(r,200,t)}
return send(r,404,{error:'Not found'})}catch(e){return send(r,400,{error:'Invalid request'})}});
if(require.main===module)server.listen(Number(process.env.PORT)||3000,process.env.ABK_PREVIEW==='1'||connectedDemo?'0.0.0.0':'127.0.0.1');module.exports=server;
