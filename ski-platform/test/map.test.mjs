import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

// Exercise the actual browser tile loader with a small DOM stand-in and a synthetic response.
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const mapFunctions=source.slice(source.indexOf('function merc('),source.indexOf('function drawMap('));
const flush=()=>new Promise(r=>setImmediate(r));
function harness(response){
 const calls=[],errors=[],nodes=[];
 const map={prepend(layer){nodes.push(layer);}};
 const context=vm.createContext({
  AbortController,URL,Image:class {style={};addEventListener(){}remove(){}},
  document:{createElement(){return {children:[],append(node){this.children.push(node);},remove(){this.removed=true;}};}},
  fetch:async (url,options)=>{calls.push({url,options});return response;},map,calls,errors
 });
 vm.runInContext('let tileState=null;let tiles=true;let tileFailure=null;'+mapFunctions,context);
 return {calls,errors,context,draw(){vm.runInContext('populateTiles(map,8,[12000,25000],200,200,e=>{errors.push(e);disposeTiles()})',context);}};
}
test('visible map tiles use a valid referrer, browser cache, and are reused on GPS refresh',async()=>{
 const h=harness({ok:true,headers:new Headers({'content-type':'image/png'}),blob:async()=>new Blob(['synthetic'],{type:'image/png'})});
 h.draw();await flush();const n=h.calls.length;
 assert.ok(n>0&&n<=4); assert.equal(h.errors.length,0);
 for(const c of h.calls){assert.match(c.url,/^https:\/\/tile\.openstreetmap\.org\/8\//);assert.equal(c.options.cache,'default');assert.equal(c.options.referrerPolicy,'origin');assert.equal(c.options.credentials,'omit');}
 h.draw();await flush();assert.equal(h.calls.length,n);
 vm.runInContext('disposeTiles()',h.context);
});
test('HTTP 403 tiles never become map images and trigger fallback',async()=>{
 const h=harness({ok:false,status:403});h.draw();await flush();
 assert.match(h.errors[0],/403/);
 assert.equal(vm.runInContext('tileState===null',h.context),true);
});
