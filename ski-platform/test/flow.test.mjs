import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// Keep test instances isolated from hosted runtime credentials, cookies and database.
for (const key of ['ADMIN_EMAIL','ADMIN_PASSWORD','PILOT_ACCESS_CODE','COOKIE_SECURE','DB_PATH']) delete process.env[key];

test('pilot workflow, role isolation, capacity, GPS consent and durable database',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ski-pilot-')), dbPath=join(dir,'data.sqlite');
 let server=createApp({dbPath,adminEmail:'dispatch@example.test',adminPassword:'TestOnlyPass!12345'});
 let base; const start=async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;};
 const call=async(path,{cookie='',body,status=200,origin}={})=>{const headers={};if(cookie)headers.Cookie=cookie;if(body!==undefined)headers['Content-Type']='application/json';if(origin)headers.Origin=origin;const r=await fetch(base+'/api'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)});const json=await r.json();assert.equal(r.status,status,JSON.stringify(json));return {json,cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 const register=(name,role,capacity=4)=>call('/register',{body:{name,email:name+'@example.test',password:'TestOnlyPass!12345',role,phone:'555-0100',vehicle:'Test truck',capacity}});
 try{
 await start();
 assert.equal((await call('/health')).json.ok,true);
 const page=await fetch(base);assert.match(await page.text(),/Mountain Dispatch/);
 await call('/dashboard',{status:401});
 await call('/register',{body:{name:'fake',email:'f@example.test',password:'TestOnlyPass!12345',role:'admin'},status:400});
 const admin=(await call('/login',{body:{email:'dispatch@example.test',password:'TestOnlyPass!12345'}})).cookie;
 const {cookie:driver,json:d}=await register('driver','driver');
 const {cookie:otherDriver,json:od}=await register('otherdriver','driver');
 const {cookie:pax}=await register('passenger','passenger');
 const {cookie:outsider}=await register('outsider','passenger');
 assert.deepEqual((await call('/dashboard',{cookie:driver})).json.trips,[]);
 const departure=new Date(Date.now()+86400000).toISOString(),return_time=new Date(Date.now()+90000000).toISOString();
 const spec={destination:'Lee Canyon',pickup:'Pilot meeting point',departure,return_time,capacity:4,price:15000};
 await call('/admin/trips',{cookie:pax,body:spec,status:403});
 await call('/admin/trips',{cookie:admin,body:spec,origin:'https://evil.example',status:403});
 const t=(await call('/admin/trips',{cookie:admin,body:spec,status:201})).json.id;
 const t2=(await call('/admin/trips',{cookie:admin,body:spec,status:201})).json.id;
 await call('/admin/trips/'+t+'/assign',{cookie:admin,body:{driver_id:d.user.id},status:400});
 await call('/admin/drivers/'+d.user.id+'/approval',{cookie:admin,body:{approved:true}});
 await call('/admin/drivers/'+od.user.id+'/approval',{cookie:admin,body:{approved:true}});
 await call('/admin/trips/'+t+'/assign',{cookie:admin,body:{driver_id:d.user.id}});
 await call('/admin/trips/'+t2+'/assign',{cookie:admin,body:{driver_id:d.user.id},status:409});
 await call('/admin/drivers/'+d.user.id+'/approval',{cookie:admin,body:{approved:false},status:409});
 await call('/trips/'+t+'/status',{cookie:driver,body:{status:'active'},status:409});
 const b=(await call('/trips/'+t+'/book',{cookie:pax,body:{seats:4},status:201})).json.id;
 await call('/trips/'+t+'/book',{cookie:outsider,body:{seats:1},status:409});
 await call('/bookings/'+b+'/status',{cookie:pax,body:{status:'confirmed'},status:403});
 await call('/bookings/'+b+'/status',{cookie:admin,body:{status:'confirmed'}});
 await call('/trips/'+t+'/status',{cookie:otherDriver,body:{status:'active'},status:403});
 await call('/trips/'+t+'/sharing',{cookie:driver,body:{enabled:true,consent:true},status:409});
 await call('/gps-test/sharing',{cookie:driver,body:{enabled:true,consent:true}});
 await call('/trips/'+t+'/status',{cookie:driver,body:{status:'active'}});
 assert.equal((await call('/gps-test/'+d.user.id+'/location',{cookie:admin})).json.active,false);
 await call('/gps-test/sharing',{cookie:driver,body:{enabled:true,consent:true},status:409});
 await call('/trips/'+t+'/sharing',{cookie:driver,body:{enabled:true},status:409});
 await call('/trips/'+t+'/location',{cookie:driver,body:{lat:36,lon:-115,accuracy:12},status:403});
 await call('/trips/'+t+'/sharing',{cookie:driver,body:{enabled:true,consent:true}});
 await call('/trips/'+t+'/location',{cookie:otherDriver,body:{lat:36,lon:-115,accuracy:12},status:403});
 await call('/trips/'+t+'/location',{cookie:driver,body:{lat:999,lon:-115,accuracy:12},status:400});
 await call('/trips/'+t+'/location',{cookie:driver,body:{lat:36.12,lon:-115.15,accuracy:12}});
 const known=(await call('/trips/'+t+'/location',{cookie:pax})).json.location;
 assert.equal(known.lat,36.12);
 assert.equal((await call('/trips/'+t+'/location',{cookie:admin})).json.location.lon,-115.15);
 await call('/trips/'+t+'/location',{cookie:outsider,status:403});
 await call('/trips/'+t+'/location',{cookie:otherDriver,status:403});
 assert.equal((await call('/dashboard',{cookie:outsider})).json.bookings.length,0);
 await call('/trips/'+t+'/sharing',{cookie:driver,body:{enabled:false}});
 assert.equal((await call('/trips/'+t+'/location',{cookie:pax})).json.location,null);
 await call('/trips/'+t+'/sharing',{cookie:driver,body:{enabled:true,consent:true}});
 await call('/trips/'+t+'/location',{cookie:driver,body:{lat:36.14,lon:-115.16,accuracy:14}});
 await call('/trips/'+t+'/status',{cookie:driver,body:{status:'completed'}});
 assert.equal((await call('/trips/'+t+'/location',{cookie:pax})).json.location,null);
 await call('/trips/'+t+'/location',{cookie:driver,body:{lat:36.14,lon:-115.16,accuracy:14},status:403});
 await call('/logout',{cookie:outsider,body:{}});
 await call('/dashboard',{cookie:outsider,status:401});
 await new Promise(r=>server.close(r));
 server=createApp({dbPath});await start();
 const adminAgain=(await call('/login',{body:{email:'dispatch@example.test',password:'TestOnlyPass!12345'}})).cookie;
 assert.equal((await call('/dashboard',{cookie:adminAgain})).json.trips.find(tr=>tr.id===t).status,'completed');
 }finally{await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});}
});

test('single branded login, invitation-only registration and protected API',async()=>{
 const accessCode='TestAccessOnlyCode123456789';
 const server=createApp({dbPath:':memory:',adminEmail:'admin@example.test',adminPassword:'TestOnlyPass!12345',accessCode});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const post=(path,b)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
 try{
 const health=await fetch(base+'/api/health');
 assert.equal(health.status,200);assert.deepEqual(await health.json(),{ok:true,mode:'staging'});
 const page=await fetch(base);assert.equal(page.status,200);assert.equal(page.headers.get('www-authenticate'),null);assert.equal(page.headers.get('referrer-policy'),'strict-origin-when-cross-origin');assert.match(page.headers.get('content-security-policy'),/connect-src 'self' https:\/\/tile\.openstreetmap\.org/);assert.match(await page.text(),/Mountain Dispatch/);
 const me=await fetch(base+'/api/me');assert.deepEqual(await me.json(),{user:null,invitationRequired:true});
 assert.equal((await fetch(base+'/api/dashboard')).status,401);
 const applicant={name:'Pilot tester',email:'new@example.test',password:'TestOnlyPass!12345',role:'passenger',phone:'555-0101'};
 assert.equal((await post('/api/register',applicant)).status,403);
 assert.equal((await post('/api/register',{...applicant,invite_code:'wrong'})).status,403);
 const registered=await post('/api/register',{...applicant,invite_code:accessCode});assert.equal(registered.status,200);assert.equal((await registered.json()).user.role,'passenger');
 const login=await post('/api/login',{email:'admin@example.test',password:'TestOnlyPass!12345'});assert.equal(login.status,200);assert.equal((await login.json()).user.role,'admin');
 const cookie=login.headers.get('set-cookie').split(';')[0];
 assert.equal((await fetch(base+'/api/dashboard',{headers:{Cookie:cookie}})).status,200);
 }finally{await new Promise(r=>server.close(r));}
});

test('standalone GPS test needs driver approval and consent, isolates access, expires without trip or reservations',async()=>{
 const server=createApp({dbPath:':memory:',adminEmail:'dispatch@example.test',adminPassword:'TestOnlyPass!12345'});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 const call=async(path,cookie,body,status=200)=>{
  const headers={};if(cookie)headers.Cookie=cookie;if(body!==undefined)headers['Content-Type']='application/json';
  const res=await fetch(url+'/api'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)});
  const payload=await res.json();assert.equal(res.status,status,JSON.stringify(payload));return {payload,cookie:res.headers.get('set-cookie')?.split(';')[0]};
 };
 const register=(name,role)=>call('/register','',{name,email:name+'@example.test',password:'TestOnlyPass!12345',role,phone:'555-0100',vehicle:'Test vehicle',capacity:4});
 const actualNow=Date.now;
 try{
  const admin=(await call('/login','',{email:'dispatch@example.test',password:'TestOnlyPass!12345'})).cookie;
  const d=await register('testdriver','driver'),other=await register('otherdriver','driver'),passenger=await register('passenger','passenger'),driverId=d.payload.user.id;
  const sharing='/gps-test/sharing',location='/gps-test/location',read='/gps-test/'+driverId+'/location';
  await call(sharing,d.cookie,{enabled:true,consent:true},403);
  await call('/admin/drivers/'+driverId+'/approval',admin,{approved:true});
  await call('/admin/drivers/'+other.payload.user.id+'/approval',admin,{approved:true});
  await call(sharing,d.cookie,{enabled:true},400);
  await call(sharing,passenger.cookie,{enabled:true,consent:true},403);
  const start=await call(sharing,d.cookie,{enabled:true,consent:true});
  assert.ok(start.payload.expires-Date.now()<=900000&&start.payload.expires>Date.now());
  await call(location,d.cookie,{lat:999,lon:0,accuracy:10},400);
  await call(location,d.cookie,{lat:36.1,lon:-115.2,accuracy:15});
  const gps=(await call(read,admin)).payload;assert.equal(gps.location.lat,36.1);assert.equal(gps.active,true);
  assert.equal((await call(read,d.cookie)).payload.location.lon,-115.2);
  await call(read,other.cookie,undefined,403);await call(read,passenger.cookie,undefined,403);
  const dashboard=(await call('/dashboard',admin)).payload;assert.equal(dashboard.trips.length,0);assert.equal(dashboard.bookings.length,0);assert.equal(dashboard.gpsTests[0].id,'test:'+driverId);
  assert.equal((await call('/gps-test/active',admin)).payload.gpsTests.length,1);
  await call('/gps-test/active',passenger.cookie,undefined,403);
  await call(sharing,d.cookie,{enabled:false});assert.deepEqual((await call(read,admin)).payload,{location:null,active:false});
  await call(location,d.cookie,{lat:36.1,lon:-115.2,accuracy:15},403);
  await call(sharing,d.cookie,{enabled:true,consent:true});await call(location,d.cookie,{lat:36.1,lon:-115.2,accuracy:15});
  Date.now=()=>actualNow()+16*60*1000;
  assert.deepEqual((await call(read,admin)).payload,{location:null,active:false});
  await call(location,d.cookie,{lat:36.1,lon:-115.2,accuracy:15},403);
  assert.equal((await call('/gps-test/active',admin)).payload.gpsTests.length,0);
 }finally{Date.now=actualNow;await new Promise(r=>server.close(r));}
});
