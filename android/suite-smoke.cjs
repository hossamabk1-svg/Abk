'use strict';
const {chromium,devices}=require('playwright-core'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const api=process.env.ABK_TEST_URL;
const keys=JSON.parse(process.env.ABK_TEST_ACCOUNTS||'{}');
const origin='https://appassets.androidplatform.net';
const root=path.resolve(__dirname,'build','assets','web');
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.wasm':'application/wasm'};
const testOrigin=async()=>{
 const headers={Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'};
 const r=await fetch(api+'/api/pilot/rides',{method:'OPTIONS',headers});assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-origin'),origin);
 assert.equal((await fetch(api+'/api/pilot/rides')).status,401);
 assert.equal((await fetch(api+'/api/trips')).status,404);
 assert.equal((await fetch(api+'/api/pilot/rides',{headers:{Origin:'https://example.com'}})).status,403);
};
(async()=>{
 await testOrigin();
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox',...(process.env.HTTPS_PROXY?['--proxy-server='+process.env.HTTPS_PROXY]:[])]});
 try{
  const users={};
  for(const role of ['rider','driver','admin']){
   const context=await browser.newContext({...devices['Galaxy S9+']});
   const p=await context.newPage();p.setDefaultTimeout(20000);users[role]=p;
   p.on('requestfailed',r=>{if(r.url().startsWith(api))console.error(r.method(),new URL(r.url()).pathname,r.failure()?.errorText);});
   // The isolated test browser lacks the execution environment's CA.
   // Relay only this test API through Node's verified HTTPS transport.
   await context.route(api+'/api/pilot/**',async route=>{
    const req=route.request(),headers=await req.allHeaders();
    const allowed=['origin','authorization','content-type','access-control-request-method','access-control-request-headers'];
    const upstream=await fetch(req.url(),{method:req.method(),headers:Object.fromEntries(allowed.filter(k=>headers[k]).map(k=>[k,headers[k]])),
      body:req.postDataBuffer()||undefined,signal:AbortSignal.timeout(16000)});
    const copied=Object.fromEntries([...upstream.headers].filter(([k])=>k.startsWith('access-control-')||k==='content-type'));
    await route.fulfill({status:upstream.status,headers:copied,body:Buffer.from(await upstream.arrayBuffer())});
   });
   await context.route(origin+'/**', async route=>{
    const file=new URL(route.request().url()).pathname;
    if(file==='/app-config.js')return route.fulfill({contentType:'application/javascript',body:'window.ABK_APP='+JSON.stringify({role,origin:api})+';'});
    const filename=path.join(root,file);
    if(!/^\/[a-z0-9._-]+$/.test(file)||!fs.existsSync(filename))return route.fulfill({status:404});
    let body=fs.readFileSync(filename);
    if(file==='/index.html')body=body.toString().replace('</head>','<script src="/app-config.js"></script></head>');
    await route.fulfill({body,contentType:mime[path.extname(file)]||'text/plain'});
   });
   await p.goto(origin+'/index.html');
  }
  const {rider:r,driver:d,admin:a}=users;
  const btn=(p,n)=>p.getByRole('button',{name:n,exact:true});
  const see=(p,label)=>p.getByText(label,{exact:true}).first().waitFor();
  const login=async(p,k)=>{await p.getByLabel('مفتاح حساب التجربة').fill(k);await btn(p,'دخول').click();};
  await login(d,keys.rider);await see(d,'المفتاح ده لدور تاني. استخدم مفتاح السائق.');
  await Promise.all([login(r,keys.rider),login(d,keys.driver),login(a,keys.admin)]);
  await Promise.all([see(r,'رايح فين؟'),see(d,'طلبات المشاوير'),see(a,'لوحة الإدارة')]);
  const ride=async()=>{
   await btn(r,'الرئيسية').click();
   await btn(r,'إلى أين؟').click();
   await r.getByRole('textbox',{name:'الوجهة',exact:true}).fill('الشيخ زياد');
   await r.getByRole('button',{name:/الشيخ زياد/}).click();
   await r.getByRole('button',{name:/تأكيد الطلب ·/}).click();
   await see(r,'بندور على سائق');
  };
  await ride();
  await see(a,'بندور على سائق');await btn(d,'اقبل المشوار').click();
  await see(r,'السائق في الطريق ليك');await btn(d,'وصلت للراكب').click();await see(d,'السائق وصل');
  d.once('dialog',x=>x.accept());await btn(d,'إلغاء المشوار').click();
  await Promise.all([see(r,'المشوار اتلغى'),see(a,'الإلغاء بواسطة: السائق')]);
  await ride();
  r.once('dialog',x=>x.accept());await btn(r,'إلغاء المشوار').click();
  await see(a,'الإلغاء بواسطة: العميل');
  await ride();
  await btn(d,'اقبل المشوار').click();
  await btn(d,'وصلت للراكب').click();
  await see(r,'السائق وصل');
  const pin=await r.locator('#booking-pin').innerText();
  await d.getByRole('textbox',{name:'رمز الراكب'}).fill(pin);
  await btn(d,'ابدأ المشوار').click();await see(a,'في الطريق للوجهة');
  assert.equal(await btn(d,'إلغاء المشوار').count(),0);
  await btn(d,'إنهاء المشوار').click();await see(r,'المشوار خلص');
  await btn(r,'احفظ التقييم').click();await see(a,'التقييم: 5/5');
  console.log('PASS: three separately signed-in mobile-sized UIs on one HTTPS backend, role mismatch blocked, driver and rider cancellation propagated to admin, active cancellation absent, full ride and rating shared');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
