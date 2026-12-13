'use strict';
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const derive=promisify(crypto.scrypt);
const fail=(code,error)=>Object.assign(new Error(error),{code});
const tokenHash=t=>crypto.createHash('sha256').update(t).digest('hex');
const params={N:32768,r:8,p:1,maxmem:48*1024*1024};
const windowMs=15*60*1000;
const sessionMs=7*24*60*60*1000;
const kinds=['record','license','identity'];
const maxDoc=450*1024;
function images(parts){
 if(!Array.isArray(parts)||parts.length!==3)throw fail(400,'ارفع الصور التجريبية التلاتة المطلوبة.');
 const valid=new Map();
 for(const p of parts){
  if(!p||!kinds.includes(p.kind)||valid.has(p.kind)||typeof p.data!=='string'||p.data.length>Math.ceil(maxDoc/3)*4||!(/^[A-Za-z0-9+/]+={0,2}$/.test(p.data)))
   throw fail(400,'ملف غير صالح. استخدم صور JPG أو PNG أقل من ٤٥٠ كيلوبايت.');
  const b=Buffer.from(p.data,'base64');
  const png=b.length>=32&&b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&b.toString('ascii',12,16)==='IHDR'
   &&b.readUInt32BE(16)>0&&b.readUInt32BE(16)<=3200&&b.readUInt32BE(20)>0&&b.readUInt32BE(20)<=3200
   &&b.toString('ascii',b.length-8,b.length-4)==='IEND';
  const jpeg=b.length>=16&&b[0]===255&&b[1]===216&&b[2]===255&&b.at(-2)===255&&b.at(-1)===217;
  if(b.length>maxDoc||(!png&&!jpeg))throw fail(400,'ملف غير صالح. استخدم صور JPG أو PNG أقل من ٤٥٠ كيلوبايت.');
  valid.set(p.kind,{mime:png?'image/png':'image/jpeg',bytes:b});
 }
 return valid;
}

function customerAuth(db,{clock=Date.now}={}){
 db.exec(`CREATE TABLE IF NOT EXISTS pilot_customers(
  id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  salt TEXT NOT NULL, password_hash TEXT NOT NULL, created INTEGER NOT NULL, role TEXT NOT NULL DEFAULT 'rider', status TEXT NOT NULL DEFAULT 'approved');
 CREATE TABLE IF NOT EXISTS pilot_sessions(
  token_hash TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES pilot_customers(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL, created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS pilot_sessions_customer ON pilot_sessions(customer_id,created);
 CREATE TABLE IF NOT EXISTS pilot_driver_docs(
  customer_id TEXT NOT NULL REFERENCES pilot_customers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, mime TEXT NOT NULL, iv BLOB NOT NULL, tag BLOB NOT NULL, payload BLOB NOT NULL,
  PRIMARY KEY(customer_id,kind));`);
 const buckets=new Map();
 let globalStart=0,globalCount=0,inFlight=0;
 const dummySalt=crypto.randomBytes(16).toString('hex');
 const documentKey=crypto.randomBytes(32);
 function guard(key,now,action){
  if(now-globalStart>=60000){globalStart=now;globalCount=0;}
  if(globalCount>=45||inFlight>=4)throw fail(429,'في محاولات كتير دلوقتي. جرّب بعد دقيقة.');
  globalCount++;
  for(const [id,x] of buckets)if(x.end<=now)buckets.delete(id);
  const x=buckets.get(key)||{end:now+windowMs,count:0};
  if(x.count>=(action==='register'||action==='driver-register'?4:8)||buckets.size>=700&&!buckets.has(key))
   throw fail(429,'محاولات كتير. جرّب تاني بعد شوية.');
  x.count++;buckets.set(key,x);
 }
 function credentials(b,action){
  const username=typeof b?.username==='string'?b.username.trim().toLowerCase():'';
  const password=typeof b?.password==='string'?b.password:'';
  const name=typeof b?.name==='string'?b.name.trim():'';
  if(!/^[a-z0-9][a-z0-9_.-]{2,29}$/.test(username))
   throw fail(400,'اسم المستخدم من ٣ لـ٣٠ حرف إنجليزي أو رقم.');
  if(password.length<10||password.length>128||!password.trim())
   throw fail(400,'كلمة المرور من ١٠ لـ١٢٨ حرف.');
  if((action==='register'||action==='driver-register')&&(name.length<2||name.length>50||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e]/u.test(name)))
   throw fail(400,'اكتب اسم عرض من حرفين لـ٥٠ حرف.');
  if(b?.role!==undefined)throw fail(400,'التسجيل مخصص للعميل فقط.');
  return {username,password,name};
 }
 function newSession(id,now){
  db.prepare('DELETE FROM pilot_sessions WHERE expires<=?').run(now);
  db.prepare('DELETE FROM pilot_sessions WHERE token_hash IN (SELECT token_hash FROM pilot_sessions WHERE customer_id=? ORDER BY created DESC,rowid DESC LIMIT -1 OFFSET 3)').run(id);
  const token=crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO pilot_sessions VALUES (?,?,?,?)').run(tokenHash(token),id,now+sessionMs,now);
  return {token,expiresAt:now+sessionMs};
 }
 async function action(name,body){
  const c=credentials(body,name),now=clock(),registering=name!=='login',driver=name==='driver-register';
  if(driver&&body?.sampleOnly!==true)throw fail(400,'التجربة بتقبل مستندات وهمية فقط.');
  const docs=driver?images(body?.documents):null;
  if(driver)expireDocuments(now);
  guard(name+':'+c.username,now,name);
  const prior=db.prepare('SELECT id,salt,password_hash,status FROM pilot_customers WHERE username=?').get(c.username);
  let salt=registering?crypto.randomBytes(16).toString('hex'):prior?.salt||dummySalt;
  let hashed;
  inFlight++;
  try{hashed=await derive(c.password,salt,32,params);}finally{inFlight--;}
  if(registering){
   if(prior||db.prepare('SELECT 1 AS hit FROM pilot_customers WHERE username=?').get(c.username))
    throw fail(409,'اسم المستخدم مستخدم. اختار اسم تاني.');
   if(db.prepare('SELECT COUNT(*) AS n FROM pilot_customers').get().n>=200)throw fail(429,'الحسابات التجريبية ممتلئة دلوقتي.');
   if(driver&&db.prepare("SELECT COUNT(*) AS n FROM pilot_customers WHERE role='driver' AND status='pending'").get().n>=25)
    throw fail(429,'طلبات السائقين التجريبية ممتلئة حاليًا.');
   const role=driver?'driver':'rider',id=role+'-'+crypto.randomUUID();
   db.exec('BEGIN IMMEDIATE');
   try{
    db.prepare('INSERT INTO pilot_customers VALUES (?,?,?,?,?,?,?,?)').run(id,c.username,c.name,salt,hashed.toString('hex'),now,role,driver?'pending':'approved');
    if(driver)for(const [kind,doc] of docs){
     const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',documentKey,iv);
     cipher.setAAD(Buffer.from(id+':'+kind));
     const payload=Buffer.concat([cipher.update(doc.bytes),cipher.final()]);
     db.prepare('INSERT INTO pilot_driver_docs VALUES (?,?,?,?,?,?)').run(id,kind,doc.mime,iv,cipher.getAuthTag(),payload);
    }
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
   return driver?{status:'pending'}:newSession(id,now);
  }
  const expected=prior?Buffer.from(prior.password_hash,'hex'):Buffer.alloc(32);
  if(!crypto.timingSafeEqual(hashed,expected)||!prior)throw fail(401,'اسم المستخدم أو كلمة المرور مش صح.');
  expireDocuments(now);
  const current=db.prepare('SELECT status FROM pilot_customers WHERE id=?').get(prior.id)?.status;
  if(current==='pending')throw fail(403,'طلب السائق لسه تحت مراجعة الإدارة.');
  if(current!=='approved')throw fail(403,'الإدارة ما وافقتش على الطلب، أو مدة التجربة انتهت.');
  return newSession(prior.id,now);
 }
 function verify(token){
  const row=db.prepare(`SELECT customers.id,customers.name,customers.role FROM pilot_sessions sessions JOIN pilot_customers customers
   ON customers.id=sessions.customer_id WHERE sessions.token_hash=? AND sessions.expires>? AND customers.status='approved'`).get(tokenHash(token),clock());
  return row?{id:row.id,name:row.name,role:row.role}:null;
 }
 function logout(token){
  if(token)db.prepare('DELETE FROM pilot_sessions WHERE token_hash=?').run(tokenHash(token));
 }
 function expireDocuments(now=clock()){
  const cutoff=now-86400000;
  db.prepare("DELETE FROM pilot_driver_docs WHERE customer_id IN (SELECT id FROM pilot_customers WHERE role='driver' AND status='pending' AND created<=?)").run(cutoff);
  db.prepare("UPDATE pilot_customers SET status='expired' WHERE role='driver' AND status='pending' AND created<=?").run(cutoff);
 }
 function reviewList(){
  expireDocuments();
  return db.prepare("SELECT id,username,name,status,created FROM pilot_customers WHERE role='driver' ORDER BY created DESC LIMIT 100").all();
 }
 function readDocument(id,kind){
  expireDocuments();
  const row=db.prepare("SELECT mime,iv,tag,payload FROM pilot_driver_docs WHERE customer_id=? AND kind=?").get(id,kind);
  if(!row)throw fail(404,'الصورة التجريبية مش متاحة.');
  const decipher=crypto.createDecipheriv('aes-256-gcm',documentKey,row.iv);
  decipher.setAAD(Buffer.from(id+':'+kind));decipher.setAuthTag(row.tag);
  return {mime:row.mime,data:Buffer.concat([decipher.update(row.payload),decipher.final()]).toString('base64')};
 }
 function decide(id,decision){
  expireDocuments();
  if(!['approved','rejected'].includes(decision))throw fail(400,'اختار قبول أو رفض.');
  db.exec('BEGIN IMMEDIATE');
  try{
   const next=db.prepare("UPDATE pilot_customers SET status=? WHERE id=? AND role='driver' AND status='pending'").run(decision,id);
   if(!next.changes)throw fail(409,'الطلب مش تحت المراجعة.');
   db.prepare('DELETE FROM pilot_driver_docs WHERE customer_id=?').run(id);
   db.exec('COMMIT');
   return {status:decision};
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 return {action,verify,logout,reviewList,readDocument,decide};
}
module.exports={customerAuth};
