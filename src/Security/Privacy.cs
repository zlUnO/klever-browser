using Microsoft.Web.WebView2.Core;
using System.Net;
using System.Text.Json;

namespace Klever;

sealed partial class Browser
{
    readonly HashSet<string> httpsFallbackHosts = new(StringComparer.OrdinalIgnoreCase);

    static readonly HashSet<string> TrackingParams = new(StringComparer.OrdinalIgnoreCase)
    {
        "yclid", "ysclid", "gclid", "gclsrc", "dclid", "fbclid", "msclkid", "twclid",
        "igshid", "mc_cid", "mc_eid", "_openstat", "ref_src", "ref_url", "spm",
        "etext", "ybaip", "from_search", "mkt_tok", "vero_id", "oly_anon_id", "oly_enc_id",
        "wickedid", "rb_clickid", "s_kwcid", "sc_cid"
    };

    static readonly Dictionary<string, string> UserAgentPresets = new(StringComparer.OrdinalIgnoreCase)
    {
        ["default"] = "",
        ["chrome-win"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        ["firefox-win"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
        ["safari-mac"] = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
        ["android"] = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
        ["iphone"] = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
    };

    string defaultUserAgent = "";

    const string ClipboardGuardScript = """
(() => {
  if (window.__kleverClipGuard) return;
  try { Object.defineProperty(window, "__kleverClipGuard", { value: true }); } catch {}
  const SUSPICIOUS = /(powershell|pwsh|cmd\s*\/c|curl\s|wget\s|invoke-expression|\biex\b|bash\s+-c|certutil|mshta|bitsadmin|chmod\s+\+x)/i;
  let lastSelected = "";
  let inCopy = false;

  const showWarn = (text) => {
    try {
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;bottom:18px;right:18px;z-index:2147483647;max-width:420px;font-family:system-ui,sans-serif";
      const shadow = host.attachShadow({ mode: "closed" });
      const box = document.createElement("div");
      box.style.cssText = "background:#2b151a;color:#ffd9de;border:1px solid #ff6b81;border-radius:12px;padding:10px 14px;box-shadow:0 10px 30px rgba(0,0,0,.45);font-size:12.5px;line-height:1.4";
      const title = document.createElement("div");
      title.style.cssText = "font-weight:700;color:#ff8fa0;margin-bottom:4px";
      title.textContent = "Клевер: сайт изменил буфер обмена при копировании";
      const pre = document.createElement("div");
      pre.style.cssText = "font-family:monospace;font-size:11.5px;background:#00000044;padding:6px 8px;border-radius:6px;max-height:90px;overflow:auto;word-break:break-all;margin-bottom:6px";
      pre.textContent = text.slice(0, 320);
      const btn = document.createElement("button");
      btn.textContent = "Понятно";
      btn.style.cssText = "background:#ff6b81;color:#1a0b0e;border:0;border-radius:7px;padding:4px 10px;font-weight:700;cursor:pointer;font-size:12px";
      btn.onclick = () => host.remove();
      box.append(title, pre, btn);
      shadow.append(box);
      (document.body || document.documentElement).append(host);
      setTimeout(() => { try { host.remove(); } catch {} }, 12000);
    } catch {}
  };

  document.addEventListener("copy", () => {
    try { lastSelected = (window.getSelection?.()?.toString() || "").trim(); } catch { lastSelected = ""; }
    inCopy = true;
    setTimeout(() => { inCopy = false; }, 120);
  }, true);

  try {
    const dtProto = window.DataTransfer && window.DataTransfer.prototype;
    if (dtProto && !dtProto.__kleverClipPatched) {
      const origSet = dtProto.setData;
      dtProto.setData = function (type, val) {
        if (inCopy && typeof val === "string" && /text\/plain/i.test(String(type))) {
          const clean = val.trim();
          const changed = lastSelected.length > 0 && clean !== lastSelected && !clean.includes(lastSelected.slice(0, 20));
          const evil = SUSPICIOUS.test(clean) && !SUSPICIOUS.test(lastSelected);
          if (evil || (changed && clean.includes("\n") && clean.length > lastSelected.length + 12)) {
            showWarn(clean);
          }
        }
        return origSet.apply(this, arguments);
      };
      dtProto.__kleverClipPatched = true;
    }
  } catch {}
})();
""";

    string BuildDohArgs()
    {
        string mode = prefs.dohMode ?? "system";
        string? tpl = mode switch
        {
            "cloudflare" => "https://cloudflare-dns.com/dns-query",
            "adguard" => "https://dns.adguard-dns.com/dns-query",
            "quad9" => "https://dns.quad9.net/dns-query",
            "custom" when Uri.TryCreate(prefs.dohCustom, UriKind.Absolute, out var u) && u.Scheme == "https" => u.AbsoluteUri,
            _ => null
        };
        if (string.IsNullOrEmpty(tpl)) return "";
        return $" --dns-over-https-mode=secure --dns-over-https-templates={tpl}";
    }

    static bool IsLocalOrLanHost(string host)
    {
        if (string.Equals(host, "localhost", StringComparison.OrdinalIgnoreCase)) return true;
        if (host.EndsWith(".local", StringComparison.OrdinalIgnoreCase)) return true;
        if (IPAddress.TryParse(host.Trim('[', ']'), out var ip))
        {
            if (IPAddress.IsLoopback(ip)) return true;
            if (ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)
            {
                var b = ip.GetAddressBytes();
                if (b[0] == 10) return true;
                if (b[0] == 192 && b[1] == 168) return true;
                if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) return true;
            }
        }
        return false;
    }

    internal static string StripTrackingParams(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme is not ("http" or "https"))) return url;
        if (string.IsNullOrEmpty(uri.Query) || uri.Query.Length <= 1) return url;
        string q = uri.Query[1..];
        var parts = q.Split('&', StringSplitOptions.RemoveEmptyEntries);
        var kept = new List<string>(parts.Length);
        bool changed = false;
        foreach (var part in parts)
        {
            int eq = part.IndexOf('=');
            string key = Uri.UnescapeDataString(eq >= 0 ? part[..eq] : part);
            if (key.StartsWith("utm_", StringComparison.OrdinalIgnoreCase) || TrackingParams.Contains(key))
            {
                changed = true;
                continue;
            }
            kept.Add(part);
        }
        if (!changed) return url;
        var builder = new UriBuilder(uri) { Query = string.Join("&", kept) };
        return builder.Uri.AbsoluteUri;
    }

    string TryUpgradeHttps(string url)
    {
        if (!prefs.httpsUpgrade) return url;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != "http") return url;
        if (IsLocalOrLanHost(uri.Host)) return url;
        if (httpsFallbackHosts.Contains(uri.Host)) return url;
        var builder = new UriBuilder(uri) { Scheme = "https", Port = uri.IsDefaultPort ? -1 : uri.Port };
        return builder.Uri.AbsoluteUri;
    }

    void ApplyUserAgent(Tab t, CoreWebView2 page, string url)
    {
        if (defaultUserAgent.Length == 0)
            defaultUserAgent = page.Settings.UserAgent;
        string? host = CurrentNormalizedHost(url);
        string preset = host != null && prefs.userAgents.TryGetValue(host, out var p) ? p : "default";
        string desired = UserAgentPresets.TryGetValue(preset, out var ua) && ua.Length > 0 ? ua : defaultUserAgent;
        if (page.Settings.UserAgent != desired)
            page.Settings.UserAgent = desired;
    }

    void ApplySiteZoom(Tab t, string url)
    {
        string? host = CurrentNormalizedHost(url);
        if (host != null && prefs.siteZoom.TryGetValue(host, out double z) && z is >= 0.25 and <= 4.0)
        {
            if (t.View != null && Math.Abs(t.View.ZoomFactor - z) > 0.005)
                t.View.ZoomFactor = z;
            t.Zoom = z;
        }
    }

    static string PermissionKey(CoreWebView2PermissionKind kind) => kind switch
    {
        CoreWebView2PermissionKind.Camera => "camera",
        CoreWebView2PermissionKind.Microphone => "microphone",
        CoreWebView2PermissionKind.Notifications => "notifications",
        CoreWebView2PermissionKind.Geolocation => "geolocation",
        CoreWebView2PermissionKind.ClipboardRead => "clipboard",
        _ => ""
    };

    static string PermissionLabel(string key) => key switch
    {
        "camera" => "Камера",
        "microphone" => "Микрофон",
        "notifications" => "Уведомления",
        "geolocation" => "Геолокация",
        "clipboard" => "Буфер обмена",
        _ => key
    };

    void HandlePermissionRequested(Tab t, CoreWebView2PermissionRequestedEventArgs e)
    {
        string key = PermissionKey(e.PermissionKind);
        string? host = CurrentNormalizedHost(e.Uri);
        if (key.Length == 0 || host == null) return;

        if (prefs.permissions.TryGetValue(host, out var map) && map.TryGetValue(key, out var rule))
        {
            if (rule == "allow") { e.State = CoreWebView2PermissionState.Allow; e.Handled = true; return; }
            if (rule == "block") { e.State = CoreWebView2PermissionState.Deny; e.Handled = true; return; }
        }

        if (incognitoMode)
        {
            e.State = CoreWebView2PermissionState.Deny;
            e.Handled = true;
            if (selected == t) Notify($"Инкогнито: запрещён доступ «{PermissionLabel(key)}» для {host}");
            return;
        }

        e.Handled = true;
        var res = MessageBox.Show(this,
            $"Сайт {host} запрашивает разрешение:\n\n«{PermissionLabel(key)}»\n\nРазрешить и запомнить для этого сайта?",
            "Клевер · Разрешения", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question);
        if (res == DialogResult.Yes)
        {
            e.State = CoreWebView2PermissionState.Allow;
            SetSitePermission(host, key, "allow");
        }
        else if (res == DialogResult.No)
        {
            e.State = CoreWebView2PermissionState.Deny;
            SetSitePermission(host, key, "block");
        }
        else
        {
            e.State = CoreWebView2PermissionState.Default;
        }
    }

    void SetSitePermission(string host, string key, string value)
    {
        host = NormalizeSiteDomain(host);
        if (host.Length == 0 || key.Length == 0) return;
        if (!prefs.permissions.TryGetValue(host, out var map))
        {
            map = new(StringComparer.OrdinalIgnoreCase);
            prefs.permissions[host] = map;
        }
        if (value == "ask") map.Remove(key);
        else map[key] = value;
        if (map.Count == 0) prefs.permissions.Remove(host);
        Dirty();
        PublishPrivacyState();
    }

    async Task ClearSiteData(string rawHost)
    {
        string host = NormalizeSiteDomain(rawHost);
        if (host.Length == 0) { Notify("Откройте сайт, чтобы очистить его данные."); return; }
        try
        {
            var cm = shell.CoreWebView2.CookieManager;
            var cookies = await cm.GetCookiesAsync($"https://{host}");
            int removed = 0;
            foreach (var c in cookies)
            {
                if (NormalizeSiteDomain(c.Domain.TrimStart('.')) == host || c.Domain.EndsWith("." + host, StringComparison.OrdinalIgnoreCase))
                {
                    cm.DeleteCookie(c);
                    removed++;
                }
            }
            var httpCookies = await cm.GetCookiesAsync($"http://{host}");
            foreach (var c in httpCookies)
            {
                cm.DeleteCookie(c);
                removed++;
            }
            if (selected?.View?.CoreWebView2 is { } page && CurrentNormalizedHost(selected.Url) == host)
            {
                await page.ExecuteScriptAsync("try{localStorage.clear();sessionStorage.clear();}catch{}");
                page.Reload();
            }
            prefs.permissions.Remove(host);
            Dirty();
            PublishPrivacyState();
            Notify($"Данные {host} очищены (удалено cookies: {removed}).");
        }
        catch (Exception ex) { Notify("Ошибка очистки: " + ex.Message); }
    }

    void PublishPrivacyState()
    {
        string host = CurrentNormalizedHost(selected?.Url) ?? "";
        var sitePerms = host.Length > 0 && prefs.permissions.TryGetValue(host, out var m) ? m : new Dictionary<string, string>();
        string ua = host.Length > 0 && prefs.userAgents.TryGetValue(host, out var u) ? u : "default";
        double zoom = host.Length > 0 && prefs.siteZoom.TryGetValue(host, out double z) ? z : (selected?.Zoom ?? 1.0);
        string note = host.Length > 0 && prefs.siteNotes.TryGetValue(host, out var n) ? n : "";
        bool darkExcl = host.Length > 0 && prefs.darkExcluded.Contains(host, StringComparer.OrdinalIgnoreCase);

        Send(new
        {
            privacy = new
            {
                host,
                stripTracking = prefs.stripTracking,
                httpsUpgrade = prefs.httpsUpgrade,
                antiClipboardHijack = prefs.antiClipboardHijack,
                autoGameMode = prefs.autoGameMode,
                darkSites = prefs.darkSites,
                smartDownloads = prefs.smartDownloads,
                linkPreview = prefs.linkPreview,
                spellcheckLang = prefs.spellcheckLang,
                dohMode = prefs.dohMode,
                dohCustom = prefs.dohCustom,
                translateLang = prefs.translateLang,
                incognito = incognitoMode,
                permissions = sitePerms,
                allPermissions = prefs.permissions,
                userAgent = ua,
                siteZoom = zoom,
                note,
                darkExcluded = darkExcl,
                hasLiveWallpaper = prefs.liveWallpaperPath.Length > 0 && File.Exists(prefs.liveWallpaperPath)
            }
        });
    }

    void HandlePrivacy(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        string host = arg.TryGetProperty("host", out var h) ? NormalizeSiteDomain(h.GetString()) : (CurrentNormalizedHost(selected?.Url) ?? "");
        switch (action)
        {
            case "get":
                PublishPrivacyState();
                break;
            case "toggle":
                string key = arg.TryGetProperty("key", out var k) ? k.GetString() ?? "" : "";
                bool val = arg.TryGetProperty("value", out var v) && v.ValueKind == JsonValueKind.True;
                switch (key)
                {
                    case "stripTracking": prefs.stripTracking = val; break;
                    case "httpsUpgrade": prefs.httpsUpgrade = val; break;
                    case "antiClipboardHijack": prefs.antiClipboardHijack = val; break;
                    case "autoGameMode": prefs.autoGameMode = val; UpdateAutoGameTimer(); break;
                    case "darkSites": prefs.darkSites = val; ApplyDarkModeToActiveTab(); break;
                    case "smartDownloads": prefs.smartDownloads = val; break;
                    case "linkPreview": prefs.linkPreview = val; break;
                }
                Dirty(); PublishPrivacyState();
                break;
            case "permission":
                string perm = arg.TryGetProperty("perm", out var pr) ? pr.GetString() ?? "" : "";
                string state = arg.TryGetProperty("state", out var st) ? st.GetString() ?? "ask" : "ask";
                SetSitePermission(host, perm, state);
                break;
            case "clearSite":
                _ = ClearSiteData(host);
                break;
            case "userAgent":
                string ua = arg.TryGetProperty("value", out var uav) ? uav.GetString() ?? "default" : "default";
                if (host.Length > 0)
                {
                    if (ua == "default") prefs.userAgents.Remove(host);
                    else prefs.userAgents[host] = ua;
                    Dirty();
                    if (selected?.View?.CoreWebView2 is { } page && Web(selected.Url))
                    {
                        ApplyUserAgent(selected, page, selected.Url);
                        page.Reload();
                    }
                    PublishPrivacyState();
                }
                break;
            case "doh":
                prefs.dohMode = arg.TryGetProperty("mode", out var dm) ? dm.GetString() ?? "system" : "system";
                prefs.dohCustom = arg.TryGetProperty("custom", out var dc) ? dc.GetString() ?? "" : "";
                Dirty(); PublishPrivacyState();
                Notify("DNS поверх HTTPS сохранён. Применится после перезапуска браузера.");
                break;
            case "spellcheck":
                prefs.spellcheckLang = arg.TryGetProperty("lang", out var sl) ? sl.GetString() ?? "ru-RU" : "ru-RU";
                Dirty(); PublishPrivacyState();
                Notify("Язык орфографии сохранён (" + prefs.spellcheckLang + ").");
                break;
            case "translateLang":
                prefs.translateLang = arg.TryGetProperty("lang", out var tl) ? tl.GetString() ?? "ru" : "ru";
                Dirty(); PublishPrivacyState();
                break;
            case "darkExclude":
                if (host.Length > 0)
                {
                    if (prefs.darkExcluded.Contains(host, StringComparer.OrdinalIgnoreCase))
                        prefs.darkExcluded.RemoveAll(d => d.Equals(host, StringComparison.OrdinalIgnoreCase));
                    else
                        prefs.darkExcluded.Add(host);
                    Dirty(); ApplyDarkModeToActiveTab(); PublishPrivacyState();
                }
                break;
            case "note":
                if (host.Length > 0)
                {
                    string txt = arg.TryGetProperty("text", out var tx) ? tx.GetString() ?? "" : "";
                    if (string.IsNullOrWhiteSpace(txt)) prefs.siteNotes.Remove(host);
                    else prefs.siteNotes[host] = txt.Length > 4000 ? txt[..4000] : txt;
                    Dirty(); PublishPrivacyState();
                    Notify("Заметка сохранена.");
                }
                break;
            case "cleanUrl":
                string raw = arg.TryGetProperty("url", out var u) ? u.GetString() ?? "" : (selected?.Url ?? "");
                string clean = StripTrackingParams(raw);
                if (clean.Length > 0)
                {
                    try { Clipboard.SetText(clean); Notify("Чистая ссылка скопирована."); }
                    catch (Exception ex) { Notify("Буфер обмена недоступен: " + ex.Message); }
                }
                break;
        }
    }
}
