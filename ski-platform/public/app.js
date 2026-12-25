const main = document.querySelector('#main'), logout = document.querySelector('#logout'), toast = document.querySelector('#toast');
let user, data, invitationRequired=false, tab='login', role='passenger', tracking=null, timer=null, mapTrip=null, tiles=false, displayLocation=null, refreshTimer=null, tileState=null, tileFailure=null, displayGPS=null, dashboardBusy=false, lastRevision='', actionBusy=0, syncMessage='Connecting…', viewUser=null, dashboardOnline=false, generation=0;
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const date=v=>new Date(v).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' PT';
const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(c/100);
const tag=v=>`<span class="tag ${esc(v)}">${esc(v)}</span>`;
const f=(label,name,type='text',extra='')=>`<label class="field">${label}<input name="${name}" type="${type}" ${extra} required></label>`;
const empty=v=>`<div class="empty">${esc(v)}</div>`;
const btn=(s,action,id='',classes='outline')=>`<button class="${classes}" data-action="${action}" data-id="${esc(id)}">${s}</button>`;
const panel=(title,sub,content)=>`<section class="panel"><div class="panel-head"><div><h2>${title}</h2><p>${sub}</p></div></div>${content}</section>`;
const stat=(label,value)=>`<div class="stat"><div>${label}</div><strong>${esc(value)}</strong></div>`;
function tell(message,bad=false){toast.textContent=message;toast.className='show'+(bad?' bad':'');clearTimeout(timer);timer=setTimeout(()=>toast.className='',5000);}
async function api(path,body){
 const options=body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
 const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),12000);
 try{const res=await fetch('/api'+path,{...options,signal:controller.signal,cache:'no-store'});
  const v=await res.json();if(!res.ok)throw Object.assign(Error(v.error||'Request failed'),{status:res.status});return v;
 }catch(error){if(!error.status)error.connection=true;throw error;}finally{clearTimeout(timeout);}
}
const phaseLabels={outbound:'Heading to destination',at_resort:'At the destination',returning:'Returning to pickup area',completed:'Completed'};
const gpsLabels={disconnected:'Connection interrupted',live:'Live GPS',delayed:'Signal delayed',stale:'Signal lost',waiting:'Waiting for first fix',off:'Sharing off'};
const gpsBadge=(status)=>'<span class="gps-chip '+esc(status||'off')+'"><span class="gps-dot"></span>'+esc(gpsLabels[status]||gpsLabels.off)+'</span>';
const phaseLine=t=>phaseLabels[t.phase]&&t.status==='active'?'<div class="phase-line">'+esc(phaseLabels[t.phase])+'</div>':'';
const trackedItems=()=>user?.role==='passenger'?(data?.bookings||[]).filter(b=>b.status==='confirmed'&&b.trip_status==='active').map(b=>({...b,id:b.trip_id,status:b.trip_status})):[...(data?.trips||[]).filter(t=>t.status==='active'),...(data?.gpsTests||[])];
function statusText(message){syncMessage=message;const offline=$('#driver-offline');if(offline)offline.hidden=dashboardOnline;const el=$('#sync-state');if(el){el.textContent=message;el.classList.toggle('offline',message.startsWith('Offline')||message.startsWith('Connection'));}}
function ageText(value){if(!value)return '';const n=Math.max(0,Math.floor((Date.now()-Date.parse(value))/1000));return n<60?n+'s ago':Math.floor(n/60)+'m '+n%60+'s ago';}
function clearLocalTracking(){if(!tracking)return;const st=tracking;tracking=null;navigator.geolocation?.clearWatch(st.watch);clearInterval(st.heartbeat);clearTimeout(st.expiryTimer);st.pending=null;st.wake?.release().catch(()=>{});}
function invalidateSession(){clearLocalTracking();generation++;dashboardOnline=false;user=null;data=null;mapTrip=null;displayLocation=null;displayGPS=null;tiles=false;tileFailure=null;disposeTiles();lastRevision='';statusText('Signed out');showAuth();}

function showAuth(){logout.hidden=true;main.innerHTML=`<div class="auth"><div class="auth-hero"><div class="eyebrow">Ski.Vegas · Mountain transportation</div><h1>Mountain trips, managed together.</h1><p>Reserve a ride, join the driver team, or manage the fleet from the dispatch workspace.</p><div class="feature">Scheduled mountain transportation</div><div class="feature">Driver-approved trip assignments</div><div class="feature">Live location during active rides</div></div><div class="auth-form"><h2>${tab==='login'?'Welcome back':'Create your pilot account'}</h2><p class="auth-intro">${tab==='login'?'Sign in to your Ski.Vegas account.':'Registration is for invited pilot testers.'}</p><div class="tabs">${['login','register'].map(t=>`<button data-tab="${t}" class="${t===tab?'selected':''}">${t==='login'?'Sign in':'Register'}</button>`).join('')}</div><form id="auth-form" class="form">${tab==='register'?`<label class="field">Account type<select name="role" id="role"><option value="passenger" ${role==='passenger'?'selected':''}>Passenger</option><option value="driver" ${role==='driver'?'selected':''}>Driver applicant</option></select></label>${f('Full name','name','text','autocomplete="name"')}${f('Phone number','phone','tel','autocomplete="tel"')}${invitationRequired?f('Pilot invitation code','invite_code','password','autocomplete="off" maxlength="256"'):''}${role==='driver'?`${f('Vehicle description','vehicle','text','placeholder="Year, make, model"')}${f('Passenger seat capacity','capacity','number','min="1" max="30"')}`:''}`:''}${f('Email address','email','email','autocomplete="email"')}${f('Password','password','password',tab==='register'?'minlength="12" maxlength="128" autocomplete="new-password"':'autocomplete="current-password" maxlength="128"')}${tab==='register'?'<p class="hint">Use at least 12 characters. Driver applications are reviewed before assignments.</p>':''}<button type="submit">${tab==='register'?'Create account':'Sign in'}</button><p class="hint">Pilot workspace. Do not use real customer data or commercial reservations.</p></form></div></div>`;}
const welcome=(label,title,subtitle)=>`<div class="welcome"><div><div class="eyebrow">${label}</div><h1>${title}</h1><p>${subtitle}</p></div><div class="sync-tools"><span id="sync-state" class="sync-state" role="status">${esc(syncMessage)}</span>${btn('Refresh','refresh')}</div></div>`;
function tripDetails(t){return `<div class="trip-details"><div><strong>Pickup:</strong> ${esc(t.pickup)}</div>${t.destination_meeting?'<div><strong>Destination meeting point:</strong> '+esc(t.destination_meeting)+'</div>':''}<div><strong>Depart:</strong> ${date(t.departure)} · <strong>Return:</strong> ${date(t.return_time)}</div><div><strong>Seats:</strong> ${t.capacity-t.available}/${t.capacity} requested or confirmed · ${money(t.price)}/seat (quote)</div></div>`;}
function assignmentLabel(t){const labels={pending:'Awaiting driver acceptance',accepted:'Assignment accepted',declined:'Assignment declined',unassigned:'No driver assigned'};return user.role!=='passenger'&&t.assignment_status&&t.status==='scheduled'?'<div class="assignment-label">'+tag(t.assignment_status)+' <span>'+labels[t.assignment_status]+'</span></div>':'';}
function tripTitle(t){return `<div class="trip-title"><div><h3>${esc(t.destination)}</h3><p class="sub">${t.driver?'Driver: '+esc(t.driver.name)+' · '+esc(t.driver.vehicle):'Awaiting driver assignment'}</p></div>${tag(t.status)}</div>${assignmentLabel(t)}${phaseLine(t)}`;}
function mapPanel(items){
 if(!items.some(t=>t.id===mapTrip))mapTrip=items[0]?.id||null;
 return panel('Live tracking','Active trips and authorized GPS tests update automatically.',`<div id="fleet-list" class="fleet-list"></div><div class="map-tools"><select id="map-trip" aria-label="Tracked trip">${items.length?items.map(t=>`<option value="${esc(t.id)}" ${t.id===mapTrip?'selected':''}>${esc(t.destination)} · ${date(t.departure)}</option>`).join(''):'<option value="">No trackable trips</option>'}</select>${btn(tiles?'Hide street map':tileFailure?'Retry street map':'Load street map','tiles','','outline')}</div><div class="map" id="map" role="img" aria-label="Driver GPS position map"><div class="map-overlay">Waiting for active location…</div></div><div id="map-meta" class="map-meta" aria-live="polite"></div><p class="hint">Street maps send approximate viewport tile requests to OpenStreetMap. If tiles or cellular coverage fail, GPS status stays available. Locations older than two minutes are hidden. <a href="mailto:booking@ski.vegas">Contact Ski.Vegas</a>.</p>`);
}
function updateFleet(){
 const fleet=$('#fleet-list');if(!fleet)return;
 const items=trackedItems().map(freshGPS);
 if(user?.role!=='admin'){fleet.replaceChildren();return;}
 const signature=JSON.stringify(items.map(t=>[t.id,t.gpsStatus,t.phase,t.driver?.name,t.destination,t.id===mapTrip]));if(fleet.dataset.signature===signature)return;fleet.dataset.signature=signature;
 fleet.innerHTML=items.length?items.map(t=>`<button class="fleet-row ${t.id===mapTrip?'selected':''}" data-action="select-map" aria-pressed="${t.id===mapTrip?'true':'false'}" data-id="${esc(t.id)}"><span><strong>${esc(t.is_test?t.destination:t.driver?.name||'Assigned driver')}</strong><small>${esc(t.is_test?'Device test':t.destination)}${t.phase&&phaseLabels[t.phase]?' · '+esc(phaseLabels[t.phase]):''}</small></span>${gpsBadge(t.gpsStatus)}</button>`).join(''):'<p class="hint">No active trips or GPS tests.</p>';
}
const winterRoutes=["Lee Canyon", "Brian Head", "Arizona Snowbowl"];
const adventureRoutes=["Red Rock Canyon", "Mount Charleston", "Frenchman Mountain", "Valley of Fire", "Lake Mead", "Hoover Dam", "Seven Magic Mountains", "Gold Strike Hot Springs", "Arizona Hot Spring", "Hoover Dam & Black Canyon Kayaking", "Death Valley National Park", "Bryce Canyon National Park", "Zion National Park", "Grand Canyon West", "Grand Canyon South Rim"];
const routeOptions=routes=>routes.map(n=>'<option>'+esc(n)+'</option>').join('');
const tripForm=()=>`<form id="trip-form" class="form"><label class="field">Destination<select name="destination"><optgroup label="Winter ski shuttle">${routeOptions(winterRoutes)}</optgroup><optgroup label="Adventure shuttle">${routeOptions(adventureRoutes)}</optgroup></select></label>${f('Pickup location','pickup','text','placeholder="Hotel or designated meeting point"')}<label class="field">Destination meeting point <input name="destination_meeting" type="text" maxlength="160" placeholder="Confirmed trailhead, park entrance or outfitter"><span class="hint">Optional except kayaking. Use the exact agreed meeting point.</span></label><div class="fields">${f('Departure (your device time zone)','departure','datetime-local')}${f('Return departure (device time zone)','return_time','datetime-local')}${f('Passenger capacity','capacity','number','min="1" max="30" value="5"')}${f('Quoted price per seat ($)','dollars','number','min="0" max="10000" step=".01" value="150"')}</div><button type="submit">Create scheduled trip</button><p class="hint">Quote only. No payment taken or notifications sent.</p></form>`;
function adminView(){const trips=data.trips, drivers=data.drivers, bookings=data.bookings;
const cards=trips.length?trips.map(t=>`<article id="trip-${esc(t.id)}" class="trip">${tripTitle(t)}${tripDetails(t)}${boardingSummary(t)}${milestoneView(t)}${t.status==='scheduled'?`<div class="row"><select aria-label="Assign driver" id="driver-${esc(t.id)}"><option value="">Unassigned</option>${drivers.filter(d=>d.approved&&d.capacity>=t.capacity).map(d=>`<option value="${esc(d.id)}" ${t.driver_id===d.id?'selected':''}>${esc(d.name)} · ${d.capacity} seats</option>`).join('')}</select>${btn(t.assignment_status==='declined'?'Reoffer / assign':'Send assignment','assign',t.id,'')}${btn('Cancel','cancel-trip',t.id,'danger')}</div>`:t.status==='active'?btn('End trip','complete-trip',t.id,'outline'):''}</article>`).join(''):empty('Create your first scheduled trip.');
const drows=drivers.length?drivers.map(d=>`<div class="driver-info"><div class="trip-title"><div><h3>${esc(d.name)}</h3><p class="sub">${esc(d.email)} · ${esc(d.phone)}</p></div>${tag(d.approved?'approved':'pending')}</div><div class="row"><span class="sub grow">${esc(d.vehicle)} · ${d.capacity} passenger seats</span>${btn(d.approved?'Revoke approval':'Approve driver',d.approved?'revoke':'approve',d.id,d.approved?'outline':'')}</div></div>`).join(''):empty('New driver applications will appear here.');
const table=bookings.length?`<div class="table-wrap"><table><thead><tr><th>Passenger</th><th>Trip</th><th>Seats</th><th>Status</th><th>Action</th></tr></thead><tbody>${bookings.map(b=>`<tr><td><strong>${esc(b.passenger)}</strong><br>${esc(b.email)}</td><td>${esc(b.destination)}<br>${date(b.departure)}</td><td>${b.seats}</td><td>${tag(b.status)}</td><td><div class="actions">${b.status==='requested'?(trips.find(t=>t.id===b.trip_id)?.assignment_status==='accepted'?btn('Confirm','confirm-booking',b.id,''):'<span class="sub">Awaiting driver acceptance</span>'):'' }${['requested','confirmed'].includes(b.status)?btn('Cancel','cancel-booking',b.id):''}</div></td></tr>`).join('')}</tbody></table></div>`:empty('Passenger requests will appear here.');
main.innerHTML=welcome('Dispatch dashboard','Shuttle operations','Manage drivers, scheduled rides and passenger requests.')+`<div class="stats">${stat('Scheduled trips',trips.filter(t=>t.status==='scheduled').length)}${stat('Active trips',trips.filter(t=>t.status==='active').length)}${stat('Approved drivers',drivers.filter(d=>d.approved).length)}${stat('Pending requests',bookings.filter(b=>b.status==='requested').length)}</div><div class="layout"><div class="stack">${panel('Needs attention','Operational reminders, not emergency alerts. Refreshes with dispatch.', '<div id="attention-list" class="attention-list"></div>')}${mapPanel([...trips.filter(t=>t.status==='active'),...(data.gpsTests||[])])}${panel('Trips','Send assignments and review driver responses.',`<div class="trip-list">${cards}</div>`)}</div><div class="stack">${panel('Schedule a trip','Create availability for passenger requests.',tripForm())}${panel('Driver team','Approve only after offline credential, insurance and authority review.',drows)}</div><div class="full">${panel('Reservations','Review and confirm requests after the assigned driver accepts.',table)}</div></div>`;}
// Navigation links are opened only on demand; a dispatch-entered meeting point wins.
const routeSearch={'Lee Canyon':'Lee Canyon Ski Resort, Nevada','Brian Head':'Brian Head Resort, Utah','Arizona Snowbowl':'Arizona Snowbowl, Flagstaff, Arizona','Red Rock Canyon':'Red Rock Canyon National Conservation Area, Nevada','Mount Charleston':'Mount Charleston, Nevada','Frenchman Mountain':'Frenchman Mountain Trailhead, Las Vegas, Nevada','Valley of Fire':'Valley of Fire State Park, Nevada','Lake Mead':'Lake Mead National Recreation Area, Nevada','Hoover Dam':'Hoover Dam, Nevada','Seven Magic Mountains':'Seven Magic Mountains, Nevada','Gold Strike Hot Springs':'Gold Strike Canyon Trailhead, Boulder City, Nevada','Arizona Hot Spring':'Arizona Hot Spring Trailhead, Arizona','Death Valley National Park':'Death Valley National Park, California','Bryce Canyon National Park':'Bryce Canyon National Park, Utah','Zion National Park':'Zion National Park, Utah','Grand Canyon West':'Grand Canyon West, Arizona','Grand Canyon South Rim':'Grand Canyon South Rim Visitor Center, Arizona'};
const driverRoute=t=>{
 const pickup=t.status==='scheduled'||t.phase==='at_resort'||t.phase==='returning';
 const destination=pickup?t.pickup:t.destination_meeting||routeSearch[t.destination];
 const label=pickup?(t.status==='scheduled'?'Directions to pickup':'Directions to return point'):'Directions to destination';
 return destination?'<a class="driver-link" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;destination='+encodeURIComponent(destination)+'">'+label+'</a>':'<span class="hint">Ask dispatch to confirm the meeting point before navigating.</span>';
};
const milestoneView=t=>{
 const rows=[['Assignment '+(t.assignment_status==='declined'?'declined':'accepted'),t.assignment_response_at],['Outbound started',t.started_at],['Destination reached',t.arrived_at],['Return started',t.return_started_at],['Completed',t.completed_at],['Cancelled',t.cancelled_at]].filter(x=>x[1]);
 return rows.length?'<details class="milestones" data-milestone-trip="'+esc(t.id)+'"><summary>Actual trip milestones · '+rows.length+'</summary><dl>'+rows.map(([label,ts])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(date(ts))+'</dd></div>').join('')+'</dl></details>':'';
};
function attentionItems(trips,clock=Date.now()){
 const items=[];
 for(const t of trips){
  const add=(label,severity='watch')=>items.push({id:t.id,destination:t.destination,driver:t.driver?.name||'Unassigned',label,severity});
  if(t.status==='scheduled'&&Date.parse(t.departure)<=clock+3600000){
   if(t.assignment_status!=='accepted')add('Departure approaching or overdue — driver not accepted','urgent');
   else if(!t.boarding?.confirmed)add('Departure approaching or overdue — no confirmed guests','urgent');
   else if(t.boarding.outbound<t.boarding.confirmed)add('Outbound boarding incomplete');
   if(Date.parse(t.departure)<clock)add('Scheduled departure has passed','urgent');
  }else if(t.status==='active'){
   const gps=freshGPS(t).gpsStatus;
   if(['off','waiting','delayed','stale','disconnected'].includes(gps))add('GPS: '+(gpsLabels[gps]||gps),gps==='stale'||gps==='disconnected'?'urgent':'watch');
   if(t.boarding&&t.phase==='outbound'&&t.boarding.outbound<t.boarding.confirmed)add('Outbound boarding incomplete');
   if(t.boarding&&['at_resort','returning'].includes(t.phase)&&t.boarding.return<t.boarding.confirmed)add('Return boarding incomplete');
   if(t.phase==='at_resort'&&Date.parse(t.return_time)<clock)add('Scheduled return departure has passed','urgent');
  }
 }
 return items.sort((a,b)=>Number(b.severity==='urgent')-Number(a.severity==='urgent'));
}
function updateAttention(){
 const el=$('#attention-list');if(!el||user?.role!=='admin')return;
 const items=attentionItems(data?.trips||[]);
 const signature=JSON.stringify([dashboardOnline,items]);if(el.dataset.signature===signature)return;el.dataset.signature=signature;
 el.innerHTML=!dashboardOnline?'<p class="notice">Connection interrupted. Dispatch status may be outdated.</p>':items.length?items.map(x=>'<a class="attention-row '+x.severity+'" href="#trip-'+encodeURIComponent(x.id)+'"><span><strong>'+esc(x.label)+'</strong><small>'+esc(x.destination)+' · '+esc(x.driver)+'</small></span><span aria-hidden="true">→</span></a>').join(''):'<p class="hint">No current operational reminders.</p>';
}
const boardingSummary=t=>t.boarding?'<div class="boarding-summary"><span>Outbound <strong>'+t.boarding.outbound+'/'+t.boarding.confirmed+'</strong></span><span>Return <strong>'+t.boarding.return+'/'+t.boarding.confirmed+'</strong></span></div>':'';
const phoneLink=phone=>{
 const digits=String(phone||'').replace(/[^0-9+]/g,'');
 return digits.length>=7&&digits.length<=16&&/^\+?\d+$/.test(digits)?'<a class="driver-link contact-link" href="tel:'+digits+'">Call</a>':'<span class="sub">'+esc(phone||'No phone')+'</span>';
};
const tripSteps=t=>{
 const stages=['Pickup','Outbound','At destination','Return','Completed'];
 const pos=t.status==='completed'?4:t.phase==='returning'?3:t.phase==='at_resort'?2:t.phase==='outbound'?1:0;
 return '<ol class="trip-steps" aria-label="Trip progress">'+stages.map((label,i)=>'<li class="'+(i<pos?'done':i===pos?'current':'')+'" '+(i===pos?'aria-current="step"':'')+'><span></span>'+label+'</li>').join('')+'</ol>';
};
function manifestView(t){
 if(t.assignment_status!=='accepted')return '';
 const leg=t.phase==='at_resort'||t.phase==='returning'?'return':'outbound', editable=['active','scheduled'].includes(t.status);
 if(!editable)return boardingSummary(t);
 const checked=t.boarding?.[leg]||0, total=t.boarding?.confirmed||0;
 return '<section class="manifest"><div class="manifest-head"><div><h3>'+(leg==='return'?'Return':'Outbound')+' boarding</h3><p class="hint">Check in the whole party only when everyone is aboard.</p></div><strong class="seat-count">'+checked+'/'+total+' seats</strong></div><progress aria-label="Checked-in seats" max="'+Math.max(1,total)+'" value="'+checked+'"></progress>'+ (t.passengers.length?t.passengers.map(p=>{
  const checkedIn=!!p[leg+'_checked_in_at'];
  return '<div class="passenger-row"><div class="passenger-name"><strong>'+esc(p.name)+'</strong><span class="sub">'+p.seats+' seat'+(p.seats===1?'':'s')+(checkedIn?' · Aboard':' · Not checked in')+'</span></div>'+phoneLink(p.phone)+'<button class="'+(checkedIn?'outline':'')+'" data-action="boarding" data-id="'+esc(t.id)+'" data-booking="'+esc(p.id)+'" data-leg="'+leg+'" data-checked="'+(!checkedIn)+'" aria-label="'+(checkedIn?'Undo check-in for ':'Check in ')+esc(p.name)+'">'+(checkedIn?'Undo':'Check in')+'</button></div>';
 }).join(''):'<p class="hint">Dispatch has not confirmed passengers yet.</p>')+'</section>';
}
function driverView(){const trips=data.trips||[];if(!user.approved){main.innerHTML=welcome('Driver portal','Application received','Your account is awaiting dispatch review.')+panel('Approval pending','',`<div class="notice">Your driver profile is not yet eligible for ride assignments. Dispatch must verify your license, vehicle, insurance and operating requirements offline.</div><h3>${esc(user.name)}</h3><p>${esc(user.vehicle)} · ${user.capacity} passenger seats</p>`);return;}
const active=trips.filter(t=>t.status==='active'),offers=trips.filter(t=>t.status==='scheduled'&&t.assignment_status==='pending'),upcoming=trips.filter(t=>t.status==='scheduled'&&t.assignment_status==='accepted'),history=trips.filter(t=>!active.includes(t)&&!offers.includes(t)&&!upcoming.includes(t)).reverse();
const testId='test:'+user.id,test=data.gpsTests?.[0],testing=tracking?.trip===testId;
const testPanel=panel('GPS Test','Test your device without a passenger reservation or active trip.',active.length?'<div class="notice">Finish the active trip to run a GPS test.</div>':`<div class="notice">${test?'Test active until '+date(new Date(test.expires).toISOString())+'. Only you and dispatch can see this location.':'Stand still in a safe location. Tests end automatically after 15 minutes and never create a reservation or trip.'}</div>${testing?btn('Stop GPS test','stop-share',testId,'outline'):`<label class="consent"><input id="consent-${esc(testId)}" type="checkbox">I consent to sharing my GPS during this 15-minute test with dispatch only.</label>${btn(test?'Restart GPS Test':'Start GPS Test','start-share',testId,'')}${test?btn('Stop existing test','stop-share',testId,'outline'):''}`}`);
function driverControls(t){
 if(t.status==='scheduled'){
  if(t.assignment_status==='pending')return `<div class="notice">Confirm you are available for both departure and return before accepting.</div><div class="driver-actions">${btn('Accept assignment','accept-assignment',t.id,'')}${btn('Decline','decline-assignment',t.id,'outline')}</div>`;
  if(t.assignment_status==='accepted')return t.passengers.length?'<div class="driver-actions">'+btn('Start outbound trip','start-trip',t.id,'')+'</div>':'<p class="hint">Waiting for dispatch to confirm a passenger.</p><button disabled>Start outbound trip</button>';
 }
 if(t.status==='active')return `<div class="driver-actions">${t.phase==='outbound'?btn('Arrived at destination','at-resort',t.id,''):t.phase==='at_resort'?btn('Start return trip','returning',t.id,''):btn('Complete trip','complete-trip',t.id,'')}</div><section class="gps-control"><div class="manifest-head"><h3>Live GPS sharing</h3><span id="driver-gps-state">${gpsBadge(freshGPS(t).gpsStatus)}</span></div><p class="hint">${tracking?.trip===t.id?'GPS is enabled on this device.':t.sharing?'Restart GPS in this browser to resume updates.':'Enable GPS for dispatch and confirmed passengers only.'}</p>${tracking?.trip===t.id?btn('Stop GPS sharing','stop-share',t.id,'outline'):`<label class="consent"><input id="consent-${esc(t.id)}" type="checkbox">I consent to sharing my location for this active trip.</label>${btn('Enable live GPS','start-share',t.id,'')}`}</section>${t.phase!=='returning'?btn('End trip early','complete-trip',t.id,'outline'):''}`;
 return '';
}
function card(t,kind){
 return `<article class="trip driver-trip ${kind}">${tripTitle(t)}${tripDetails(t)}${milestoneView(t)}${kind==='history'?boardingSummary(t):`${t.assignment_status==='accepted'?tripSteps(t):''}<div class="driver-links">${driverRoute(t)}<a class="driver-link" href="tel:+17026067136">Call dispatch</a></div>${manifestView(t)}${driverControls(t)}`}</article>`;
}
const list=(items,kind,none)=>items.length?'<div class="trip-list">'+items.map(t=>card(t,kind)).join('')+'</div>':empty(none);
main.innerHTML=welcome('Driver portal','Driver command center','Welcome, '+esc(user.name)+'. Manage ski and adventure rides from one screen.')+`<div class="driver-metrics"><div><strong>${offers.length}</strong><span>New offers</span></div><div><strong>${upcoming.length}</strong><span>Upcoming rides</span></div><div><strong>${active.length}</strong><span>Active trips</span></div></div><div id="driver-offline" class="notice offline-notice" role="status" hidden>Connection lost. Trip changes and check-ins are not saved offline. Reconnect and refresh before updating dispatch.</div><p class="driver-safety">Use controls only while safely parked. Browser GPS may stop when the screen locks or cellular coverage drops.</p><div id="gps-health" class="gps-health" role="status" hidden></div><div class="layout driver-layout"><div class="stack">${active.length?panel('Active trip','Current ride and boarding controls',list(active,'current','')):''}${panel('Assignment offers',offers.length?'Respond to dispatch so it can confirm passengers.':'New trip offers appear automatically.',list(offers,'offer','No new offers.'))}${panel('Upcoming rides','Review pickup times and passenger boarding.',list(upcoming,'upcoming','No accepted upcoming rides.'))}${history.length?`<details class="panel driver-history"><summary>Trip history · ${history.length}</summary>${list(history,'history','')}</details>`:''}</div><div class="stack">${mapPanel([...active,...(data.gpsTests||[])])}${testPanel}</div></div>`;}
function passengerView(){const trips=data.trips,bookings=data.bookings;
const available=trips.length?trips.map(t=>`<article class="trip">${tripTitle(t)}${tripDetails(t)}<div class="row"><span class="grow sub">${t.available} seat(s) available</span>${t.available>0?`<label for="seats-${esc(t.id)}">Seats</label><input id="seats-${esc(t.id)}" type="number" min="1" max="${t.available}" value="1" style="max-width:80px">${btn('Request seats','book',t.id,'')}`:'Sold out'}</div></article>`).join(''):empty('No scheduled rides are currently available.');
const mine=bookings.length?bookings.map(b=>`<article class="trip"><div class="trip-title"><div><h3>${esc(b.destination)}</h3><p class="sub">${b.seats} seat(s) · ${money(b.price*b.seats)} quoted total</p></div>${tag(b.status)}</div><div class="trip-details"><div>Departure: ${date(b.departure)}</div><div>Pickup: ${esc(b.pickup)}</div>${b.destination_meeting?'<div>Destination meeting point: '+esc(b.destination_meeting)+'</div>':''}<div>Trip: ${esc(phaseLabels[b.phase]||b.trip_status)}</div>${b.driver?`<div>Driver: ${esc(b.driver.name)} · ${esc(b.driver.vehicle)}</div>`:''}</div>${b.trip_status==='scheduled'&&['requested','confirmed'].includes(b.status)?btn('Cancel request','cancel-booking',b.id):''}</article>`).join(''):empty('You have not requested any trips.');
main.innerHTML=welcome('Passenger portal','Find your next ski or adventure ride','Request seats on a scheduled Ski.Vegas trip.')+`<div class="notice">Pilot: requests are not paid bookings. Dispatch must confirm availability before a ride is arranged.</div><div class="layout"><div class="stack">${panel('Available trips','Select a destination and request seats.',`<div class="trip-list">${available}</div>`)}</div><div class="stack">${mapPanel(trackedItems())}${panel('Your reservations','Check request and driver assignment status.',`<div class="trip-list">${mine}</div>`)}</div></div>`;}
function revision(value){return JSON.stringify(value,(key,v)=>['location','lastUpdated','gpsStatus'].includes(key)?undefined:v);}
function renderDashboard(){
 const preserved=$('#trip-form')?Object.fromEntries(new FormData($('#trip-form'))):null;
 const consentIds=[...main.querySelectorAll('input[id^=consent-]:checked')].map(el=>el.id);
 const oldMap=$('#map'),oldTrip=mapTrip,oldRole=viewUser,historyOpen=$('.driver-history')?.open;
 const openMilestones=new Set([...main.querySelectorAll('.milestones[open]')].map(el=>el.dataset.milestoneTrip));
 if(user.role==='admin')adminView();else if(user.role==='driver')driverView();else passengerView();
 viewUser=user.id;if(historyOpen&&$('.driver-history'))$('.driver-history').open=true;
 for(const el of main.querySelectorAll('.milestones'))if(openMilestones.has(el.dataset.milestoneTrip))el.open=true;
 // Keep the live map and fetched tiles mounted across ordinary assignment/booking changes.
 if(oldMap&&$('#map')&&oldTrip===mapTrip&&oldRole===user.id)$('#map').replaceWith(oldMap);
 else disposeTiles();
 if(preserved&&$('#trip-form'))for(const [k,v] of Object.entries(preserved))if($('#trip-form').elements[k])$('#trip-form').elements[k].value=v;
 for(const id of consentIds){const el=document.getElementById(id);if(el)el.checked=true;}
 updateFleet();updateAttention();updateHealth();
}
async function load(){
 generation++;const me=await api('/me');user=me.user;invitationRequired=!!me.invitationRequired;
 if(!user){invalidateSession();return;}
 logout.hidden=false;data=await api('/dashboard');if(data.viewer)user=data.viewer;
 if(tracking&&!trackedItems().some(t=>t.id===tracking.trip))clearLocalTracking();
 lastRevision=revision(data);dashboardOnline=true;statusText('Connected · Auto-refresh');renderDashboard();syncMapFromDashboard();
}
async function refreshDashboard(){
 if(!user||dashboardBusy||actionBusy)return;
 dashboardBusy=true;const who=user.id, started=generation;
 try{
  const fresh=await api('/dashboard');if(user?.id!==who||actionBusy||started!==generation)return;
  const changed=revision(fresh)!==lastRevision;
  data=fresh;dashboardOnline=true;if(fresh.viewer)user=fresh.viewer;
  if(tracking&&!trackedItems().some(t=>t.id===tracking.trip))clearLocalTracking();
  statusText('Connected · Auto-refresh');
  // Avoid replacing controls underneath a user who is editing or consenting.
  if(changed&&!main.contains(document.activeElement?.closest('input:not([type=checkbox]),select:not(#map-trip),textarea'))){lastRevision=revision(fresh);renderDashboard();}
  syncMapFromDashboard();
 }catch(e){
  if(user?.id!==who||started!==generation)return;
  if(e.status===401){invalidateSession();return;}
  dashboardOnline=false;statusText(navigator.onLine?'Connection interrupted · Retrying':'Offline · Reconnecting');
  // Never show old cached coordinates as a live signal or preserve them after an API error.
  displayLocation=null;displayGPS={gpsStatus:'disconnected'};drawMap(null,null,displayGPS);updateFleet();updateAttention();updateHealth();
 }finally{dashboardBusy=false;}
}
function freshGPS(t){
 if(!dashboardOnline)return {...t,location:null,gpsStatus:'disconnected'};
 if(!t?.location)return t||{gpsStatus:'off'};
 const age=Date.now()-Date.parse(t.location.updated);
 return age>120000?{...t,location:null,gpsStatus:'stale'}:age>30000?{...t,gpsStatus:'delayed'}:t;
}
function syncMapFromDashboard(){
 const items=trackedItems(),select=$('#map-trip');
 if(!items.some(t=>t.id===mapTrip)){mapTrip=items[0]?.id||null;disposeTiles();}
 if(select){
  const signature=items.map(t=>t.id+'|'+t.destination+'|'+t.departure).join(',');
  if(select.dataset.signature!==signature){select.dataset.signature=signature;select.replaceChildren();if(!items.length)select.add(new Option('No trackable trips',''));else for(const t of items)select.add(new Option(t.destination+' · '+date(t.departure),t.id));}
  select.value=mapTrip||'';
 }
 const t=freshGPS(items.find(t=>t.id===mapTrip));displayGPS=t;displayLocation=t?.location||null;
 drawMap(displayLocation,t,displayGPS);updateFleet();updateAttention();updateHealth();
}
const destinations={'Lee Canyon':[36.303,-115.679],'Brian Head':[37.693,-112.849],'Arizona Snowbowl':[35.331,-111.710]};
function merc(lat,lon,z){const n=256*Math.pow(2,z),r=Math.max(-85.05,Math.min(85.05,lat))*Math.PI/180;return [(lon+180)/360*n,(1-Math.asinh(Math.tan(r))/Math.PI)/2*n];}
function releaseTile(entry){entry.img?.remove();}
function disposeTiles(){if(!tileState)return;for(const tile of tileState.entries.values())releaseTile(tile);tileState.layer.remove();tileState=null;}
function tileButton(){const b=$('[data-action="tiles"]');if(!b)return;b.textContent=tiles?'Hide street map':tileFailure?'Retry street map':'Load street map';b.disabled=!displayLocation;}
function populateTiles(map,z,origin,w,h,onFailure){
 if(!tileState||tileState.map!==map){disposeTiles();const layer=document.createElement('div');layer.className='tile-layer';map.prepend(layer);tileState={map,layer,entries:new Map()};}
 const state=tileState,needed=new Map(),bound=2**z;
 for(let x=Math.floor(origin[0]/256);x<=Math.floor((origin[0]+w-1)/256);x++)for(let y=Math.floor(origin[1]/256);y<=Math.floor((origin[1]+h-1)/256);y++){
  if(y<0||y>=bound)continue;
  const wrapped=(x%bound+bound)%bound,key=z+'/'+wrapped+'/'+y;needed.set(key,{left:x*256-origin[0],top:y*256-origin[1]});
 }
 for(const [k,entry] of state.entries)if(!needed.has(k)){releaseTile(entry);state.entries.delete(k);}
 for(const [key,position] of needed){
  let entry=state.entries.get(key);
  if(!entry){
   // Plain image requests need no CORS permission; use visible tiles only and browser caching.
   const img=new Image();img.alt='';img.className='tile';img.referrerPolicy='origin';img.decoding='async';
   entry={img};state.entries.set(key,entry);
   img.addEventListener('error',()=>{if(tileState===state&&state.entries.get(key)===entry)onFailure('Street-map tile unavailable.');},{once:true});
   img.src='https://tile.openstreetmap.org/'+key+'.png';state.layer.append(img);
  }
  entry.img.style.left=position.left+'px';entry.img.style.top=position.top+'px';
 }
}
function drawMap(location,t,gps=displayGPS){
 const map=$('#map'),meta=$('#map-meta');if(!map||!meta)return;meta.replaceChildren();
 if(tileState&&tileState.map!==map)disposeTiles();
 if(!location){disposeTiles();map.innerHTML='<div class="map-overlay"><div><strong>'+esc(gps?.gpsStatus==='disconnected'?'Connection interrupted':gpsLabels[gps?.gpsStatus]||'No fresh driver location')+'</strong><br>'+esc(gps?.gpsStatus==='stale'?'Last location is no longer fresh. Waiting for the next GPS fix.':gps?.gpsStatus==='disconnected'?'Reconnecting to dispatch…':'Location appears after a driver consents to GPS sharing.')+'</div></div>';meta.textContent=gps?.lastUpdated?'Last fix '+ageText(gps.lastUpdated):'No current location';tileButton();return;}
 for(const el of map.querySelectorAll('.pin,.pin-label,.map-key,.map-overlay'))el.remove();
 const pos=[location.lat,location.lon],dest=destinations[t?.destination],points=[[pos,t?.is_test?'GPS Test':gps?.gpsStatus==='delayed'?'Last reported GPS':'Driver GPS',''],...(dest?[[dest,t.destination,'destination']]:[])],w=map.clientWidth,h=map.clientHeight;
 const center=dest?[(pos[0]+dest[0])/2,(pos[1]+dest[1])/2]:pos;
 let z=13,coords=merc(...center,z);
 // Fit both the actual driver position and destination inside viewport, not just the midpoint.
 while(z>3&&points.some(([p])=>{const xy=merc(...p,z);return Math.abs(xy[0]-coords[0])>Math.max(15,w/2-45)||Math.abs(xy[1]-coords[1])>Math.max(15,h/2-45);})){z--;coords=merc(...center,z);}
 const origin=[coords[0]-w/2,coords[1]-h/2];
 if(tiles&&!tileFailure){
  populateTiles(map,z,origin,w,h,reason=>{
   tileFailure=reason;tiles=false;disposeTiles();tileButton();drawMap(displayLocation||location,t,gps);
  });
 }else disposeTiles();
 for(const [p,label,cls] of points){const a=merc(...p,z),x=a[0]-origin[0],y=a[1]-origin[1];if(x<0||x>w||y<0||y>h)continue;for(const [className,txt] of [['pin '+cls,''],['pin-label',label]]){const el=document.createElement('div');el.className=className;el.textContent=txt;el.style.left=x+'px';el.style.top=y+'px';map.append(el);}}
 const key=document.createElement('div');key.className='map-key';if(tiles&&!tileFailure){const a=document.createElement('a');a.href='https://www.openstreetmap.org/copyright';a.target='_blank';a.rel='noopener noreferrer';a.textContent='© OpenStreetMap contributors';key.append(a);}else key.textContent=tileFailure?'Street map unavailable · GPS plot remains live':'GPS position plot · Street map off';map.append(key);
 const info=document.createElement('span');info.className='gps-fix';info.innerHTML=gpsBadge(gps?.gpsStatus)+'<span> · '+esc(ageText(location.updated))+' · ±'+Math.round(location.accuracy)+' m<br>'+location.lat.toFixed(5)+', '+location.lon.toFixed(5)+'</span>';meta.append(info);
 const link=document.createElement('a');link.href='https://www.openstreetmap.org/?mlat='+location.lat+'&mlon='+location.lon+'#map=15/'+location.lat+'/'+location.lon;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open map ↗';meta.append(link);tileButton();
}
const isTest=t=>String(t).startsWith('test:');
const gpsPath=(t,action)=>isTest(t)?'/gps-test/'+action:'/trips/'+encodeURIComponent(t)+'/'+action;
async function updateMap(){
 // A refresh includes every role's latest trip phases, assignments and GPS state.
 if(!user)return;await refreshDashboard();
}
function updateHealth(){
 const offline=$('#driver-offline');if(offline)offline.hidden=dashboardOnline;const driverGPS=$('#driver-gps-state');if(driverGPS)driverGPS.innerHTML=gpsBadge(freshGPS(data?.trips?.find(t=>t.status==='active')).gpsStatus);
 const el=$('#gps-health');if(!el)return;
 if(!tracking){el.hidden=true;return;}
 const st=tracking;el.hidden=false;
 const next=st.issue||(!navigator.onLine?'Offline — waiting to reconnect':st.lastSent?'GPS sent '+ageText(st.lastSent):'Obtaining a fresh GPS fix…');
 el.textContent=next+(st.pending&&!navigator.onLine?' · latest fix held temporarily in memory':'');el.classList.toggle('warning',!!st.issue||!navigator.onLine);
}
async function wakeScreen(st){
 if(!navigator.wakeLock||document.visibilityState!=='visible'||tracking!==st||st.wake&&!st.wake.released)return;
 try{const lock=await navigator.wakeLock.request('screen');if(tracking!==st)await lock.release();else st.wake=lock;}catch{/* browser may not support screen wake lock */}
}
async function stopShare(t,notify=true){
 if(tracking?.trip===t)clearLocalTracking();
 try{await api(gpsPath(t,'sharing'),{enabled:false});}catch(e){if(notify)throw Error('GPS stopped on this device; dispatch could not be notified. Last fix will expire automatically. '+e.message);}
}
async function flushPosition(st){
 if(tracking!==st||st.busy||!st.pending||!navigator.onLine||Date.now()-st.lastAttempt<3000)return;
 const q=st.pending;if(Date.now()-q.captured_at>30000){st.pending=null;st.issue='Waiting for a fresh GPS fix';updateHealth();return;}
 st.busy=true;st.lastAttempt=Date.now();
 try{
  const r=await api(gpsPath(st.trip,'location'),q);
  if(tracking!==st)return;
  if(st.pending===q)st.pending=null;
  st.lastSent=r.updated||new Date(q.captured_at).toISOString();st.issue='';updateHealth();await updateMap();
 }catch(e){
  if(tracking!==st)return;
  if(e.status===401){invalidateSession();return;}
  if(e.status===403||e.status===404){clearLocalTracking();tell('GPS sharing ended or is no longer authorized.',true);await load().catch(()=>{});return;}
  if(e.status===400){if(st.pending===q)st.pending=null;st.issue='Waiting for a fresh GPS fix';}
  else st.issue='Upload interrupted · will retry when connected';
  updateHealth();
 }finally{st.busy=false;}
}
function acceptPosition(st,p){
 if(tracking!==st)return;
 const q={lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy,captured_at:p.timestamp};
 if(!Number.isFinite(q.captured_at)||Date.now()-q.captured_at>30000)return;
 if(!st.pending||q.captured_at>=st.pending.captured_at)st.pending=q;
 st.issue=navigator.onLine?'':'Offline — waiting to reconnect';updateHealth();flushPosition(st);
}
function locationError(st,e){
 if(tracking!==st)return;
 if(e.code===1){stopShare(st.trip,false).finally(()=>{tell('GPS permission denied. Enable location permission to try again.',true);load().catch(()=>{});});return;}
 st.issue='GPS temporarily unavailable · retrying';updateHealth();
}
function requestFix(st){
 if(tracking!==st||st.requesting)return;
 st.requesting=true;navigator.geolocation.getCurrentPosition(p=>{st.requesting=false;acceptPosition(st,p);},e=>{st.requesting=false;locationError(st,e);},{enableHighAccuracy:true,maximumAge:0,timeout:15000});
}
async function startShare(t){
 if(!document.getElementById('consent-'+t)?.checked)throw Error('You must consent before enabling location.');
 if(!navigator.geolocation||!window.isSecureContext)throw Error('GPS needs a secure HTTPS connection and location permission.');
 if(tracking)await stopShare(tracking.trip);
 const result=await api(gpsPath(t,'sharing'),{enabled:true,consent:true});
 const st={trip:t,watch:null,lastAttempt:0,lastSent:null,busy:false,expiryTimer:null,heartbeat:null,pending:null,issue:'',requesting:false,wake:null};tracking=st;mapTrip=t;
 if(isTest(t)&&result.expires)st.expiryTimer=setTimeout(async()=>{if(tracking!==st)return;await stopShare(t,false);tell('GPS test ended automatically.');await load().catch(()=>{});},Math.max(0,result.expires-Date.now()));
 st.watch=navigator.geolocation.watchPosition(p=>acceptPosition(st,p),e=>locationError(st,e),{enableHighAccuracy:true,maximumAge:0,timeout:20000});
 // Phone movement callbacks alone may not fire while stationary. Request fresh fixes periodically.
 st.heartbeat=setInterval(()=>{if(tracking!==st)return;flushPosition(st);requestFix(st);updateHealth();},10000);
 requestFix(st);wakeScreen(st);updateHealth();
}
main.addEventListener('change',e=>{if(e.target.id==='role'){const form=$('#auth-form'),values=Object.fromEntries(new FormData(form));role=e.target.value;showAuth();for(const k of ['name','email','phone','password','invite_code'])if(values[k]&&$('#auth-form').elements[k])$('#auth-form').elements[k].value=values[k];}if(e.target.id==='map-trip'){mapTrip=e.target.value;syncMapFromDashboard();updateMap();}e.target.addEventListener('blur',()=>refreshDashboard(),{once:true});});
main.addEventListener('submit',async e=>{e.preventDefault();const form=e.target,values=Object.fromEntries(new FormData(form));const b=form.querySelector('button[type=submit]');b.disabled=true;actionBusy++;try{if(form.id==='auth-form'){const r=await api(tab==='login'?'/login':'/register',values);user=r.user;await load();tell('Signed in.');}else if(form.id==='trip-form'){values.departure=new Date(values.departure).toISOString();values.return_time=new Date(values.return_time).toISOString();values.price=Math.round(Number(values.dollars)*100);await api('/admin/trips',values);await load();tell('Trip scheduled.');}}catch(err){tell(err.message,true);}finally{actionBusy--;b.disabled=false;}});
main.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.tab){tab=b.dataset.tab;showAuth();return;}if(!b.dataset.action||actionBusy)return;const a=b.dataset.action,t=b.dataset.id; b.disabled=true;actionBusy++;try{
if(user?.role==='driver'&&!['refresh','tiles','select-map','stop-share'].includes(a)&&(!navigator.onLine||!dashboardOnline))throw Error('Not saved — reconnect and refresh before updating the trip.');
if(a==='refresh'){await load();return;}
if(a==='tiles'){tileFailure=null;tiles=!tiles;if(!tiles)disposeTiles();syncMapFromDashboard();return;}
if(a==='select-map'){mapTrip=t;syncMapFromDashboard();return;}
if(a==='boarding')await api('/trips/'+encodeURIComponent(t)+'/boarding',{booking_id:b.dataset.booking,leg:b.dataset.leg,checkedIn:b.dataset.checked==='true'});
else if(a==='assign')await api('/admin/trips/'+t+'/assign',{driver_id:$('#driver-'+t).value});
else if(a==='accept-assignment'||a==='decline-assignment'){if(a==='decline-assignment'&&!confirm('Decline this assignment? Dispatch can offer it to another driver.'))return;await api('/trips/'+t+'/assignment-response',{response:a==='accept-assignment'?'accepted':'declined'});}
else if(a==='approve'||a==='revoke'){if(a==='approve'&&!confirm('Confirm you have independently verified this driver, commercial insurance, vehicle eligibility and required authority. Approve this pilot account?'))return;await api('/admin/drivers/'+t+'/approval',{approved:a==='approve'});}
else if(a==='book')await api('/trips/'+t+'/book',{seats:Number($('#seats-'+t).value)});
else if(a==='confirm-booking'||a==='cancel-booking')await api('/bookings/'+t+'/status',{status:a==='confirm-booking'?'confirmed':'cancelled'});
else if(a==='start-trip'||a==='complete-trip'||a==='cancel-trip'){if(a==='cancel-trip'&&!confirm('Cancel this trip and all its reservations?'))return;if(a==='complete-trip'&&!confirm('Complete this trip and stop all location sharing?'))return;if(a==='start-trip'&&user.role==='driver'){const br=data.trips.find(x=>x.id===t)?.boarding;if(br&&br.outbound<br.confirmed&&!confirm('Not all confirmed seats are checked in. Continue only if dispatch has resolved any missing passengers. Start anyway?'))return;}if(a==='complete-trip'&&tracking?.trip===t)await stopShare(t,false);if(a==='start-trip'&&tracking&&isTest(tracking.trip))await stopShare(tracking.trip,false);await api('/trips/'+t+'/status',{status:a==='start-trip'?'active':a==='complete-trip'?'completed':'cancelled'});}
else if(a==='at-resort'||a==='returning'){const br=data.trips.find(x=>x.id===t)?.boarding;if(a==='returning'&&br&&br.return<br.confirmed&&!confirm('Not all confirmed seats are checked in for the return. Continue only if dispatch has resolved any missing passengers. Start anyway?'))return;await api('/trips/'+t+'/phase',{phase:a==='at-resort'?'at_resort':'returning'});}
else if(a==='start-share')await startShare(t);
else if(a==='stop-share')await stopShare(t);
await load();tell(a==='boarding'?(b.dataset.checked==='true'?'Party checked in.':'Check-in removed.'):a==='accept-assignment'?'Assignment accepted. Dispatch can now confirm reservations.':a==='decline-assignment'?'Assignment declined. Dispatch can see your response.':a==='book'?'Seat request submitted.':a==='start-share'?'GPS requested. Allow location permission.':'Saved.');
}catch(err){tell(err.connection?'Could not confirm the update. Refresh before retrying. '+err.message:err.message,true);if(err.connection){dashboardOnline=false;statusText('Connection interrupted · Retrying');updateHealth();}}finally{actionBusy--;b.disabled=a==='tiles'&&!displayLocation;}});
logout.addEventListener('click',async()=>{try{if(tracking)await stopShare(tracking.trip,false);await api('/logout',{});invalidateSession();tab='login';showAuth();}catch(e){tell(e.message,true);}});
refreshTimer=setInterval(()=>{if(user)refreshDashboard();},5000);
window.addEventListener('resize',()=>{if(user)syncMapFromDashboard();});
window.addEventListener('online',()=>{statusText('Reconnecting…');if(tracking){requestFix(tracking);flushPosition(tracking);}refreshDashboard();});
window.addEventListener('offline',()=>{dashboardOnline=false;statusText('Offline · Reconnecting');displayLocation=null;displayGPS={gpsStatus:'disconnected'};drawMap(null,null,displayGPS);updateFleet();updateAttention();updateHealth();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){if(tracking){wakeScreen(tracking);requestFix(tracking);}refreshDashboard();}});
load().catch(e=>{main.textContent='Unable to load the dispatch workspace. '+e.message;});


