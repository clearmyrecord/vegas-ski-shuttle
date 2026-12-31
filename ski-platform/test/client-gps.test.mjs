import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const functions=source.slice(source.indexOf('async function flushPosition('),source.indexOf('function locationError('));
function harness(){
 let time=100000;
 const calls=[],health=[];
 let fail=false;
 const context=vm.createContext({
   Date:class extends Date{static now(){return time;}},
   navigator:{onLine:true},calls,
   tracking:null,updateHealth(){health.push('update');},updateMap:async()=>{},gpsPath:()=>'/test',
   api:async(path,body)=>{calls.push(body);if(fail)throw Error('offline');return {ok:true};},
   clearLocalTracking(){context.tracking=null;},invalidateSession(){context.tracking=null;},tell(){},load:async()=>{}
 });
 vm.runInContext(functions,context);
 const st={trip:'x',pending:null,lastAttempt:0,lastSent:null,busy:false,issue:''};context.tracking=st;
 return {context,calls,st,time(n){time+=n;},fail(n){fail=n;},online(v){context.navigator.onLine=v;},push(lat){context.p={coords:{latitude:lat,longitude:-115,accuracy:12},timestamp:time};vm.runInContext('acceptPosition(tracking,p)',context);},flush(){return vm.runInContext('flushPosition(tracking)',context);}};
}
const settle=()=>new Promise(r=>setImmediate(r));
test('offline browser holds only newest recent fix and reconnect sends it',async()=>{
 const h=harness();h.online(false);h.push(36);h.time(1000);h.push(37);assert.equal(h.calls.length,0);assert.equal(h.st.pending.lat,37);
 h.online(true);await h.flush();assert.equal(h.calls.length,1);assert.equal(h.calls[0].lat,37);assert.equal(h.st.pending,null);
});
test('expired fix is discarded, interrupted upload retries recent fix only',async()=>{
 const h=harness();h.online(false);h.push(36);h.time(31000);h.online(true);await h.flush();assert.equal(h.calls.length,0);assert.equal(h.st.pending,null);
 h.fail(true);h.push(38);await settle();assert.equal(h.calls.length,1);assert.equal(h.st.pending.lat,38);
 h.time(4000);h.fail(false);await h.flush();assert.equal(h.calls.length,2);assert.equal(h.st.pending,null);
});
test('client suppresses stale or disconnected positions even between server refreshes',()=>{
 const fn=source.slice(source.indexOf('function freshGPS('),source.indexOf('function syncMapFromDashboard('));
 const context=vm.createContext({Date,dashboardOnline:true});
 vm.runInContext(fn,context);
 context.t={gpsStatus:'live',location:{lat:36,lon:-115,updated:new Date(Date.now()-121000).toISOString()}};
 const stale=vm.runInContext('freshGPS(t)',context);assert.equal(stale.gpsStatus,'stale');assert.equal(stale.location,null);
 context.dashboardOnline=false;context.t.location.updated=new Date().toISOString();
 const offline=vm.runInContext('freshGPS(t)',context);assert.equal(offline.gpsStatus,'disconnected');assert.equal(offline.location,null);
});
