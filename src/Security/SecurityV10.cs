using System.Collections.Concurrent;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text.Json;

namespace Klever;

sealed partial class Browser
{
    static readonly HttpClient SecHttp = new(new HttpClientHandler { AllowAutoRedirect = false })
    {
        Timeout = TimeSpan.FromSeconds(6)
    };

    static readonly HashSet<string> ShortenerHosts = new(StringComparer.OrdinalIgnoreCase)
    {
        "t.co", "bit.ly", "tinyurl.com", "clck.ru", "goo.gl", "ow.ly", "is.gd", "rb.gy", "vk.cc", "buff.ly", "shorturl.at", "cutt.ly"
    };

    static readonly string[] MinerSignatures =
    [
        "coinhive", "coin-hive", "cryptonight", "minero.cc", "webminepool", "jsecoin", "deepminer", "monerominer"
    ];

    readonly ConcurrentDictionary<string, (string target, DateTime expires)> shortUrlCache = new(StringComparer.OrdinalIgnoreCase);
    (string ip, string country, string org, DateTime expires) vpnExitCache;

    const string HttpPasswordWarnScript = """
(() => {
  if (location.protocol !== "http:") return;
  const warn = () => {
    if (document.getElementById("__kleverHttpPwWarn")) return;
    if (!document.querySelector("input[type='password']")) return;
    const host = document.createElement("div");
    host.id = "__kleverHttpPwWarn";
    host.style.cssText = "position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483647;font-family:system-ui,sans-serif";
    const sh = host.attachShadow({ mode: "closed" });
    const box = document.createElement("div");
    box.style.cssText = "background:#3b1d12;color:#ffe2c6;border:1px solid #f59e0b;border-radius:10px;padding:8px 14px;font-size:12.5px;box-shadow:0 8px 24px #0007;display:flex;gap:10px;align-items:center";
    box.textContent = "Незащищённое соединение (HTTP): на странице есть поле пароля. Не вводите важные данные.";
    const b = document.createElement("button");
    b.textContent = "×";
    b.style.cssText = "background:none;border:0;color:#ffd08a;font-size:16px;cursor:pointer";
    b.onclick = () => host.remove();
    box.append(b);
    sh.append(box);
    (document.body || document.documentElement).append(host);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", warn, { once: true });
  else warn();
  setTimeout(warn, 1200);
})();
""";

    const string ClickjackGuardScript = """
(() => {
  if (window.__kleverClickjack) return;
  window.__kleverClickjack = true;
  const check = () => {
    if (document.getElementById("__kleverCjWarn")) return;
    for (const f of document.querySelectorAll("iframe")) {
      try {
        const cs = getComputedStyle(f);
        const op = parseFloat(cs.opacity || "1");
        const r = f.getBoundingClientRect();
        if (op < 0.15 && r.width > 30 && r.height > 20 && (cs.position === "fixed" || cs.position === "absolute")) {
          const z = parseInt(cs.zIndex, 10);
          if (Number.isFinite(z) && z >= 10) {
            const host = document.createElement("div");
            host.id = "__kleverCjWarn";
            host.style.cssText = "position:fixed;bottom:14px;left:14px;z-index:2147483647;font-family:system-ui,sans-serif";
            const sh = host.attachShadow({ mode: "closed" });
            const box = document.createElement("div");
            box.style.cssText = "background:#2d1a14;color:#ffd9c8;border:1px solid #f97316;border-radius:10px;padding:7px 12px;font-size:12px;box-shadow:0 8px 24px #0007";
            box.textContent = "Клевер: обнаружен скрытый iframe поверх страницы (возможный clickjacking).";
            sh.append(box);
            (document.body || document.documentElement).append(host);
            setTimeout(() => { try { host.remove(); } catch {} }, 9000);
            break;
          }
        }
      } catch {}
    }
  };
  setTimeout(check, 1500);
})();
""";

    const string MinerGuardScript = """
(() => {
  if (window.__kleverMinerGuard) return;
  window.__kleverMinerGuard = true;
  const SIG = /(coinhive|coin-hive|cryptonight|minero\.cc|webminepool|jsecoin|deepminer|monerominer)/i;
  for (const s of document.querySelectorAll("script[src]")) {
    if (SIG.test(s.src || "")) {
      try { s.remove(); } catch {}
    }
  }
})();
""";

    internal static (bool suspicious, string host, string reason) CheckHomograph(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.HostNameType != UriHostNameType.Dns)
            return (false, "", "");
        string ascii = uri.Host;
        string unicode = uri.IdnHost;
        bool hasPunycode = ascii.Split('.').Any(label => label.StartsWith("xn--", StringComparison.OrdinalIgnoreCase));
        bool hasLatin = false, hasCyrillic = false, hasGreek = false;
        foreach (char ch in unicode)
        {
            if (ch is >= 'a' and <= 'z' or >= 'A' and <= 'Z') hasLatin = true;
            else if (ch is >= '\u0400' and <= '\u04FF') hasCyrillic = true;
            else if (ch is >= '\u0370' and <= '\u03FF') hasGreek = true;
        }
        int scripts = (hasLatin ? 1 : 0) + (hasCyrillic ? 1 : 0) + (hasGreek ? 1 : 0);
        if (scripts >= 2)
            return (true, unicode, "Смешаны алфавиты в адресе сайта (возможна подмена домена).");
        if (hasPunycode)
            return (true, $"{unicode} ({ascii})", "IDN/Punycode домен — проверьте написание адреса.");
        return (false, unicode, "");
    }

    internal static bool IsKnownMinerUrl(string url)
    {
        foreach (string sig in MinerSignatures)
            if (url.Contains(sig, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    internal static bool IsPrivateOrLoopbackIp(IPAddress ip)
    {
        if (IPAddress.IsLoopback(ip)) return true;
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (ip.AddressFamily == AddressFamily.InterNetwork)
        {
            var b = ip.GetAddressBytes();
            if (b[0] == 0 || b[0] == 10 || b[0] == 127) return true;
            if (b[0] == 169 && b[1] == 254) return true;
            if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) return true;
            if (b[0] == 192 && b[1] == 168) return true;
        }
        else if (ip.AddressFamily == AddressFamily.InterNetworkV6)
        {
            if (ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal) return true;
            var b = ip.GetAddressBytes();
            if ((b[0] & 0xFE) == 0xFC) return true; // fc00::/7 ULA
        }
        return false;
    }

    async Task<string> ExpandShortUrlAsync(string rawUrl)
    {
        if (!prefs.shortUrlExpand) return rawUrl;
        if (!Uri.TryCreate(rawUrl, UriKind.Absolute, out var uri) || (uri.Scheme is not ("http" or "https"))) return rawUrl;
        if (!ShortenerHosts.Contains(uri.Host)) return rawUrl;

        if (shortUrlCache.TryGetValue(rawUrl, out var cached) && cached.expires > DateTime.UtcNow)
            return cached.target;

        string current = rawUrl;
        try
        {
            for (int hop = 0; hop < 5; hop++)
            {
                if (!Uri.TryCreate(current, UriKind.Absolute, out var curUri) || (curUri.Scheme is not ("http" or "https"))) break;
                // Strict SSRF guard: resolve host and reject private/loopback targets
                var addrs = await Dns.GetHostAddressesAsync(curUri.Host);
                if (addrs.Length == 0 || addrs.Any(IsPrivateOrLoopbackIp)) break;

                using var req = new HttpRequestMessage(HttpMethod.Head, curUri);
                using var resp = await SecHttp.SendAsync(req, HttpCompletionOption.ResponseHeadersRead);
                if ((int)resp.StatusCode is >= 300 and < 400 && resp.Headers.Location != null)
                {
                    var nextUri = resp.Headers.Location.IsAbsoluteUri ? resp.Headers.Location : new Uri(curUri, resp.Headers.Location);
                    current = nextUri.AbsoluteUri;
                    continue;
                }
                break;
            }
        }
        catch { }

        shortUrlCache[rawUrl] = (current, DateTime.UtcNow.AddMinutes(30));
        return current;
    }

    async Task FetchVpnExitIpAsync(bool force = false)
    {
        if (!force && vpnExitCache.expires > DateTime.UtcNow && vpnExitCache.ip.Length > 0)
        {
            Send(new { vpnExit = new { vpnExitCache.ip, vpnExitCache.country, vpnExitCache.org } });
            return;
        }
        try
        {
            string json = await FeatureHttp.GetStringAsync("https://ipapi.co/json/");
            using var doc = JsonDocument.Parse(json);
            var r = doc.RootElement;
            string ip = r.TryGetProperty("ip", out var i) ? i.GetString() ?? "" : "";
            string country = r.TryGetProperty("country_name", out var c) ? c.GetString() ?? "" : "";
            string org = r.TryGetProperty("org", out var o) ? o.GetString() ?? "" : "";
            if (ip.Length > 0)
            {
                vpnExitCache = (ip, country, org, DateTime.UtcNow.AddMinutes(5));
                Send(new { vpnExit = new { ip, country, org } });
                return;
            }
        }
        catch { }
        try
        {
            string json = await FeatureHttp.GetStringAsync("https://ipinfo.io/json");
            using var doc = JsonDocument.Parse(json);
            var r = doc.RootElement;
            string ip = r.TryGetProperty("ip", out var i) ? i.GetString() ?? "" : "";
            string country = r.TryGetProperty("country", out var c) ? c.GetString() ?? "" : "";
            string org = r.TryGetProperty("org", out var o) ? o.GetString() ?? "" : "";
            vpnExitCache = (ip, country, org, DateTime.UtcNow.AddMinutes(5));
            Send(new { vpnExit = new { ip, country, org } });
        }
        catch
        {
            Send(new { vpnExit = new { ip = "", country = "", org = "Недоступно" } });
        }
    }
}
