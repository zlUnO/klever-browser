using Microsoft.Web.WebView2.Core;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Klever;

sealed partial class Browser
{
    const string ShieldName = "Клевер · Защита от рекламы";
    const string ShieldEngineRev = "shield-v6";

    static readonly string[] ExtraAdDomains =
    [
        "adfox.ru", "adnxs.com", "adsrvr.org", "afminer.com",
        "begun.ru", "coinimp.com", "criteo.com", "crypto-loot.org",
        "doubleclick.net", "exoclick.com", "googleadservices.com", "googlesyndication.com",
        "hashforcash.us", "juicyads.com", "monerominer.rocks", "outbrain.com",
        "popads.net", "popcash.net", "propellerads.com", "pubmatic.com",
        "rubiconproject.com", "taboola.com", "yandexadexchange.net", "aan.amazon.com",
        "ad.turn.com", "adfox.yandex.ru", "ads.vk.com", "adservice.google.com",
        "advertising.yandex.ru", "an.yandex.ru", "api.fyber.com", "api.vungle.com",
        "cdn.indexexchange.com", "contextual.media.net", "cpu.js.org", "d.applovin.com",
        "fresnel.vimeocdn.com", "fundingchoicesmessages.google.com", "g.jwpsrv.com", "imasdk.googleapis.com",
        "init.supersonicads.com", "live.chartboost.com", "ms.applovin.com", "outcome-ssp.supersonicads.com",
        "prd.jwpltx.com", "rt.applovin.com", "static.criteo.net", "target.my.com",
        "adserver.unityads.unity3d.com", "analyticsengine.s3.amazonaws.com", "auction.unityads.unity3d.com", "config.unityads.unity3d.com",
        "webview.unityads.unity3d.com"
    ];

    static readonly string[] TrackerDomains =
    [
        "abtasty.com", "addthis.com", "adjust.com", "app-measurement.com",
        "app.link", "appsflyer.com", "awin1.com", "bnc.lt",
        "bugsnag.com", "chartbeat.com", "clevertap-prod.com", "didomi.io",
        "featuregates.org", "freshmarketer.com", "fullstory.com", "getresponse.com",
        "google-analytics.com", "googletagmanager.com", "heapanalytics.com", "hotjar.com",
        "impact.com", "luckyorange.com", "mandrillapp.com", "matomo.cloud",
        "mixpanel.com", "mouseflow.com", "pendo.io", "pippio.com",
        "piwik.pro", "quantserve.com", "raygun.io", "rollbar.com",
        "sc-static.net", "scorecardresearch.com", "sendgrid.net", "sentry.io",
        "shareasale-analytics.com", "shareasale.com", "sharethis.com", "shrsl.com",
        "sibautomation.com", "singular.net", "siteimproveanalytics.com", "skimresources.com",
        "statsigapi.net", "tapad.com", "trackcmp.net", "trackjs.com",
        "vwo.com", "webvisor.com", "wzrkt.com", "zenaps.com",
        "ads-api.tiktok.com", "ads-api.twitter.com", "ads-api.x.com", "ads-sg.tiktok.com",
        "ads.pinterest.com", "ads.roku.com", "adsapi.snapchat.com", "an.facebook.com",
        "analytics-sg.tiktok.com", "analytics.google.com", "analytics.pinterest.com", "analytics.tiktok.com",
        "analytics.twitter.com", "api-adservices.apple.com", "api.airbrake.io", "api.amplitude.com",
        "api.branch.io", "api.flagsmith.com", "api.fpjs.io", "api.honeybadger.io",
        "api.optimizely.com", "api.privacy-center.org", "api.segment.io", "api.usercentrics.eu",
        "api.viglink.com", "api2.amplitude.com", "api2.branch.io", "app.convertkit.com",
        "app.getsentry.com", "app.launchdarkly.com", "app.usercentrics.eu", "appmetrica.yandex.ru",
        "assets.mailerlite.com", "bam-cell.nr-data.net", "bam.nr-data.net", "bat.bing.com",
        "bdapi-ads.realmemobile.com", "bdapi-in-ads.realmemobile.com", "books-analytics-events.apple.com", "browser.sentry-cdn.com",
        "business-api.tiktok.com", "c.bing.com", "c.clarity.ms", "cdn-eu.configcat.com",
        "cdn-pci.optimizely.com", "cdn.amplitude.com", "cdn.branch.io", "cdn.configcat.com",
        "cdn.cookielaw.org", "cdn.dynamicyield.com", "cdn.logrocket.io", "cdn.lr-ingest.com",
        "cdn.mxpnl.com", "cdn.onetrust.com", "cdn.optimizely.com", "cdn.permutive.com",
        "cdn.privacy-mgmt.com", "cdn.ravenjs.com", "cdn.segment.com", "cdn.segment.io",
        "cdn.siftscience.com", "cdn.split.io", "cdn.viglink.com", "click.googleanalytics.com",
        "click.linksynergy.com", "click.mailerlite.com", "clicks.aweber.com", "consent-pref.trustarc.com",
        "consent.cookiebot.com", "consent.trustarc.com", "consentcdn.cookiebot.com", "control.kochava.com",
        "cookies-data.onetrust.io", "cs.luckyorange.net", "ct.pinterest.com", "d.impactradius-event.com",
        "d.reddit.com", "data.kameleoon.io", "dev.visualwebsiteoptimizer.com", "device-metrics-us-2.amazon.com",
        "device-metrics-us.amazon.com", "email.mailgun.net", "events.launchdarkly.com", "events.reddit.com",
        "events.redditmedia.com", "events.split.io", "firebase-settings.crashlytics.com", "firebaselogging.googleapis.com",
        "geolocation.onetrust.com", "iadsdk.apple.com", "informer.yandex.ru", "iot-eu-logser.realme.com",
        "iot-logser.realme.com", "js-agent.newrelic.com", "js.driftt.com", "js.honeybadger.io",
        "log.byteoversea.com", "log.pinterest.com", "logbak.hicloud.com", "logservice.hicloud.com",
        "logservice1.hicloud.com", "logx.optimizely.com", "mads-eu.amazon.com", "mc.yandex.com",
        "mc.yandex.ru", "metrics.brightcove.com", "metrics.icloud.com", "metrics.mzstatic.com",
        "metrika.yandex.com", "metrika.yandex.ru", "mobile.launchdarkly.com", "munchkin.marketo.net",
        "notes-analytics-events.apple.com", "notifier.airbrake.io", "open.convertkit.com", "pi.pardot.com",
        "pixel.aweber.com", "pixel.facebook.com", "pixel.mathtag.com", "pixel.quora.com",
        "pixel.wp.com", "platform.instagram.com", "prod.uidapi.com", "r.logrocket.io",
        "redirect.viglink.com", "s.clarity.ms", "sc-analytics.appspot.com", "sdk.privacy-center.org",
        "sdk.split.io", "smetrics.samsung.com", "snap.licdn.com", "static.addtoany.com",
        "static.kameleoon.com", "stats.wp.com", "stream.launchdarkly.com", "streaming.split.io",
        "supportmetrics.apple.com", "sync.mathtag.com", "tagmanager.google.com", "tags.tiqcdn.com",
        "tr.facebook.com", "tr.snapchat.com", "track.customer.io", "track.hubspot.com",
        "track.linksynergy.com", "track.mailerlite.com", "tracking.miui.com", "trk.pinterest.com",
        "unagi-na.amazon.com", "upload.luckyorange.net", "vc.hotjar.io", "weather-analytics-events.apple.com",
        "widget.intercom.io", "wrapper-api.sp-prod.net", "www.anrdoezrs.net", "www.clarity.ms",
        "www.dpbolvw.net", "www.tkqlhce.com", "xp.apple.com", "adx.ads.oppomobile.com",
        "aggregator.service.usercentrics.eu", "analytics.pointdrive.linkedin.com", "ck.ads.oppomobile.com", "data.ads.oppomobile.com",
        "data.mistat.xiaomi.com", "eu.i.posthog.com", "metrics.data.hicloud.com", "metrics2.data.hicloud.com",
        "px.srvcs.tumblr.com", "samsung-com.112.2o7.net", "tracking.rus.miui.com", "us.i.posthog.com"
    ];

    static readonly string[] ExtraUrlPatterns =
    [
        "*://*/pagead/ads*",
        "*://*/gampad/ads*",
        "*://*/vast?*",
        "*://*/vast.xml*",
        "*://*/vmap?*",
        "*://*/vmap.xml*",
        "*://*/widget/ads.*",
        "||adblock.turtlecute.org/ads.js",
        "||adblock.turtlecute.org/pagead.js"
    ];

    // Structural, domain-agnostic heuristic rules (IDs 91001..91999)
    static readonly (string? urlFilter, string? regexFilter, string[] types, bool thirdPartyOnly)[] HeuristicPatterns =
    [
        ("/pagead/", null, ["script", "xmlhttprequest", "sub_frame", "image", "ping", "object", "other"], false),
        ("/prebid", null, ["script", "xmlhttprequest"], false),
        ("/pbjs", null, ["script", "xmlhttprequest"], false),
        ("/gampad/", null, ["script", "xmlhttprequest", "sub_frame", "media", "other"], false),
        ("/adserver", null, ["script", "xmlhttprequest", "sub_frame", "image", "other"], false),
        ("/ads/js/", null, ["script", "xmlhttprequest"], false),
        ("/ads/banner", null, ["script", "image", "sub_frame", "object"], false),
        ("/ad-banner", null, ["image", "sub_frame", "object", "script"], false),
        ("/ad_banner", null, ["image", "sub_frame", "object", "script"], false),
        ("/ima3.js", null, ["script"], false),
        ("/gtag/js", null, ["script", "xmlhttprequest"], false),
        ("/gtm.js", null, ["script"], true),
        ("/analytics.js", null, ["script", "xmlhttprequest"], true),
        ("/fbevents.js", null, ["script"], false),
        ("/metrika/tag.js", null, ["script"], false),
        ("/metrica/watch.js", null, ["script"], false),
        ("/_tracking/", null, ["script", "xmlhttprequest", "image", "ping"], false),
        ("/telemetry", null, ["xmlhttprequest", "ping", "image", "script"], true),
        ("/collect?", null, ["xmlhttprequest", "ping", "image"], true),
        ("/beacon?", null, ["xmlhttprequest", "ping", "image"], true),
        ("/pixel.gif", null, ["image", "ping"], true),
        ("/track.js", null, ["script"], true),
        ("/fingerprint", null, ["script"], true),
        (null, "\\.swf($|\\?)", ["object", "sub_frame", "other"], false),
        (null, "/(vast|vmap)(\\.xml|\\?)", ["xmlhttprequest", "media", "script", "other"], false),
        (null, "/ads?/(show|serve|display|popunder|preroll|midroll)\\b", ["script", "xmlhttprequest", "sub_frame", "media"], false)
    ];

    static readonly (string name, string url)[] FilterListSources =
    [
        ("Klever EasyList Mirror", "https://raw.githubusercontent.com/zlUnO/klever-browser/main/filters/easylist.txt"),
        ("Klever RuAdList Mirror", "https://raw.githubusercontent.com/zlUnO/klever-browser/main/filters/ruadlist.txt"),
        ("EasyList", "https://easylist.to/easylist/easylist.txt"),
        ("EasyPrivacy", "https://easylist.to/easylist/easyprivacy.txt"),
        ("RU AdList", "https://easylist-downloads.adblockplus.org/ruadlist+easylist.txt"),
        ("AdGuard Base", "https://filters.adtidy.org/extension/ublock/filters/2.txt"),
        ("Peter Lowe", "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0")
    ];

    void ScheduleAutoFilterUpdate()
    {
        if (test || incognitoMode || !prefs.blockAds) return;
        try
        {
            string stamp = Path.Combine(ShieldFolder, "auto-update.utc");
            if (File.Exists(stamp) && DateTime.TryParse(File.ReadAllText(stamp).Trim(), out var lastUtc)
                && (DateTime.UtcNow - lastUtc).TotalHours < 48)
                return;
            _ = Task.Run(async () =>
            {
                await Task.Delay(12000);
                if (exiting || IsDisposed) return;
                try
                {
                    Directory.CreateDirectory(ShieldFolder);
                    File.WriteAllText(stamp, DateTime.UtcNow.ToString("O"));
                    await UpdateFilterListsAsync();
                }
                catch (Exception ex) { LogErr("shield-auto-update", ex); }
            });
        }
        catch (Exception ex) { LogErr("shield-auto-update-sched", ex); }
    }

    const string AntiDetectScript = """
(() => {
  if (window.__kleverAntiDetect) return;
  try { Object.defineProperty(window, "__kleverAntiDetect", { value: true }); } catch {}

  const define = (name, val) => {
    try {
      if (!(name in window)) {
        Object.defineProperty(window, name, {
          get: () => val,
          set: () => {},
          configurable: true
        });
      }
    } catch {}
  };

  define("canRunAds", true);
  define("isAdBlockActive", false);
  define("adblock", false);
  define("adBlockEnabled", false);
  define("adBlockDetected", false);
  define("__adblock_detected", false);
  define("noAdBlock", true);
  define("google_ad_status", 1);

  try {
    if (!Array.isArray(window.adsbygoogle)) {
      const q = [];
      q.loaded = true;
      q.push = function (...args) {
        Array.prototype.push.apply(this, args);
        return this.length;
      };
      Object.defineProperty(window, "adsbygoogle", {
        value: q,
        writable: true,
        configurable: true
      });
    }
  } catch {}

  const makeNoopBlocker = () => {
    const callbacks = { detected: [], notDetected: [] };
    const fire = (kind) => {
      if (kind !== "notDetected") return;
      Promise.resolve().then(() => {
        for (const fn of callbacks.notDetected.slice()) {
          try { if (typeof fn === "function") fn(); } catch {}
        }
      });
    };
    return {
      setOption() { return this; },
      clearEvent() { callbacks.detected.length = 0; callbacks.notDetected.length = 0; return this; },
      on(detected, fn) {
        if (typeof fn === "function") (detected ? callbacks.detected : callbacks.notDetected).push(fn);
        return this;
      },
      onDetected(fn) { return this.on(true, fn); },
      onNotDetected(fn) {
        if (typeof fn === "function") callbacks.notDetected.push(fn);
        return this;
      },
      check() { fire("notDetected"); return this; },
      emitEvent(detected) { if (!detected) fire("notDetected"); return this; }
    };
  };

  for (const name of ["blockAdBlock", "fuckAdBlock", "sniffAdBlock"]) {
    try {
      if (!(name in window) || !window[name]) {
        Object.defineProperty(window, name, {
          value: makeNoopBlocker(),
          writable: true,
          configurable: true
        });
      }
    } catch {}
  }
  for (const ctorName of ["BlockAdBlock", "FuckAdBlock", "SniffAdBlock"]) {
    try {
      if (!(ctorName in window)) {
        Object.defineProperty(window, ctorName, {
          value: function () { return makeNoopBlocker(); },
          writable: true,
          configurable: true
        });
      }
    } catch {}
  }

  const PROBE_URL_RE = /(?:googlesyndication\.com\/pagead|doubleclick\.net\/instream\/ad_status\.js|adservice\.google\.|fundingchoicesmessages\.google\.com|imasdk\.googleapis\.com\/js\/sdkloader\/ima3\.js|\/pagead\/(?:js\/adsbygoogle\.js|id\b|ads\b)|\/show_ads\.js\b|\/ads\/ad-?bait|\/adblock(?:er)?(?:\.js|\/check)?\b|\/prebid(?:\.min)?\.js\b)/i;
  const TELEMETRY_URL_RE = /(?:\/(?:_?tracking|telemetry|beacon|collect|pixel\.gif|metrics|event-log|log_event|stats\/ping)(?:[/?#]|$)|google-analytics\.com|googletagmanager\.com|mc\.yandex\.(?:ru|com)|appmetrica\.yandex|clarity\.ms\/collect|hotjar\.com|mixpanel\.com|segment\.(?:io|com)|amplitude\.com|sentry\.io\/api\/|bugsnag\.com|bat\.bing\.com|tr\.facebook\.com|pixel\.facebook\.com)/i;

  const extractUrl = (input) => {
    try {
      return typeof input === "string" ? input : (input && typeof input.url === "string" ? input.url : String(input || ""));
    } catch {
      return "";
    }
  };

  const isStubbedUrl = (input) => {
    const url = extractUrl(input);
    return !!url && (PROBE_URL_RE.test(url) || TELEMETRY_URL_RE.test(url));
  };

  const makeStubBody = (url) => {
    if (/\.json(?:[?#]|$)|\/(?:collect|telemetry|api|metrics)\b/i.test(url))
      return { body: "{}", contentType: "application/json; charset=utf-8" };
    if (/\.gif(?:[?#]|$)|pixel/i.test(url))
      return { body: "", contentType: "image/gif" };
    return { body: "/* ok */", contentType: "application/javascript; charset=utf-8" };
  };

  // Safe navigator.sendBeacon interception (silently drops analytics/telemetry payloads)
  try {
    if (navigator && typeof navigator.sendBeacon === "function" && !navigator.sendBeacon.__kleverWrapped) {
      const nativeBeacon = navigator.sendBeacon.bind(navigator);
      const wrappedBeacon = function (url, data) {
        const u = extractUrl(url);
        if (u && (TELEMETRY_URL_RE.test(u) || PROBE_URL_RE.test(u))) return true;
        return nativeBeacon(url, data);
      };
      wrappedBeacon.__kleverWrapped = true;
      Object.defineProperty(navigator, "sendBeacon", {
        value: wrappedBeacon,
        writable: true,
        configurable: true
      });
    }
  } catch {}

  // Safe fetch interception (harmless 200 OK stubs)
  try {
    if (typeof window.fetch === "function" && !window.fetch.__kleverWrapped) {
      const nativeFetch = window.fetch.bind(window);
      const wrappedFetch = function (input, init) {
        const u = extractUrl(input);
        if (u && isStubbedUrl(u)) {
          const stub = makeStubBody(u);
          return Promise.resolve(new Response(stub.body, {
            status: 200,
            statusText: "OK",
            headers: { "Content-Type": stub.contentType }
          }));
        }
        return nativeFetch(input, init);
      };
      wrappedFetch.__kleverWrapped = true;
      Object.defineProperty(window, "fetch", { value: wrappedFetch, writable: true, configurable: true });
    }
  } catch {}

  // Safe XHR interception (harmless 200 OK stubs)
  try {
    const XHR = window.XMLHttpRequest;
    if (XHR && XHR.prototype && !XHR.prototype.__kleverWrapped) {
      const nativeOpen = XHR.prototype.open;
      const nativeSend = XHR.prototype.send;
      XHR.prototype.open = function (method, url, ...rest) {
        try {
          const u = extractUrl(url);
          this.__kleverStubUrl = (u && isStubbedUrl(u)) ? u : "";
        } catch {
          this.__kleverStubUrl = "";
        }
        return nativeOpen.call(this, method, url, ...rest);
      };
      XHR.prototype.send = function (body) {
        if (this.__kleverStubUrl) {
          const self = this;
          const stub = makeStubBody(this.__kleverStubUrl);
          try {
            Object.defineProperty(self, "readyState", { get: () => 4, configurable: true });
            Object.defineProperty(self, "status", { get: () => 200, configurable: true });
            Object.defineProperty(self, "statusText", { get: () => "OK", configurable: true });
            Object.defineProperty(self, "responseText", { get: () => stub.body, configurable: true });
            Object.defineProperty(self, "response", { get: () => stub.body, configurable: true });
          } catch {}
          Promise.resolve().then(() => {
            try { self.dispatchEvent(new Event("readystatechange")); } catch {}
            try { if (typeof self.onreadystatechange === "function") self.onreadystatechange(); } catch {}
            try { self.dispatchEvent(new Event("load")); } catch {}
            try { if (typeof self.onload === "function") self.onload(); } catch {}
            try { self.dispatchEvent(new Event("loadend")); } catch {}
            try { if (typeof self.onloadend === "function") self.onloadend(); } catch {}
          });
          return;
        }
        return nativeSend.call(this, body);
      };
      XHR.prototype.__kleverWrapped = true;
    }
  } catch {}

  // Safe popunder window.open guard (blocks invisible overlay clicks and non-gesture bursts)
  try {
    if (typeof window.open === "function" && !window.open.__kleverWrapped) {
      let lastOverlayClickAt = 0;
      let lastUserClickAt = 0;
      let openCount = 0;
      let openWindowStart = 0;
      document.addEventListener("pointerdown", (e) => {
        const now = Date.now();
        lastUserClickAt = now;
        try {
          const el = e.target;
          if (el && el.nodeType === 1) {
            const cs = getComputedStyle(el);
            const op = parseFloat(cs.opacity || "1");
            const z = parseInt(cs.zIndex, 10);
            const rect = el.getBoundingClientRect();
            const isFullOverlay = (cs.position === "fixed" || cs.position === "absolute") &&
              rect.width >= window.innerWidth * 0.7 && rect.height >= window.innerHeight * 0.7 &&
              (op < 0.08 || (Number.isFinite(z) && z >= 9999 && !el.innerText.trim()));
            if (isFullOverlay) lastOverlayClickAt = now;
          }
        } catch {}
      }, true);

      const nativeOpen = window.open.bind(window);
      const wrappedOpen = function (url, target, features) {
        const now = Date.now();
        if (now - openWindowStart > 4000) { openWindowStart = now; openCount = 0; }
        openCount++;
        const u = extractUrl(url);
        const suspiciousOverlay = (now - lastOverlayClickAt) < 1200;
        const rapidBurst = openCount > 2;
        const adPopupUrl = u && /(?:popads|popcash|propellerads|exoclick|juicyads|doubleclick|adserver|click\.php\?)/i.test(u);
        if (suspiciousOverlay || rapidBurst || adPopupUrl || (u && now - lastUserClickAt > 2500)) {
          return {
            closed: false,
            close() { this.closed = true; },
            focus() {},
            blur() {},
            location: { href: u || "" }
          };
        }
        return nativeOpen(url, target, features);
      };
      wrappedOpen.__kleverWrapped = true;
      Object.defineProperty(window, "open", { value: wrappedOpen, writable: true, configurable: true });
    }
  } catch {}

  const BAIT_SELECTOR = ".adsbox,.ad-banner,.ad-placeholder,#ad-detector,[data-ad-bait]";
  const isBaitElement = (el) => {
    try { return !!(el && el.nodeType === 1 && typeof el.matches === "function" && el.matches(BAIT_SELECTOR)); }
    catch { return false; }
  };

  try {
    const origRect = Element.prototype.getBoundingClientRect;
    if (typeof origRect === "function") {
      Element.prototype.getBoundingClientRect = function () {
        const rect = origRect.call(this);
        if (isBaitElement(this) && (rect.width === 0 || rect.height === 0)) {
          return {
            x: rect.x || 0, y: rect.y || 0,
            top: rect.top || 0, left: rect.left || 0,
            right: (rect.left || 0) + 300, bottom: (rect.top || 0) + 250,
            width: 300, height: 250,
            toJSON() { return { x: this.x, y: this.y, top: this.top, left: this.left, right: this.right, bottom: this.bottom, width: this.width, height: this.height }; }
          };
        }
        return rect;
      };
    }
  } catch {}

  const patchSize = (proto, prop, fallback) => {
    try {
      const desc = Object.getOwnPropertyDescriptor(proto, prop);
      if (desc && typeof desc.get === "function") {
        Object.defineProperty(proto, prop, {
          get() {
            const v = desc.get.call(this);
            if (isBaitElement(this) && v === 0) return fallback;
            return v;
          },
          configurable: true
        });
      }
    } catch {}
  };
  patchSize(HTMLElement.prototype, "offsetHeight", 250);
  patchSize(HTMLElement.prototype, "offsetWidth", 300);
  patchSize(Element.prototype, "clientHeight", 250);
  patchSize(Element.prototype, "clientWidth", 300);
})();
""";

    const string VideoGuardScript = """
(() => {
  const SKIP_SELECTORS = [
    ".ytp-ad-skip-button",
    ".ytp-skip-ad-button",
    ".ytp-ad-skip-button-modern",
    "[class*='skip-ad']",
    "[aria-label*='Пропустить рекламу']",
    "[aria-label*='Skip ad']"
  ].join(",");

  const AD_PLAYER_SELECTOR = ".ad-showing,.ad-interrupting,[data-ad-active='true']";
  const ANTI_ADBLOCK_SELECTOR = "[id*='adblock-modal'],[class*='adblock-modal'],[class*='anti-adblock'],[class*='adblock-notice'],[class*='adblock-overlay'],[class*='adblock-wall'],[id*='adblock-wall']";
  const FEED_AD_SELECTOR = "[data-ad='true'],[data-is-ad='true'],[data-ad-slot],[data-ad-unit],[data-ad-client]";
  const AD_LABEL_RE = /^(?:реклама|advertisement|sponsored|промо|партн[её]рский\s+материал)$/i;
  const WALL_TEXT_RE = /(?:отключите\s+блокировщик|блокировщик\s+рекламы|вы\s+используете\s+блокировщик|пожалуйста,\s*отключите\s+adblock|обнаружен\s+блокировщик|disable\s+your\s+ad\s*blocker|disable\s+adblock|ad\s*blocker\s+detected|turn\s+off\s+your\s+ad\s*blocker|we\s+noticed\s+you(?:'|’)?re\s+using\s+an\s+ad\s*blocker|please\s+disable\s+adblock)/i;
  const AD_IFRAME_RE = /(?:doubleclick|googlesyndication|adfox|yandex.*rtb|exoclick|popads|adserver|pagead|gampad|\.swf(?:[?#]|$))/i;

  const savedVideoState = new WeakMap();
  const ENABLE_VIDEO_SKIP = __VIDEO_SKIP__;
  const ENABLE_ANTI_DETECT = __ANTI_DETECT__;

  function collapse(el) {
    if (!el || !el.style || el.dataset.__kleverCollapsed === "1") return false;
    el.dataset.__kleverCollapsed = "1";
    el.style.setProperty("display", "none", "important");
    el.style.setProperty("visibility", "hidden", "important");
    el.style.setProperty("width", "0", "important");
    el.style.setProperty("height", "0", "important");
    el.style.setProperty("min-width", "0", "important");
    el.style.setProperty("min-height", "0", "important");
    el.style.setProperty("margin", "0", "important");
    el.style.setProperty("padding", "0", "important");
    el.style.setProperty("border", "0", "important");
    el.style.setProperty("overflow", "hidden", "important");
    return true;
  }

  function restorePageLocks() {
    try {
      const root = document.documentElement;
      const body = document.body;
      if (root && getComputedStyle(root).overflow === "hidden")
        root.style.setProperty("overflow", "auto", "important");
      if (body && getComputedStyle(body).overflow === "hidden")
        body.style.setProperty("overflow", "auto", "important");
      for (const el of document.querySelectorAll("body,main,#app,#root,[role='main']")) {
        const cs = getComputedStyle(el);
        if (cs.filter && cs.filter.includes("blur"))
          el.style.setProperty("filter", "none", "important");
        if (cs.pointerEvents === "none")
          el.style.setProperty("pointer-events", "auto", "important");
      }
    } catch {}
  }

  function collapseEmptySlots() {
    try {
      // Legacy Flash embeds/objects + empty wrappers holding only Flash placeholders
      for (const obj of document.querySelectorAll("object, embed")) {
        const type = (obj.getAttribute("type") || "").toLowerCase();
        const data = (obj.getAttribute("data") || obj.getAttribute("src") || "").toLowerCase();
        if (type.includes("shockwave-flash") || data.includes(".swf")) {
          collapse(obj);
          const parent = obj.parentElement;
          if (parent && parent.children.length <= 2 && !(parent.innerText || "").trim()) {
            collapse(parent);
          }
        }
      }

      // Blocked/empty ad iframes
      for (const frame of document.querySelectorAll("iframe")) {
        const src = (frame.getAttribute("src") || "").toLowerCase();
        const idName = ((frame.id || "") + " " + (frame.name || "") + " " + (frame.className || "")).toLowerCase();
        const isAdFrame = AD_IFRAME_RE.test(src) ||
          ((!src || src === "about:blank") && /(?:^|[\s_-])(?:ad|ads|adv|banner|aswift|google_ads|rtb)(?:[\s_-]|$)/i.test(idName));
        if (isAdFrame) {
          collapse(frame);
        }
      }
    } catch {}
  }

  function cleanAntiAdblock() {
    if (!ENABLE_ANTI_DETECT) return;
    let removed = false;
    for (const el of document.querySelectorAll(ANTI_ADBLOCK_SELECTOR)) {
      if (collapse(el)) removed = true;
    }

    try {
      const candidates = document.querySelectorAll("div,section,aside,dialog");
      for (const el of candidates) {
        if (!el || el.dataset.__kleverCollapsed === "1") continue;
        const cs = getComputedStyle(el);
        if (cs.position !== "fixed" && cs.position !== "sticky") continue;
        const z = parseInt(cs.zIndex, 10);
        if (!Number.isFinite(z) || z < 100) continue;
        const text = (el.innerText || "").trim();
        if (!text || text.length > 1200) continue;
        if (WALL_TEXT_RE.test(text)) {
          if (collapse(el)) removed = true;
        }
      }
    } catch {}

    if (removed) restorePageLocks();
  }

  function cleanFeedAndHeuristicAds() {
    for (const el of document.querySelectorAll(FEED_AD_SELECTOR)) {
      collapse(el);
    }
    try {
      for (const el of document.querySelectorAll("[aria-label], [role='complementary']")) {
        const label = (el.getAttribute("aria-label") || "").trim();
        if (label && AD_LABEL_RE.test(label)) {
          collapse(el);
          continue;
        }
        if (el.getAttribute("role") === "complementary" && (el.querySelector("[data-ad],[data-ad-slot],ins.adsbygoogle") || /\bad-?(?:box|slot|unit|banner)\b/i.test(el.className || ""))) {
          collapse(el);
        }
      }
    } catch {}
  }

  function handleVideoAds() {
    if (!ENABLE_VIDEO_SKIP) return;
    for (const btn of document.querySelectorAll(SKIP_SELECTORS)) {
      try {
        if (btn && btn.offsetParent !== null) btn.click();
      } catch {}
    }

    const adContainer = document.querySelector(AD_PLAYER_SELECTOR);
    const videos = document.querySelectorAll("video");
    for (const v of videos) {
      const inAd = !!(adContainer && (adContainer.contains(v) || v.closest(AD_PLAYER_SELECTOR)));
      if (inAd) {
        if (!savedVideoState.has(v))
          savedVideoState.set(v, { muted: v.muted, rate: v.playbackRate });
        try {
          v.muted = true;
          if (Number.isFinite(v.duration) && v.duration > 0 && v.duration <= 180) {
            if (v.currentTime < v.duration - 0.3) v.currentTime = v.duration;
          }
        } catch {}
      } else if (savedVideoState.has(v)) {
        const prev = savedVideoState.get(v);
        savedVideoState.delete(v);
        try {
          v.muted = prev.muted;
          v.playbackRate = prev.rate;
        } catch {}
      }
    }
  }

  function tick() {
    try {
      collapseEmptySlots();
      cleanAntiAdblock();
      cleanFeedAndHeuristicAds();
      handleVideoAds();
    } catch {}
  }

  tick();
  let rafId = 0;
  let timer = 0;
  const schedule = () => {
    if (rafId || timer) return;
    timer = setTimeout(() => {
      timer = 0;
      if (typeof requestAnimationFrame === "function") {
        rafId = requestAnimationFrame(() => { rafId = 0; tick(); });
      } else {
        tick();
      }
    }, 180);
  };
  try {
    const obs = new MutationObserver(schedule);
    obs.observe(document.documentElement || document, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "data-ad-active", "style", "src", "data"] });
  } catch {}
  setInterval(tick, 1400);
})();
""";

    sealed record CompiledListMeta(int rules, int cosmeticSelectors, string updatedAt);

    CoreWebView2BrowserExtension? blocker;
    string shieldError = "";
    bool installing;
    bool updatingLists;
    readonly JsonElement listInfo = JsonSerializer.Deserialize<JsonElement>(Program.Read("summary.json"));

    string ShieldFolder => Path.Combine(profile, "Shield");
    string CompiledMetaFile => Path.Combine(ShieldFolder, "compiled-meta.json");

    CompiledListMeta ReadCompiledMeta()
    {
        try
        {
            if (File.Exists(CompiledMetaFile))
                return JsonSerializer.Deserialize<CompiledListMeta>(File.ReadAllText(CompiledMetaFile)) ?? new(0, 0, "");
        }
        catch { }
        return new(0, 0, "");
    }

    void ShieldState()
    {
        var meta = ReadCompiledMeta();
        Send(new
        {
            shield = new
            {
                enabled = prefs.blockAds,
                antiDetect = prefs.shieldAntiDetect,
                videoSkip = prefs.shieldVideoSkip,
                trackers = prefs.shieldTrackers,
                exceptions = prefs.allowedSites,
                error = shieldError,
                installing = installing || !startupFilter.Task.IsCompleted,
                updatingLists,
                compiledRules = meta.rules,
                compiledCosmetic = meta.cosmeticSelectors,
                compiledUpdated = meta.updatedAt,
                heuristicRules = HeuristicPatterns.Length,
                listInfo,
                extraRules = ExtraAdDomains.Length + ExtraUrlPatterns.Length + HeuristicPatterns.Length + (prefs.shieldTrackers ? TrackerDomains.Length : 0) + meta.rules
            }
        });
    }

    static string NormalizeSiteDomain(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "";
        string value = raw.Trim().ToLowerInvariant();
        if (value.StartsWith("www.", StringComparison.Ordinal)) value = value[4..];
        return value;
    }

    static string? CurrentNormalizedHost(string? url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.HostNameType != UriHostNameType.Dns)
            return null;
        return NormalizeSiteDomain(uri.IdnHost);
    }

    internal static object[] BuildExtraDnrRules()
    {
        var rules = new List<object>();
        int id = 90001;
        foreach (string domain in ExtraAdDomains)
        {
            rules.Add(new
            {
                id = id++,
                priority = 10,
                action = new { type = "block" },
                condition = new
                {
                    requestDomains = new[] { domain },
                    resourceTypes = new[] { "script", "image", "xmlhttprequest", "sub_frame", "media", "ping", "object", "other" }
                }
            });
        }
        foreach (string pattern in ExtraUrlPatterns)
        {
            rules.Add(new
            {
                id = id++,
                priority = 10,
                action = new { type = "block" },
                condition = new
                {
                    urlFilter = pattern,
                    resourceTypes = new[] { "script", "xmlhttprequest", "sub_frame", "media", "object", "other" }
                }
            });
        }
        return rules.ToArray();
    }

    internal static object[] BuildHeuristicDnrRules()
    {
        var rules = new List<object>(HeuristicPatterns.Length);
        int id = 91001;
        foreach (var (urlFilter, regexFilter, types, thirdPartyOnly) in HeuristicPatterns)
        {
            var cond = new Dictionary<string, object>
            {
                ["resourceTypes"] = types
            };
            if (urlFilter != null) cond["urlFilter"] = urlFilter;
            if (regexFilter != null) cond["regexFilter"] = regexFilter;
            if (thirdPartyOnly) cond["domainType"] = "thirdParty";

            rules.Add(new
            {
                id = id++,
                priority = 8,
                action = new { type = "block" },
                condition = cond
            });
        }
        return rules.ToArray();
    }

    internal static object[] BuildTrackerDnrRules()
    {
        var rules = new List<object>(TrackerDomains.Length);
        int id = 95001;
        foreach (string domain in TrackerDomains)
        {
            rules.Add(new
            {
                id = id++,
                priority = 9,
                action = new { type = "block" },
                condition = new
                {
                    requestDomains = new[] { domain },
                    resourceTypes = new[] { "script", "image", "xmlhttprequest", "sub_frame", "ping", "object", "other" }
                }
            });
        }
        return rules.ToArray();
    }

    static readonly Regex AbpDomainRx = new(@"^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)$", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    // Live Adblock Plus syntax parser & compiler -> MV3 DNR rules + cosmetic CSS
    static (List<object> rules, List<string> selectors) CompileAbpLists(IEnumerable<string> rawLists, int maxRules = 15000, int maxSelectors = 2500)
    {
        var seenDomains = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var seenAllow = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var seenSelectors = new HashSet<string>(StringComparer.Ordinal);
        var rules = new List<object>();
        var selectors = new List<string>();
        int nextId = 100001;

        foreach (string content in rawLists)
        {
            using var sr = new StringReader(content);
            string? line;
            while ((line = sr.ReadLine()) != null)
            {
                if (rules.Count >= maxRules && selectors.Count >= maxSelectors) break;
                string s = line.Trim();
                if (s.Length < 4 || s[0] == '!' || s[0] == '[') continue;

                // Global cosmetic rule: ##selector
                if (s.StartsWith("##", StringComparison.Ordinal))
                {
                    if (selectors.Count < maxSelectors)
                    {
                        string sel = s[2..].Trim();
                        if (sel.Length is > 1 and < 180 && !sel.Contains("has(") && !sel.Contains(":-abp-") && seenSelectors.Add(sel))
                            selectors.Add(sel);
                    }
                    continue;
                }

                // Skip element-hiding exceptions / scriptlets / domain-specific cosmetic lines
                if (s.Contains("#@#") || s.Contains("#?#") || s.Contains("#$#") || s.Contains("##")) continue;
                if (rules.Count >= maxRules) continue;

                bool isAllow = false;
                if (s.StartsWith("@@||", StringComparison.Ordinal))
                {
                    isAllow = true;
                    s = s[4..];
                }
                else if (s.StartsWith("||", StringComparison.Ordinal))
                {
                    s = s[2..];
                }
                else
                {
                    continue;
                }

                string optsRaw = "";
                int dollarIdx = s.IndexOf('$');
                if (dollarIdx >= 0)
                {
                    optsRaw = s[(dollarIdx + 1)..].ToLowerInvariant();
                    s = s[..dollarIdx];
                }

                int caretIdx = s.IndexOf('^');
                if (caretIdx >= 0) s = s[..caretIdx];
                if (s.Contains('/') || s.Contains('*') || s.Contains('?')) continue;
                if (!AbpDomainRx.IsMatch(s)) continue;

                string domain = s.ToLowerInvariant();
                if (isAllow)
                {
                    if (!seenAllow.Add(domain)) continue;
                }
                else
                {
                    if (!seenDomains.Add(domain)) continue;
                }

                var types = new List<string>();
                bool thirdPartyOnly = false;
                if (optsRaw.Length > 0)
                {
                    foreach (string rawOpt in optsRaw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                    {
                        switch (rawOpt)
                        {
                            case "third-party":
                            case "3p":
                                thirdPartyOnly = true;
                                break;
                            case "script":
                                types.Add("script");
                                break;
                            case "image":
                                types.Add("image");
                                break;
                            case "xmlhttprequest":
                            case "xhr":
                                types.Add("xmlhttprequest");
                                break;
                            case "subdocument":
                            case "sub_frame":
                                types.Add("sub_frame");
                                break;
                            case "object":
                                types.Add("object");
                                break;
                            case "media":
                                types.Add("media");
                                break;
                        }
                    }
                }
                if (types.Count == 0)
                    types.AddRange(["script", "image", "xmlhttprequest", "sub_frame", "ping", "object", "other"]);

                var cond = new Dictionary<string, object>
                {
                    ["requestDomains"] = new[] { domain },
                    ["resourceTypes"] = types.Distinct().ToArray()
                };
                if (thirdPartyOnly) cond["domainType"] = "thirdParty";

                rules.Add(new
                {
                    id = nextId++,
                    priority = isAllow ? 20 : 6,
                    action = new { type = isAllow ? "allow" : "block" },
                    condition = cond
                });
            }
        }
        return (rules, selectors);
    }

    async Task UpdateFilterListsAsync()
    {
        if (updatingLists || installing) return;
        updatingLists = true;
        ShieldState();
        try
        {
            Directory.CreateDirectory(ShieldFolder);
            var downloaded = new List<string>();
            int okSources = 0;
            foreach (var (_, url) in FilterListSources)
            {
                try
                {
                    string text = await FeatureHttp.GetStringAsync(url);
                    if (text.Length > 500)
                    {
                        downloaded.Add(text);
                        okSources++;
                    }
                }
                catch { }
            }

            if (downloaded.Count == 0)
            {
                Notify("Не удалось загрузить списки фильтров (проверьте интернет или VPN).");
                return;
            }

            var (rules, selectors) = await Task.Run(() => CompileAbpLists(downloaded));
            string compiledPath = Path.Combine(ShieldFolder, "compiled.json");
            string cssPath = Path.Combine(ShieldFolder, "custom-hide.css");
            await File.WriteAllTextAsync(compiledPath + ".tmp", JsonSerializer.Serialize(rules));
            File.Move(compiledPath + ".tmp", compiledPath, true);
            await File.WriteAllTextAsync(cssPath + ".tmp", selectors.Count > 0 ? string.Join(",\n", selectors) + " { display: none !important; }\n" : "");
            File.Move(cssPath + ".tmp", cssPath, true);

            var meta = new CompiledListMeta(rules.Count, selectors.Count, DateTime.Now.ToString("dd.MM HH:mm"));
            await File.WriteAllTextAsync(CompiledMetaFile + ".tmp", JsonSerializer.Serialize(meta));
            File.Move(CompiledMetaFile + ".tmp", CompiledMetaFile, true);

            prefs.shieldRevision = "";
            await ApplyShield();
            Notify($"Списки обновлены ({okSources}/{FilterListSources.Length}): +{rules.Count} правил, +{selectors.Count} косметических.");
        }
        catch (Exception ex)
        {
            Notify("Ошибка обновления фильтров: " + ex.Message);
        }
        finally
        {
            updatingLists = false;
            ShieldState();
        }
    }

    string WriteRules(string folder, string[] allowed, bool antiDetect, bool videoSkip, bool blockTrackers)
    {
        Directory.CreateDirectory(folder);
        var excluded = allowed
            .SelectMany(s => new[] { $"*://{s}/*", $"*://*.{s}/*" })
            .Append("https://ui.klever.invalid/*")
            .Distinct()
            .ToArray();

        string compiledPath = Path.Combine(folder, "compiled.json");
        string customCssPath = Path.Combine(folder, "custom-hide.css");
        bool hasCompiled = File.Exists(compiledPath);
        if (!hasCompiled) File.WriteAllText(compiledPath, "[]");
        var cssFiles = new List<string> { "hide.css" };
        if (File.Exists(customCssPath) && new FileInfo(customCssPath).Length > 0)
            cssFiles.Add("custom-hide.css");

        var scripts = new List<object>
        {
            new
            {
                matches = new[] { "http://*/*", "https://*/*" },
                exclude_matches = excluded,
                css = cssFiles.ToArray(),
                run_at = "document_start",
                all_frames = true
            }
        };

        if (antiDetect)
        {
            scripts.Add(new
            {
                matches = new[] { "http://*/*", "https://*/*" },
                exclude_matches = excluded,
                js = new[] { "anti-detect.js" },
                world = "MAIN",
                run_at = "document_start",
                all_frames = true
            });
        }

        if (videoSkip || antiDetect)
        {
            scripts.Add(new
            {
                matches = new[] { "http://*/*", "https://*/*" },
                exclude_matches = excluded,
                js = new[] { "video-guard.js" },
                run_at = "document_idle",
                all_frames = true
            });
        }

        var manifest = new
        {
            manifest_version = 3,
            name = ShieldName,
            version = "2.4.0",
            permissions = new[] { "declarativeNetRequest" },
            declarative_net_request = new
            {
                rule_resources = new[]
                {
                    new { id = "network", enabled = true, path = "network.json" },
                    new { id = "extra", enabled = true, path = "extra.json" },
                    new { id = "heuristics", enabled = true, path = "heuristics.json" },
                    new { id = "trackers", enabled = blockTrackers, path = "trackers.json" },
                    new { id = "compiled", enabled = hasCompiled, path = "compiled.json" },
                    new { id = "exceptions", enabled = true, path = "exceptions.json" }
                }
            },
            content_scripts = scripts
        };

        var exceptions = allowed.Append("ui.klever.invalid").ToArray();
        var allowRules = new[]
        {
            new
            {
                id = 1,
                priority = 100,
                action = new { type = "allowAllRequests" },
                condition = new { requestDomains = exceptions, resourceTypes = new[] { "main_frame" } }
            }
        };

        File.WriteAllText(Path.Combine(folder, "manifest.json"), JsonSerializer.Serialize(manifest));
        File.WriteAllText(Path.Combine(folder, "exceptions.json"), JsonSerializer.Serialize(allowRules));
        File.WriteAllText(Path.Combine(folder, "extra.json"), JsonSerializer.Serialize(BuildExtraDnrRules()));
        File.WriteAllText(Path.Combine(folder, "heuristics.json"), JsonSerializer.Serialize(BuildHeuristicDnrRules()));
        File.WriteAllText(Path.Combine(folder, "trackers.json"), JsonSerializer.Serialize(BuildTrackerDnrRules()));
        File.WriteAllText(Path.Combine(folder, "hide.css"), Program.Read("hide.css"));
        File.WriteAllText(Path.Combine(folder, "anti-detect.js"), AntiDetectScript);
        File.WriteAllText(
            Path.Combine(folder, "video-guard.js"),
            VideoGuardScript
                .Replace("__VIDEO_SKIP__", videoSkip ? "true" : "false")
                .Replace("__ANTI_DETECT__", antiDetect ? "true" : "false"));

        using var output = File.Create(Path.Combine(folder, "network.json"));
        using var reader = new GZipStream(Program.Resource("rules.gz"), CompressionMode.Decompress);
        reader.CopyTo(output);
        return folder;
    }

    async Task ApplyShield()
    {
        if (installing) return;
        installing = true;
        shieldError = "";
        ShieldState();
        try
        {
            var owner = shell.CoreWebView2.Profile;
            var folder = ShieldFolder;
            using var rules = Program.Resource("rules.gz");
            var meta = ReadCompiledMeta();
            string version = $"{ShieldEngineRev}|{Convert.ToHexString(SHA256.HashData(rules))}|{Program.Read("hide.css")}|{prefs.shieldAntiDetect}|{prefs.shieldVideoSkip}|{prefs.shieldTrackers}|{meta.updatedAt}|{meta.rules}|{string.Join("|", prefs.allowedSites)}";
            var signature = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(version)));
            blocker = (await owner.GetBrowserExtensionsAsync()).FirstOrDefault(e => e.Name == ShieldName);
            if (blocker != null && prefs.shieldRevision != signature)
            {
                StartupLog("updating filter");
                await blocker.RemoveAsync();
                blocker = null;
            }
            if (blocker == null && prefs.blockAds)
            {
                var sites = prefs.allowedSites.ToArray();
                bool antiDetect = prefs.shieldAntiDetect;
                bool videoSkip = prefs.shieldVideoSkip;
                bool blockTrackers = prefs.shieldTrackers;
                await Task.Run(() => WriteRules(folder, sites, antiDetect, videoSkip, blockTrackers));
                if (exiting) return;
                blocker = await owner.AddBrowserExtensionAsync(folder);
                prefs.shieldRevision = signature;
                if (!exiting && ready) Dirty();
            }
            if (blocker != null && blocker.IsEnabled != prefs.blockAds)
                await blocker.EnableAsync(prefs.blockAds);
        }
        catch (Exception ex)
        {
            shieldError = "Фильтр не запустился. " + ex.Message;
            if (test) File.WriteAllText("shield-error.log", ex.ToString());
        }
        finally
        {
            installing = false;
            ShieldState();
            StartupLog(shieldError.Length == 0 ? "filter ready" : "filter failed");
        }
    }

    async Task ConfigureShield(JsonElement arg)
    {
        if (installing) return;
        string cmd = "";
        string siteArg = "";
        if (arg.ValueKind == JsonValueKind.String)
            cmd = arg.GetString() ?? "";
        else if (arg.ValueKind == JsonValueKind.Object)
        {
            cmd = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
            siteArg = arg.TryGetProperty("site", out var s) ? s.GetString() ?? "" : "";
        }

        if (cmd == "updateLists")
        {
            await UpdateFilterListsAsync();
            return;
        }

        bool reloadActive = false;
        switch (cmd)
        {
            case "global":
                prefs.blockAds = !prefs.blockAds;
                reloadActive = true;
                break;
            case "antidetect":
                prefs.shieldAntiDetect = !prefs.shieldAntiDetect;
                reloadActive = true;
                break;
            case "videoskip":
                prefs.shieldVideoSkip = !prefs.shieldVideoSkip;
                reloadActive = true;
                break;
            case "trackers":
                prefs.shieldTrackers = !prefs.shieldTrackers;
                reloadActive = true;
                break;
            case "site":
                string? site = CurrentNormalizedHost(selected.Url);
                if (site == null) return;
                var match = prefs.allowedSites.Find(d => site == d || site.EndsWith("." + d, StringComparison.Ordinal));
                if (match != null) prefs.allowedSites.Remove(match);
                else prefs.allowedSites.Add(site);
                reloadActive = true;
                break;
            case "removeSite":
                string clean = NormalizeSiteDomain(siteArg);
                if (clean.Length == 0) return;
                prefs.allowedSites.RemoveAll(d => d.Equals(clean, StringComparison.OrdinalIgnoreCase));
                break;
            case "reset":
                prefs.allowedSites.Clear();
                break;
            case "retry":
                break;
            default:
                return;
        }

        await ApplyShield();
        if (exiting) return;
        Dirty();
        if (shieldError.Length == 0 && reloadActive && selected.View?.CoreWebView2 is { } page && Web(selected.Url))
            page.Reload();
        Notify(shieldError.Length == 0 ? "Настройки защиты применены." : shieldError);
    }
}
