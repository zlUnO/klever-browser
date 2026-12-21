using Microsoft.Web.WebView2.Core;
using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;

namespace Klever;

sealed partial class Browser
{
    readonly ConcurrentDictionary<string, (string temp, string desc, int code, DateTime expires)> weatherCache = new(StringComparer.OrdinalIgnoreCase);

    bool TryHandleKleverProtocol(string rawUrl)
    {
        if (IsVpnDeepLinkScheme(rawUrl))
        {
            Ui("vpn");
            _ = RefreshOrAddSubscription(rawUrl, null);
            return true;
        }
        if (!rawUrl.StartsWith("klever://", StringComparison.OrdinalIgnoreCase)) return false;
        string target = rawUrl[9..].Split('?', 2)[0].TrimEnd('/').ToLowerInvariant();
        string? panelName = target switch
        {
            "" => "kleverLinks",
            "settings" => "settings",
            "vpn" => "vpn",
            "shield" => "shield",
            "extensions" => "extensions",
            "history" => "history",
            "bookmarks" => "bookmarks",
            "downloads" => "downloads",
            "privacy" or "tools" => "tools",
            "tasks" => "tasks",
            "notes" or "siteperms" => "sitePerms",
            "snippets" => "snippets",
            "source" => "sourceView",
            "info" => "siteInfo",
            "default" => "settings",
            "widgets" or "sounds" or "audit" => "settings",
            _ => null
        };
        if (panelName == null)
        {
            Notify($"Неизвестный адрес klever://{target}");
            return true;
        }
        if (panelName == "sourceView") _ = FetchPageSourceAsync();
        else Ui(panelName);
        return true;
    }

    void SaveUrlShortcut(string url, string title)
    {
        if (!Web(url)) { Notify("Откройте сайт, чтобы сохранить ярлык .url."); return; }
        string safe = string.Concat((title.Length > 0 ? title : "site").Take(48).Select(ch => Path.GetInvalidFileNameChars().Contains(ch) ? '_' : ch)).Trim();
        using var dialog = new SaveFileDialog
        {
            Title = "Сохранить ярлык сайта (.url)",
            Filter = "Ярлык интернета|*.url",
            FileName = (safe.Length > 0 ? safe : "site") + ".url"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            File.WriteAllText(dialog.FileName, $"[InternetShortcut]\r\nURL={url}\r\n", Encoding.UTF8);
            Notify("Ярлык сохранён: " + Path.GetFileName(dialog.FileName));
        }
        catch (Exception ex) { Notify("Ошибка сохранения ярлыка: " + ex.Message); }
    }

    async Task FetchPageSourceAsync()
    {
        if (selected.View?.CoreWebView2 is not { } page || !Web(selected.Url))
        {
            Notify("Откройте сайт, чтобы посмотреть исходный код.");
            return;
        }
        try
        {
            string raw = await page.ExecuteScriptAsync("document.documentElement.outerHTML");
            string html = JsonSerializer.Deserialize<string>(raw) ?? "";
            if (html.Length > 400_000) html = html[..400_000] + "\n/* ...обрезано до 400 КБ... */";
            Send(new { sourceData = new { url = selected.Url, title = selected.Title, code = html } });
            Ui("sourceView");
        }
        catch (Exception ex) { Notify("Не удалось получить исходный код: " + ex.Message); }
    }

    async Task FetchWeatherAsync(string city)
    {
        city = (city ?? "").Trim();
        if (city.Length == 0) { Send(new { weather = new { ok = false, city = "", error = "Укажите город" } }); return; }
        if (weatherCache.TryGetValue(city, out var cached) && cached.expires > DateTime.UtcNow)
        {
            Send(new { weather = new { ok = true, city, cached.temp, cached.desc, cached.code } });
            return;
        }
        try
        {
            string geoJson = await FeatureHttp.GetStringAsync($"https://geocoding-api.open-meteo.com/v1/search?name={Uri.EscapeDataString(city)}&count=1&language=ru&format=json");
            using var geoDoc = JsonDocument.Parse(geoJson);
            if (!geoDoc.RootElement.TryGetProperty("results", out var results) || results.GetArrayLength() == 0)
            {
                Send(new { weather = new { ok = false, city, error = "Город не найден" } });
                return;
            }
            var loc = results[0];
            double lat = loc.GetProperty("latitude").GetDouble();
            double lon = loc.GetProperty("longitude").GetDouble();
            string resolved = loc.TryGetProperty("name", out var nm) ? nm.GetString() ?? city : city;
            string wJson = await FeatureHttp.GetStringAsync($"https://api.open-meteo.com/v1/forecast?latitude={lat.ToString(System.Globalization.CultureInfo.InvariantCulture)}&longitude={lon.ToString(System.Globalization.CultureInfo.InvariantCulture)}&current=temperature_2m,weather_code");
            using var wDoc = JsonDocument.Parse(wJson);
            var cur = wDoc.RootElement.GetProperty("current");
            double tVal = cur.GetProperty("temperature_2m").GetDouble();
            int code = cur.GetProperty("weather_code").GetInt32();
            string temp = $"{Math.Round(tVal):+0;-0;0}°C";
            string desc = WeatherCodeRu(code);
            weatherCache[city] = (temp, desc, code, DateTime.UtcNow.AddMinutes(30));
            Send(new { weather = new { ok = true, city = resolved, temp, desc, code } });
        }
        catch (Exception ex)
        {
            Send(new { weather = new { ok = false, city, error = ex.Message } });
        }
    }

    static string WeatherCodeRu(int code) => code switch
    {
        0 => "Ясно",
        1 or 2 => "Малооблачно",
        3 => "Пасмурно",
        45 or 48 => "Туман",
        51 or 53 or 55 => "Морось",
        61 or 63 or 65 => "Дождь",
        71 or 73 or 75 => "Снег",
        80 or 81 or 82 => "Ливень",
        95 or 96 or 99 => "Гроза",
        _ => "Переменно"
    };

    async Task PickColorAsync()
    {
        if (selected.View?.CoreWebView2 is not { } page || !Web(selected.Url))
        {
            Notify("Откройте сайт, чтобы взять цвет пипеткой.");
            return;
        }
        try
        {
            string js = """
(() => {
  if (typeof EyeDropper === "function") {
    return new EyeDropper().open().then(r => r.sRGBHex).catch(() => "");
  }
  return "";
})();
""";
            string raw = await page.ExecuteScriptAsync(js);
            string hex = JsonSerializer.Deserialize<string>(raw) ?? "";
            if (hex.StartsWith('#') && hex.Length == 7)
            {
                int r = Convert.ToInt32(hex.Substring(1, 2), 16);
                int g = Convert.ToInt32(hex.Substring(3, 2), 16);
                int b = Convert.ToInt32(hex.Substring(5, 2), 16);
                Clipboard.SetText(hex);
                Send(new { pickedColor = new { hex, rgb = $"rgb({r}, {g}, {b})" } });
                Notify($"Цвет скопирован: {hex}");
            }
            else
            {
                Notify("Выбор цвета отменён.");
            }
        }
        catch (Exception ex) { Notify("Пипетка недоступна: " + ex.Message); }
    }

    void HandleV10(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "getState":
                PublishV10State();
                break;
            case "toggle":
                string key = arg.TryGetProperty("key", out var k) ? k.GetString() ?? "" : "";
                bool val = arg.TryGetProperty("value", out var v) && v.ValueKind == JsonValueKind.True;
                switch (key)
                {
                    case "minerGuard": prefs.minerGuard = val; break;
                    case "clickjackGuard": prefs.clickjackGuard = val; break;
                    case "httpPasswordWarn": prefs.httpPasswordWarn = val; break;
                    case "shortUrlExpand": prefs.shortUrlExpand = val; break;
                    case "autoMaxQuality": prefs.autoMaxQuality = val; break;
                    case "themeTransition": prefs.themeTransition = val; break;
                }
                Dirty(); PublishV10State();
                break;
            case "tabIndicator":
                prefs.tabIndicator = arg.TryGetProperty("value", out var ti) ? ti.GetString() ?? "line" : "line";
                Dirty(); PublishV10State();
                break;
            case "saveUrl":
                SaveUrlShortcut(selected.Url, selected.Title);
                break;
            case "source":
                _ = FetchPageSourceAsync();
                break;
            case "expandUrl":
                if (arg.TryGetProperty("url", out var eu))
                    _ = ExpandAndSendAsync(eu.GetString() ?? "");
                break;
            case "vpnExit":
                _ = FetchVpnExitIpAsync(force: true);
                break;
            case "weather":
                string city = arg.TryGetProperty("city", out var wc) ? wc.GetString() ?? prefs.weatherCity : prefs.weatherCity;
                prefs.weatherCity = city.Trim();
                Dirty();
                _ = FetchWeatherAsync(prefs.weatherCity);
                break;
            case "pickColor":
                _ = PickColorAsync();
                break;
            case "templateSave":
                string trig = arg.TryGetProperty("trigger", out var tr) ? (tr.GetString() ?? "").Trim() : "";
                string tval = arg.TryGetProperty("value", out var tv) ? tv.GetString() ?? "" : "";
                if (trig.Length > 0 && tval.Length > 0)
                {
                    var ex = prefs.textTemplates.Find(x => x.trigger.Equals(trig, StringComparison.OrdinalIgnoreCase));
                    if (ex != null) ex.value = tval;
                    else if (prefs.textTemplates.Count < 100) prefs.textTemplates.Add(new TextTemplate { trigger = trig, value = tval });
                    Dirty(); PublishV10State();
                }
                break;
            case "templateDelete":
                if (arg.TryGetProperty("id", out var tid))
                    prefs.textTemplates.RemoveAll(x => x.id == tid.GetString());
                Dirty(); PublishV10State();
                break;
            case "agentToggle":
                bool en = arg.TryGetProperty("enabled", out var ae) && ae.ValueKind == JsonValueKind.True;
                int port = arg.TryGetProperty("port", out var ap) && ap.TryGetInt32(out int apv) ? Math.Clamp(apv, 1024, 65535) : 9229;
                if (en)
                {
                    prefs.agentPort = port;
                    if (prefs.agentToken.Length < 16)
                        prefs.agentToken = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
                    StartAgentServer(prefs.agentPort, prefs.agentToken);
                }
                else
                {
                    prefs.agentPort = 0;
                    StopAgentServer();
                }
                Dirty(); PublishV10State();
                break;
            case "stackTab":
                if (arg.TryGetProperty("id", out var sid) && Find(sid) is Tab st)
                {
                    st.StackId = arg.TryGetProperty("stack", out var sk) ? sk.GetString() ?? "" : "";
                    Sync();
                }
                break;
            case "siteInfo":
                Send(new
                {
                    siteInfoData = new
                    {
                        url = selected.Url,
                        host = CurrentNormalizedHost(selected.Url) ?? "",
                        ua = selected.View?.CoreWebView2?.Settings.UserAgent ?? defaultUserAgent,
                        runtime = engine?.BrowserVersionString ?? "",
                        vpnEnabled = vpn.enabled,
                        vpnIp = vpnExitCache.ip,
                        vpnCountry = vpnExitCache.country,
                        incognito = incognitoMode,
                        homograph = selected.HomographWarn,
                        homographReason = selected.HomographReason
                    }
                });
                break;
        }
    }

    async Task ExpandAndSendAsync(string url)
    {
        string expanded = await ExpandShortUrlAsync(url);
        Send(new { expandedUrl = new { original = url, expanded } });
    }

    void PublishV10State() => Send(new
    {
        v10 = new
        {
            minerGuard = prefs.minerGuard,
            clickjackGuard = prefs.clickjackGuard,
            httpPasswordWarn = prefs.httpPasswordWarn,
            shortUrlExpand = prefs.shortUrlExpand,
            autoMaxQuality = prefs.autoMaxQuality,
            themeTransition = prefs.themeTransition,
            tabIndicator = prefs.tabIndicator,
            weatherCity = prefs.weatherCity,
            textTemplates = prefs.textTemplates,
            agentRunning = agentListener != null,
            agentPort = activeAgentPort > 0 ? activeAgentPort : prefs.agentPort,
            agentToken = prefs.agentToken
        }
    });
}
