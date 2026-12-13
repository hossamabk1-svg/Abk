'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite');
const {customerAuth}=require('../customer-auth');
const password='test-only-long-password';
test('customer register, login, session isolation, duplicate case-folding, logout and expiry',async()=>{
 const db=new DatabaseSync(':memory:');let now=Date.UTC(2026,11,13);
 try{
  const auth=customerAuth(db,{clock:()=>now});
  await assert.rejects(auth.action('register',{username:'mashwar.test',name:'عميل اختبار',password,role:'admin'}),{code:400});
  const token=(await auth.action('register',{username:'Mashwar.Test',name:'عميل اختبار',password})).token;
  assert.equal(auth.verify(token).role,'rider');
  assert.equal(auth.verify(token).name,'عميل اختبار');
  const row=db.prepare('SELECT salt,password_hash FROM pilot_customers').get();
  assert.match(row.salt,/^[a-f0-9]{32}$/);assert.match(row.password_hash,/^[a-f0-9]{64}$/);assert.notEqual(row.password_hash,password);
  assert.notEqual(db.prepare('SELECT token_hash FROM pilot_sessions').get().token_hash,token);
  await assert.rejects(auth.action('register',{username:'mashwar.TEST',name:'تجربة ثانية',password}),{code:409});
  await assert.rejects(auth.action('login',{username:'mashwar.test',password:'wrong-pass-12345'}),{code:401});
  const other=(await auth.action('login',{username:'mashwar.test',password})).token;
  assert.notEqual(other,token);assert.equal(auth.verify(other).id,auth.verify(token).id);
  auth.logout(token);assert.equal(auth.verify(token),null);assert.ok(auth.verify(other));
  now+=8*24*60*60*1000;assert.equal(auth.verify(other),null);
 }finally{db.close();}
});

test('driver requires three sample documents and admin approval before sign-in',async()=>{
 const db=new DatabaseSync(':memory:');let now=Date.UTC(2026,11,13);
 try{
  const auth=customerAuth(db,{clock:()=>now});
  const data='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
  const documents=['record','license','identity'].map(kind=>({kind,data}));
  const payload={username:'sample.driver',name:'سائق تجربة',password,sampleOnly:true,documents};
  await assert.rejects(auth.action('driver-register',{...payload,documents:documents.slice(1)}),{code:400});
  await assert.rejects(auth.action('driver-register',{...payload,sampleOnly:false}),{code:400});
  const res=await auth.action('driver-register',payload);assert.equal(res.token,undefined);assert.equal(res.status,'pending');
  await assert.rejects(auth.action('login',{username:payload.username,password}),{code:403});
  const id=auth.reviewList()[0].id;
  const read=auth.readDocument(id,'identity');assert.equal(read.data,data);assert.equal(read.mime,'image/png');
  const stored=db.prepare("SELECT payload FROM pilot_driver_docs WHERE kind='identity'").get().payload;
  assert.notDeepEqual(Buffer.from(stored),Buffer.from(data,'base64'));
  assert.equal(auth.decide(id,'approved').status,'approved');
  assert.throws(()=>auth.readDocument(id,'identity'),{code:404});
  const session=await auth.action('login',{username:payload.username,password});assert.equal(auth.verify(session.token).role,'driver');
  const second=await auth.action('driver-register',{...payload,username:'source.driver2'});assert.equal(second.status,'pending');
  now+=86400001;
  assert.equal(auth.reviewList().find(x=>x.username==='source.driver2').status,'expired');
 }finally{db.close();}
});
