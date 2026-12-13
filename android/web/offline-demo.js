'use strict';
(() => {
  const dbKey = 'abk.mashwar.offline.db.v1';
  const config = DEMO_CONFIG;
  const users = [
    {id:'demo-rider',role:'rider',name:'عميل تجربة',token:'demo_rider_local_only_never_server'},
    {id:'demo-driver',role:'driver',name:'سائق تجربة',token:'demo_driver_local_only_never_server'},
    {id:'demo-admin',role:'admin',name:'إدارة تجربة',token:'demo_admin_local_only_never_server'}
  ];
  const saveBytes = bytes => {
    let binary='';
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    localStorage.setItem(dbKey,btoa(binary));
  };
  const randomInt=(min,max)=>{
    const range=max-min, limit=4294967296-(4294967296%range), x=new Uint32Array(1);
    do {crypto.getRandomValues(x);} while(x[0]>=limit);
    return min+(x[0]%range);
  };
  function uuid(){
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64; bytes[8]=(bytes[8]&63)|128;
    return Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('');
  }
  window.abkDemoUuid=uuid;
  async function init(){
    const SQL=await initSqlJs({locateFile:n=>'/'+n});
    const raw=localStorage.getItem(dbKey);
    const sqlite=new SQL.Database(raw?Uint8Array.from(atob(raw),x=>x.charCodeAt(0)):undefined);
    const require=name=>{
      if(name==='node:crypto')return {randomInt,randomUUID:uuid};
      if(name==='node:sqlite')return {DatabaseSync:class {
        exec(sql){sqlite.run(sql);}
        prepare(sql){
          const query=(args,all)=>{
            const stmt=sqlite.prepare(sql),rows=[];
            try{stmt.bind(args);while(stmt.step()){const row=stmt.getAsObject();if(!all)return row;rows.push(row);}}finally{stmt.free();}
            return all?rows:undefined;
          };
          return {get:(...args)=>query(args,false),all:(...args)=>query(args,true),run:(...args)=>sqlite.run(sql,args)};
        }
        close(){sqlite.close();}
      }};
      throw Error('Unsupported demo module');
    };
    const module={exports:{}};
    (function(require,module){
PILOT_LOGIC
    })(require,module);
    const app=module.exports.createPilot({file:':memory:',users,fixture:true,hash:v=>v});
    return async (path,role,data)=>{
      const u=users.find(u=>u.role===role);
      const url='/api/pilot'+path;
      const [status,value]=await app.handle({url,method:data?'POST':'GET',headers:{authorization:'Bearer '+u?.token}},url,async()=>data,()=>config);
      if(data)saveBytes(sqlite.export());
      if(status>=400)throw Error(value.error);
      return value;
    };
  }
  let server;
  window.abkOfflineRequest=async(path,role,data)=>(await (server ||= init()))(path,role,data);
  window.abkResetDemo=()=>{
    if(confirm('تمسح رحلات التجربة المحفوظة على الجهاز؟')){localStorage.removeItem(dbKey);location.reload();}
  };
})();
