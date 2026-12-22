import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const pre=source.slice(0,source.indexOf("main.addEventListener('change'"));
function render(trips){
 const main={innerHTML:''};
 const context=vm.createContext({document:{querySelector:s=>s==='#main'?main:null},console,Date,Intl,navigator:{onLine:true},trips});
 vm.runInContext(pre+';user={id:"driver",role:"driver",approved:1,name:"Driver <pilot>"};data={trips,gpsTests:[]};dashboardOnline=true;driverView();',context);
 return main.innerHTML;
}
const trip=(id,extra={})=>({id,destination:'Lee Canyon',pickup:'Pilot pickup & exit',departure:'2030-12-21T15:00:00.000Z',return_time:'2030-12-22T01:00:00.000Z',capacity:4,available:2,price:15000,status:'scheduled',assignment_status:'accepted',phase:'not_started',driver:{name:'Driver',vehicle:'Van'},passengers:[{id:'booking',name:'Guest <test>',phone:'(555) 010-1000',seats:2}],boarding:{outbound:0,return:0,confirmed:2},...extra});

test('driver console prioritizes active and offered trips, protects user-supplied content and provides safe navigation',()=>{
 const markup=render([trip('offer',{assignment_status:'pending',boarding:null,passengers:[]}),trip('history',{status:'completed'}),trip('active',{status:'active',phase:'outbound'}),trip('next')]);
 assert.ok(markup.indexOf('Active trip</h2>')<markup.indexOf('Assignment offers</h2>'));
 assert.ok(markup.indexOf('Assignment offers</h2>')<markup.indexOf('Upcoming rides</h2>'));
 assert.match(markup,/Trip history · 1/);
 assert.match(markup,/Welcome, Driver &lt;pilot&gt;/);
 assert.match(markup,/Guest &lt;test&gt;/);
 assert.doesNotMatch(markup,/<pilot>|<test>/);
 assert.match(markup,/href="tel:5550101000"/);
 assert.match(markup,/href="https:\/\/www\.google\.com\/maps\/dir\/\?api=1&amp;destination=Pilot%20pickup%20%26%20exit"/);
 assert.match(markup,/data-action="accept-assignment" data-id="offer"/);
 assert.match(markup,/data-action="boarding" data-id="active" data-booking="booking" data-leg="outbound" data-checked="true"/);
 assert.match(markup,/id="driver-offline"/);
});

test('return leg offers separate boarding and undo, preserves the outbound count, and puts return navigation next to the controls',()=>{
 const markup=render([trip('active',{status:'active',phase:'at_resort',passengers:[{id:'booking',name:'Guest',phone:'',seats:2,outbound_checked_in_at:'2030-12-21',return_checked_in_at:'2030-12-21'}],boarding:{outbound:2,return:2,confirmed:2}})]);
 assert.match(markup,/Return boarding/);
 assert.match(markup,/2\/2 seats/);
 assert.match(markup,/data-leg="return" data-checked="false"/);
 assert.match(markup,/Directions to return point/);
 assert.match(markup,/Start return trip/);
});



test('adventure routes use the dispatch-confirmed meeting point, show timestamps, and escape HTML',()=>{
 const markup=render([trip('zion',{destination:'Zion National Park',destination_meeting:'Visitor Center & Gate',status:'active',phase:'outbound',assignment_response_at:'2030-12-21T13:00:00Z',started_at:'2030-12-21T15:00:00Z'})]);
 assert.match(markup,/Zion National Park/);
 assert.match(markup,/Visitor Center &amp; Gate/);
 assert.match(markup,/destination=Visitor%20Center%20%26%20Gate/);
 assert.match(markup,/Actual trip milestones · 2/);
 assert.match(markup,/Outbound started/);
 assert.match(markup,/Arrived at destination/);
 const canyon=render([trip('west',{destination:'Grand Canyon West',status:'active',phase:'outbound'})]);
 assert.match(canyon,/destination=Grand%20Canyon%20West%2C%20Arizona/);
});

test('dispatch attention flags urgent departures, incomplete boarding and stale GPS without inventing history',()=>{
 const main={innerHTML:''},context=vm.createContext({document:{querySelector:s=>s==='#main'?main:null},console,Date,Intl,navigator:{onLine:true},trips:[
  trip('late',{assignment_status:'pending',departure:'2030-12-21T15:00:00Z'}),
  trip('return',{status:'active',phase:'at_resort',gpsStatus:'stale',departure:'2030-12-21T06:00:00Z',return_time:'2030-12-21T15:00:00Z',boarding:{confirmed:2,outbound:2,return:0}}),
  trip('fine',{departure:'2030-12-22T14:00:00Z'}),
  trip('ended',{status:'completed',departure:'2030-12-21T06:00:00Z'})]});
 vm.runInContext(pre+';dashboardOnline=true;globalThis.alerts=attentionItems(trips,Date.parse("2030-12-21T15:15:00Z"));globalThis.form=tripForm();',context);
 assert.ok(context.alerts.some(x=>x.id==='late'&&x.label.includes('driver not accepted')));
 assert.ok(context.alerts.some(x=>x.id==='return'&&x.label==='GPS: Signal lost'));
 assert.ok(context.alerts.some(x=>x.id==='return'&&x.label==='Return boarding incomplete'));
 assert.ok(context.alerts.some(x=>x.id==='return'&&x.label.includes('return departure has passed')));
 assert.ok(!context.alerts.some(x=>['fine','ended'].includes(x.id)));
 assert.match(context.form,/Adventure shuttle/);
 assert.match(context.form,/Grand Canyon South Rim/);
 assert.match(context.form,/name="capacity"[^>]*value="5"/);
});
