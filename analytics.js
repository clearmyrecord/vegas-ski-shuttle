/* Ski.Vegas — consent-based GA4, no booking form contents. */
(function () {
  "use strict";
  var id = "G-LHWXGPXLRW";
  var key = "ski_analytics_preference_v1";
  var choice = null, started = false;
  try { choice = localStorage.getItem(key); } catch (_) {}
  /* Operational inquiry ID + optional, coarse acquisition source; never sent to GA. */
  var attributionKey = "ski_attribution_session_v1";
  var inquiryId = "";
  var knownSources = ["Hotel referral","Google organic","Google paid","ChatGPT","Bing organic","Bing paid","Social","Email","Other referral","Other campaign","Direct","Unknown"];
  function detectSource() {
    var p = new URLSearchParams(location.search);
    var source = (p.get("utm_source") || "").toLowerCase();
    var medium = (p.get("utm_medium") || "").toLowerCase();
    var paid = /^(cpc|ppc|paid|paidsearch|paid_search|paid-social|paid_social)$/.test(medium);
    if (/^sv-h(?:0[1-9]|1[0-4])$/i.test(p.get("ref") || "")) return "Hotel referral";
    if (p.has("gclid") || p.has("gbraid") || p.has("wbraid")) return "Google paid";
    if (source === "google") return paid ? "Google paid" : medium === "organic" ? "Google organic" : "Other campaign";
    if (source === "bing" || source === "microsoft") return paid ? "Bing paid" : medium === "organic" ? "Bing organic" : "Other campaign";
    if (/^(chatgpt|chatgpt\.com|openai)$/.test(source)) return "ChatGPT";
    if (/^(facebook|instagram|meta|tiktok|reddit|linkedin|x|twitter)$/.test(source) || /^(social|organic_social|paid_social)$/.test(medium)) return "Social";
    if (medium === "email") return "Email";
    if (source || medium || p.has("utm_campaign")) return "Other campaign";
    if (document.referrer) {
      try {
        var r = new URL(document.referrer);
        if (r.origin === location.origin) return null;
        var h = r.hostname.toLowerCase();
        if (h === "chatgpt.com" || h.endsWith(".chatgpt.com") || h === "chat.openai.com") return "ChatGPT";
        if (/^(?:www\.)?google\.[a-z.]+$/.test(h)) return "Google organic";
        if (h === "bing.com" || h.endsWith(".bing.com")) return "Bing organic";
        if (/(^|\.)(facebook\.com|instagram\.com|tiktok\.com|reddit\.com|linkedin\.com|x\.com|twitter\.com)$/.test(h)) return "Social";
        return "Other referral";
      } catch (_) { return "Unknown"; }
    }
    return "Direct";
  }
  function acquisition() {
    if (choice !== "allow") return "Unknown";
    var prior = null, now = Date.now();
    try { prior = JSON.parse(sessionStorage.getItem(attributionKey) || "null"); } catch (_) {}
    var valid = prior && knownSources.indexOf(prior.source) !== -1 && now - prior.stamp >= 0 && now - prior.stamp < 30 * 60 * 1000;
    var fresh = detectSource();
    // Internal navigation and direct reloads retain the recent session source.
    var source = fresh && fresh !== "Direct" ? fresh : valid ? prior.source : fresh || "Unknown";
    try { sessionStorage.setItem(attributionKey, JSON.stringify({source:source,stamp:now})); } catch (_) {}
    return source;
  }
  function getInquiryId() {
    if (!inquiryId) {
      var bytes = new Uint8Array(8);
      if (window.crypto && typeof window.crypto.getRandomValues === "function") window.crypto.getRandomValues(bytes);
      else for (var i=0;i<bytes.length;i++) bytes[i] = Math.floor(Math.random()*256);
      inquiryId = "SV-" + Array.from(bytes,function(b){return b.toString(16).padStart(2,"0");}).join("").toUpperCase();
    }
    return inquiryId;
  }
  // A changed inquiry is a new operational record; opening multiple delivery drafts for the same form reuses its ID.
  document.addEventListener("input",function(e){ if(e.target && e.target.closest && e.target.closest("#bookingForm, #adventure-form")) inquiryId = ""; },true);
  document.addEventListener("change",function(e){ if(e.target && e.target.closest && e.target.closest("#bookingForm, #adventure-form")) inquiryId = ""; },true);
  window.skiBookingAttribution = function (hotelRef) {
    var source = /^sv-h(?:0[1-9]|1[0-4])$/i.test(hotelRef || "") ? "Hotel referral" : acquisition();
    return "Inquiry reference: " + getInquiryId() + "\nWebsite source: " + source;
  };
  function remember(value) {
    choice = value;
    try { localStorage.setItem(key, value); } catch (_) {}
  }
  function safeLocation() {
    var u = new URL(location.origin + location.pathname);
    var incoming = new URLSearchParams(location.search);
    ["utm_source","utm_medium","utm_campaign","utm_content","utm_term","utm_id"].forEach(function (k) {
      var v = incoming.get(k);
      if (v && /^[a-zA-Z0-9_. +%-]{1,100}$/.test(v)) u.searchParams.set(k, v);
    });
    return u.href;
  }
  function start() {
    acquisition();
    if (started) { window["ga-disable-" + id] = false; window.gtag("consent","update",{analytics_storage:"granted"}); return; }
    started = true;
    window["ga-disable-" + id] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag("consent", "default", {analytics_storage:"granted", ad_storage:"denied", ad_user_data:"denied", ad_personalization:"denied"});
    window.gtag("js", new Date());
    var referrer = "";
    try { if (document.referrer) { var ref = new URL(document.referrer); referrer = ref.origin + ref.pathname; } } catch (_) {}
    window.gtag("config", id, {allow_google_signals:false,allow_ad_personalization_signals:false,page_location:safeLocation(),page_referrer:referrer,send_page_view:true});
    var script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
    document.head.appendChild(script);
  }
  function stop() {
    try { sessionStorage.removeItem(attributionKey); } catch (_) {}
    window["ga-disable-" + id] = true;
    if (started && window.gtag) window.gtag("consent","update",{analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
    document.cookie.split(";").forEach(function (c) {
      var name = c.split("=")[0].trim();
      if (name === "_ga" || name.indexOf("_ga_") === 0) {
        ["", "; domain=" + location.hostname, "; domain=.ski.vegas"].forEach(function (domain) {
          document.cookie = name + "=; Max-Age=0; path=/" + domain;
        });
      }
    });
  }
  window.skiAnalyticsTrack = function (eventName) {
    if (choice === "allow" && started && typeof window.gtag === "function" &&
        ["booking_request_prepared","booking_cta_click","phone_contact_click","email_contact_click","sms_contact_click","booking_form_start","quick_quote_continue","booking_email_draft_click","booking_request_copied"].indexOf(eventName) !== -1) {
      window.gtag("event",eventName,{send_to:id,page_location:safeLocation()});
    }
  };
  if (choice === "allow") start(); else window["ga-disable-" + id] = true;
  function setup() {
    var panel = document.createElement("section");
    panel.setAttribute("aria-label","Analytics preferences");
    panel.style.cssText = "box-sizing:border-box;position:fixed;z-index:10000;bottom:12px;left:12px;right:12px;max-width:540px;margin:0 auto;padding:16px;background:#fff;color:#111;border:1px solid #777;border-radius:12px;box-shadow:0 4px 20px #0004;font:14px/1.45 system-ui,sans-serif;";
    var text = document.createElement("p");
    text.style.cssText = "margin:0 0 12px;color:#111;";
    text.textContent = "Optional analytics helps us understand visits and improve Ski.Vegas. Your booking form contents are not sent to Google Analytics. If you allow analytics, a broad traffic-source label may also appear in booking messages you choose to send.";
    panel.appendChild(text);
    var privacy = document.createElement("a");
    privacy.href = "/privacy.html"; privacy.textContent = "Privacy notice";
    privacy.style.cssText = "display:block;margin-bottom:12px;color:#1746a2;text-decoration:underline;";
    panel.appendChild(privacy);
    function button(label, action) {
      var b = document.createElement("button"); b.type = "button"; b.textContent = label;
      b.style.cssText = "padding:9px 12px;margin:0 8px 4px 0;border:1px solid #333;border-radius:6px;background:white;color:#111;font:600 14px system-ui;cursor:pointer;";
      b.addEventListener("click",action); panel.appendChild(b);
    }
    button("Allow analytics",function(){remember("allow");start();panel.hidden=true;});
    button("Decline analytics",function(){remember("decline");stop();panel.hidden=true;});
    panel.hidden = choice === "allow" || choice === "decline";
    document.body.appendChild(panel);
    var prefs = document.createElement("button");
    prefs.type="button"; prefs.textContent="Analytics preferences";
    prefs.style.cssText="display:block;margin:12px auto;padding:6px 10px;border:1px solid currentColor;border-radius:5px;background:#fff;color:#111;font:13px system-ui;cursor:pointer;";
    prefs.addEventListener("click",function(){panel.hidden=false;panel.querySelector("button").focus();});
    var footer = document.querySelector("footer");
    (footer || document.body).appendChild(prefs);
    document.addEventListener("click",function(e){
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a) {
        if (e.target.closest && e.target.closest("button[data-destination]")) window.skiAnalyticsTrack("booking_cta_click");
        return;
      }
      var href = a.getAttribute("href") || "";
      if (/^tel:/i.test(href)) window.skiAnalyticsTrack("phone_contact_click");
      else if (/^sms:/i.test(href)) window.skiAnalyticsTrack("sms_contact_click");
      else if (/^mailto:/i.test(href)) window.skiAnalyticsTrack("email_contact_click");
      else {
        try {
          var url = new URL(href, location.href);
          if (url.origin === location.origin && url.hash === "#booking") window.skiAnalyticsTrack("booking_cta_click");
        } catch (_) {}
      }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",setup); else setup();
})();
