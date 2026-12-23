(function(){
"use strict";
const form=document.querySelector("#adventure-form"),dest=document.querySelector("#destination"),date=document.querySelector("#trip-date"),media=document.querySelector("#media"),feedback=document.querySelector("#feedback"),preview=document.querySelector("#preview"),previewLabel=document.querySelector("#preview-label");
const localToday=new Date();date.min=localToday.getFullYear()+"-"+String(localToday.getMonth()+1).padStart(2,"0")+"-"+String(localToday.getDate()).padStart(2,"0");
const quickDestination=document.querySelector("#quick-destination"),quickBook=document.querySelector("#quick-book"),summary=document.querySelector("#quote-summary"),summaryText=document.querySelector("#quote-summary-text"),mobileBar=document.querySelector("#mobile-booking-bar");
const track=e=>{if(typeof window.skiAnalyticsTrack==="function")window.skiAnalyticsTrack(e)};
const params=new URLSearchParams(location.search),rawRef=params.get("ref")||"",ref=/^sv-h(?:0[1-9]|1[0-4])$/i.test(rawRef)?rawRef.toUpperCase():"";
if(ref){const note=document.querySelector("#ref-note");note.hidden=false;note.textContent="Referral reference: "+ref+" (does not change trip price).";document.querySelectorAll('a[href="/"]').forEach(a=>{a.href="/?ref="+encodeURIComponent(ref)});document.querySelectorAll("[data-golf-page],[data-destination-page]").forEach(a=>{const url=new URL(a.href,location.href);url.searchParams.set("ref",ref);a.href=url.href;})}
document.querySelectorAll(".filter").forEach(button=>button.addEventListener("click",()=>{
 const season=button.dataset.filter;
 document.querySelectorAll(".filter").forEach(b=>{const selected=b===button;b.classList.toggle("selected",selected);b.setAttribute("aria-pressed",String(selected))});
 let count=0;
 document.querySelectorAll(".trip").forEach(card=>{card.hidden=season!=="all"&&!card.dataset.seasons.split(" ").includes(season);if(!card.hidden)count++});
 document.querySelector("#filter-status").textContent=count+(count===1?" destination shown":" destinations shown");
}));
const advisory=document.querySelector("#destination-advisory");
const golfFields=document.querySelector("#golf-fields"),golfCourse=document.querySelector("#golf-course"),golfOther=document.querySelector("#golf-other"),golfOtherLabel=document.querySelector("#golf-other-label");
function updateGolfFields(){
 const active=dest.value==="Las Vegas Golf";
 golfFields.hidden=!active;golfFields.disabled=!active;
 const other=active&&golfCourse.value==="Other golf course";
 golfOtherLabel.hidden=!other;golfOther.disabled=!other;golfOther.required=other;
}
const golfName=d=>d.get("golf_course")==="Other golf course"?(d.get("golf_other")||"Other golf course"):d.get("golf_course");
const hotSpringRoutes=new Set(["Gold Strike Hot Springs","Arizona Hot Spring"]);
function updateDestinationAdvisory(){
 updateGolfFields();
 const isHotSpring=hotSpringRoutes.has(dest.value);
 const monthDay=date.value.slice(5);
 const closed=isHotSpring && !!date.value && monthDay>="05-15" && monthDay<="09-30";
 date.setCustomValidity(closed?"Hot spring trailhead access closes May 15–September 30. Choose a different date or destination.":"");
 let message="";
 if(isHotSpring) message=closed?"This hiking trail is closed on the selected date. Choose October 1 through May 14 instead. Additional closures may apply.":"Trail access is seasonal: October 1–May 14, subject to weather and park conditions. This is a strenuous, unmaintained hike; check official NPS guidance.";
 if(dest.value==="Frenchman Mountain") message="This is a difficult, exposed summit hike with no trailhead amenities. Choose cooler conditions, bring adequate water, and check the trail and weather before departure. Transportation only.";
 if(dest.value==="Hoover Dam & Black Canyon Kayaking") message="Dam-base launches require an authorized outfitter and permit. Confirm your tour or rental and meeting point separately; we quote transportation only.";
 if(dest.value==="Death Valley National Park") message="Cool-season sightseeing is recommended. Extreme heat can make low-elevation hikes dangerous; check NPS weather, road closures and conditions. Route availability and timing will be confirmed before booking.";
 if(dest.value==="Bryce Canyon National Park") message="Extended-distance itinerary: timing and availability must be confirmed. Check high-elevation weather, trail conditions and shuttle service; park admission is separate.";
 if(dest.value==="Zion National Park") message="Extended-distance itinerary. During shuttle season, private vehicles cannot use Zion Canyon Scenic Drive; park shuttle, admission and any required hiking permits are arranged separately. Check current conditions.";
 if(dest.value==="Grand Canyon West") message="Grand Canyon West is a Hualapai-operated destination, separate from Grand Canyon National Park. Venue admission, Skywalk and on-site shuttle arrangements are separate from our transportation quote.";
 if(dest.value==="Grand Canyon South Rim") message="The South Rim requires a longer-distance itinerary. We'll review travel time, availability, road conditions and preferred stops before quoting. Park admission and any overnight accommodations are separate.";
 if(dest.value==="Las Vegas Golf") message="Golf transportation only. Choose your course and bag count in Golf trip details. Add tee and return times if known. Tee times, green fees, cart fees and rentals are arranged separately; we’ll confirm gear capacity and trip timing before booking.";
 const details=form.elements.details;
 details.placeholder=dest.value==="Las Vegas Golf"?"Additional golf stops, oversized travel cases, or other requests":"Preferred timing, additional stops, accessibility needs, luggage or activity plans";
 advisory.hidden=!message; advisory.textContent=message;
}
function updateSummary(){
 updateDestinationAdvisory();
 const d=new FormData(form);
 const parts=[d.get("destination"),golfName(d),d.get("date"),d.get("riders"),d.get("pickup"),d.get("media")==="No add-on"?"":d.get("media")].filter(Boolean);
 summary.hidden=!parts.length;
 summaryText.textContent=parts.join(" · ");
}
function chooseDestination(value,course){
 if(value)dest.value=value;
 if(course&&value==="Las Vegas Golf"){golfCourse.value=course;}
 updateSummary();
 location.hash="booking";
 (value?date:dest).focus({preventScroll:true});
 track("booking_cta_click");
}
document.querySelectorAll(".route-pick").forEach(b=>b.addEventListener("click",()=>chooseDestination(b.dataset.destination,b.dataset.course)));
quickBook.addEventListener("click",e=>{e.preventDefault();chooseDestination(quickDestination.value)});
quickDestination.addEventListener("change",()=>{if(quickDestination.value){dest.value=quickDestination.value;updateSummary()}});
form.addEventListener("change",updateSummary);
form.addEventListener("input",e=>{if(e.target.name==="pickup_location"||e.target.name==="golf_other")e.target.setCustomValidity("");updateSummary()});
if("IntersectionObserver" in window){
 const observer=new IntersectionObserver(([entry])=>{mobileBar.hidden=entry.isIntersecting},{threshold:0});
 observer.observe(document.querySelector("#booking"));
}
// Accept only exact existing destination and course choices from landing-page links.
const requestedDestination=params.get("destination"),requestedCourse=params.get("course");
if(requestedDestination&&Array.from(dest.options).some(o=>o.value===requestedDestination)){
 dest.value=requestedDestination;
 if(quickDestination)quickDestination.value=requestedDestination;
 if(requestedDestination==="Las Vegas Golf"&&requestedCourse&&Array.from(golfCourse.options).some(o=>o.value===requestedCourse))golfCourse.value=requestedCourse;
}
updateSummary();
document.querySelectorAll("[data-media]").forEach(b=>b.addEventListener("click",()=>{media.value=b.dataset.media;updateSummary();location.hash="booking";media.focus({preventScroll:true});track("booking_cta_click")}));
form.addEventListener("focusin",()=>track("booking_form_start"),{once:true});
document.querySelectorAll(".trip-img img,.memories-image img").forEach(image=>image.addEventListener("error",()=>{image.style.display="none";image.parentElement.classList.add("image-unavailable")}));
function prepare(){
 updateDestinationAdvisory();
 const pickupLocation=form.elements.pickup_location;
 pickupLocation.setCustomValidity(pickupLocation.value.trim()?"":"Please enter your hotel or pickup location.");
 if(golfOther.required)golfOther.setCustomValidity(golfOther.value.trim()?"":"Please enter your golf course name.");else golfOther.setCustomValidity("");
 if(!form.reportValidity())return null;
 const d=new FormData(form);
 const attribution=typeof window.skiBookingAttribution==="function"?window.skiBookingAttribution(ref):"";
 const body=["VEGAS ADVENTURE SHUTTLE — Trip inquiry",...(attribution?[attribution]:[]),"Destination: "+d.get("destination"),...(d.get("destination")==="Las Vegas Golf"?["Golf course: "+golfName(d),"Golf bags: "+d.get("golf_bags"),"Preferred tee time: "+(d.get("golf_tee_time")||"Not specified"),"Desired return time: "+(d.get("golf_return_time")||"Not specified")]:[]),"Preferred date: "+d.get("date"),"Group: "+d.get("riders"),"Name: "+d.get("name").trim(),"Email: "+d.get("email").trim(),"Phone: "+d.get("phone").trim(),"Pickup area: "+d.get("pickup"),"Hotel or pickup location: "+d.get("pickup_location").trim(),"Photo/video: "+d.get("media"),"Details: "+(d.get("details").trim()||"None"),...(ref?["Hotel referral reference: "+ref]:[]),"Please confirm availability, itinerary, total price, and booking terms before payment."].join("\n");
 previewLabel.hidden=false;preview.value=body;track("booking_request_prepared");return body;
}
form.addEventListener("submit",e=>{e.preventDefault();const body=prepare();if(!body)return;feedback.textContent="Email draft prepared. Review it in your email app and press Send; your reservation is not confirmed.";track("booking_email_draft_click");location.href="mailto:booking@ski.vegas?subject="+encodeURIComponent("Vegas Adventure Shuttle | Trip inquiry")+"&body="+encodeURIComponent(body)});
document.querySelector("#text").addEventListener("click",()=>{const body=prepare();if(!body)return;const sep=/iPad|iPhone|iPod/.test(navigator.userAgent)?"&":"?";feedback.textContent="Text draft prepared. Review it in your messaging app and press Send; your reservation is not confirmed.";track("sms_contact_click");location.href="sms:+17026067136"+sep+"body="+encodeURIComponent(body)});
document.querySelector("#copy").addEventListener("click",async()=>{const body=prepare();if(!body)return;try{await navigator.clipboard.writeText(body);feedback.textContent="Inquiry copied. Paste it into an email or text and send it to us.";track("booking_request_copied")}catch(_){preview.focus();preview.select();feedback.textContent="Select and copy the prepared inquiry, then paste it into an email or text to us."}});
})();
