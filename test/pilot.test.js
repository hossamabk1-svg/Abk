'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {createPilot}=require('../pilot');
const users=[
  {id:'r1',role:'rider',name:'عميل اختبار',token:'rider01-test-key-0123456789'}, 
  {id:'r2',role:'rider',token:'rider02-test-key-0123456789'},
  {id:'d1',role:'driver',name:'سائق اختبار',token:'driver01-test-key-0123456789'},
  {id:'d2',role:'driver',token:'driver02-test-key-0123456789'},
  {id:'a1',role:'admin',token:'admin01-test-key-0123456789'}];
const config=()=>({services:[{id:'car',name:'سيارة',base:15,km:5}]});
const from={lat:28.642,lng:30.852,label:'وسط مغاغة'},to={lat:28.621,lng:30.819,label:'وجهة اختبار'};
test('separate rider and driver: quote, dedupe, assignment race, PIN, GPS, cash receipt, rating, restart',async()=>{
  const folder=mkdtempSync(join(tmpdir(),'abk-pilot-'));const file=join(folder,'pilot.sqlite');
  let p=createPilot({file,users,fixture:true});let open=true;
  const req=(u,path,body)=>p.handle({url:path,method:body?'POST':'GET',headers:{authorization:u?'Bearer '+u.token:undefined}},path,async()=>body,config);
  const [rider,other,driver,backup,admin]=users;
  try{
    await assert.rejects(req(null,'/api/pilot/me'),{code:401});
    await assert.rejects(req(driver,'/api/pilot/quotes',{from,to,service:'car'}),{code:403});
    let [status,q]=await req(rider,'/api/pilot/quotes',{from,to,service:'car'});
    assert.equal(status,201);assert.equal(q.routeSource,'fixture');assert.ok(q.km>0&&q.minutes>0&&q.price>15);
    const payload={quoteId:q.id,key:'test-pilot-order-1'};
    await assert.rejects(req(other,'/api/pilot/rides',payload),{code:409});
    let [created,t]=await req(rider,'/api/pilot/rides',payload);
    assert.equal(created,201);assert.match(t.pin,/^\d{4}$/);const path='/api/pilot/rides/'+t.id;
    const duplicate=await req(rider,'/api/pilot/rides',payload);assert.equal(duplicate[0],200);assert.equal(duplicate[1].id,t.id);
    assert.equal((await req(rider,'/api/pilot/rides',{...payload,key:'second-order-key-02'}))[1].id,t.id);
    assert.equal((await req(other,'/api/pilot/rides'))[1].length,0);
    assert.equal((await req(driver,path))[1].pin,undefined);
    assert.equal((await req(driver,path))[1].from.label,'');
    const both=await Promise.allSettled([req(driver,path+'/action',{action:'accept'}),req(backup,path+'/action',{action:'accept'})]);
    assert.equal(both.filter(x=>x.status==='fulfilled').length,1);
    const owner=both[0].status==='fulfilled'?driver:backup;
    const wrong=owner===driver?backup:driver;
    await assert.rejects(req(wrong,path),{code:404});
    assert.equal((await req(admin,path))[1].status,'accepted');assert.equal((await req(admin,path))[1].pin,undefined);
    await assert.rejects(req(owner,path+'/action',{action:'complete'}),{code:409});
    assert.equal((await req(owner,path+'/action',{action:'arrive'}))[1].status,'arrived');
    assert.equal((await req(owner,path+'/action',{action:'start',pin:'0000'}))[0],422);
    assert.equal((await req(owner,path+'/action',{action:'start',pin:t.pin}))[1].status,'active');
    assert.equal((await req(rider,path))[1].pin,undefined);
    await req(owner,path+'/location',{lat:28.635,lng:30.848});
    assert.equal((await req(rider,path))[1].location.lat,28.635);
    const done=await req(owner,path+'/action',{action:'complete'});
    assert.equal(done[1].receipt.paidInCash,q.price);assert.equal(done[1].location,undefined);
    assert.equal((await req(rider,path+'/rating',{stars:5}))[1].rating,5);
    await assert.rejects(req(rider,path+'/rating',{stars:5}),{code:409});
    p.close();open=false;p=createPilot({file,users,fixture:true});open=true;
    assert.equal((await req(rider,path))[1].status,'completed');
    assert.equal((await req(rider,path))[1].rating,5);
    const q2=(await req(rider,'/api/pilot/quotes',{from,to,service:'car'}))[1];
    const ride2=(await req(rider,'/api/pilot/rides',{quoteId:q2.id,key:'retry-after-complete'}))[1];
    assert.equal((await req(rider,'/api/pilot/rides/'+ride2.id+'/action',{action:'cancel'}))[1].status,'cancelled');
  }finally{if(open)p.close();rmSync(folder,{recursive:true,force:true});}
});
test('price rejects missing road provider rather than inventing a distance', async()=>{
  const p=createPilot({file:':memory:',users});
  try{await assert.rejects(p.handle({url:'/api/pilot/quotes',method:'POST',headers:{authorization:'Bearer '+users[0].token}},'/api/pilot/quotes',async()=>({from,to,service:'car'}),config),{code:503});}finally{p.close();}
});
test('production-style routes use the authorized OSRM endpoint and price returned roads', async()=>{
  const real=global.fetch;
  let requested='';
  global.fetch=async u=>{requested=u.toString();return {ok:true,json:async()=>({code:'Ok',routes:[{distance:8400,duration:660}]})};};
  const p=createPilot({file:':memory:',users,router:'https://routing.example.com'});
  try{
    const [status,q]=await p.handle({url:'/api/pilot/quotes',method:'POST',headers:{authorization:'Bearer '+users[0].token}},'/api/pilot/quotes',async()=>({from,to,service:'car'}),config);
    assert.equal(status,201);assert.equal(q.routeSource,'road');assert.equal(q.km,8.4);assert.equal(q.price,57);assert.match(requested,/^https:\/\/routing\.example\.com\/route\/v1\/driving\//);
  }finally{p.close();global.fetch=real;}
});
test('HTTP staging gates legacy endpoints, and serves only opted-in pilot',async()=>{
  const modulePath=require.resolve('../server');
  const child=spawn(process.execPath,['-e',`const s=require(${JSON.stringify(modulePath)});s.listen(0,'127.0.0.1',()=>console.log(s.address().port));`],
    {env:{...process.env,ABK_CONNECTED_DEMO:'0',ABK_PREVIEW:'0',ABK_PILOT:'1',ABK_PILOT_FIXTURE:'1',ABK_DB:':memory:',ABK_PILOT_DB:':memory:',ABK_PILOT_USERS:JSON.stringify(users)}});
  try{
    const port=Number((await once(child.stdout,'data'))[0].toString().trim());
    const get=(path,opts)=>fetch('http://127.0.0.1:'+port+path,opts);
    const page=await get('/pilot');assert.equal(page.status,200);assert.match(await page.text(),/مشوارك من مغاغة/);
    assert.equal((await get('/api/trips')).status,404);
    assert.equal((await get('/api/pilot/rides')).status,401);
    const auth=await get('/api/pilot/me',{headers:{Authorization:'Bearer '+users[0].token}});
    assert.equal(auth.status,200); assert.equal((await auth.json()).role,'rider');
  }finally{child.kill();await once(child,'exit');}
});
