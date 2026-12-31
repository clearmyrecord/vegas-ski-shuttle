import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

// Exercise actual tile positioning, requests, caching-by-reuse and unavailable-map fallback.
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const mapFunctions=source.slice(source.indexOf('function merc('),source.indexOf('function drawMap('));
function harness(){
 const images=[],errors=[],nodes=[];
 const map={prepend(layer){nodes.push(layer);}};
 class FakeImage{
   style={};handlers={};
   constructor(){images.push(this);}
   addEventListener(name,fn){this.handlers[name]=fn;}
   remove(){this.removed=true;}
   emitError(){this.handlers.error?.();}
 }
 const context=vm.createContext({
  Image:FakeImage,
  document:{createElement(){return {children:[],append(node){this.children.push(node);},remove(){this.removed=true;}};}},
  map,errors
 });
 vm.runInContext('let tileState=null;let tiles=true;let tileFailure=null;'+mapFunctions,context);
 return {images,errors,context,draw(){vm.runInContext('populateTiles(map,8,[12000,25000],200,200,e=>{errors.push(e);disposeTiles()})',context);}};
}
test('direct visible street images avoid CORS, use origin referrer, reuse tiles on refresh',()=>{
 const h=harness();h.draw();const n=h.images.length;
 assert.ok(n>0&&n<=4);
 for(const img of h.images){assert.match(img.src,/^https:\/\/tile\.openstreetmap\.org\/8\/\d+\/\d+\.png$/);assert.equal(img.referrerPolicy,'origin');assert.equal(img.crossOrigin,undefined);}
 h.draw();assert.equal(h.images.length,n);
 vm.runInContext('disposeTiles()',h.context);
 assert.ok(h.images.every(i=>i.removed));
});
test('map image error triggers fallback once; failed tiles are removed',()=>{
 const h=harness();h.draw();
 h.images[0].emitError();h.images.slice(1).forEach(i=>i.emitError());
 assert.equal(h.errors.length,1);assert.match(h.errors[0],/unavailable/);
 assert.equal(vm.runInContext('tileState===null',h.context),true);
});
