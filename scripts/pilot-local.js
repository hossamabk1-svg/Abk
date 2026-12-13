'use strict';
const {randomBytes}=require('node:crypto');
const {spawn}=require('node:child_process');
const {join}=require('node:path');
const users=['rider','driver','admin'].map((role,i)=>({
  id:role+'-local',role,name:['عميل اختبار','سائق اختبار','إدارة اختبار'][i],
  token:randomBytes(24).toString('base64url')
}));
const env={...process.env,ABK_PREVIEW:'0',ABK_PILOT:'1',ABK_PILOT_FIXTURE:'1',
  ABK_PILOT_USERS:JSON.stringify(users),ABK_PILOT_DB:process.env.ABK_PILOT_DB||':memory:',ABK_DB:':memory:',
  PORT:process.env.PORT||'3000'};
console.log('Private loopback test: http://127.0.0.1:'+env.PORT+'/pilot');
console.log('Use separate browser tabs for the three roles. Synthetic route distances; no real bookings.');
for(const u of users)console.log(u.role+': '+u.token);
const child=spawn(process.execPath,[join(__dirname,'..','server.js')],{env,stdio:'inherit'});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>child.kill(signal));
child.on('exit',c=>{process.exitCode=c||0;});
