/* Ski.Vegas — consent-based GA4, no booking form contents. */
(function () {
  "use strict";
  var id = "G-LHWXGPXLRW";
  var key = "ski_analytics_preference_v1";
  var choice = null, started = false;
  try { choice = localStorage.getItem(key); } catch (_) {}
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
    text.textContent = "Optional analytics helps us understand visits and improve Ski.Vegas. Your booking form contents are not sent to Google Analytics.";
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
