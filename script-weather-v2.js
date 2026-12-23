'use strict';
// This static site intentionally takes no payment, does not store personal information,
// and does not claim to provide live inventory. Email drafts are composed on the visitor's device.
const BOOKING_EMAIL = 'Booking@ski.vegas'; // Booking inbox for ski.vegas; send test inquiries before relying on it.
const $ = id => document.getElementById(id);
const menuToggle = $('menuToggle');
const mobileNav = $('mobileNav');
const bookingForm = $('bookingForm');
const rateEstimate = $('rateEstimate');
const feedback = $('formFeedback');
const copyBtn = $('copyRequest');
const textBtn = $('textRequest');

const localTodayISO = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`; };
const openingDate = '2026-11-20';
const dateMin = [localTodayISO(), openingDate].sort().at(-1);
$('tripDate').min = dateMin;
$('quickDate').min = dateMin;
$('year').textContent = new Date().getFullYear();

menuToggle.addEventListener('click', () => {
 const expanded = menuToggle.getAttribute('aria-expanded') === 'true';
 menuToggle.setAttribute('aria-expanded', String(!expanded));
 mobileNav.hidden = expanded;
 menuToggle.setAttribute('aria-label', expanded ? 'Open menu' : 'Close menu');
});
mobileNav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
 mobileNav.hidden = true;
 menuToggle.setAttribute('aria-expanded','false');
 menuToggle.setAttribute('aria-label','Open menu');
}));

const tripPrice = riders => 299 + Math.max(0, Number(riders) - 2) * 50;
const mediaPackages = Object.freeze({"none":{"name":"None","price":0},"photo":{"name":"Mountain Photo","price":49},"adventure":{"name":"Ski Adventure","price":99},"ultimate":{"name":"Ultimate Mountain Experience","price":149}});
const getMediaPackage = value => Object.hasOwn(mediaPackages, value) ? mediaPackages[value] : mediaPackages.none;
const currentMediaPackage = () => getMediaPackage($('mediaPackage')?.value || 'none');
const formatMoney = value => '$' + value.toLocaleString('en-US');

const updateEstimate = () => {
 const dest = $('destination').value, riders = Number($('riders').value);
 const media = currentMediaPackage();
 const addonLabel = media.price ? ' + ' + formatMoney(media.price) + ' ' + media.name + ' (per group)' : '';
 if(dest === 'Lee Canyon') {
  const base = tripPrice(riders);
  const total = base + media.price;
  rateEstimate.innerHTML = `<span>LEE CANYON · ROUND TRIP · MAX 5 PASSENGERS</span><strong>${formatMoney(total)} <small>estimated total for ${riders} passenger${riders===1?'':'s'} · ${formatMoney(base)} shuttle${addonLabel}</small></strong>`;
 } else {
  rateEstimate.innerHTML = `<span>${dest.toUpperCase()} · LONGER-DISTANCE TRIP</span><strong>REQUEST A CUSTOM QUOTE<small>${media.price ? ' · plus ' + formatMoney(media.price) + ' ' + media.name + ' (per group)' : ''}</small></strong>`;
 }
};
$('destination').addEventListener('change',updateEstimate);
$('riders').addEventListener('change',updateEstimate);
$('mediaPackage')?.addEventListener('change',updateEstimate);
document.querySelectorAll('[data-media-package]').forEach(link => link.addEventListener('click', () => {
 const select = $('mediaPackage');
 if (select && Object.hasOwn(mediaPackages, link.dataset.mediaPackage)) {
  select.value = link.dataset.mediaPackage;
  updateEstimate();
 }
}));
updateEstimate();

// Route-specific landing pages preselect the destination without personal data.
const queryParams = new URLSearchParams(location.search);
const requestedDestination = queryParams.get('destination');
// A referral reference is an anonymous candidate code, not proof of affiliation or commission entitlement.
const rawHotelRef = queryParams.get('ref') || '';
const hotelRef = /^sv-h(?:0[1-9]|1[0-4])$/i.test(rawHotelRef) ? rawHotelRef.toUpperCase() : '';
if (hotelRef && $('hotelReferralHint')) {
 $('hotelReferralHint').textContent = 'Referral reference: ' + hotelRef + ' (does not change the trip price).';
 $('hotelReferralHint').hidden = false;
}
const destinationBySlug = { 'lee-canyon': 'Lee Canyon', 'brian-head': 'Brian Head', 'arizona-snowbowl': 'Arizona Snowbowl' };
if (Object.hasOwn(destinationBySlug, requestedDestination)) {
 $('destination').value = destinationBySlug[requestedDestination];
 $('quickDestination').value = destinationBySlug[requestedDestination];
 updateEstimate();
}
const trackBooking = event => { if (typeof window.skiAnalyticsTrack === 'function') window.skiAnalyticsTrack(event); };
let startedBooking = false;
bookingForm.addEventListener('focusin', e => {
 if (!startedBooking && e.target.matches('input:not([type="checkbox"]), select, textarea')) {
  startedBooking = true;
  trackBooking('booking_form_start');
 }
});
$('quickForm').addEventListener('submit', e => {
 e.preventDefault();
 trackBooking('quick_quote_continue');
 $('destination').value = $('quickDestination').value;
 $('riders').value = $('quickRiders').value;
 if ($('quickDate').value) $('tripDate').value = $('quickDate').value;
 updateEstimate();
 $('booking').scrollIntoView({behavior:'smooth',block:'start'});
 setTimeout(() => $('tripDate').value ? $('name').focus({preventScroll:true}) : $('tripDate').focus({preventScroll:true}), 450);
});
document.querySelectorAll('[data-destination]').forEach(btn => btn.addEventListener('click', () => {
 $('destination').value = btn.dataset.destination;
 updateEstimate();
 $('booking').scrollIntoView({behavior:'smooth',block:'start'});
}));

function getRequestText(){
 const attribution = typeof window.skiBookingAttribution === "function" ? window.skiBookingAttribution(hotelRef) : "";
 const data = new FormData(bookingForm);
 const val = name => String(data.get(name) || '').trim();
 const media = getMediaPackage(val('mediaPackage'));
 const dateLabel = val('tripDate') ? new Date(`${val('tripDate')}T12:00:00`).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'}) : '(not selected)';
 return `Hello Vegas Ski & Snowboarding Shuttle,\n\nI'd like to request availability for a mountain shuttle trip.\n\nName: ${val('name')}\nEmail: ${val('email')}\nPhone: ${val('phone')}\nDestination: ${val('destination')}\nPreferred travel date: ${dateLabel}\nNumber of riders: ${val('riders')}\nLee Canyon round-trip shuttle estimate: ${val('destination') === 'Lee Canyon' ? formatMoney(tripPrice(val('riders'))) : 'Custom quote required'}\nMountain Memories package: ${media.price ? media.name + ' — ' + formatMoney(media.price) + ' per group, subject to confirmation' : 'None'}\nEstimated shuttle + media total: ${val('destination') === 'Lee Canyon' ? formatMoney(tripPrice(val('riders')) + media.price) : 'Custom shuttle quote' + (media.price ? ' plus ' + formatMoney(media.price) + ' media add-on' : '')}\nPreferred pickup area: ${val('pickup')}${hotelRef ? '\nHotel referral reference: ' + hotelRef : ''}\nBringing skis / boards: ${val('gear')}\nAdditional details: ${val('message') || 'None'}\nIncluded hosted show admission requested: ${data.get('showInterest') === 'yes' ? 'Yes — please confirm eligible show seats for up to three guests before booking' : 'No — transportation-only quote requested'}\n\nRain/weather advisory: Acknowledged — I am responsible for checking the destination forecast and understand that the shuttle is not responsible for rainy or unfavorable mountain weather.\nTerms of Use, risk notice, and liability limits: Acknowledged. This is an inquiry only; I understand resort tickets and resort waivers are separate.\n\nPlease confirm availability, pickup details, full pricing, and applicable cancellation and promotion terms before any payment.\n\nThank you.${attribution ? "\n\n" + attribution : ""}`;
}
function validateBooking(){
 const fields = [
  ['destination','Select your destination.'],
  ['tripDate','Select a valid travel date.'],
  ['riders','Select the number of riders.'],
  ['name','Enter your full name.'],
  ['email','Enter a valid email address.'],
  ['phone','Enter a valid phone number.'],
  ['pickup','Select your preferred pickup area.'],
  ['gear','Select whether you are bringing skis or boards.'],
  ['showInterest','Select Yes or No for the hosted show.']
 ];
 const reject = (el,message) => {
  feedback.textContent=message;
  feedback.classList.add('error');
  el.focus();
  el.reportValidity();
  return false;
 };
 for(const [id,message] of fields){
  const el=$(id);
  if(!el.value.trim() || !el.checkValidity()) return reject(el,message);
 }
 if (!Number.isInteger(Number($('riders').value)) || Number($('riders').value)<1 || Number($('riders').value)>5) return reject($('riders'),'Choose from one to five passengers.');
 const phone=$('phone'), phoneDigits=phone.value.replace(/\D/g,'');
 if (!/^[+]?[-0-9 ().]+$/.test(phone.value.trim()) || phoneDigits.length<7 || phoneDigits.length>15) return reject(phone,'Enter a valid phone number, including country code if applicable.');
 if ($('tripDate').value < dateMin) return reject($('tripDate'),'Please select a future winter travel date.');
 if (!$('termsConsent').checked) return reject($('termsConsent'),'Please acknowledge the Terms of Use and risk notice before continuing.');
 if (!$('weatherConsent').checked) return reject($('weatherConsent'),'Please acknowledge the rain and mountain weather advisory before continuing.');
 if (!$('consent').checked) return reject($('consent'),'Please acknowledge this is an inquiry rather than a confirmed booking.');
 feedback.classList.remove('error');return true;
}
bookingForm.addEventListener('submit', e => {
 e.preventDefault();
 if(!validateBooking())return;
 trackBooking('booking_request_prepared');
 trackBooking('booking_email_draft_click');
 const subject = `Vegas Ski Shuttle availability request — ${$('destination').value} — ${$('tripDate').value}${hotelRef ? ' — ' + hotelRef : ''}`;
 const href = `mailto:${BOOKING_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(getRequestText())}`;
 feedback.textContent = 'Your email app should open with a prefilled request. Please send the email to finish your inquiry. No reservation has been confirmed.';
 window.location.href = href;
});
// Text opens a user-controlled draft only; never auto-sends or records form contents in analytics.
if (textBtn) textBtn.addEventListener('click', () => {
 if (!validateBooking()) return;
 const message = getRequestText();
 const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
 const separator = isAppleMobile ? '&' : '?';
 const href = 'sms:+17026067136' + separator + 'body=' + encodeURIComponent(message);
 trackBooking('booking_request_prepared');
 trackBooking('sms_contact_click');
 feedback.textContent = 'Your text messaging app should open with the request filled in. Review and send it to finish. If no app opens, use Copy request details. No reservation has been confirmed.';
 window.location.href = href;
});
copyBtn.addEventListener('click', async () => {
 if(!validateBooking())return;
 const msg = getRequestText();
 try {
 await navigator.clipboard.writeText(msg);
 trackBooking('booking_request_copied');
 feedback.textContent = `Copied! Paste the details into an email to ${BOOKING_EMAIL} or a text to +1 (702) 606-7136. Your request is not submitted until you send it.`;
 } catch(e) {
 const t = document.createElement('textarea');t.value=msg;document.body.appendChild(t);t.select();try{if(!document.execCommand('copy'))throw new Error('Copy unavailable');trackBooking('booking_request_copied');feedback.textContent = `Request copied. Email it to ${BOOKING_EMAIL} or text +1 (702) 606-7136. Send it to finish your inquiry.`;}catch(e2){feedback.textContent = `Copy failed. Please use your email app or call +1 (702) 606-7136.`;}t.remove();
 }
});


// Official NOAA/NWS point forecasts — no API key, no private location data.
// The initial period represents an upcoming forecast, NOT a weather-station observation.
const FORECAST_POINTS = {
 vegas: [36.1699,-115.1398],
 lee: [36.302,-115.679],
 brian: [37.692,-112.848],
 snowbowl: [35.33,-111.71]
};
const weatherRefresh = document.getElementById('weatherRefresh');
const weatherStatus = document.getElementById('weatherStatus');
const weatherCards = [...document.querySelectorAll('[data-forecast]')];
const WEATHER_CACHE_MS = 15*60*1000;
const symbolForWeather = description => {
 const s = String(description||'').toLowerCase();
 if(/thunder|lightning/.test(s))return '⛈️';
 if(/snow|flurr|blizzard/.test(s))return '❄️';
 if(/sleet|ice|freezing/.test(s))return '🌨️';
 if(/rain|shower|drizzle/.test(s))return '🌧️';
 if(/fog|haze|smoke/.test(s))return '🌫️';
 if(/mostly sunny|partly sunny|partly cloudy/.test(s))return '⛅';
 if(/cloud|overcast/.test(s))return '☁️';
 if(/clear|sun/.test(s))return '☀️';
 return '🌤️';
};
const forecastWeekday = value => {
 try { return new Date(value).toLocaleDateString('en-US',{weekday:'short'}); }
 catch(e) { return ''; }
};
const setWeatherError = (card) => {
 card.querySelector('.weather-icon').textContent='↗';
 card.querySelector('.weather-temp').textContent='--°';
 card.querySelector('.weather-desc').textContent='Forecast temporarily unavailable';
 card.querySelector('.weather-wind').textContent='Try refreshing or use the official forecast link.';
 card.querySelector('.weather-days').replaceChildren();
};
function renderWeather(card,forecast) {
 const periods=forecast?.properties?.periods;
 if(!Array.isArray(periods)||!periods.length)throw new Error('No forecast periods');
 const first=periods[0];
 const degrees = Number(first.temperature);
 card.querySelector('.weather-icon').textContent=symbolForWeather(first.shortForecast);
 card.querySelector('.weather-temp').textContent=Number.isFinite(degrees)?Math.round(degrees)+'°'+(first.temperatureUnit||'F'):'--°';
 card.querySelector('.weather-desc').textContent=first.shortForecast||'Weather details pending';
 card.querySelector('.weather-wind').textContent='Wind: '+(first.windSpeed||'not reported')+(first.windDirection?' '+first.windDirection:'')+' · '+(first.name||'next period');
 const container=card.querySelector('.weather-days');
 container.replaceChildren();
 const days=periods.filter(p=>p.isDaytime).slice(0,3);
 for(const p of days){
  const row=document.createElement('div');
  row.className='weather-day';
  const day=document.createElement('span');
  day.className='weather-day-name';
  day.textContent=forecastWeekday(p.startTime) || p.name || 'Upcoming';
  const detail=document.createElement('span');
  detail.className='weather-day-details';
  const temp=document.createElement('strong');
  temp.textContent=(Number.isFinite(Number(p.temperature))?Math.round(Number(p.temperature))+'°':'--°');
  const condition=document.createElement('span');
  condition.textContent=' · '+(p.shortForecast||'Forecast');
  detail.append(temp,condition);
  row.append(day,detail);
  container.appendChild(row);
 }
 if(!days.length){
  const msg=document.createElement('p');
  msg.className='weather-loading';
  msg.textContent='Daily breakdown not available. Open the detailed forecast.';
  container.appendChild(msg);
 }
}
async function getNwsJson(url){
 const response=await fetch(url,{headers:{Accept:'application/geo+json'}});
 if(!response.ok)throw new Error('NWS '+response.status);
 return response.json();
}
async function getPointForecast(key,force){
 const coords=FORECAST_POINTS[key];
 if(!coords)throw new Error('Unknown weather point');
 const cacheKey='vss-weather-'+key;
 if(!force){
  try{
   const saved=JSON.parse(sessionStorage.getItem(cacheKey)||'null');
   if(saved && Date.now()-saved.saved<WEATHER_CACHE_MS && saved.data?.properties?.periods?.length)return saved.data;
  }catch(e){/* Private browsing may block storage. Fetch forecast instead. */}
 }
 const point=await getNwsJson('https://api.weather.gov/points/'+coords.join(','));
 const url=point?.properties?.forecast;
 if(typeof url!=='string'||!url.startsWith('https://api.weather.gov/'))throw new Error('Missing official forecast URL');
 const forecast=await getNwsJson(url);
 try{sessionStorage.setItem(cacheKey,JSON.stringify({saved:Date.now(),data:forecast}));}catch(e){/* no storage permission */}
 return forecast;
}
async function loadWeather(force=false) {
 weatherRefresh.disabled=true;
 weatherRefresh.textContent='↻ UPDATING…';
 weatherStatus.textContent='Checking National Weather Service forecasts…';
 const results=await Promise.allSettled(weatherCards.map(async card=>{
  const key=card.dataset.forecast;
  const data=await getPointForecast(key,force);
  renderWeather(card,data);
  return true;
 }));
 const ok=results.filter(r=>r.status==='fulfilled').length;
 results.forEach((result,i)=>{if(result.status==='rejected')setWeatherError(weatherCards[i]);});
 const now=new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
 weatherStatus.textContent=ok===weatherCards.length?'Forecasts loaded · Checked '+now:ok?'Forecasts loaded for '+ok+' of '+weatherCards.length+' locations · Checked '+now:'Weather service unavailable · Select an official NWS forecast link below.';
 weatherRefresh.disabled=false;
 weatherRefresh.textContent='↻ REFRESH WEATHER';
}
if(weatherRefresh&&weatherStatus&&weatherCards.length){
 weatherRefresh.addEventListener('click',()=>loadWeather(true));
 loadWeather();
}
