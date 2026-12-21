(function(){
"use strict";
const form=document.querySelector("#adventure-form"),dest=document.querySelector("#destination"),date=document.querySelector("#trip-date"),media=document.querySelector("#media"),feedback=document.querySelector("#feedback"),preview=document.querySelector("#preview"),previewLabel=document.querySelector("#preview-label");
const localToday=new Date();date.min=localToday.getFullYear()+"-"+String(localToday.getMonth()+1).padStart(2,"0")+"-"+String(localToday.getDate()).padStart(2,"0");
const track=e=>{if(typeof window.skiAnalyticsTrack==="function")window.skiAnalyticsTrack(e)};
const params=new URLSearchParams(location.search),rawRef=params.get("ref")||"",ref=/^sv-h(?:0[1-9]|1[0-4])$/i.test(rawRef)?rawRef.toUpperCase():"";
if(ref){const note=document.querySelector("#ref-note");note.hidden=false;note.textContent="Referral reference: "+ref+" (does not change trip price).";document.querySelectorAll('a[href="/"]').forEach(a=>{a.href="/?ref="+encodeURIComponent(ref)})}
document.querySelectorAll(".filter").forEach(button=>button.addEventListener("click",()=>{
 const season=button.dataset.filter;
 document.querySelectorAll(".filter").forEach(b=>{const selected=b===button;b.classList.toggle("selected",selected);b.setAttribute("aria-pressed",String(selected))});
 let count=0;
 document.querySelectorAll(".trip").forEach(card=>{card.hidden=season!=="all"&&!card.dataset.seasons.split(" ").includes(season);if(!card.hidden)count++});
 document.querySelector("#filter-status").textContent=count+" destinations shown";
}));
document.querySelectorAll(".route-pick").forEach(b=>b.addEventListener("click",()=>{dest.value=b.dataset.destination;location.hash="booking";dest.focus({preventScroll:true});track("booking_cta_click")}));
document.querySelectorAll("[data-media]").forEach(b=>b.addEventListener("click",()=>{media.value=b.dataset.media;location.hash="booking";media.focus({preventScroll:true});track("booking_cta_click")}));
form.addEventListener("focusin",()=>track("booking_form_start"),{once:true});
document.querySelectorAll(".trip-img img,.memories-image img").forEach(image=>image.addEventListener("error",()=>image.style.display="none"));
function prepare(){
 if(!form.reportValidity())return null;
 const d=new FormData(form);
 const body=["VEGAS ADVENTURE SHUTTLE — Trip inquiry","Destination: "+d.get("destination"),"Preferred date: "+d.get("date"),"Group: "+d.get("riders"),"Name: "+d.get("name").trim(),"Email: "+d.get("email").trim(),"Phone: "+d.get("phone").trim(),"Pickup: "+d.get("pickup"),"Photo/video: "+d.get("media"),"Details: "+(d.get("details").trim()||"None"),...(ref?["Hotel referral reference: "+ref]:[]),"Please confirm availability, itinerary, total price, and booking terms before payment."].join("\n");
 previewLabel.hidden=false;preview.value=body;track("booking_request_prepared");return body;
}
form.addEventListener("submit",e=>{e.preventDefault();const body=prepare();if(!body)return;feedback.textContent="Email draft prepared. Review it in your email app and press Send; your reservation is not confirmed.";track("booking_email_draft_click");location.href="mailto:booking@ski.vegas?subject="+encodeURIComponent("Vegas Adventure Shuttle | Trip inquiry")+"&body="+encodeURIComponent(body)});
document.querySelector("#text").addEventListener("click",()=>{const body=prepare();if(!body)return;const sep=/iPad|iPhone|iPod/.test(navigator.userAgent)?"&":"?";feedback.textContent="Text draft prepared. Review it in your messaging app and press Send; your reservation is not confirmed.";track("sms_contact_click");location.href="sms:+17026067136"+sep+"body="+encodeURIComponent(body)});
document.querySelector("#copy").addEventListener("click",async()=>{const body=prepare();if(!body)return;try{await navigator.clipboard.writeText(body);feedback.textContent="Inquiry copied. Paste it into an email or text and send it to us.";track("booking_request_copied")}catch(_){preview.focus();preview.select();feedback.textContent="Select and copy the prepared inquiry, then paste it into an email or text to us."}});
})();