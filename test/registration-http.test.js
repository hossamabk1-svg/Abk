'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const fixtures=['rider','driver','admin'].map(role=>({id:'static-'+role,role,token:randomBytes(32).toString('base64url')}));
Object.assign(process.env,{ABK_PREVIEW:'0',ABK_CONNECTED_DEMO:'1',ABK_PILOT:'1',ABK_PILOT_FIXTURE:'1',ABK_DB:':memory:',ABK_PILOT_DB:':memory:',ABK_PILOT_USERS:JSON.stringify(fixtures)});
const server=require('../server');
test('registered customer can request rides; driver cannot sign in until admin approves all submitted samples',async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const pass='demo-test-phrase-123';
 const origin='https://appassets.androidplatform.net';
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
 async function call(path,{token,body,code=200}={}){
  const res=await fetch(base+'/api/pilot'+path,{headers:{Origin:origin,...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined});
  assert.equal(res.status,code,path);
  assert.equal(res.headers.get('access-control-allow-origin'),origin);
  return res.json();
 }
 try{
  const rider=(await call('/auth/register',{body:{username:'test-rider',name:'عميل الاختبار',password:pass},code:201})).token;
  assert.equal((await call('/me',{token:rider})).role,'rider');
  const q=await call('/quotes',{token:rider,body:{from:{lat:28.646,lng:30.841},to:{lat:28.633,lng:30.823},service:'car'},code:201});
  await call('/rides',{token:rider,body:{quoteId:q.id,key:'demo-test-key-registration'},code:201});
  await call('/auth/driver-register',{body:{username:'test-driver',name:'سائق الاختبار',password:pass,sampleOnly:true,documents:['record','license','identity'].map(kind=>({kind,data:png}))},code:201});
  await call('/auth/login',{body:{username:'test-driver',password:pass},code:403});
  await call('/driver-review',{token:rider,code:403});
  const admin=fixtures.find(u=>u.role==='admin').token;
  const requests=await call('/driver-review',{token:admin});assert.equal(requests.length,1);
  const record='/driver-review/'+requests[0].id;
  for(const kind of ['record','license','identity'])assert.equal((await call(record+'/'+kind,{token:admin})).data,png);
  await call(record,{token:rider,body:{decision:'approved'},code:403});
  await call(record,{token:admin,body:{decision:'approved'}});
  await call(record+'/identity',{token:admin,code:404});
  const driver=(await call('/auth/login',{body:{username:'test-driver',password:pass}})).token;
  assert.equal((await call('/me',{token:driver})).role,'driver');
  assert.equal((await call('/rides',{token:driver}))[0].status,'requested');
  await call('/auth/logout',{token:driver,body:{}});await call('/me',{token:driver,code:401});
 }finally{await new Promise(resolve=>server.close(resolve));}
});
