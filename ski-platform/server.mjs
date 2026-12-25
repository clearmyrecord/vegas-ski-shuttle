import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const now = () => new Date(Date.now()).toISOString();
const id = () => randomUUID();
const hash = x => createHash('sha256').update(x).digest('hex');
const DEST = ["Lee Canyon", "Brian Head", "Arizona Snowbowl", "Red Rock Canyon", "Mount Charleston", "Frenchman Mountain", "Valley of Fire", "Lake Mead", "Hoover Dam", "Seven Magic Mountains", "Gold Strike Hot Springs", "Arizona Hot Spring", "Hoover Dam & Black Canyon Kayaking", "Death Valley National Park", "Bryce Canyon National Park", "Zion National Park", "Grand Canyon West", "Grand Canyon South Rim"];
const fail = (status, message) => {throw Object.assign(new Error(message),{status});};
const clean = (v, max=160) => typeof v === 'string' ? v.trim().slice(0,max) : '';
const email = v => clean(v,254).toLowerCase();
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const pwHash = p => {const s=randomBytes(16).toString('hex');return s+':'+scryptSync(p,s,64).toString('hex');};
const pwCheck = (p, stored) => {try {const [s,k]=stored.split(':');return timingSafeEqual(Buffer.from(k,'hex'),scryptSync(p,s,64));}catch{return false;}};

export function createApp(opts={}) {
 const dbPath=opts.dbPath || process.env.DB_PATH || resolve(root,'data/dispatch.sqlite');
 if(dbPath!==':memory:')mkdirSync(dirname(dbPath),{recursive:true});
 const db=new DatabaseSync(dbPath);
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('passenger','driver','admin')), phone TEXT NOT NULL DEFAULT '', vehicle TEXT NOT NULL DEFAULT '', capacity INTEGER NOT NULL DEFAULT 0, approved INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY, destination TEXT NOT NULL,pickup TEXT NOT NULL, departure TEXT NOT NULL, return_time TEXT NOT NULL, capacity INTEGER NOT NULL, price INTEGER NOT NULL, driver_id TEXT REFERENCES users(id), assignment_status TEXT NOT NULL DEFAULT 'unassigned' CHECK(assignment_status IN ('unassigned','pending','accepted','declined')), status TEXT NOT NULL DEFAULT 'scheduled',created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id), passenger_id TEXT NOT NULL REFERENCES users(id), seats INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'requested',created TEXT NOT NULL, UNIQUE(trip_id,passenger_id));
 CREATE TABLE IF NOT EXISTS tracking(trip_id TEXT PRIMARY KEY REFERENCES trips(id),driver_id TEXT NOT NULL REFERENCES users(id), sharing INTEGER NOT NULL DEFAULT 0, lat REAL, lon REAL, accuracy REAL, updated TEXT);
 CREATE TABLE IF NOT EXISTS gps_tests(driver_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,started TEXT NOT NULL,expires INTEGER NOT NULL,lat REAL,lon REAL,accuracy REAL,updated TEXT);
 CREATE INDEX IF NOT EXISTS idx_booking_trip ON bookings(trip_id);
 CREATE INDEX IF NOT EXISTS idx_trip_driver ON trips(driver_id);`);
 // Preserve existing trip history if this schema is used on a durable database later.
 if(!db.prepare('PRAGMA table_info(trips)').all().some(c=>c.name==='assignment_status')){
   db.exec("ALTER TABLE trips ADD COLUMN assignment_status TEXT NOT NULL DEFAULT 'unassigned' CHECK(assignment_status IN ('unassigned','pending','accepted','declined'))");
   db.exec("UPDATE trips SET assignment_status=CASE WHEN driver_id IS NULL THEN 'unassigned' WHEN status IN ('active','completed') THEN 'accepted' WHEN status='scheduled' THEN 'pending' ELSE 'unassigned' END");
 }

 if(!db.prepare('PRAGMA table_info(trips)').all().some(c=>c.name==='phase')){
   db.exec("ALTER TABLE trips ADD COLUMN phase TEXT NOT NULL DEFAULT 'not_started' CHECK(phase IN ('not_started','outbound','at_resort','returning','completed'))");
   db.exec("UPDATE trips SET phase=CASE WHEN status='active' THEN 'outbound' WHEN status='completed' THEN 'completed' ELSE 'not_started' END");
 }
 // Additive migration: retain trips and bookings on durable databases.
 for(const column of ['outbound_checked_in_at','return_checked_in_at']){
   if(!db.prepare('PRAGMA table_info(bookings)').all().some(c=>c.name===column))db.exec('ALTER TABLE bookings ADD COLUMN '+column+' TEXT');
 }
 // Nullable timestamps preserve older trips without inventing historical event times.
 const tripColumns={destination_meeting:"TEXT NOT NULL DEFAULT ''",assignment_response_at:'TEXT',started_at:'TEXT',arrived_at:'TEXT',return_started_at:'TEXT',completed_at:'TEXT',cancelled_at:'TEXT'};
 for(const [column,definition] of Object.entries(tripColumns)){
   if(!db.prepare('PRAGMA table_info(trips)').all().some(c=>c.name===column))db.exec('ALTER TABLE trips ADD COLUMN '+column+' '+definition);
 }
 const clearCheckins=t=>db.prepare('UPDATE bookings SET outbound_checked_in_at=NULL,return_checked_in_at=NULL WHERE trip_id=?').run(t);
 const manifest=t=>db.prepare("SELECT b.id,b.seats,u.name,u.phone,b.outbound_checked_in_at,b.return_checked_in_at FROM bookings b JOIN users u ON u.id=b.passenger_id WHERE b.trip_id=? AND b.status='confirmed' ORDER BY u.name").all(t);
 const boarding=t=>{
   const parties=manifest(t);
   return {confirmed:parties.reduce((sum,p)=>sum+p.seats,0),outbound:parties.reduce((sum,p)=>sum+(p.outbound_checked_in_at?p.seats:0),0),return:parties.reduce((sum,p)=>sum+(p.return_checked_in_at?p.seats:0),0)};
 };
 const adminEmail=email(opts.adminEmail||process.env.ADMIN_EMAIL);
 const adminPassword=opts.adminPassword||process.env.ADMIN_PASSWORD||'';
 if(!db.prepare("SELECT 1 FROM users WHERE role='admin'").get()){
   if(!validEmail(adminEmail)||adminPassword.length<12)throw Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters) before initializing.');
   db.prepare("INSERT INTO users(id,name,email,password,role,approved,created)VALUES(?,?,?,?, 'admin',1,?)").run(id(),'Dispatch manager',adminEmail,pwHash(adminPassword),now());
 }
 const getUser = uid=>db.prepare("SELECT id,name,email,role,phone,vehicle,capacity,approved,created FROM users WHERE id=?").get(uid);
 const accessCode=opts.accessCode||process.env.PILOT_ACCESS_CODE||'';
 if(process.env.COOKIE_SECURE==='true'&&accessCode.length<24) throw Error('Secure staging requires PILOT_ACCESS_CODE (24+ characters).');
 // The hosted pilot exposes only a sign-in page. New testers need an invitation code.
 const validInvitation=code=>!accessCode||(typeof code==='string'&&code.length<=256&&timingSafeEqual(Buffer.from(hash(code.trim()),'hex'),Buffer.from(hash(accessCode),'hex')));
 const sessions = new Map();
 const cookie=(token,clear=false)=>`ski_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${clear?0:604800}${opts.secure||process.env.COOKIE_SECURE==='true'?'; Secure':''}`;
 const getSession=req=>{const s=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('ski_session='));return s?s.slice(12):'';};
 const auth=req=>{const t=getSession(req); if(!t)return null; const row=db.prepare('SELECT user_id FROM sessions WHERE token=? AND expires>?').get(hash(t),Date.now());return row?getUser(row.user_id):null;};
 const claim=(req,role)=>{const user=auth(req);if(!user)fail(401,'Sign in to continue.');if(role&&user.role!==role)fail(403,'Access denied.');return user;};
 const send=(res,status,body,headers={})=>res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}).end(JSON.stringify(body));
 const body=async req=>{let b='';for await(const chunk of req){b+=chunk;if(b.length>16000)fail(413,'Request too large.');}try{return JSON.parse(b||'{}');}catch{fail(400,'Invalid JSON.');}};
 const trip=t=>db.prepare('SELECT * FROM trips WHERE id=?').get(t);
 const booked=t=>db.prepare("SELECT COALESCE(SUM(seats),0) AS n FROM bookings WHERE trip_id=? AND status IN ('requested','confirmed')").get(t).n;
 const tripView=(t,role)=>({...t,available:t.capacity-booked(t.id), driver:t.driver_id&&(role!=='passenger'||t.assignment_status==='accepted')?(()=>{const u=getUser(t.driver_id);return {id:u.id,name:u.name,vehicle:u.vehicle,capacity:u.capacity};})():null});
 const clearTracking=t=>db.prepare('DELETE FROM tracking WHERE trip_id=?').run(t);
 const canTrack=(u,t)=>u.role==='admin'||(u.role==='driver'&&t.driver_id===u.id)||(u.role==='passenger'&&db.prepare("SELECT 1 FROM bookings WHERE trip_id=? AND passenger_id=? AND status='confirmed'").get(t.id,u.id));
 const gpsState=(r,enabled)=>{
   if(!enabled)return {location:null,gpsStatus:'off',lastUpdated:null};
   if(!r||r.lat===null||!r.updated)return {location:null,gpsStatus:'waiting',lastUpdated:null};
   const age=Math.max(0,Date.now()-Date.parse(r.updated));
   return {location:age<=120000?{lat:r.lat,lon:r.lon,accuracy:r.accuracy,updated:r.updated}:null,gpsStatus:age<=30000?'live':age<=120000?'delayed':'stale',lastUpdated:r.updated};
 };
 const tripGPS=t=>{const r=db.prepare('SELECT lat,lon,accuracy,updated,sharing FROM tracking WHERE trip_id=?').get(t);return gpsState(r,!!r?.sharing);};
 const pruneTests=()=>db.prepare('DELETE FROM gps_tests WHERE expires<=?').run(Date.now());
 const testRecord=uid=>db.prepare('SELECT * FROM gps_tests WHERE driver_id=? AND expires>?').get(uid,Date.now());
 const testView=r=>({id:'test:'+r.driver_id,driver_id:r.driver_id,destination:'GPS Test — '+getUser(r.driver_id).name,departure:r.started,expires:r.expires,is_test:true,...gpsState(r,true)});
 const testGPS=uid=>{const r=testRecord(uid);return {...gpsState(r,!!r),active:!!r};};
 const validPosition=b=>typeof b.lat==='number'&&typeof b.lon==='number'&&typeof b.accuracy==='number'&&[b.lat,b.lon,b.accuracy].every(Number.isFinite)&&Math.abs(b.lat)<=90&&Math.abs(b.lon)<=180&&b.accuracy>=0&&b.accuracy<=100000;
 // Never mark queued, old GPS readings as live. Older pilot clients can omit captured_at.
 const capturedAt=b=>{
   if(b.captured_at===undefined)return now();
   if(typeof b.captured_at!=='number'||!Number.isFinite(b.captured_at)||b.captured_at<Date.now()-30000||b.captured_at>Date.now()+5000)fail(400,'GPS reading is too old or has an invalid timestamp. Request a fresh fix.');
   return new Date(Math.min(b.captured_at,Date.now())).toISOString();
 };
 const pruneTimer=setInterval(pruneTests,60000);pruneTimer.unref();
 const requireTrip=t=>{const tr=trip(t);if(!tr)fail(404,'Trip not found.');return tr;};
 const checkAuthThrottle=(req,addr)=>{const keys=['ip:'+(req.socket.remoteAddress||'unknown'),'email:'+addr];for(const key of keys){const n=sessions.get(key)||{count:0,until:Date.now()+600000};if(n.until<Date.now()){n.count=0;n.until=Date.now()+600000;}n.count++;sessions.set(key,n);if(n.count>25)fail(429,'Too many attempts. Try again later.');}};
 const authCookie=(res,u)=>{const token=randomBytes(32).toString('hex');db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());db.prepare('INSERT INTO sessions(token,user_id,expires)VALUES(?,?,?)').run(hash(token),u.id,Date.now()+604800000);return send(res,200,{user:u},{'Set-Cookie':cookie(token)});};
 const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost'), path=url.pathname, method=req.method;
  res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
  if(method==='GET'&&path==='/api/health'){db.prepare('SELECT 1').get();return send(res,200,{ok:true,mode:'staging',version:'0.4.0'});}
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('X-Frame-Options','DENY');res.setHeader('Permissions-Policy','geolocation=(self)');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self' https://tile.openstreetmap.org; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if(!path.startsWith('/api/')){
    const files={'/':'index.html','/app.js':'app.js','/styles.css':'styles.css'};
    if(method!=='GET'||!files[path])return send(res,404,{error:'Not found'});
    return res.writeHead(200,{'Content-Type':path==='/'?'text/html; charset=utf-8':path.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}).end(readFileSync(resolve(root,'public',files[path])));
  }
  if(method!=='GET'){
    if(req.headers['sec-fetch-site']==='cross-site')fail(403,'Cross-site request rejected.');
    if(req.headers.origin){const origin=new URL(req.headers.origin);if(origin.host!==req.headers.host)fail(403,'Cross-site request rejected.');}
    if(!req.headers['content-type']?.startsWith('application/json'))fail(415,'JSON required.');
  }
  if(method==='GET'&&path==='/api/me')return send(res,200,{user:auth(req),invitationRequired:!!accessCode});
  if(method==='POST'&&path==='/api/register'){
    const b=await body(req), e=email(b.email), p=b.password, name=clean(b.name), role=b.role;
    checkAuthThrottle(req,e);
    if(!validInvitation(b.invite_code))fail(403,'A valid pilot invitation code is required.');
    if(!validEmail(e)||typeof p!=='string'||p.length<12||p.length>128||!name||!['passenger','driver'].includes(role))fail(400,'Enter a name, valid email and 12–128 character password.');
    const phone=clean(b.phone,40), vehicle=clean(b.vehicle), capacity=Number(b.capacity)||0;
    if(role==='driver'&&(!phone||!vehicle||!Number.isInteger(capacity)||capacity<1||capacity>30))fail(400,'Driver applicants need a phone, vehicle and seat capacity (1–30).');
    const uid=id();try{db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?,?,?)').run(uid,name,e,pwHash(p),role,phone,role==='driver'?vehicle:'',role==='driver'?capacity:0,role==='driver'?0:1,now());}catch(err){if(String(err).includes('UNIQUE'))fail(409,'Account unavailable.');throw err;}
    return authCookie(res,getUser(uid));
  }
  if(method==='POST'&&path==='/api/login'){const b=await body(req),e=email(b.email);checkAuthThrottle(req,e);const u=db.prepare('SELECT * FROM users WHERE email=?').get(e);if(typeof b.password!=='string'||b.password.length>128||!u||!pwCheck(b.password,u.password))fail(401,'Incorrect email or password.');return authCookie(res,getUser(u.id));}
  if(method==='POST'&&path==='/api/logout'){const a=auth(req);if(a?.role==='driver'){db.prepare('DELETE FROM gps_tests WHERE driver_id=?').run(a.id);db.prepare('DELETE FROM tracking WHERE driver_id=?').run(a.id);}const t=getSession(req);if(t)db.prepare('DELETE FROM sessions WHERE token=?').run(hash(t));return send(res,200,{ok:true},{'Set-Cookie':cookie('',true)});}
  const u=claim(req);pruneTests();
  if(method==='POST'&&path==='/api/gps-test/sharing'){
    claim(req,'driver');const b=await body(req);
    if(b.enabled===false){db.prepare('DELETE FROM gps_tests WHERE driver_id=?').run(u.id);return send(res,200,{ok:true});}
    if(!u.approved)fail(403,'Only approved drivers can test GPS.');
    if(b.enabled!==true||b.consent!==true)fail(400,'Explicit GPS test consent is required.');
    if(db.prepare("SELECT 1 FROM trips WHERE driver_id=? AND status='active'").get(u.id))fail(409,'Finish the active trip before running a GPS test.');
    const expiry=Date.now()+15*60*1000;
    db.prepare('INSERT INTO gps_tests(driver_id,started,expires) VALUES(?,?,?) ON CONFLICT(driver_id) DO UPDATE SET started=excluded.started,expires=excluded.expires,lat=NULL,lon=NULL,accuracy=NULL,updated=NULL').run(u.id,now(),expiry);
    return send(res,200,{ok:true,expires:expiry});
  }
  if(method==='POST'&&path==='/api/gps-test/location'){
    claim(req,'driver');const b=await body(req),r=testRecord(u.id);
    if(!u.approved||!r)fail(403,'GPS test is not active or has expired.');
    if(!validPosition(b))fail(400,'Invalid GPS reading.');
    const observed=capturedAt(b);if(r.updated&&(Date.parse(observed)<=Date.parse(r.updated)||Date.now()-Date.parse(r.updated)<3000))return send(res,200,{ok:true,throttled:true,updated:r.updated});
    db.prepare('UPDATE gps_tests SET lat=?,lon=?,accuracy=?,updated=? WHERE driver_id=?').run(b.lat,b.lon,b.accuracy,observed,u.id);
    return send(res,200,{ok:true});
  }
  if(method==='GET'&&path==='/api/gps-test/active'){
    claim(req,'admin');return send(res,200,{gpsTests:db.prepare('SELECT * FROM gps_tests WHERE expires>? ORDER BY started DESC').all(Date.now()).map(testView)});
  }
  const testMatch=path.match(/^\/api\/gps-test\/([^/]+)\/location$/);
  if(method==='GET'&&testMatch){
    const driverId=testMatch[1];if(u.role!=='admin'&&!(u.role==='driver'&&u.approved&&u.id===driverId))fail(403,'GPS tests are private to the driver and dispatch.');
    return send(res,200,testGPS(driverId));
  }
  if(method==='GET'&&path==='/api/dashboard'){
    if(u.role==='admin'){
      const trips=db.prepare('SELECT * FROM trips ORDER BY departure').all().map(t=>({...tripView(t,u.role),...tripGPS(t.id),boarding:boarding(t.id)}));
      const drivers=db.prepare("SELECT id,name,email,phone,vehicle,capacity,approved,created FROM users WHERE role='driver' ORDER BY created DESC").all();
      const bookings=db.prepare('SELECT b.*,u.name passenger,u.email,u.phone,t.destination,t.departure FROM bookings b JOIN users u ON u.id=b.passenger_id JOIN trips t ON t.id=b.trip_id ORDER BY b.created DESC').all();
      const gpsTests=db.prepare('SELECT * FROM gps_tests WHERE expires>? ORDER BY started DESC').all(Date.now()).map(testView);return send(res,200,{trips,drivers,bookings,gpsTests});
    }
    if(u.role==='driver'){
      const trips=u.approved?db.prepare('SELECT * FROM trips WHERE driver_id=? ORDER BY departure').all(u.id).map(t=>({...tripView(t,u.role),...tripGPS(t.id),sharing:!!db.prepare('SELECT sharing FROM tracking WHERE trip_id=?').get(t.id)?.sharing,boarding:t.assignment_status==='accepted'?boarding(t.id):null,passengers:t.assignment_status==='accepted'?manifest(t.id):[]})):[];
      const gpsTest=u.approved?testRecord(u.id):null;return send(res,200,{trips,gpsTests:gpsTest?[testView(gpsTest)]:[],viewer:u});
    }
    const trips=db.prepare("SELECT * FROM trips WHERE status='scheduled' AND departure>? ORDER BY departure").all(now()).map(t=>tripView(t,u.role));
    const bookings=db.prepare('SELECT b.*,t.destination,t.pickup,t.destination_meeting,t.departure,t.return_time,t.status trip_status,t.driver_id,t.assignment_status,t.price,t.phase FROM bookings b JOIN trips t ON t.id=b.trip_id WHERE b.passenger_id=? ORDER BY b.created DESC').all(u.id).map(b=>({...b,driver:b.status==='confirmed'&&b.driver_id&&b.assignment_status==='accepted'?(()=>{const d=getUser(b.driver_id);return {name:d.name,vehicle:d.vehicle};})():null,...(b.status==='confirmed'?tripGPS(b.trip_id):gpsState(null,false))}));
    return send(res,200,{trips,bookings});
  }
  if(method==='POST'&&path==='/api/admin/trips'){
    claim(req,'admin');const b=await body(req), pickup=clean(b.pickup), meeting=clean(b.destination_meeting), dest=clean(b.destination), dep=Date.parse(b.departure), ret=Date.parse(b.return_time), cap=Number(b.capacity), price=Number(b.price);
    if(!DEST.includes(dest)||!pickup||!Number.isFinite(dep)||!Number.isFinite(ret)||dep<=Date.now()||ret<=dep||!Number.isInteger(cap)||cap<1||cap>30||!Number.isInteger(price)||price<0||price>1000000)fail(400,'Check destination, future departure/return, capacity and price.');
    if(dest==='Hoover Dam & Black Canyon Kayaking'&&!meeting)fail(400,'Enter the confirmed outfitter meeting point or launch location for kayaking.');
    const uid=id();db.prepare('INSERT INTO trips(id,destination,pickup,destination_meeting,departure,return_time,capacity,price,created) VALUES(?,?,?,?,?,?,?,?,?)').run(uid,dest,pickup,meeting,new Date(dep).toISOString(),new Date(ret).toISOString(),cap,price,now());return send(res,201,{id:uid});
  }
  let m;
  if(method==='POST'&&(m=path.match(/^\/api\/admin\/drivers\/([^/]+)\/approval$/))){
    claim(req,'admin');const d=getUser(m[1]),b=await body(req);if(!d||d.role!=='driver')fail(404,'Driver not found.');if(typeof b.approved!=='boolean')fail(400,'Approval must be true or false.');
    if(b.approved!==true&&db.prepare("SELECT 1 FROM trips WHERE driver_id=? AND status IN ('scheduled','active') AND assignment_status IN ('pending','accepted')").get(d.id))fail(409,'Reassign scheduled rides and finish active rides first.');
    db.prepare('UPDATE users SET approved=? WHERE id=?').run(b.approved?1:0,d.id);if(!b.approved)db.prepare('DELETE FROM gps_tests WHERE driver_id=?').run(d.id);return send(res,200,{ok:true});
  }
  if(method==='POST'&&(m=path.match(/^\/api\/admin\/trips\/([^/]+)\/assign$/))){
    claim(req,'admin');const b=await body(req),t=requireTrip(m[1]);if(t.status!=='scheduled')fail(409,'Only scheduled trips can be reassigned.');
    if(!b.driver_id){db.prepare("UPDATE trips SET driver_id=NULL,assignment_status='unassigned',assignment_response_at=NULL WHERE id=?").run(t.id);clearTracking(t.id);clearCheckins(t.id);return send(res,200,{ok:true});}
    const d=getUser(b.driver_id);if(!d||d.role!=='driver'||!d.approved||d.capacity<t.capacity)fail(400,'Choose an approved driver with enough seats.');
    if(db.prepare("SELECT 1 FROM trips WHERE driver_id=? AND id<>? AND status IN ('scheduled','active') AND assignment_status IN ('pending','accepted') AND departure<? AND return_time>?").get(d.id,t.id,t.return_time,t.departure))fail(409,'Driver has an overlapping trip.');
    if(t.driver_id===d.id&&['pending','accepted'].includes(t.assignment_status))return send(res,200,{ok:true,assignment_status:t.assignment_status});
    db.prepare("UPDATE trips SET driver_id=?,assignment_status='pending',assignment_response_at=NULL WHERE id=?").run(d.id,t.id);clearTracking(t.id);clearCheckins(t.id);return send(res,200,{ok:true,assignment_status:'pending'});
  }
  if(method==='POST'&&(m=path.match(/^\/api\/trips\/([^/]+)\/assignment-response$/))){
    claim(req,'driver');const b=await body(req),t=requireTrip(m[1]);
    if(!getUser(u.id)?.approved||t.driver_id!==u.id)fail(403,'Only the assigned approved driver can respond.');
    if(t.status!=='scheduled'||t.assignment_status!=='pending')fail(409,'This assignment is not awaiting a response.');
    if(!['accepted','declined'].includes(b.response))fail(400,'Accept or decline the assignment.');
    if(b.response==='accepted'&&Date.parse(t.return_time)<=Date.now())fail(409,'This trip has already ended.');
    db.prepare('UPDATE trips SET assignment_status=?,assignment_response_at=? WHERE id=?').run(b.response,now(),t.id);
    return send(res,200,{ok:true,assignment_status:b.response});
  }
  if(method==='POST'&&(m=path.match(/^\/api\/trips\/([^/]+)\/book$/))){
    claim(req,'passenger');const t=requireTrip(m[1]),b=await body(req),seats=Number(b.seats);
    if(t.status!=='scheduled'||Date.parse(t.departure)<=Date.now()||!Number.isInteger(seats)||seats<1||seats>t.capacity-booked(t.id))fail(409,'Trip unavailable or not enough seats.');
    const existing=db.prepare('SELECT * FROM bookings WHERE trip_id=? AND passenger_id=?').get(t.id,u.id);
    if(existing&&existing.status!=='cancelled')fail(409,'You already requested this trip.');
    const uid=existing?.id||id();
    if(existing)db.prepare("UPDATE bookings SET seats=?,status='requested',created=?,outbound_checked_in_at=NULL,return_checked_in_at=NULL WHERE id=?").run(seats,now(),uid);
    else db.prepare("INSERT INTO bookings(id,trip_id,passenger_id,seats,status,created) VALUES(?,?,?,?,'requested',?)").run(uid,t.id,u.id,seats,now());
    return send(res,201,{id:uid,status:'requested'});
  }
  if(method==='POST'&&(m=path.match(/^\/api\/bookings\/([^/]+)\/status$/))){
    const b=await body(req),r=db.prepare('SELECT * FROM bookings WHERE id=?').get(m[1]);if(!r)fail(404,'Booking not found.');
    const t=requireTrip(r.trip_id);if(t.status!=='scheduled')fail(409,'Trip is no longer scheduled.');
    if(b.status==='confirmed'){claim(req,'admin');if(r.status!=='requested'||!t.driver_id||t.assignment_status!=='accepted')fail(409,'The assigned driver must accept before reservations can be confirmed.');}
    else if(b.status==='cancelled'){if(u.role!=='admin'&&(u.role!=='passenger'||u.id!==r.passenger_id))fail(403,'Access denied.');if(!['requested','confirmed'].includes(r.status))fail(409,'Booking already closed.');}
    else fail(400,'Invalid booking status.');
    db.prepare('UPDATE bookings SET status=?,outbound_checked_in_at=NULL,return_checked_in_at=NULL WHERE id=?').run(b.status,r.id);return send(res,200,{ok:true});
  }
  // A check-in records that the full booked party is aboard for that leg, not payment.
  if(method==='POST'&&(m=path.match(/^\/api\/trips\/([^/]+)\/boarding$/))){
    claim(req,'driver');const b=await body(req),t=requireTrip(m[1]);
    if(!u.approved||t.driver_id!==u.id||t.assignment_status!=='accepted')fail(403,'Only the assigned approved driver can check in passengers.');
    if(!['outbound','return'].includes(b.leg)||typeof b.checkedIn!=='boolean'||typeof b.booking_id!=='string')fail(400,'Choose a boarding leg and check-in status.');
    const allowed=b.leg==='outbound'?(t.status==='scheduled'||(t.status==='active'&&t.phase==='outbound')):t.status==='active'&&['at_resort','returning'].includes(t.phase);
    if(!allowed)fail(409,'Boarding for this leg is not available.');
    const r=db.prepare("SELECT * FROM bookings WHERE id=? AND trip_id=? AND status='confirmed'").get(b.booking_id,t.id);
    if(!r)fail(404,'Confirmed reservation not found.');
    const col=b.leg==='outbound'?'outbound_checked_in_at':'return_checked_in_at';
    const checkedAt=b.checkedIn?(r[col]||now()):null;
    db.prepare('UPDATE bookings SET '+col+'=? WHERE id=?').run(checkedAt,r.id);
    return send(res,200,{ok:true,checkedAt,boarding:boarding(t.id)});
  }
  if(method==='POST'&&(m=path.match(/^\/api\/trips\/([^/]+)\/status$/))){
    const t=requireTrip(m[1]),b=await body(req);if(u.role!=='admin'&&!(u.role==='driver'&&u.approved&&t.driver_id===u.id))fail(403,'Access denied.');
    if(b.status==='active'&&t.status==='scheduled'&&t.driver_id&&u.role==='driver'){
      if(t.assignment_status!=='accepted')fail(409,'Accept this assignment before starting the trip.');
      if(db.prepare("SELECT 1 FROM trips WHERE driver_id=? AND status='active' AND id<>?").get(u.id,t.id))fail(409,'Finish your active ride first.');
      if(!db.prepare("SELECT 1 FROM bookings WHERE trip_id=? AND status='confirmed'").get(t.id))fail(409,'Confirm passengers before starting a trip.');
      db.prepare("UPDATE bookings SET status='cancelled' WHERE trip_id=? AND status='requested'").run(t.id);db.prepare('DELETE FROM gps_tests WHERE driver_id=?').run(u.id);
    }else if(b.status==='completed'&&t.status==='active'){clearTracking(t.id);}
    else if(b.status==='cancelled'&&t.status==='scheduled'&&u.role==='admin'){clearTracking(t.id);db.prepare("UPDATE bookings SET status='cancelled' WHERE trip_id=? AND status IN ('requested','confirmed')").run(t.id);}
    else fail(409,'That trip action is not available.');
    const milestone=b.status==='active'?'started_at':b.status==='completed'?'completed_at':'cancelled_at';
    db.prepare('UPDATE trips SET status=?,phase=?,'+milestone+'=? WHERE id=?').run(b.status,b.status==='active'?'outbound':b.status==='completed'?'completed':'not_started',now(),t.id);return send(res,200,{ok:true});
  }
  if(method==='POST'&&(m=path.match(/^\/api\/trips\/([^/]+)\/phase$/))){
    claim(req,'driver');const t=requireTrip(m[1]),b=await body(req);
    if(!u.approved||t.driver_id!==u.id)fail(403,'Only the assigned approved driver can update trip progress.');
    const next={outbound:'at_resort',at_resort:'returning'};
    if(t.status!=='active'||next[t.phase]!==b.phase)fail(409,'This trip phase is not available.');
    const milestone=b.phase==='at_resort'?'arrived_at':'return_started_at';
    db.prepare('UPDATE trips SET phase=?,'+milestone+'=? WHERE id=?').run(b.phase,now(),t.id);return send(res,200,{ok:true,phase:b.phase});
  }
  if(method==='POST'&&(m=path.match(/^\/api\/trips\/([^/]+)\/sharing$/))){
    claim(req,'driver');const t=requireTrip(m[1]),b=await body(req);if(!u.approved||t.driver_id!==u.id)fail(403,'Not your assigned trip.');
    if(b.enabled===false){clearTracking(t.id);return send(res,200,{ok:true});}
    if(t.status!=='active'||b.enabled!==true||b.consent!==true)fail(409,'Start your assigned trip and consent to sharing.');
    db.prepare('INSERT INTO tracking(trip_id,driver_id,sharing) VALUES(?,?,1) ON CONFLICT(trip_id) DO UPDATE SET sharing=1,lat=NULL,lon=NULL,accuracy=NULL,updated=NULL').run(t.id,u.id);
    return send(res,200,{ok:true});
  }
  if(method==='POST'&&(m=path.match(/^\/api\/trips\/([^/]+)\/location$/))){
    claim(req,'driver');const t=requireTrip(m[1]),b=await body(req),r=db.prepare('SELECT * FROM tracking WHERE trip_id=?').get(t.id);
    if(!u.approved||t.driver_id!==u.id||t.status!=='active'||!r?.sharing||r.driver_id!==u.id)fail(403,'Location sharing is not authorized.');
    if(!validPosition(b))fail(400,'Invalid GPS reading.');
    const observed=capturedAt(b);if(r.updated&&(Date.parse(observed)<=Date.parse(r.updated)||Date.now()-Date.parse(r.updated)<3000))return send(res,200,{ok:true,throttled:true,updated:r.updated});
    db.prepare('UPDATE tracking SET lat=?,lon=?,accuracy=?,updated=? WHERE trip_id=?').run(b.lat,b.lon,b.accuracy,observed,t.id);
    return send(res,200,{ok:true});
  }
  if(method==='GET'&&(m=path.match(/^\/api\/trips\/([^/]+)\/location$/))){const t=requireTrip(m[1]);if(!canTrack(u,t))fail(403,'Only authorized trip participants can see location.');return send(res,200,tripGPS(t.id));}
  return send(res,404,{error:'Not found'});
 }catch(e){if(!e.status)console.error('Request failed',e.message);if(!res.headersSent)return send(res,e.status||500,{error:e.status?e.message:'Unexpected server error.'});res.end();}
 });
 server.on('close',()=>{clearInterval(pruneTimer);db.close();});
 return server;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const port=Number(process.env.PORT||3000);const server=createApp();server.listen(port,'0.0.0.0',()=>console.log('Ski.Vegas dispatch listening on '+port));process.on('SIGTERM',()=>server.close(()=>process.exit(0)));process.on('SIGINT',()=>server.close(()=>process.exit(0)));}


