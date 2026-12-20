using System.Diagnostics;
using System.Globalization;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Klever;

sealed class V230State
{
    public bool ghostMode { get; set; }
    public bool alwaysOnTop { get; set; }
    public double windowOpacity { get; set; } = 1.0;
    public bool presentationMode { get; set; }
    public bool streamerMode { get; set; }
    public bool gameMode { get; set; }
    public bool ambientMuted { get; set; } = true;
    public string ambientKind { get; set; } = "none"; // none | rain | lofi | fire
    public string weatherCity { get; set; } = "Moscow";
    public string weatherSummary { get; set; } = "";
    public string weatherKind { get; set; } = "snow"; // snow | rain | sleet | clear
    public string activeThemeV230 { get; set; } = "winter";
    public string typingPreset { get; set; } = "ice"; // ice | leaves | neon | boom | smoke
    public string tabClosePreset { get; set; } = "shards"; // shards | pixels | snow
    public bool spotlightBorder { get; set; } = true;
    public bool cursorTrail { get; set; }
    public bool kineticTransitions { get; set; } = true;
    public bool springScroll { get; set; } = true;
    public bool crtWarp { get; set; }
    public bool audioDucking { get; set; } = true;
    public bool cinemaMode { get; set; }
    public bool xray3d { get; set; }
    public string aiProvider { get; set; } = "ollama"; // ollama | gemini | openai
    public string aiEndpoint { get; set; } = "http://127.0.0.1:11434/api/generate";
    public string aiModel { get; set; } = "llama3.2";
    public Dictionary<string, string> keybinds { get; set; } = new()
    {
        ["ghost"] = "Ctrl+Alt+G",
        ["whiteboard"] = "Ctrl+Alt+W",
        ["xray"] = "Ctrl+Alt+X",
        ["streamer"] = "Ctrl+Alt+S",
        ["voice"] = "Ctrl+Alt+V",
        ["ocr"] = "Ctrl+Alt+O",
        ["mindmap"] = "Ctrl+Alt+M",
        ["zap"] = "Ctrl+Alt+Z",
        ["cinema"] = "Ctrl+Alt+C",
        ["gamemode"] = "Ctrl+Alt+P"
    };
}

sealed record V230AutomationRule(string id, string trigger, string condition, string action, bool enabled);
sealed record V230ProxyRule(string domain, string proxyUrl, bool enabled);

sealed partial class Browser
{
    V230State v230 = new();
    bool v230Loaded;
    static readonly HttpClient v230Http = new() { Timeout = TimeSpan.FromSeconds(10) };

    const int GWL_EXSTYLE = -20;
    const int WS_EX_LAYERED = 0x80000;
    const int WS_EX_TRANSPARENT = 0x20;

    [DllImport("user32.dll", SetLastError = true)]
    static extern int GetWindowLong(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", SetLastError = true)]
    static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

    static readonly Dictionary<string, (string label, string bg, string accent, string surface)> V230Themes = new(StringComparer.OrdinalIgnoreCase)
    {
        ["winter"] = ("Зимняя сказка", "#0c1524", "#7ce2ff", "#152338"),
        ["sakura"] = ("Сакура", "#1d1320", "#ff9ec4", "#2b1c2f"),
        ["rain"] = ("Дождь за окном", "#111820", "#64b5f6", "#1a2530"),
        ["autumn"] = ("Осень", "#1e1612", "#f5a65b", "#2d2019"),
        ["nordic"] = ("Nordic", "#191f28", "#88c0d0", "#232b38"),
        ["tokyo-night"] = ("Tokyo Night", "#141624", "#7aa2f7", "#1e2236"),
        ["midnight-glass"] = ("Midnight Glass", "#0e1017", "#a78bfa", "#171a26"),
        ["slate-minimal"] = ("Slate Minimal", "#181c22", "#94a3b8", "#232830"),
        ["desert-dusk"] = ("Desert Dusk", "#211715", "#e8a87c", "#30211e"),
        ["deep-forest"] = ("Deep Forest", "#0f1c17", "#52b788", "#172b23"),
        ["monolith"] = ("Monolith", "#111113", "#e4e4e7", "#1c1c20"),
        ["ocean-depth"] = ("Ocean Depth", "#091821", "#2ec4b6", "#112733"),
        ["amber-lounge"] = ("Amber Lounge", "#1a150f", "#f4b942", "#272017"),
        ["aurora-dark"] = ("Aurora Dark", "#0d161d", "#48e5c2", "#14242f")
    };

    static readonly Dictionary<char, char> RuToEnLayout = new()
    {
        ['й'] = 'q', ['ц'] = 'w', ['у'] = 'e', ['к'] = 'r', ['е'] = 't', ['н'] = 'y', ['г'] = 'u', ['ш'] = 'i', ['щ'] = 'o', ['з'] = 'p',
        ['х'] = '[', ['ъ'] = ']', ['ф'] = 'a', ['ы'] = 's', ['в'] = 'd', ['а'] = 'f', ['п'] = 'g', ['р'] = 'h', ['о'] = 'j', ['л'] = 'k',
        ['д'] = 'l', ['ж'] = ';', ['э'] = '\'', ['я'] = 'z', ['ч'] = 'x', ['с'] = 'c', ['м'] = 'v', ['и'] = 'b', ['т'] = 'n', ['ь'] = 'm',
        ['б'] = ',', ['ю'] = '.', ['ё'] = '`'
    };

    static readonly string[] PassphraseWords =
    {
        "amber", "aurora", "birch", "breeze", "cedar", "clover", "comet", "crystal",
        "dawn", "drift", "ember", "fjord", "frost", "glacier", "harbor", "horizon",
        "indigo", "lantern", "larch", "linen", "meadow", "mist", "nebula", "nord",
        "ocean", "onyx", "orchid", "pine", "quartz", "river", "sage", "shadow",
        "silver", "slate", "snow", "spark", "spruce", "stone", "storm", "timber",
        "topaz", "tundra", "velvet", "willow", "winter", "zephyr"
    };

    string V230File => Path.Combine(profile, "v230.json");
    string AutomationsFile => Path.Combine(profile, "automations.json");
    string ProxyRulesFile => Path.Combine(profile, "proxy_rules.json");
    string TimeGraphFile => Path.Combine(profile, "time_graph.json");

    void EnsureV230Loaded()
    {
        if (v230Loaded) return;
        v230Loaded = true;
        try
        {
            if (File.Exists(V230File))
                v230 = JsonSerializer.Deserialize<V230State>(File.ReadAllText(V230File)) ?? new V230State();
        }
        catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException)
        {
            v230 = new V230State();
        }
    }

    void SaveV230()
    {
        try
        {
            Directory.CreateDirectory(profile);
            File.WriteAllText(V230File, JsonSerializer.Serialize(v230, new JsonSerializerOptions { WriteIndented = true }));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }

    void ApplyWindowModesV230()
    {
        if (IsDisposed || !IsHandleCreated) return;
        try
        {
            TopMost = v230.alwaysOnTop;
            Opacity = Math.Clamp(v230.windowOpacity, 0.25, 1.0);
            int exStyle = GetWindowLong(Handle, GWL_EXSTYLE);
            if (v230.ghostMode)
                SetWindowLong(Handle, GWL_EXSTYLE, exStyle | WS_EX_LAYERED | WS_EX_TRANSPARENT);
            else
                SetWindowLong(Handle, GWL_EXSTYLE, exStyle & ~WS_EX_TRANSPARENT);
        }
        catch { }
    }

    void PublishV230State()
    {
        EnsureV230Loaded();
        Send(new
        {
            v230State = v230,
            v230Themes = V230Themes.Select(kv => new { id = kv.Key, label = kv.Value.label, bg = kv.Value.bg, accent = kv.Value.accent, surface = kv.Value.surface }).ToArray(),
            ytDlpAvailable = IsToolInPath("yt-dlp")
        });
    }

    static bool IsToolInPath(string tool)
    {
        string? pathEnv = Environment.GetEnvironmentVariable("PATH");
        if (string.IsNullOrEmpty(pathEnv)) return false;
        string[] exts = OperatingSystem.IsWindows() ? new[] { ".exe", ".cmd", ".bat" } : new[] { "" };
        foreach (string dir in pathEnv.Split(Path.PathSeparator))
        {
            if (string.IsNullOrWhiteSpace(dir)) continue;
            foreach (string ext in exts)
            {
                try
                {
                    if (File.Exists(Path.Combine(dir.Trim(), tool + ext))) return true;
                }
                catch { }
            }
        }
        return false;
    }

    internal static string ConvertRuLayoutToEn(string input)
    {
        if (string.IsNullOrEmpty(input)) return input;
        var sb = new StringBuilder(input.Length);
        foreach (char c in input)
        {
            char low = char.ToLowerInvariant(c);
            if (RuToEnLayout.TryGetValue(low, out char mapped))
                sb.Append(char.IsUpper(c) ? char.ToUpperInvariant(mapped) : mapped);
            else
                sb.Append(c);
        }
        return sb.ToString();
    }

    internal static object AnalyzeUrlPhishing(string url)
    {
        var warnings = new List<string>();
        try
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
                return new { safe = true, score = 0, warnings };

            string host = uri.Host.ToLowerInvariant();
            if (host.Contains("xn--")) warnings.Add("Punycode/IDN домен (возможна подмена символов).");
            bool hasCyr = host.Any(c => c is >= '\u0400' and <= '\u04FF');
            bool hasLat = host.Any(c => c is >= 'a' and <= 'z');
            if (hasCyr && hasLat) warnings.Add("Смешение кириллицы и латиницы в домене (homoglyph).");

            string[] lookalikes = { "paypa1", "g00gle", "goog1e", "micr0soft", "app1e", "amaz0n", "faceb00k", "telegrarn", "sberb4nk" };
            foreach (string brand in lookalikes)
                if (host.Contains(brand)) warnings.Add($"Похожий на бренд двойник: {brand}");

            if (uri.Scheme == "http" && host != "localhost" && host != "127.0.0.1")
                warnings.Add("Незашифрованное соединение HTTP.");
        }
        catch { }
        return new { safe = warnings.Count == 0, score = Math.Min(100, warnings.Count * 35), warnings };
    }

    internal static string GeneratePasswordV230(int len = 20)
    {
        const string chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*-_+=";
        len = Math.Clamp(len, 10, 64);
        var buf = new char[len];
        for (int i = 0; i < len; i++)
            buf[i] = chars[RandomNumberGenerator.GetInt32(chars.Length)];
        return new string(buf);
    }

    internal static string GeneratePassphraseV230(int words = 4)
    {
        words = Math.Clamp(words, 3, 8);
        var list = new string[words];
        for (int i = 0; i < words; i++)
            list[i] = PassphraseWords[RandomNumberGenerator.GetInt32(PassphraseWords.Length)];
        return string.Join("-", list) + "-" + RandomNumberGenerator.GetInt32(10, 99);
    }

    internal static string ComputeTotpV230(string base32Secret)
    {
        string clean = base32Secret.Replace(" ", "").Replace("-", "").Trim().ToUpperInvariant();
        if (clean.Length == 0) return "000000";
        const string alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        var bytes = new List<byte>();
        int bits = 0, val = 0;
        foreach (char c in clean)
        {
            int idx = alpha.IndexOf(c);
            if (idx < 0) continue;
            val = (val << 5) | idx;
            bits += 5;
            if (bits >= 8)
            {
                bytes.Add((byte)((val >> (bits - 8)) & 0xFF));
                bits -= 8;
            }
        }
        if (bytes.Count == 0) return "000000";
        long step = DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30;
        byte[] counter = BitConverter.GetBytes(step);
        if (BitConverter.IsLittleEndian) Array.Reverse(counter);
        using var hmac = new HMACSHA1(bytes.ToArray());
        byte[] hash = hmac.ComputeHash(counter);
        int offset = hash[^1] & 0x0F;
        int binary = ((hash[offset] & 0x7F) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
        return (binary % 1_000_000).ToString("D6", CultureInfo.InvariantCulture);
    }

    internal static string ComputeSha1PrefixForLeakCheck(string password)
    {
        byte[] hash = SHA1.HashData(Encoding.UTF8.GetBytes(password));
        return Convert.ToHexString(hash)[..5];
    }

    async Task RefreshWeatherV230Async(string? cityOverride = null)
    {
        EnsureV230Loaded();
        if (!string.IsNullOrWhiteSpace(cityOverride))
        {
            v230.weatherCity = cityOverride.Trim();
            SaveV230();
        }
        try
        {
            string city = Uri.EscapeDataString(string.IsNullOrWhiteSpace(v230.weatherCity) ? "Moscow" : v230.weatherCity);
            string url = $"https://yandex.ru/pogoda/{city}";
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.UserAgent.ParseAdd($"KleverBrowser/{CurrentAppVersion}");
            using var resp = await v230Http.SendAsync(req);
            if (resp.IsSuccessStatusCode)
            {
                string html = await resp.Content.ReadAsStringAsync();
                string low = html.ToLowerInvariant();
                if (low.Contains("дождь со снегом") || low.Contains("sleet")) v230.weatherKind = "sleet";
                else if (low.Contains("снег") || low.Contains("snow")) v230.weatherKind = "snow";
                else if (low.Contains("дождь") || low.Contains("rain")) v230.weatherKind = "rain";
                else v230.weatherKind = "clear";

                var tm = Regex.Match(html, @"temp__value[^>]*>([^<]+)<");
                string temp = tm.Success ? tm.Groups[1].Value.Trim() + "°" : "";
                v230.weatherSummary = $"{v230.weatherCity}: {(temp.Length > 0 ? temp + " " : "")}({v230.weatherKind})";
            }
            else
            {
                v230.weatherSummary = $"{v230.weatherCity}: офлайн-режим (снег по умолчанию)";
                v230.weatherKind = v230.activeThemeV230 == "winter" ? "snow" : "clear";
            }
        }
        catch
        {
            v230.weatherSummary = $"{v230.weatherCity}: нет связи с Яндекс Погодой";
            v230.weatherKind = v230.activeThemeV230 == "winter" ? "snow" : "clear";
        }
        SaveV230();
        PublishV230State();
    }

    async Task DownloadMultiThreadV230Async(string url, string destFolder, int threads = 4)
    {
        threads = Math.Clamp(threads, 1, 8);
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme != "https" && uri.Scheme != "http"))
            return;

        string fileName = Path.GetFileName(uri.AbsolutePath);
        if (string.IsNullOrWhiteSpace(fileName)) fileName = "download.bin";
        string ext = Path.GetExtension(fileName).ToLowerInvariant();
        string sub = ext switch
        {
            ".png" or ".jpg" or ".jpeg" or ".webp" or ".gif" or ".svg" => "Images",
            ".zip" or ".rar" or ".7z" or ".tar" or ".gz" => "Archives",
            ".pdf" or ".docx" or ".txt" or ".md" => "Docs",
            ".mp4" or ".webm" or ".mkv" or ".mp3" or ".wav" => "Media",
            _ => "Other"
        };
        string targetDir = Path.Combine(destFolder, sub);
        Directory.CreateDirectory(targetDir);
        string destPath = Path.Combine(targetDir, fileName);

        try
        {
            using var headReq = new HttpRequestMessage(HttpMethod.Head, uri);
            using var headResp = await v230Http.SendAsync(headReq);
            long len = headResp.Content.Headers.ContentLength ?? -1;
            bool ranges = headResp.Headers.AcceptRanges.Contains("bytes");

            if (ranges && len > 1024 * 256 && threads > 1)
            {
                long chunk = len / threads;
                string[] parts = new string[threads];
                var tasks = new Task[threads];
                for (int i = 0; i < threads; i++)
                {
                    int idx = i;
                    long start = idx * chunk;
                    long end = idx == threads - 1 ? len - 1 : start + chunk - 1;
                    string partPath = destPath + $".part{idx}";
                    parts[idx] = partPath;
                    tasks[idx] = Task.Run(async () =>
                    {
                        using var r = new HttpRequestMessage(HttpMethod.Get, uri);
                        r.Headers.Range = new RangeHeaderValue(start, end);
                        using var rp = await v230Http.SendAsync(r, HttpCompletionOption.ResponseHeadersRead);
                        rp.EnsureSuccessStatusCode();
                        await using var s = await rp.Content.ReadAsStreamAsync();
                        await using var fs = File.Create(partPath);
                        await s.CopyToAsync(fs);
                    });
                }
                await Task.WhenAll(tasks);
                await using (var outFs = File.Create(destPath))
                {
                    foreach (string pt in parts)
                    {
                        await using (var inFs = File.OpenRead(pt))
                            await inFs.CopyToAsync(outFs);
                        try { File.Delete(pt); } catch { }
                    }
                }
            }
            else
            {
                using var rp = await v230Http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead);
                rp.EnsureSuccessStatusCode();
                await using var s = await rp.Content.ReadAsStreamAsync();
                await using var fs = File.Create(destPath);
                await s.CopyToAsync(fs);
            }

            string sha256;
            await using (var vfs = File.OpenRead(destPath))
                sha256 = Convert.ToHexString(await SHA256.HashDataAsync(vfs)).ToLowerInvariant();
            Send(new { v230Download = new { ok = true, path = destPath, fileName, sha256, threads } });
        }
        catch (Exception ex)
        {
            Send(new { v230Download = new { ok = false, fileName, error = ex.Message } });
        }
    }

    async Task LoadUnpackedExtensionV230Async(string folderPath)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(folderPath) || !Directory.Exists(folderPath))
            {
                Send(new { v230Extension = new { ok = false, error = "Папка расширения не найдена." } });
                return;
            }
            if (selected?.View?.CoreWebView2?.Profile != null)
            {
                var ext = await selected.View.CoreWebView2.Profile.AddBrowserExtensionAsync(folderPath);
                Send(new { v230Extension = new { ok = true, name = ext.Name, id = ext.Id } });
            }
            else
            {
                Send(new { v230Extension = new { ok = false, error = "WebView2 профиль ещё не инициализирован." } });
            }
        }
        catch (Exception ex)
        {
            Send(new { v230Extension = new { ok = false, error = ex.Message } });
        }
    }

    void HandleV230(JsonElement arg)
    {
        EnsureV230Loaded();
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "getState":
                PublishV230State();
                break;

            case "setState":
                if (arg.TryGetProperty("ghostMode", out var gm)) v230.ghostMode = gm.GetBoolean();
                if (arg.TryGetProperty("alwaysOnTop", out var aot)) v230.alwaysOnTop = aot.GetBoolean();
                if (arg.TryGetProperty("windowOpacity", out var op)) v230.windowOpacity = Math.Clamp(op.GetDouble(), 0.25, 1.0);
                if (arg.TryGetProperty("presentationMode", out var pm)) v230.presentationMode = pm.GetBoolean();
                if (arg.TryGetProperty("streamerMode", out var sm)) v230.streamerMode = sm.GetBoolean();
                if (arg.TryGetProperty("gameMode", out var gam)) v230.gameMode = gam.GetBoolean();
                if (arg.TryGetProperty("ambientMuted", out var am)) v230.ambientMuted = am.GetBoolean();
                if (arg.TryGetProperty("ambientKind", out var ak)) v230.ambientKind = ak.GetString() ?? "none";
                if (arg.TryGetProperty("activeThemeV230", out var th)) v230.activeThemeV230 = th.GetString() ?? "winter";
                if (arg.TryGetProperty("typingPreset", out var tp)) v230.typingPreset = tp.GetString() ?? "ice";
                if (arg.TryGetProperty("tabClosePreset", out var tcp)) v230.tabClosePreset = tcp.GetString() ?? "shards";
                if (arg.TryGetProperty("spotlightBorder", out var sb)) v230.spotlightBorder = sb.GetBoolean();
                if (arg.TryGetProperty("cursorTrail", out var ct)) v230.cursorTrail = ct.GetBoolean();
                if (arg.TryGetProperty("kineticTransitions", out var kt)) v230.kineticTransitions = kt.GetBoolean();
                if (arg.TryGetProperty("springScroll", out var ss)) v230.springScroll = ss.GetBoolean();
                if (arg.TryGetProperty("crtWarp", out var cw)) v230.crtWarp = cw.GetBoolean();
                if (arg.TryGetProperty("audioDucking", out var ad)) v230.audioDucking = ad.GetBoolean();
                if (arg.TryGetProperty("cinemaMode", out var cm)) v230.cinemaMode = cm.GetBoolean();
                if (arg.TryGetProperty("xray3d", out var xr)) v230.xray3d = xr.GetBoolean();
                if (arg.TryGetProperty("weatherCity", out var wc)) v230.weatherCity = wc.GetString() ?? "Moscow";
                if (arg.TryGetProperty("aiProvider", out var ap)) v230.aiProvider = ap.GetString() ?? "ollama";
                if (arg.TryGetProperty("aiEndpoint", out var ae)) v230.aiEndpoint = ae.GetString() ?? "";
                if (arg.TryGetProperty("aiModel", out var amo)) v230.aiModel = amo.GetString() ?? "";
                SaveV230();
                ApplyWindowModesV230();
                PublishV230State();
                break;

            case "setKeybind":
                if (arg.TryGetProperty("id", out var kid) && arg.TryGetProperty("keys", out var kkeys))
                {
                    v230.keybinds[kid.GetString() ?? ""] = kkeys.GetString() ?? "";
                    SaveV230();
                    PublishV230State();
                }
                break;

            case "refreshWeather":
                string? city = arg.TryGetProperty("city", out var cEl) ? cEl.GetString() : null;
                _ = RefreshWeatherV230Async(city);
                break;

            case "checkPhishing":
                string u = arg.TryGetProperty("url", out var uEl) ? uEl.GetString() ?? "" : (selected?.Url ?? "");
                Send(new { v230Phishing = AnalyzeUrlPhishing(u) });
                break;

            case "fixLayout":
                string raw = arg.TryGetProperty("text", out var tEl) ? tEl.GetString() ?? "" : "";
                Send(new { v230LayoutFixed = ConvertRuLayoutToEn(raw) });
                break;

            case "vaultGen":
                string mode = arg.TryGetProperty("mode", out var mEl) ? mEl.GetString() ?? "password" : "password";
                string secret = mode == "passphrase" ? GeneratePassphraseV230(4) : GeneratePasswordV230(20);
                Send(new { v230VaultGen = new { mode, value = secret, leakPrefix = ComputeSha1PrefixForLeakCheck(secret) } });
                break;

            case "vaultTotp":
                string seed = arg.TryGetProperty("secret", out var sEl) ? sEl.GetString() ?? "" : "";
                Send(new { v230Totp = new { code = ComputeTotpV230(seed), secondsLeft = 30 - (int)(DateTimeOffset.UtcNow.ToUnixTimeSeconds() % 30) } });
                break;

            case "vaultAlias":
                string domain = arg.TryGetProperty("domain", out var dEl) ? dEl.GetString() ?? "site" : "site";
                string slug = Regex.Replace(domain.ToLowerInvariant(), @"[^a-z0-9]", "");
                if (slug.Length > 12) slug = slug[..12];
                string rand = Convert.ToHexString(RandomNumberGenerator.GetBytes(2)).ToLowerInvariant();
                Send(new { v230Alias = $"{slug}.{rand}@alias.local" });
                break;

            case "downloadMulti":
                string dlUrl = arg.TryGetProperty("url", out var duEl) ? duEl.GetString() ?? "" : "";
                int thr = arg.TryGetProperty("threads", out var thEl) ? thEl.GetInt32() : 4;
                string dlRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads", "Klever");
                _ = DownloadMultiThreadV230Async(dlUrl, dlRoot, thr);
                break;

            case "loadExtension":
                string folder = arg.TryGetProperty("folder", out var fEl) ? fEl.GetString() ?? "" : "";
                _ = LoadUnpackedExtensionV230Async(folder);
                break;

            case "saveAutomations":
                try
                {
                    if (arg.TryGetProperty("rules", out var rEl))
                    {
                        Directory.CreateDirectory(profile);
                        File.WriteAllText(AutomationsFile, rEl.GetRawText());
                    }
                }
                catch { }
                break;

            case "saveProxyRules":
                try
                {
                    if (arg.TryGetProperty("rules", out var prEl))
                    {
                        Directory.CreateDirectory(profile);
                        File.WriteAllText(ProxyRulesFile, prEl.GetRawText());
                    }
                }
                catch { }
                break;
        }
    }
}
