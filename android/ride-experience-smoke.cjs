'use strict';
const {chromium,devices}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const accounts=['rider','driver','admin'].map(role=>({id:'qa-'+role,role,token:randomBytes(32).toString('base64url')}));
Object.assign(process.env,{ABK_PREVIEW:'0',ABK_CONNECTED_DEMO:'1',ABK_PILOT:'1',ABK_PILOT_FIXTURE:'1',ABK_PILOT_DB:':memory:',ABK_PILOT_USERS:JSON.stringify(accounts)});
const server=require('../server');
const origin='https://appassets.androidplatform.net';
const assets=path.resolve(process.argv[2]||path.join(__dirname,'build','ota-406'));
const type={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.wasm':'application/wasm'};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const api='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']});
  const pages={}, faults=[];
  for(const account of accounts){
   const context=await browser.newContext({...devices['Galaxy S9+']});
   await context.addInitScript(token=>sessionStorage.setItem('abk.pilot.session',token),account.token);
   await context.route(origin+'/**',async route=>{
    const req=route.request(), url=new URL(req.url());
    if(url.pathname==='/app-config.js')return route.fulfill({contentType:type['.js'],body:'window.ABK_APP='+JSON.stringify({role:account.role,origin})+';'});
    if(url.pathname.startsWith('/api/pilot/')){
     if(url.pathname.endsWith('/quotes')&&req.postDataJSON()?.service==='delivery')return route.fulfill({status:503,json:{error:'اختبار تعطل تسعير خدمة واحدة'}});
     const headers=await req.allHeaders(), upstream=await fetch(api+url.pathname,{method:req.method(),headers:{Origin:origin,Authorization:headers.authorization||'',...(headers['content-type']?{'Content-Type':headers['content-type']}:{})},body:req.postDataBuffer()||undefined});
     return route.fulfill({status:upstream.status,contentType:'application/json',body:await upstream.text()});
    }
    if(!/^\/[a-z0-9._-]+$/.test(url.pathname))return route.fulfill({status:404});
    const file=path.join(assets,url.pathname);
    if(!fs.existsSync(file))return route.fulfill({status:404});
    let body=fs.readFileSync(file);
    if(url.pathname==='/index.html')body=body.toString().replace('</head>','<script src="/app-config.js"></script></head>');
    return route.fulfill({body,contentType:type[path.extname(file)]||'text/plain'});
   });
   const page=await context.newPage();page.setDefaultTimeout(18000);
   page.on('pageerror',error=>faults.push(error.message));
   pages[account.role]=page;await page.goto(origin+'/index.html');
  }
  const {rider:r,driver:d,admin:a}=pages;
  const b=(p,n)=>p.getByRole('button',{name:n,exact:typeof n==='string'});
  const see=(p,s)=>p.getByText(s,{exact:true}).first().waitFor();
  await see(r,'رايح فين؟');await see(d,'طلبات المشاوير');await see(a,'لوحة الإدارة');
  await b(a,'طلبات السائقين').click();await b(a,/^للمراجعة/).click();
  await see(a,'مفيش طلبات تسجيل سائقين.');await b(a,'رجوع').click();
  await b(r,'إلى أين؟').click();await r.getByRole('textbox',{name:'الوجهة',exact:true}).fill('الشيخ زياد');
  await b(r,/الشيخ زياد/).click();
  await b(r,/تأكيد الطلب ·/).waitFor();
  await r.locator('#routeHud').waitFor({state:'visible'});
  await r.locator('.route-pin.dest').waitFor();
  assert.match(await r.locator('#routeHud').innerText(),/الشيخ زياد/);
  assert.equal(await r.locator('#sheet').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(24, 33, 41)');
  await r.waitForFunction(()=>document.querySelector('#map').clientHeight>=innerHeight*.40);
  assert.equal(await r.locator('#nav').isVisible(),false);
  await b(r,/مشوار موتوسيكل/).click();
  assert.match(await r.locator('.chosenRide').innerText(),/مشوار موتوسيكل/);
  await b(r,/مشوار عادي/).click();
  if(process.env.ABK_RIDER_SCREENSHOT)await r.screenshot({path:process.env.ABK_RIDER_SCREENSHOT});
  assert.equal(await b(r,/مشوار توصيل/).isDisabled(),true,'unavailable quote must not stop other quotes');
  await b(r,/تأكيد الطلب ·/).click();await see(r,'بندور على سائق');
  await b(d,/^طلبات ·/).click();await b(d,'اقبل المشوار').click();await see(r,'السائق في الطريق ليك');
  await b(a,/^جارية · 1/).click();await see(a,'السائق في الطريق ليك');
  await b(d,/^جارية · 1/).click();await b(d,'وصلت للراكب').click();await see(r,'السائق وصل');
  const pin=await r.locator('#booking-pin').innerText();
  await d.getByRole('textbox',{name:'رمز الراكب'}).fill(pin);
  await b(d,'ابدأ المشوار').click();await see(r,'في الطريق للوجهة');
  await b(d,'إنهاء المشوار').click();await see(r,'المشوار خلص');
  await see(r,/إيصال الرحلة/);
  await b(a,/^مكتملة · 1/).click();await see(a,'المشوار خلص');
  await b(d,/^مكتملة · 1/).click();await see(d,'المشوار خلص');
  assert.match(await d.locator('.metric').last().innerText(),/[١-٩1-9]/,'cash total comes from completed receipt');
  await b(r,'احفظ التقييم').click();await see(r,'التقييم: 5/5');
  await b(r,'رجوع').click();await see(r,'وجهاتك الأخيرة');
  await b(r,'الشيخ زياد').click();await b(r,/تأكيد الطلب ·/).waitFor();
  await b(r,/تأكيد الطلب ·/).click();await b(r,'إلغاء المشوار').click();await b(r,'تأكيد').click();await see(r,'المشوار اتلغى');
  await b(a,/^ملغاة · 1/).click();await see(a,'المشوار اتلغى');
  assert.deepEqual(faults,[]);
  console.log('PASS: rider quote fallback, rebook/history, PIN ride, receipt/rating and cancellation; driver queue and cash; admin filters/review (three mobile-sized browser sessions, isolated real API).');
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
