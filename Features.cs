using Microsoft.Web.WebView2.Core;
using System.Diagnostics;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using Timer = System.Windows.Forms.Timer;

namespace Klever;

sealed record BlockedLogEntry(string host, string url, DateTime time);

sealed partial class Browser
{
    readonly bool incognitoMode;
    readonly bool secondaryWindow;
    int splitTabId = -1;
    double splitRatio = 0.5;
    readonly Timer autoGameTimer = new() { Interval = 3500 };
    bool autoGameActive;
    readonly List<BlockedLogEntry> blockedLog = [];
    static readonly HttpClient FeatureHttp = new() { Timeout = TimeSpan.FromSeconds(20) };
    string LiveWallpaperDir => Path.Combine(profile, "live-wallpaper");

    [DllImport("user32.dll")]
    static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [StructLayout(LayoutKind.Sequential)]
    struct RECT { public int Left, Top, Right, Bottom; }

    void InitFeatures()
    {
        autoGameTimer.Tick += (_, _) => CheckAutoGameMode();
        UpdateAutoGameTimer();
    }

    void ShutdownFeatures()
    {
        autoGameTimer.Stop();
        autoGameTimer.Dispose();
    }

    void UpdateAutoGameTimer()
    {
        if (prefs.autoGameMode && !test) autoGameTimer.Start();
        else { autoGameTimer.Stop(); if (autoGameActive) { autoGameActive = false; Send(new { autoGame = false }); } }
    }

    void CheckAutoGameMode()
    {
        if (exiting || !ready || !prefs.autoGameMode) return;
        IntPtr fg = GetForegroundWindow();
        if (fg == IntPtr.Zero || fg == Handle) { SetAutoGame(false); return; }
        if (!GetWindowRect(fg, out var r)) { SetAutoGame(false); return; }
        var scr = Screen.FromHandle(fg).Bounds;
        bool isFullscreen = r.Left <= scr.Left && r.Top <= scr.Top && r.Right >= scr.Right && r.Bottom >= scr.Bottom;
        SetAutoGame(isFullscreen);
    }

    void SetAutoGame(bool active)
    {
        if (autoGameActive == active) return;
        autoGameActive = active;
        Send(new { autoGame = active });
    }

    void OpenNewWindow(bool incognito)
    {
        try
        {
            string? exe = Environment.ProcessPath;
            if (string.IsNullOrEmpty(exe)) { Notify("Не удалось определить путь к Клеверу."); return; }
            var psi = new ProcessStartInfo(exe)
            {
                Arguments = incognito ? "--incognito" : "--new-window",
                UseShellExecute = false
            };
            Process.Start(psi)?.Dispose();
        }
        catch (Exception ex) { Notify("Не удалось открыть окно: " + ex.Message); }
    }


    TimeSpan lastGameCpu;
    DateTime lastGameCpuAt = DateTime.MinValue;
    void PublishGameMetrics()
    {
        try
        {
            using var self = Process.GetCurrentProcess();
            long bytes = self.WorkingSet64;
            var cpu = self.TotalProcessorTime;
            var now = DateTime.UtcNow;
            double cpuPct = 0;
            if (lastGameCpuAt != DateTime.MinValue)
            {
                double elapsedMs = (now - lastGameCpuAt).TotalMilliseconds;
                if (elapsedMs > 200)
                    cpuPct = Math.Clamp(((cpu - lastGameCpu).TotalMilliseconds / (elapsedMs * Environment.ProcessorCount)) * 100.0, 0, 100);
            }
            lastGameCpu = cpu;
            lastGameCpuAt = now;
            Send(new { gameMetrics = new { ramMb = (int)(bytes / (1024 * 1024)), cpuPct = (int)Math.Round(cpuPct) } });
        }
        catch { }
    }

    void HandleFeatures(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "newWindow": OpenNewWindow(false); break;
            case "incognito": OpenNewWindow(true); break;
            case "print": selected.View?.CoreWebView2?.ShowPrintUI(); break;
            case "devtools": selected.View?.CoreWebView2?.OpenDevToolsWindow(); break;
            case "exportMd": _ = ExportPageMarkdownAsync(copy: arg.TryGetProperty("copy", out var c) && c.ValueKind == JsonValueKind.True); break;
            case "saveMhtml": _ = SavePageMhtmlAsync(); break;
            case "screenshot": BeginInvoke(() => _ = CaptureRegionScreenshotAsync()); break;
            case "splitToggle": ToggleSplitView(); break;
            case "splitRatio":
                if (arg.TryGetProperty("ratio", out var rv) && rv.TryGetDouble(out double dr))
                {
                    splitRatio = Math.Clamp(dr, 0.25, 0.75);
                    Place();
                }
                break;
            case "taskList": PublishTaskManager(); break;
            case "gameMetrics": PublishGameMetrics(); break;
            case "taskUnload":
                if (arg.TryGetProperty("id", out var tid) && Find(tid) is Tab ut)
                {
                    if (ut != selected && !ut.Pinned)
                    {
                        ut.View?.Dispose();
                        ut.View = null;
                        ut.Parked = true;
                        ut.Asleep = false;
                        Sync();
                    }
                    PublishTaskManager();
                }
                break;
            case "audioEq":
                if (arg.TryGetProperty("gain", out var g) && g.TryGetInt32(out int gv)) selected.Gain = Math.Clamp(gv, 0, 200);
                if (arg.TryGetProperty("low", out var lo) && lo.TryGetInt32(out int lov)) selected.EqLow = Math.Clamp(lov, -12, 12);
                if (arg.TryGetProperty("mid", out var mi) && mi.TryGetInt32(out int miv)) selected.EqMid = Math.Clamp(miv, -12, 12);
                if (arg.TryGetProperty("high", out var hi) && hi.TryGetInt32(out int hiv)) selected.EqHigh = Math.Clamp(hiv, -12, 12);
                _ = ApplyAudioEqAsync(selected);
                Send(new { audioEq = new { gain = selected.Gain, low = selected.EqLow, mid = selected.EqMid, high = selected.EqHigh } });
                break;
            case "getAudioEq":
                Send(new { audioEq = new { gain = selected.Gain, low = selected.EqLow, mid = selected.EqMid, high = selected.EqHigh } });
                break;
            case "blockedLog":
                Send(new { blockedLog = blockedLog.Take(100).ToList() });
                break;
            case "clearBlockedLog":
                blockedLog.Clear();
                Send(new { blockedLog = Array.Empty<object>() });
                break;
            case "updateFilters":
                _ = UpdateFilterListsAsync();
                break;
            case "pickElement":
                _ = StartElementPickerAsync();
                break;
            case "translate":
                string lang = arg.TryGetProperty("lang", out var lg) ? lg.GetString() ?? prefs.translateLang : prefs.translateLang;
                string mode = arg.TryGetProperty("mode", out var md) ? md.GetString() ?? "selection" : "selection";
                _ = TranslateActivePageAsync(lang, mode);
                break;
            case "liveWallpaper":
                BeginInvoke(PickLiveWallpaper);
                break;
            case "clearLiveWallpaper":
                prefs.liveWallpaperPath = "";
                Dirty();
                Send(new { liveWallpaper = false });
                Notify("Живые обои отключены.");
                break;
            case "snippetsGet":
                Send(new { snippets = prefs.snippets });
                break;
            case "snippetSave":
                SaveSnippet(arg);
                break;
            case "snippetToggle":
                if (arg.TryGetProperty("id", out var sid))
                {
                    var sn = prefs.snippets.Find(s => s.id == sid.GetString());
                    if (sn != null) { sn.enabled = !sn.enabled; Dirty(); }
                }
                Send(new { snippets = prefs.snippets });
                break;
            case "snippetDelete":
                if (arg.TryGetProperty("id", out var dsid))
                    prefs.snippets.RemoveAll(s => s.id == dsid.GetString());
                Dirty();
                Send(new { snippets = prefs.snippets });
                break;
        }
    }

    void ToggleSplitView()
    {
        if (splitTabId >= 0)
        {
            var oldSplit = tabs.Find(t => t.Id == splitTabId);
            splitTabId = -1;
            if (oldSplit != null && oldSplit != selected && oldSplit.View != null) oldSplit.View.Hide();
            Send(new { split = new { active = false, tabId = -1, ratio = splitRatio } });
            Place();
            return;
        }
        var other = tabs.FirstOrDefault(t => t != selected && t.Url.Length > 0) ?? tabs.FirstOrDefault(t => t != selected);
        if (other == null)
        {
            NewTab(selected.Url.Length > 0 ? selected.Url : "https://example.com", background: true);
            other = tabs.Last();
        }
        splitTabId = other.Id;
        if (other.View == null && Web(other.Url)) Navigate(other, other.Url);
        Send(new { split = new { active = true, tabId = splitTabId, ratio = splitRatio } });
        Place();
    }

    void PlaceSplit(Rectangle rect)
    {
        var splitTab = tabs.Find(t => t.Id == splitTabId);
        if (splitTab == null || splitTab == selected)
        {
            if (selected?.View is { } single && single.Bounds != rect) single.Bounds = rect;
            return;
        }
        int gap = Px(4);
        int w1 = Math.Max(120, (int)(rect.Width * splitRatio) - gap / 2);
        var leftRect = new Rectangle(rect.Left, rect.Top, w1, rect.Height);
        var rightRect = new Rectangle(rect.Left + w1 + gap, rect.Top, Math.Max(120, rect.Width - w1 - gap), rect.Height);

        if (selected.View is { } v1)
        {
            if (!v1.Visible) v1.Show();
            if (v1.Bounds != leftRect) v1.Bounds = leftRect;
        }
        if (splitTab.View is { } v2)
        {
            if (!v2.Visible) v2.Show();
            if (v2.Bounds != rightRect) v2.Bounds = rightRect;
        }
    }

    void PublishTaskManager()
    {
        long totalMb = 0;
        var rows = new List<object>();
        foreach (var t in tabs)
        {
            long mb = 0;
            try
            {
                if (t.View?.CoreWebView2 is { } core)
                {
                    using var proc = Process.GetProcessById((int)core.BrowserProcessId);
                    mb = proc.WorkingSet64 / (1024 * 1024);
                }
            }
            catch { }
            if (t == selected) totalMb = mb;
            string status = t == selected ? "Активна" : t.Parked ? "Выгружена" : t.Asleep ? "Спит" : t.Audio ? "Звук" : t.Pinned ? "Закреплена" : "В фоне";
            rows.Add(new
            {
                id = t.Id,
                title = t.Title.Length > 0 ? t.Title : (t.Url.Length > 0 ? t.Url : "Новая вкладка"),
                host = CurrentNormalizedHost(t.Url) ?? "",
                status,
                mb,
                pinned = t.Pinned,
                group = t.Group,
                canUnload = t != selected && !t.Pinned && t.View != null
            });
        }
        Send(new { taskManager = new { totalMb, tabs = rows } });
    }

    void SaveSnippet(JsonElement arg)
    {
        string id = arg.TryGetProperty("id", out var i) ? i.GetString() ?? "" : "";
        string name = arg.TryGetProperty("name", out var n) ? (n.GetString() ?? "").Trim() : "";
        string pattern = arg.TryGetProperty("pattern", out var p) ? (p.GetString() ?? "*").Trim() : "*";
        string kind = arg.TryGetProperty("kind", out var k) && k.GetString() == "js" ? "js" : "css";
        string code = arg.TryGetProperty("code", out var c) ? c.GetString() ?? "" : "";
        if (name.Length == 0 || code.Length == 0) { Notify("Укажите название и код сниппета."); return; }
        if (code.Length > 50_000) { Notify("Сниппет слишком большой (макс. 50 КБ)."); return; }

        var existing = id.Length > 0 ? prefs.snippets.Find(s => s.id == id) : null;
        if (existing != null)
        {
            existing.name = name[..Math.Min(name.Length, 60)];
            existing.pattern = pattern[..Math.Min(pattern.Length, 120)];
            existing.kind = kind;
            existing.code = code;
        }
        else
        {
            if (prefs.snippets.Count >= 50) { Notify("Максимум 50 сниппетов."); return; }
            prefs.snippets.Add(new UserSnippet
            {
                name = name[..Math.Min(name.Length, 60)],
                pattern = pattern[..Math.Min(pattern.Length, 120)],
                kind = kind,
                code = code,
                enabled = true
            });
        }
        Dirty();
        Send(new { snippets = prefs.snippets });
        Notify("Сниппет сохранён.");
    }

    static bool MatchesSnippetPattern(string host, string pattern)
    {
        if (string.IsNullOrWhiteSpace(pattern) || pattern == "*") return true;
        string p = pattern.Trim().ToLowerInvariant();
        if (p.StartsWith("*."))
        {
            string baseDom = p[2..];
            return host == baseDom || host.EndsWith("." + baseDom, StringComparison.OrdinalIgnoreCase);
        }
        return host.Equals(p, StringComparison.OrdinalIgnoreCase);
    }

    async Task InjectPageEnhancementsAsync(Tab t, CoreWebView2 page, string url)
    {
        string host = CurrentNormalizedHost(url) ?? "";
        if (prefs.darkSites && !prefs.darkExcluded.Contains(host, StringComparer.OrdinalIgnoreCase))
            await ApplyDarkModeAsync(page, true, prefs);
        await InjectVideoPerfAsync(t, page, url);

        if (host.Length > 0 && prefs.cosmeticRules.TryGetValue(host, out var rules) && rules.Count > 0)
        {
            string css = string.Join(",", rules.Where(r => r.Length is > 0 and < 200)) + "{display:none!important}";
            string js = $"(()=>{{let s=document.getElementById('__kleverCosm');if(!s){{s=document.createElement('style');s.id='__kleverCosm';(document.head||document.documentElement).append(s);}}s.textContent={JsonSerializer.Serialize(css)};}})()";
            try { await page.ExecuteScriptAsync(js); } catch { }
        }

        foreach (var sn in prefs.snippets.Where(s => s.enabled && MatchesSnippetPattern(host, s.pattern)))
        {
            try
            {
                if (sn.kind == "css")
                {
                    string js = $"(()=>{{const s=document.createElement('style');s.textContent={JsonSerializer.Serialize(sn.code)};(document.head||document.documentElement).append(s);}})()";
                    await page.ExecuteScriptAsync(js);
                }
                else
                {
                    await page.ExecuteScriptAsync(sn.code);
                }
            }
            catch { }
        }

        if (t.Gain != 100 || t.EqLow != 0 || t.EqMid != 0 || t.EqHigh != 0)
            await ApplyAudioEqAsync(t);
    }

    void ApplyDarkModeToActiveTab()
    {
        if (selected.View?.CoreWebView2 is not { } page || !Web(selected.Url)) return;
        string host = CurrentNormalizedHost(selected.Url) ?? "";
        bool on = prefs.darkSites && !prefs.darkExcluded.Contains(host, StringComparer.OrdinalIgnoreCase);
        _ = ApplyDarkModeAsync(page, on, prefs);
    }

    void ApplyDarkModeToAllTabs()
    {
        foreach (var t in tabs)
        {
            if (t.View?.CoreWebView2 is not { } page || !Web(t.Url)) continue;
            string host = CurrentNormalizedHost(t.Url) ?? "";
            bool on = prefs.darkSites && !prefs.darkExcluded.Contains(host, StringComparer.OrdinalIgnoreCase);
            _ = ApplyDarkModeAsync(page, on, prefs);
        }
    }

    void HandleDarkMode(JsonElement arg)
    {
        if (!arg.TryGetProperty("action", out var aEl)) return;
        string action = aEl.GetString() ?? "";
        switch (action)
        {
            case "get":
            {
                string host = CurrentNormalizedHost(selected.Url) ?? "";
                bool excl = host.Length > 0 && prefs.darkExcluded.Contains(host, StringComparer.OrdinalIgnoreCase);
                Send(new
                {
                    darkState = new
                    {
                        enabled = prefs.darkSites,
                        brightness = prefs.darkBrightness,
                        contrast = prefs.darkContrast,
                        tint = prefs.darkTint,
                        excluded = excl,
                        host
                    }
                });
                break;
            }
            case "set":
            {
                if (arg.TryGetProperty("enabled", out var en)) prefs.darkSites = en.GetBoolean();
                if (arg.TryGetProperty("brightness", out var br) && br.TryGetInt32(out int b)) prefs.darkBrightness = Math.Clamp(b, 70, 120);
                if (arg.TryGetProperty("contrast", out var ct) && ct.TryGetInt32(out int c)) prefs.darkContrast = Math.Clamp(c, 70, 130);
                if (arg.TryGetProperty("tint", out var tn) && tn.ValueKind == JsonValueKind.String)
                {
                    string v = tn.GetString() ?? "warm";
                    prefs.darkTint = v is "warm" or "neutral" or "cool" ? v : "warm";
                }
                Dirty();
                ApplyDarkModeToAllTabs();
                PublishPrivacyState();
                break;
            }
            case "toggleSite":
            {
                string host = CurrentNormalizedHost(selected.Url) ?? "";
                if (host.Length == 0) break;
                if (prefs.darkExcluded.Contains(host, StringComparer.OrdinalIgnoreCase))
                    prefs.darkExcluded.RemoveAll(d => d.Equals(host, StringComparison.OrdinalIgnoreCase));
                else
                    prefs.darkExcluded.Add(host);
                Dirty();
                ApplyDarkModeToActiveTab();
                PublishPrivacyState();
                break;
            }
        }
    }

    static async Task ApplyDarkModeAsync(CoreWebView2 page, bool enable, Prefs p)
    {
        if (!enable)
        {
            const string offJs = "(()=>{document.getElementById('__kleverDark')?.remove();document.documentElement.removeAttribute('data-klv-dark');if(window.__klvOrigCS!==undefined){document.documentElement.style.colorScheme=window.__klvOrigCS;delete window.__klvOrigCS;}})()";
            try { await page.ExecuteScriptAsync(offJs); } catch { }
            return;
        }
        string br = (Math.Clamp(p.darkBrightness, 70, 120) / 100.0).ToString("0.00", System.Globalization.CultureInfo.InvariantCulture);
        string ct = (Math.Clamp(p.darkContrast, 70, 130) / 100.0).ToString("0.00", System.Globalization.CultureInfo.InvariantCulture);
        string hue = p.darkTint == "cool" ? "188deg" : "180deg";
        string sep = p.darkTint == "warm" ? "0.10" : "0";
        string mediaSel = "img,picture,video,canvas,iframe,embed,object,[style*='background-image'],.emoji,svg.icon";
        string guard = ":not(img *):not(picture *):not(video *):not(canvas *):not(iframe *):not(embed *):not(object *):not(.emoji *)";
        string[] parts = mediaSel.Split(',');
        string guardedSel = string.Join(",", parts.Select(s => s + guard));
        string css =
            $"html[data-klv-dark='1']{{filter:invert(0.92) hue-rotate({hue}) sepia({sep}) brightness({br}) contrast({ct})!important;background:#111!important;color-scheme:light!important}}" +
            $"{guardedSel}{{filter:invert(1) hue-rotate(180deg)!important}}" +
            "html[data-klv-dark='1'] picture>img,html[data-klv-dark='1'] [style*='background-image'] img{filter:none!important}";
        string cssJson = JsonSerializer.Serialize(css);
        string js =
            "(()=>{" +
            "const parseRgb=c=>{const m=c&&c.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);if(!m)return null;const a=m[4]!==undefined?parseFloat(m[4]):1;if(a<0.15)return null;return[+m[1],+m[2],+m[3]];};" +
            "const lum=rgb=>(0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2])/255;" +
            "const root=document.documentElement;const body=document.body;" +
            "const meta=document.querySelector('meta[name=\"color-scheme\"]');" +
            "const metaDark=meta&&/\\bdark\\b/i.test(meta.content||'');" +
            "const bRgb=body?parseRgb(getComputedStyle(body).backgroundColor):null;" +
            "const hRgb=parseRgb(getComputedStyle(root).backgroundColor);" +
            "const bg=bRgb||hRgb;" +
            "const attrDark=/^(dark|night|black)/i.test(root.getAttribute('data-theme')||root.getAttribute('data-color-mode')||(body&&body.getAttribute('data-theme'))||'');" +
            "const alreadyDark=(bg&&lum(bg)<0.42)||(!bg&&(metaDark||attrDark));" +
            "if(window.__klvOrigCS===undefined)window.__klvOrigCS=root.style.colorScheme||'';" +
            "if(alreadyDark){" +
            "document.getElementById('__kleverDark')?.remove();" +
            "root.removeAttribute('data-klv-dark');" +
            "root.style.colorScheme='dark';" +
            "return 'already-dark';" +
            "}" +
            "root.setAttribute('data-klv-dark','1');" +
            "let s=document.getElementById('__kleverDark');" +
            "if(!s){s=document.createElement('style');s.id='__kleverDark';(document.head||root).append(s);}" +
            $"s.textContent={cssJson};" +
            "return 'applied';" +
            "})()";
        try { await page.ExecuteScriptAsync(js); } catch { }
    }

    static async Task ApplyAudioEqAsync(Tab t)
    {
        if (t.View?.CoreWebView2 is not { } page) return;
        double gainVal = Math.Clamp(t.Gain, 0, 200) / 100.0;
        string js = $$"""
(() => {
  const gVal = {{gainVal.ToString(System.Globalization.CultureInfo.InvariantCulture)}};
  const lowVal = {{t.EqLow}};
  const midVal = {{t.EqMid}};
  const highVal = {{t.EqHigh}};
  const nodes = window.__kleverAudioNodes || (window.__kleverAudioNodes = new WeakMap());
  for (const el of document.querySelectorAll("audio,video")) {
    try {
      let state = nodes.get(el);
      if (!state) {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const src = ctx.createMediaElementSource(el);
        const low = ctx.createBiquadFilter(); low.type = "lowshelf"; low.frequency.value = 120;
        const mid = ctx.createBiquadFilter(); mid.type = "peaking"; mid.frequency.value = 1000; mid.Q.value = 1.0;
        const high = ctx.createBiquadFilter(); high.type = "highshelf"; high.frequency.value = 6000;
        const gain = ctx.createGain();
        src.connect(low); low.connect(mid); mid.connect(high); high.connect(gain); gain.connect(ctx.destination);
        state = { ctx, low, mid, high, gain };
        nodes.set(el, state);
      }
      if (state.ctx.state === "suspended") state.ctx.resume().catch(() => {});
      state.gain.gain.value = gVal;
      state.low.gain.value = lowVal;
      state.mid.gain.value = midVal;
      state.high.gain.value = highVal;
    } catch {}
  }
})();
""";
        try { await page.ExecuteScriptAsync(js); } catch { }
    }

    const string MarkdownExtractScript = """
(() => {
  const esc = s => (s || "").replace(/\s+/g, " ").trim();
  const root = document.querySelector("article,main,[role='main']") || document.body;
  const out = [];
  if (document.title) out.push("# " + esc(document.title), "");
  out.push("> " + location.href, "");
  const walk = (node) => {
    if (!node) return;
    if (node.nodeType === 3) return;
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    if (/^(script|style|noscript|svg|nav|footer|aside|form|button)$/.test(tag)) return;
    if (/^h[1-6]$/.test(tag)) {
      const t = esc(node.innerText);
      if (t) out.push("#".repeat(+tag[1]) + " " + t, "");
      return;
    }
    if (tag === "pre") {
      out.push("```", (node.innerText || "").trimEnd(), "```", "");
      return;
    }
    if (tag === "blockquote") {
      const t = esc(node.innerText);
      if (t) out.push("> " + t, "");
      return;
    }
    if (tag === "li") {
      const t = esc(node.innerText);
      if (t) out.push("- " + t);
      return;
    }
    if (tag === "p") {
      const t = esc(node.innerText);
      if (t) out.push(t, "");
      return;
    }
    if (tag === "img" && node.src && /^https?:/i.test(node.src)) {
      out.push("![" + esc(node.alt || "image") + "](" + node.src + ")", "");
      return;
    }
    for (const c of node.children) walk(c);
  };
  walk(root);
  return out.join("\n");
})();
""";

    async Task ExportPageMarkdownAsync(bool copy)
    {
        if (selected.View?.CoreWebView2 is not { } page || !Web(selected.Url))
        {
            Notify("Откройте сайт, чтобы сохранить его в Markdown.");
            return;
        }
        try
        {
            string raw = await page.ExecuteScriptAsync(MarkdownExtractScript);
            string md = JsonSerializer.Deserialize<string>(raw) ?? "";
            if (md.Length == 0) { Notify("Не удалось извлечь текст страницы."); return; }
            if (copy)
            {
                Clipboard.SetText(md);
                Notify("Страница скопирована в буфер обмена как Markdown.");
                return;
            }
            string safe = string.Concat((selected.Title.Length > 0 ? selected.Title : "page").Take(48).Select(ch => Path.GetInvalidFileNameChars().Contains(ch) ? '_' : ch)).Trim();
            using var dialog = new SaveFileDialog
            {
                Title = "Сохранить страницу в Markdown",
                Filter = "Markdown|*.md",
                FileName = (safe.Length > 0 ? safe : "page") + ".md"
            };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            File.WriteAllText(dialog.FileName, md, new UTF8Encoding(false));
            Notify("Сохранено: " + Path.GetFileName(dialog.FileName));
        }
        catch (Exception ex) { Notify("Ошибка экспорта .md: " + ex.Message); }
    }

    async Task SavePageMhtmlAsync()
    {
        if (selected.View?.CoreWebView2 is not { } page || !Web(selected.Url))
        {
            Notify("Откройте сайт для сохранения.");
            return;
        }
        try
        {
            string safe = string.Concat((selected.Title.Length > 0 ? selected.Title : "page").Take(48).Select(ch => Path.GetInvalidFileNameChars().Contains(ch) ? '_' : ch)).Trim();
            using var dialog = new SaveFileDialog
            {
                Title = "Сохранить страницу автономно (MHTML / HTML)",
                Filter = "MHTML|*.mhtml|HTML|*.html",
                FileName = (safe.Length > 0 ? safe : "page") + ".mhtml"
            };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            if (dialog.FileName.EndsWith(".html", StringComparison.OrdinalIgnoreCase))
            {
                string raw = await page.ExecuteScriptAsync("document.documentElement.outerHTML");
                string html = JsonSerializer.Deserialize<string>(raw) ?? "";
                File.WriteAllText(dialog.FileName, html, new UTF8Encoding(false));
            }
            else
            {
                string json = await page.CallDevToolsProtocolMethodAsync("Page.captureSnapshot", "{\"format\":\"mhtml\"}");
                using var doc = JsonDocument.Parse(json);
                string data = doc.RootElement.TryGetProperty("data", out var d) ? d.GetString() ?? "" : "";
                File.WriteAllText(dialog.FileName, data, new UTF8Encoding(false));
            }
            Notify("Страница сохранена: " + Path.GetFileName(dialog.FileName));
        }
        catch (Exception ex) { Notify("Ошибка сохранения страницы: " + ex.Message); }
    }


    async Task StartElementPickerAsync()
    {
        if (selected.View?.CoreWebView2 is not { } page || !Web(selected.Url))
        {
            Notify("Откройте сайт, чтобы скрыть блок.");
            return;
        }
        const string pickerJs = """
(() => {
  if (window.__kleverPicker) return;
  window.__kleverPicker = true;
  const overlay = document.createElement("div");
  overlay.style.cssText = "position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #f472b6;background:rgba(244,114,182,.18);transition:all .06s";
  const tip = document.createElement("div");
  tip.textContent = "Кликните по блоку, чтобы скрыть (Esc — отмена)";
  tip.style.cssText = "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#161b2a;color:#fff;padding:7px 14px;border-radius:10px;font:600 12.5px system-ui;box-shadow:0 8px 24px #0008";
  document.documentElement.append(overlay, tip);
  const selOf = (el) => {
    if (el.id) return "#" + CSS.escape(el.id);
    const cls = [...el.classList].filter(c => c && !/[:/]/.test(c)).slice(0, 2);
    return el.tagName.toLowerCase() + (cls.length ? "." + cls.map(c => CSS.escape(c)).join(".") : "");
  };
  const cleanup = () => {
    window.__kleverPicker = false;
    overlay.remove(); tip.remove();
    document.removeEventListener("mousemove", onMove, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKey, true);
  };
  const onMove = (e) => {
    const el = e.target;
    if (!el || el === overlay || el === tip) return;
    const r = el.getBoundingClientRect();
    overlay.style.left = r.left + "px"; overlay.style.top = r.top + "px";
    overlay.style.width = r.width + "px"; overlay.style.height = r.height + "px";
  };
  const onClick = (e) => {
    e.preventDefault(); e.stopPropagation();
    const el = e.target;
    if (el && el !== overlay && el !== tip) {
      el.style.setProperty("display", "none", "important");
      try {
        const key = "__klever_hidden_" + location.hostname;
        const arr = JSON.parse(localStorage.getItem(key) || "[]");
        arr.push(selOf(el));
        localStorage.setItem(key, JSON.stringify([...new Set(arr)].slice(-40)));
      } catch {}
    }
    cleanup();
  };
  const onKey = (e) => { if (e.key === "Escape") cleanup(); };
  document.addEventListener("mousemove", onMove, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKey, true);
})();
""";
        try
        {
            await page.ExecuteScriptAsync(pickerJs);
            Notify("Режим выбора элемента включён. Esc — отмена.");
        }
        catch (Exception ex) { Notify("Пикер недоступен: " + ex.Message); }
    }

    async Task TranslateActivePageAsync(string targetLang, string mode)
    {
        if (selected.View?.CoreWebView2 is not { } page || !Web(selected.Url))
        {
            Send(new { translateResult = new { ok = false, text = "Откройте сайт для перевода." } });
            return;
        }
        try
        {
            string script = mode == "page"
                ? "Array.from(document.querySelectorAll('h1,h2,p')).slice(0,20).map(e=>(e.innerText||'').trim()).filter(Boolean).join('\\n\\n').slice(0,3000)"
                : "(window.getSelection()?.toString()||'').trim().slice(0,2500)";
            string raw = await page.ExecuteScriptAsync(script);
            string text = JsonSerializer.Deserialize<string>(raw) ?? "";
            if (text.Length == 0)
            {
                Send(new { translateResult = new { ok = false, text = mode == "page" ? "На странице не найден текст." : "Сначала выделите текст на странице." } });
                return;
            }
            string url = $"https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl={Uri.EscapeDataString(targetLang)}&dt=t&q={Uri.EscapeDataString(text)}";
            string json = await FeatureHttp.GetStringAsync(url);
            using var doc = JsonDocument.Parse(json);
            var sb = new StringBuilder();
            if (doc.RootElement.ValueKind == JsonValueKind.Array && doc.RootElement.GetArrayLength() > 0)
            {
                foreach (var seg in doc.RootElement[0].EnumerateArray())
                {
                    if (seg.ValueKind == JsonValueKind.Array && seg.GetArrayLength() > 0 && seg[0].ValueKind == JsonValueKind.String)
                        sb.Append(seg[0].GetString());
                }
            }
            Send(new { translateResult = new { ok = true, lang = targetLang, source = text.Length > 180 ? text[..180] + "…" : text, text = sb.ToString() } });
        }
        catch (Exception ex)
        {
            Send(new { translateResult = new { ok = false, text = "Ошибка перевода: " + ex.Message } });
        }
    }

    async Task CaptureRegionScreenshotAsync()
    {
        if (selected.View?.CoreWebView2 is not { } page || !Web(selected.Url))
        {
            Notify("Откройте сайт, чтобы сделать скриншот.");
            return;
        }
        try
        {
            var view = selected.View;
            var screenRect = view.RectangleToScreen(view.ClientRectangle);
            using var overlay = new RegionPickerForm(screenRect);
            if (overlay.ShowDialog(this) != DialogResult.OK) return;
            var sel = overlay.SelectedRect;
            if (sel.Width < 4 || sel.Height < 4) return;

            using var ms = new MemoryStream();
            await page.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, ms);
            ms.Position = 0;
            using var fullBmp = new Bitmap(ms);
            var crop = Rectangle.Intersect(sel, new Rectangle(0, 0, fullBmp.Width, fullBmp.Height));
            if (crop.Width < 2 || crop.Height < 2) return;
            using var cropped = fullBmp.Clone(crop, fullBmp.PixelFormat);
            using var outMs = new MemoryStream();
            cropped.Save(outMs, System.Drawing.Imaging.ImageFormat.Png);
            string dataUrl = "data:image/png;base64," + Convert.ToBase64String(outMs.ToArray());
            Send(new { openAnnotator = new { dataUrl, width = crop.Width, height = crop.Height } });
        }
        catch (Exception ex) { Notify("Ошибка скриншота: " + ex.Message); }
    }

    void PickLiveWallpaper()
    {
        using var dialog = new OpenFileDialog
        {
            Title = "Живые обои (WebM / MP4)",
            Filter = "Видео обои|*.webm;*.mp4|Все файлы|*.*"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var fi = new FileInfo(dialog.FileName);
            if (fi.Length > 80L * 1024 * 1024) { Notify("Выберите видеофайл до 80 МБ."); return; }
            Directory.CreateDirectory(LiveWallpaperDir);
            string ext = fi.Extension.ToLowerInvariant() == ".webm" ? ".webm" : ".mp4";
            string dst = Path.Combine(LiveWallpaperDir, "wallpaper" + ext);
            File.Copy(dialog.FileName, dst, true);
            prefs.liveWallpaperPath = dst;
            Dirty();
            Send(new { liveWallpaper = true, ext });
            Notify("Живые обои применены.");
        }
        catch (Exception ex) { Notify("Не удалось загрузить видео: " + ex.Message); }
    }

    void AttachContextMenu(CoreWebView2 page)
    {
        page.ContextMenuRequested += (_, e) =>
        {
            try
            {
                var menu = e.MenuItems;
                var env = engine;
                if (env == null) return;

                void Sep() => menu.Add(env.CreateContextMenuItem("", null, CoreWebView2ContextMenuItemKind.Separator));
                void Cmd(string label, Action action)
                {
                    var item = env.CreateContextMenuItem(label, null, CoreWebView2ContextMenuItemKind.Command);
                    item.CustomItemSelected += (_, _) => BeginInvoke(action);
                    menu.Add(item);
                }

                // Safely inspect target image URI (SourceUri can throw on non-image targets in some WebView2 builds)
                try
                {
                    if (e.ContextMenuTarget.Kind == CoreWebView2ContextMenuTargetKind.Image)
                    {
                        string imgUrl = e.ContextMenuTarget.SourceUri;
                        if (!string.IsNullOrEmpty(imgUrl))
                            Cmd("Найти по картинке", () =>
                                NewTab("https://yandex.ru/images/search?rpt=imageview&url=" + Uri.EscapeDataString(imgUrl)));
                    }
                }
                catch { }

                bool hasSelection = false;
                try { hasSelection = e.ContextMenuTarget.HasSelection; } catch { }

                bool hasBuiltInPrint = false;
                bool hasBuiltInInspect = false;
                try
                {
                    foreach (var mi in menu)
                    {
                        string nm = mi.Name ?? "";
                        string lb = mi.Label ?? "";
                        if (nm.Equals("print", StringComparison.OrdinalIgnoreCase) || lb.Contains("Печать", StringComparison.OrdinalIgnoreCase) || lb.Contains("Print", StringComparison.OrdinalIgnoreCase))
                            hasBuiltInPrint = true;
                        if (nm.Equals("inspectElement", StringComparison.OrdinalIgnoreCase) || lb.Contains("Проверить", StringComparison.OrdinalIgnoreCase) || lb.Contains("Inspect", StringComparison.OrdinalIgnoreCase))
                            hasBuiltInInspect = true;
                    }
                }
                catch { }

                Sep();
                Cmd("Быстрый скриншот области", () => _ = CaptureRegionScreenshotAsync());
                if (hasSelection)
                    Cmd("Перевести выделение", () => { Send(new { openPanel = "translate" }); _ = TranslateActivePageAsync(prefs.translateLang, "selection"); });
                else
                    Cmd("Перевести страницу", () => { Send(new { openPanel = "translate" }); _ = TranslateActivePageAsync(prefs.translateLang, "page"); });

                Sep();
                Cmd("Копировать как Markdown (.md)", () => _ = ExportPageMarkdownAsync(copy: true));
                Cmd("Сохранить как .md", () => _ = ExportPageMarkdownAsync(copy: false));
                Cmd("Сохранить страницу (MHTML)", () => _ = SavePageMhtmlAsync());
                Cmd("Сохранить ярлык (.url)", () => SaveUrlShortcut(selected.Url, selected.Title));

                Sep();
                Cmd("Пипетка цвета (HEX/RGB)", () => _ = PickColorAsync());
                Cmd("Скрыть элемент (Щит)", () => _ = StartElementPickerAsync());
                Cmd("QR-код и чистая ссылка", () => Send(new { openPanel = "qr" }));

                Sep();
                if (!hasBuiltInPrint)
                    Cmd("Печать / PDF (Ctrl+P)", () => page.ShowPrintUI(CoreWebView2PrintDialogKind.Browser));
                Cmd("Исходный код (Ctrl+U)", () => { Send(new { openPanel = "sourceView" }); _ = FetchPageSourceAsync(); });
                if (!hasBuiltInInspect)
                    Cmd("Инспектировать (F12)", () => page.OpenDevToolsWindow());
            }
            catch { }
        };
    }

    void RecordBlockedAttempt(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return;
        string host = uri.Host;
        if (blockedLog.Count >= 150) blockedLog.RemoveAt(blockedLog.Count - 1);
        blockedLog.Insert(0, new BlockedLogEntry(host, url.Length > 180 ? url[..180] : url, DateTime.Now));
    }

    sealed class RegionPickerForm : Form
    {
        Point start;
        Rectangle rect;
        bool dragging;
        public Rectangle SelectedRect => rect;

        public RegionPickerForm(Rectangle bounds)
        {
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            Bounds = bounds;
            TopMost = true;
            DoubleBuffered = true;
            BackColor = Color.Black;
            Opacity = 0.28;
            Cursor = Cursors.Cross;
            KeyPreview = true;
            KeyDown += (_, e) => { if (e.KeyCode == Keys.Escape) { DialogResult = DialogResult.Cancel; Close(); } };
            MouseDown += (_, e) => { dragging = true; start = e.Location; rect = Rectangle.Empty; Invalidate(); };
            MouseMove += (_, e) =>
            {
                if (!dragging) return;
                rect = Rectangle.FromLTRB(Math.Min(start.X, e.X), Math.Min(start.Y, e.Y), Math.Max(start.X, e.X), Math.Max(start.Y, e.Y));
                Invalidate();
            };
            MouseUp += (_, _) =>
            {
                if (!dragging) return;
                dragging = false;
                DialogResult = rect.Width >= 4 && rect.Height >= 4 ? DialogResult.OK : DialogResult.Cancel;
                Close();
            };
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            if (rect.Width > 0 && rect.Height > 0)
            {
                using var fill = new SolidBrush(Color.FromArgb(90, 255, 115, 190));
                using var pen = new Pen(Color.HotPink, 2);
                e.Graphics.FillRectangle(fill, rect);
                e.Graphics.DrawRectangle(pen, rect);
            }
        }
    }
}
