using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace Klever;

sealed partial class Browser
{
    const int DWMWA_CAPTION_COLOR = 35;

    sealed record AdaptivePalette(string Bg, string Surface, string Border, string Accent, string Accent2, string Glow);

    const int MaxThemeCacheEntries = 100;
    readonly ConcurrentDictionary<string, AdaptivePalette> adaptiveCache = new(StringComparer.OrdinalIgnoreCase);
    readonly ConcurrentDictionary<string, string> winterCssCache = new(StringComparer.OrdinalIgnoreCase);
    readonly ConcurrentDictionary<int, string> winterTabAppliedSig = new();

    void ClearThemeCaches()
    {
        adaptiveCache.Clear();
        winterCssCache.Clear();
        winterTabAppliedSig.Clear();
    }
    bool adaptiveThemeEnabled;
    bool winterThemeActive;
    bool winterSiteThemeEnabled = true;
    bool siteAnimMaster = true;
    bool siteAnimLeaf = true;
    bool siteAnimErase = true;
    bool siteAnimRipple = true;
    bool siteAnimIce = true;
    long adaptiveSeq;

    void InitAdaptiveTheme()
    {
        int ti = prefs.Number("theme", 0);
        adaptiveThemeEnabled = ti == 9;
        winterThemeActive = ti == 10;
        winterSiteThemeEnabled = prefs.winterSiteTheme;
    }

    void ApplyDwmCaptionTint(string? hexColor)
    {
        if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000)) return;
        if (IsDisposed || !IsHandleCreated) return;
        try
        {
            int colorRef;
            if (string.IsNullOrWhiteSpace(hexColor) || hexColor.Length != 7 || hexColor[0] != '#')
            {
                colorRef = unchecked((int)0xFFFFFFFF); // DWMWA_COLOR_DEFAULT
            }
            else
            {
                byte r = Convert.ToByte(hexColor.Substring(1, 2), 16);
                byte g = Convert.ToByte(hexColor.Substring(3, 2), 16);
                byte b = Convert.ToByte(hexColor.Substring(5, 2), 16);
                colorRef = r | (g << 8) | (b << 16); // COLORREF is 0x00BBGGRR
            }
            _ = DwmSetWindowAttribute(Handle, DWMWA_CAPTION_COLOR, ref colorRef, sizeof(int));
        }
        catch { }
    }

    void HandleAdaptiveTheme(JsonElement arg)
    {
        if (arg.TryGetProperty("resetVisuals", out var rv) && rv.ValueKind == JsonValueKind.True)
        {
            _ = ResetTabVisualsAsync(selected);
            return;
        }
        if (arg.TryGetProperty("enabled", out var en) && en.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            adaptiveThemeEnabled = en.GetBoolean();
            if (!adaptiveThemeEnabled)
            {
                ClearThemeCaches();
                ApplyDwmCaptionTint(null);
                Send(new { adaptiveTheme = new { reset = true } });
            }
            else if (selected != null)
            {
                _ = ExtractAndSendAdaptivePaletteAsync(selected, true);
            }
        }
    }

    async Task<bool> ResetTabVisualsAsync(Tab? tab)
    {
        if (tab?.View?.CoreWebView2 is not { } page) return false;
        const string cleanupJs = """
        (() => {
          let removed = 0;
          for (const id of ['__klvWinterSiteCss', '__klvSiteAnimCss', '__klvSelStyle', '__klvDarkStyle', '__klvCustomCss']) {
            const el = document.getElementById(id);
            if (el) { el.remove(); removed++; }
          }
          document.querySelectorAll('style[id^="__klv"], div[id^="__klv"], canvas[id^="__klv"]').forEach(el => {
            el.remove(); removed++;
          });
          return removed;
        })()
        """;
        try
        {
            winterTabAppliedSig.TryRemove(tab.Id, out _);
            await page.ExecuteScriptAsync(cleanupJs);
            if (tab == selected)
            {
                ApplyDwmCaptionTint(null);
                Send(new { adaptiveTheme = new { reset = true } });
                Notify("Визуальные эффекты сброшены для текущей вкладки.");
            }
            return true;
        }
        catch (Exception ex)
        {
            LogErr("reset-visuals", ex);
            return false;
        }
    }

    async Task ExtractAndSendAdaptivePaletteAsync(Tab? tab, bool force = false)
    {
        if (!adaptiveThemeEnabled || exiting || IsDisposed) return;
        if (tab == null || tab != selected) return;
        if (tab.View?.CoreWebView2 is not { } page || !Web(tab.Url) || !Uri.TryCreate(tab.Url, UriKind.Absolute, out var uri))
        {
            ApplyDwmCaptionTint(null);
            Send(new { adaptiveTheme = new { reset = true } });
            return;
        }

        string origin = uri.GetLeftPart(UriPartial.Authority);
        if (!force && adaptiveCache.TryGetValue(origin, out var cached))
        {
            ApplyDwmCaptionTint(cached.Bg);
            Send(new
            {
                adaptiveTheme = new
                {
                    ok = true,
                    origin,
                    bg = cached.Bg,
                    surface = cached.Surface,
                    border = cached.Border,
                    accent = cached.Accent,
                    accent2 = cached.Accent2,
                    glow = cached.Glow
                }
            });
            return;
        }

        long seq = Interlocked.Increment(ref adaptiveSeq);
        const string extractJs = """
        (() => {
          try {
            const cacheKey = '__klvAdaptPal:' + location.origin;
            try {
              const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
              if (cached && Date.now() - cached.ts < 600000 && cached.data) return JSON.stringify(cached.data);
            } catch {}
            const styleCache = new WeakMap();
            const seen = new WeakSet();
            const getCS = el => {
              if (!el) return null;
              let cs = styleCache.get(el);
              if (!cs) { cs = getComputedStyle(el); styleCache.set(el, cs); }
              return cs;
            };
            const parseRgb = str => {
              if (!str) return null;
              str = str.trim();
              if (str.startsWith('#')) {
                let h = str.slice(1);
                if (h.length === 3) h = h.split('').map(c => c + c).join('');
                if (h.length >= 6) return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
              }
              const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
              if (!m) return null;
              if (m[4] !== undefined && parseFloat(m[4]) < 0.2) return null;
              return [parseInt(m[1],10), parseInt(m[2],10), parseInt(m[3],10)];
            };
            const sat = ([r,g,b]) => {
              const max = Math.max(r,g,b), min = Math.min(r,g,b);
              return max === 0 ? 0 : (max - min) / max;
            };
            const lum = ([r,g,b]) => (0.2126*r + 0.7152*g + 0.0722*b) / 255;
            const toHex = ([r,g,b]) => '#' + [r,g,b].map(v => Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');

            const candidates = [];
            const meta = document.querySelector('meta[name="theme-color"]')?.content;
            const metaRgb = parseRgb(meta);
            if (metaRgb) candidates.push({ rgb: metaRgb, w: 4 });

            for (const el of [document.querySelector('header'), document.querySelector('nav'), document.body, document.documentElement]) {
              if (!el || seen.has(el)) continue;
              seen.add(el);
              const cs = getCS(el);
              const bg = parseRgb(cs.backgroundColor);
              if (bg) candidates.push({ rgb: bg, w: el.tagName === 'HEADER' ? 2 : 1 });
            }

            const accents = [];
            for (const el of Array.from(document.querySelectorAll('header a, header button, nav a, main a, button, [role="button"], .btn')).slice(0, 30)) {
              if (seen.has(el) || el.closest?.('pre,code,.monaco-editor,.cm-editor')) continue;
              seen.add(el);
              const cs = getCS(el);
              for (const c of [parseRgb(cs.backgroundColor), parseRgb(cs.color), parseRgb(cs.borderColor)]) {
                if (c && sat(c) > 0.28 && lum(c) > 0.15 && lum(c) < 0.9) accents.push(c);
              }
            }

            // Optional favicon dominant color via tiny 16x16 canvas (CORS-safe)
            const iconLink = document.querySelector('link[rel~="icon"]')?.href;
            if (iconLink) {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.src = iconLink;
              if (img.complete && img.naturalWidth > 0) {
                try {
                  const cv = document.createElement('canvas');
                  cv.width = 16; cv.height = 16;
                  const ctx = cv.getContext('2d');
                  ctx.drawImage(img, 0, 0, 16, 16);
                  const data = ctx.getImageData(0, 0, 16, 16).data;
                  for (let i = 0; i < data.length; i += 16) {
                    if (data[i+3] < 120) continue;
                    const c = [data[i], data[i+1], data[i+2]];
                    if (sat(c) > 0.3) accents.push(c);
                  }
                } catch {}
              }
            }

            const bestAccent = accents.sort((a,b) => sat(b) - sat(a))[0] || (metaRgb && sat(metaRgb) > 0.18 ? metaRgb : null);
            const secondAccent = accents.find(c => bestAccent && Math.abs(c[0]-bestAccent[0])+Math.abs(c[1]-bestAccent[1])+Math.abs(c[2]-bestAccent[2]) > 90) || bestAccent;
            const base = candidates.sort((a,b) => b.w - a.w)[0]?.rgb || [20, 22, 29];

            const out = {
              primary: toHex(base),
              accent: bestAccent ? toHex(bestAccent) : null,
              accent2: secondAccent ? toHex(secondAccent) : null,
              isDark: lum(base) < 0.5
            };
            try { sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: out })); } catch {}
            return JSON.stringify(out);
          } catch {
            return '{}';
          }
        })()
        """;

        try
        {
            string raw = await page.ExecuteScriptAsync(extractJs);
            if (seq != adaptiveSeq || tab != selected || !adaptiveThemeEnabled) return;
            string json = JsonSerializer.Deserialize<string>(raw) ?? "{}";
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            string? accentHex = root.TryGetProperty("accent", out var ac) && ac.ValueKind == JsonValueKind.String ? ac.GetString() : null;
            string? accent2Hex = root.TryGetProperty("accent2", out var ac2) && ac2.ValueKind == JsonValueKind.String ? ac2.GetString() : accentHex;
            string? primaryHex = root.TryGetProperty("primary", out var pr) && pr.ValueKind == JsonValueKind.String ? pr.GetString() : null;

            if (string.IsNullOrWhiteSpace(accentHex))
            {
                ApplyDwmCaptionTint(null);
                Send(new { adaptiveTheme = new { reset = true } });
                return;
            }

            var palette = BuildDarkMattePalette(primaryHex, accentHex, accent2Hex ?? accentHex);
            if (adaptiveCache.Count >= MaxThemeCacheEntries) adaptiveCache.Clear();
            adaptiveCache[origin] = palette;
            ApplyDwmCaptionTint(palette.Bg);
            Send(new
            {
                adaptiveTheme = new
                {
                    ok = true,
                    origin,
                    bg = palette.Bg,
                    surface = palette.Surface,
                    border = palette.Border,
                    accent = palette.Accent,
                    accent2 = palette.Accent2,
                    glow = palette.Glow
                }
            });
        }
        catch { }
    }

    static (int r, int g, int b) ParseHexRgb(string? hex, (int r, int g, int b) fallback)
    {
        if (string.IsNullOrWhiteSpace(hex) || hex.Length != 7 || hex[0] != '#') return fallback;
        try
        {
            return (
                Convert.ToByte(hex.Substring(1, 2), 16),
                Convert.ToByte(hex.Substring(3, 2), 16),
                Convert.ToByte(hex.Substring(5, 2), 16)
            );
        }
        catch { return fallback; }
    }

    static string ToHexRgb(double r, double g, double b) =>
        $"#{Math.Clamp((int)Math.Round(r), 0, 255):x2}{Math.Clamp((int)Math.Round(g), 0, 255):x2}{Math.Clamp((int)Math.Round(b), 0, 255):x2}";

    static AdaptivePalette BuildDarkMattePalette(string? primaryHex, string accentHex, string accent2Hex)
    {
        var baseDark = (r: 18, g: 20, b: 27);
        var ac = ParseHexRgb(accentHex, (135, 116, 225));
        var ac2 = ParseHexRgb(accent2Hex, (182, 164, 255));
        var pr = ParseHexRgb(primaryHex, baseDark);

        // Keep dark-matte readability: mix subtle tint of site accent/primary into dark base
        string bg = ToHexRgb(baseDark.r * 0.86 + ac.r * 0.08 + pr.r * 0.06, baseDark.g * 0.86 + ac.g * 0.08 + pr.g * 0.06, baseDark.b * 0.86 + ac.b * 0.08 + pr.b * 0.06);
        string surface = ToHexRgb(24 * 0.84 + ac.r * 0.11 + pr.r * 0.05, 26 * 0.84 + ac.g * 0.11 + pr.g * 0.05, 34 * 0.84 + ac.b * 0.11 + pr.b * 0.05);
        string border = $"rgba({ac.r},{ac.g},{ac.b},0.28)";
        string glow = $"rgba({ac2.r},{ac2.g},{ac2.b},0.22)";

        // Ensure accent stays vibrant enough on dark surface
        double lum = (0.2126 * ac.r + 0.7152 * ac.g + 0.0722 * ac.b) / 255.0;
        double boost = lum < 0.35 ? 1.45 : 1.0;
        string accent = ToHexRgb(ac.r * boost, ac.g * boost, ac.b * boost);
        string accent2 = ToHexRgb(ac2.r * boost, ac2.g * boost, ac2.b * boost);

        return new AdaptivePalette(bg, surface, border, accent, accent2, glow);
    }

    static (string accent, string hover, string border, string glow, string thumb) GetWinterAccentPalette(string? preset) =>
        (preset ?? "cyan").ToLowerInvariant() switch
        {
            "gold" => ("#ffd875", "#ffe8a8", "rgba(255, 216, 117, 0.20)", "rgba(255, 216, 117, 0.14)", "rgba(255, 216, 117, 0.32)"),
            "emerald" => ("#63e6be", "#9ff2d8", "rgba(99, 230, 190, 0.18)", "rgba(99, 230, 190, 0.13)", "rgba(99, 230, 190, 0.30)"),
            "rose" => ("#ff8fb1", "#ffb8ce", "rgba(255, 143, 177, 0.18)", "rgba(255, 143, 177, 0.13)", "rgba(255, 143, 177, 0.30)"),
            _ => ("#7ce2ff", "#a6f0ff", "rgba(138, 232, 255, 0.16)", "rgba(138, 232, 255, 0.12)", "rgba(124, 226, 255, 0.28)")
        };

    HashSet<string> GetWinterExcludedHosts()
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var raw in (prefs.winterSiteExcluded ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            if (raw.Length > 0) set.Add(raw.ToLowerInvariant());
        return set;
    }

    void SaveWinterExcludedHosts(HashSet<string> set)
    {
        prefs.winterSiteExcluded = string.Join(",", set.OrderBy(x => x, StringComparer.OrdinalIgnoreCase));
    }

    void PublishWinterSiteState()
    {
        string currentHost = "";
        if (selected != null && Web(selected.Url) && Uri.TryCreate(selected.Url, UriKind.Absolute, out var u))
            currentHost = u.Host.ToLowerInvariant();
        var excluded = GetWinterExcludedHosts();
        Send(new
        {
            winterSiteState = new
            {
                active = winterThemeActive,
                enabled = prefs.winterSiteTheme,
                snow = Math.Clamp(prefs.winterSiteSnow, 0, 100),
                accent = string.IsNullOrWhiteSpace(prefs.winterSiteAccent) ? "cyan" : prefs.winterSiteAccent,
                garland = prefs.winterSiteGarland,
                sleigh = prefs.winterSiteSleigh,
                excluded = excluded.OrderBy(x => x, StringComparer.OrdinalIgnoreCase).ToArray(),
                currentHost,
                currentExcluded = currentHost.Length > 0 && excluded.Contains(currentHost)
            }
        });
    }

    void HandleWinterSiteTheme(JsonElement arg)
    {
        bool dirty = false;
        if (arg.TryGetProperty("active", out var act) && act.ValueKind is JsonValueKind.True or JsonValueKind.False)
            winterThemeActive = act.GetBoolean();
        if (arg.TryGetProperty("enabled", out var en) && en.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            winterSiteThemeEnabled = en.GetBoolean();
            prefs.winterSiteTheme = winterSiteThemeEnabled;
            dirty = true;
        }
        if (arg.TryGetProperty("snow", out var sn) && sn.TryGetInt32(out int sv))
        {
            prefs.winterSiteSnow = sv <= 0 ? 0 : Math.Clamp(sv, 0, 100);
            dirty = true;
        }
        if (arg.TryGetProperty("accent", out var ac) && ac.ValueKind == JsonValueKind.String)
        {
            string av = (ac.GetString() ?? "cyan").Trim().ToLowerInvariant();
            if (av is "cyan" or "gold" or "emerald" or "rose") { prefs.winterSiteAccent = av; dirty = true; }
        }
        if (arg.TryGetProperty("garland", out var gl) && gl.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            prefs.winterSiteGarland = gl.GetBoolean();
            dirty = true;
        }
        if (arg.TryGetProperty("sleigh", out var sl) && sl.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            prefs.winterSiteSleigh = sl.GetBoolean();
            dirty = true;
        }
        if (arg.TryGetProperty("toggleCurrentHost", out var th) && th.ValueKind == JsonValueKind.True)
        {
            if (selected != null && Web(selected.Url) && Uri.TryCreate(selected.Url, UriKind.Absolute, out var u))
            {
                string host = u.Host.ToLowerInvariant();
                var set = GetWinterExcludedHosts();
                if (!set.Remove(host)) set.Add(host);
                SaveWinterExcludedHosts(set);
                dirty = true;
            }
        }
        if (arg.TryGetProperty("removeHost", out var rh) && rh.ValueKind == JsonValueKind.String)
        {
            string host = (rh.GetString() ?? "").Trim().ToLowerInvariant();
            if (host.Length > 0)
            {
                var set = GetWinterExcludedHosts();
                if (set.Remove(host)) { SaveWinterExcludedHosts(set); dirty = true; }
            }
        }
        if (dirty) { winterCssCache.Clear(); winterTabAppliedSig.Clear(); }
        if (dirty && ready && !incognitoMode && !secondaryWindow)
        {
            try { Save(); } catch { }
        }
        PublishWinterSiteState();
        if (selected != null)
            _ = ApplyWinterSiteThemeAsync(selected);
    }

    void InvalidateWinterTabCache(int tabId)
    {
        winterTabAppliedSig.TryRemove(tabId, out _);
    }

    async Task ApplyWinterSiteThemeAsync(Tab? tab)
    {
        if (exiting || IsDisposed || tab == null || tab.View?.CoreWebView2 is not { } page) return;
        if (!Web(tab.Url) || tab.Url.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase)) return;

        string host = Uri.TryCreate(tab.Url, UriKind.Absolute, out var uri) ? uri.Host.ToLowerInvariant() : "";
        bool excludedHost = host.Length > 0 && GetWinterExcludedHosts().Contains(host);
        bool enable = winterThemeActive && prefs.winterSiteTheme && !excludedHost;
        if (!enable)
        {
            winterTabAppliedSig.TryRemove(tab.Id, out _);
            const string removeJs = """
            (() => {
              try {
                window.__klvWinterAppliedSig = null;
                if (window.__klvWinterCleanup) { window.__klvWinterCleanup(); window.__klvWinterCleanup = null; }
                for (const id of ['klv-winter-site','klv-winter-specks','klv-winter-snow','klv-winter-glow','klv-winter-sleigh','klv-winter-corners']) {
                  document.getElementById(id)?.remove();
                }
              } catch {}
            })()
            """;
            try { await page.ExecuteScriptAsync(removeJs); } catch { }
            return;
        }

        var pal = GetWinterAccentPalette(prefs.winterSiteAccent);
        int snowLevel = Math.Clamp(prefs.winterSiteSnow, 0, 100);
        int flakeCount = snowLevel <= 0 ? 0 : Math.Clamp((int)Math.Round(snowLevel * 0.62), 10, 62);
        bool showGarland = prefs.winterSiteGarland;
        bool showSleigh = prefs.winterSiteSleigh;

        string sig = $"{(prefs.winterSiteAccent ?? "cyan")}|{snowLevel}|{(showGarland ? 1 : 0)}|{(showSleigh ? 1 : 0)}";
        string tabKey = $"{host}|{sig}";
        if (winterTabAppliedSig.TryGetValue(tab.Id, out var prevSig) && prevSig == tabKey)
        {
            try
            {
                string marker = await page.ExecuteScriptAsync("Boolean(window.__klvWinterAppliedSig && document.getElementById('klv-winter-site'))");
                if (marker == "true") return;
            }
            catch { }
            winterTabAppliedSig.TryRemove(tab.Id, out _);
        }

        if (!winterCssCache.TryGetValue(sig, out var cfgJson))
        {
            cfgJson = JsonSerializer.Serialize(new
            {
                sig,
                accent = pal.accent,
                hover = pal.hover,
                border = pal.border,
                glow = pal.glow,
                thumb = pal.thumb,
                snowLevel,
                flakeCount,
                garland = showGarland,
                sleigh = showSleigh
            });
            if (winterCssCache.Count >= MaxThemeCacheEntries) winterCssCache.Clear();
            winterCssCache[sig] = cfgJson;
        }
        winterTabAppliedSig[tab.Id] = tabKey;

        string injectJs = $$"""
        (() => {
          try {
            const cfg = {{cfgJson}};
            if (window.__klvWinterAppliedSig === cfg.sig && document.getElementById('klv-winter-site')) return;
            window.__klvWinterAppliedSig = cfg.sig;
            if (window.__klvWinterCleanup) { window.__klvWinterCleanup(); window.__klvWinterCleanup = null; }
            for (const id of ['klv-winter-specks','klv-winter-snow','klv-winter-glow','klv-winter-sleigh','klv-winter-corners']) {
              document.getElementById(id)?.remove();
            }

            let st = document.getElementById('klv-winter-site');
            if (!st) {
              st = document.createElement('style');
              st.id = 'klv-winter-site';
              (document.head || document.documentElement).appendChild(st);
            }
            st.textContent = `
              html, body { background-color: #0b1424 !important; color: #eef6ff !important; }
              header, [role="banner"] {
                background-color: rgba(11, 20, 36, 0.92) !important;
                backdrop-filter: none !important;
                border-bottom: 1px solid ${cfg.border} !important;
                box-shadow: inset 0 1px 0 rgba(210,242,255,0.14) !important;
              }
              nav, [role="navigation"] {
                border-color: ${cfg.border} !important;
              }
              main, article, section, aside, footer, .card, [role="main"] {
                background-color: #101d32 !important;
                border-color: ${cfg.border} !important;
              }
              .card, article {
                box-shadow: inset 0 1px 0 rgba(210,242,255,0.12), 0 6px 20px rgba(3,8,18,0.22) !important;
              }
              button, [role="button"], input[type="submit"], input[type="button"] {
                border-color: ${cfg.border} !important;
                color: #eef6ff !important;
              }
              button:hover, [role="button"]:hover {
                border-color: rgba(255,216,117,0.42) !important;
              }
              input, textarea, select {
                background-color: #14223a !important;
                color: #eef6ff !important;
                border-color: ${cfg.border} !important;
              }
              input:focus, textarea:focus, select:focus {
                outline: none !important;
                border-color: ${cfg.accent} !important;
                box-shadow: 0 0 0 2px rgba(124,226,255,0.22) !important;
              }
              p, span, li, td, th, label { color: #eef6ff !important; }
              h1, h2, h3, h4, h5, h6 {
                color: #f4faff !important;
              }
              small, time, .muted, figcaption { color: #a9c3e0 !important; }
              a, a:visited { color: ${cfg.accent} !important; }
              a:hover, a:focus-visible { color: #ffd875 !important; }
              pre, code, .monaco-editor, .cm-editor { box-shadow: none !important; text-shadow: none !important; }
              img, video, canvas, svg, picture { filter: none !important; background-color: transparent !important; }
              ::-webkit-scrollbar { width: 10px; height: 10px; }
              ::-webkit-scrollbar-track { background: #0b1424; }
              ::-webkit-scrollbar-thumb { background: ${cfg.thumb}; border-radius: 999px; border: 2px solid #0b1424; }
              @keyframes klvSiteSleigh { 0%{transform:translateX(-160px);opacity:0} 10%{opacity:0.52} 88%{opacity:0.46} 100%{transform:translateX(calc(100vw + 180px));opacity:0} }
            `;

            if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

            // Sleek 12px thin top-edge arctic glow + mini garland dots + subtle icy corners
            if (cfg.garland) {
              const g = document.createElement('div');
              g.id = 'klv-winter-glow';
              g.style.cssText = `position:fixed;left:0;right:0;top:0;height:12px;pointer-events:none;contain:layout style paint;z-index:2147483638;background:linear-gradient(180deg,${cfg.glow} 0%,transparent 100%);display:flex;justify-content:space-around;align-items:flex-start;padding-top:2px;`;
              const bulbs = ['#7ce2ff','#ffd875','#ff8fb1','#63e6be'];
              let h = '';
              for (let i = 0; i < 18; i++) {
                const c = bulbs[i % bulbs.length];
                h += `<span style="width:4px;height:4px;border-radius:50%;background:${c};opacity:0.65;display:inline-block;"></span>`;
              }
              g.innerHTML = h;
              document.documentElement.appendChild(g);

              const co = document.createElement('div');
              co.id = 'klv-winter-corners';
              co.style.cssText = 'position:fixed;inset:0;pointer-events:none;contain:layout style paint;z-index:2147483637;';
              co.innerHTML = `<svg width="46" height="46" viewBox="0 0 46 46" style="position:absolute;top:0;left:0;opacity:0.32"><path d="M2 2 L30 2 M2 2 L2 30 M2 2 L20 20 M14 2 L14 9 M2 14 L9 14" stroke="${cfg.accent}" stroke-width="1.2" fill="none"/></svg>` +
                             `<svg width="46" height="46" viewBox="0 0 46 46" style="position:absolute;top:0;right:0;transform:scaleX(-1);opacity:0.32"><path d="M2 2 L30 2 M2 2 L2 30 M2 2 L20 20 M14 2 L14 9 M2 14 L9 14" stroke="${cfg.accent}" stroke-width="1.2" fill="none"/></svg>`;
              document.documentElement.appendChild(co);
            }

            // Distant Santa sleigh silhouette gliding near the top edge
            if (cfg.sleigh) {
              const sl = document.createElement('div');
              sl.id = 'klv-winter-sleigh';
              sl.style.cssText = 'position:fixed;top:6px;left:0;width:96px;height:22px;pointer-events:none;contain:layout style paint;will-change:transform,opacity;z-index:2147483639;opacity:0;animation:klvSiteSleigh 16s linear 7s infinite;';
              sl.innerHTML = '<svg viewBox="0 0 120 28" width="96" height="22"><g fill="rgba(235,247,255,0.78)"><ellipse cx="22" cy="18" rx="10" ry="4"/><rect x="10" y="21" width="24" height="2" rx="1"/><circle cx="20" cy="11" r="3"/><line x1="32" y1="17" x2="72" y2="15" stroke="rgba(255,216,117,0.55)" stroke-width="0.9"/><ellipse cx="66" cy="15" rx="7" ry="3"/><circle cx="74" cy="11" r="2"/><ellipse cx="88" cy="14" rx="7" ry="3"/><circle cx="96" cy="10" r="2"/></g></svg>';
              document.documentElement.appendChild(sl);
            }

            // Drifting snowfall overlay + passive click snowflakes (skipped if snowLevel=0 or huge code editor)
            const isHugeCode = document.getElementsByTagName('*').length > 4500 && !!document.querySelector('.monaco-editor, .cm-editor');
            if (cfg.flakeCount > 0 && !isHugeCode) {
              const cv = document.createElement('canvas');
              cv.id = 'klv-winter-snow';
              cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;contain:layout style paint;will-change:contents;z-index:2147483640;';
              document.documentElement.appendChild(cv);
              const ctx = cv.getContext('2d');
              let raf = 0, alive = true, timer = 0;
              const resize = () => { cv.width = window.innerWidth; cv.height = window.innerHeight; };
              resize();
              window.addEventListener('resize', resize, { passive: true });
              const speedMul = 0.65 + (cfg.snowLevel / 100) * 0.7;
              const flakes = Array.from({ length: cfg.flakeCount }, () => ({
                x: Math.random() * cv.width, y: Math.random() * cv.height,
                r: 0.9 + Math.random() * 1.9, vy: (0.32 + Math.random() * 0.72) * speedMul,
                vx: (Math.random() - 0.5) * 0.28, a: 0.20 + Math.random() * 0.34
              }));
              const bursts = [];
              const onDown = e => {
                if (document.hidden || !e.target?.closest?.('a,button,[role="button"]')) return;
                for (let i = 0; i < 3; i++) {
                  bursts.push({ x: e.clientX, y: e.clientY, vx: (Math.random()-0.5)*2, vy: -1-Math.random(), r: 1.5+Math.random(), t: 0 });
                }
                if (bursts.length > 36) bursts.splice(0, bursts.length - 36);
              };
              document.addEventListener('pointerdown', onDown, { passive: true });
              const loop = () => {
                if (!alive) return;
                if (document.hidden) { timer = setTimeout(() => { if (alive) raf = requestAnimationFrame(loop); }, 500); return; }
                ctx.clearRect(0, 0, cv.width, cv.height);
                for (const f of flakes) {
                  f.y += f.vy; f.x += f.vx;
                  if (f.y > cv.height + 6) { f.y = -6; f.x = Math.random() * cv.width; }
                  if (f.x > cv.width + 6) f.x = -6; else if (f.x < -6) f.x = cv.width + 6;
                  ctx.globalAlpha = f.a; ctx.fillStyle = '#eef6ff';
                  ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
                }
                for (let i = bursts.length - 1; i >= 0; i--) {
                  const b = bursts[i]; b.t++; b.x += b.vx; b.y += b.vy; b.vy += 0.08;
                  if (b.t > 38) { bursts.splice(i, 1); continue; }
                  ctx.globalAlpha = (1 - b.t / 38) * 0.72; ctx.fillStyle = cfg.accent;
                  ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
                }
                raf = requestAnimationFrame(loop);
              };
              raf = requestAnimationFrame(loop);
              window.__klvWinterCleanup = () => {
                alive = false;
                if (raf) cancelAnimationFrame(raf);
                if (timer) clearTimeout(timer);
                window.removeEventListener('resize', resize);
                document.removeEventListener('pointerdown', onDown);
              };
            }
          } catch {}
        })()
        """;
        try { await page.ExecuteScriptAsync(injectJs); } catch { }
    }

    void HandleSiteAnim(JsonElement arg)
    {
        if (arg.TryGetProperty("master", out var m) && m.ValueKind is JsonValueKind.True or JsonValueKind.False)
            siteAnimMaster = m.GetBoolean();
        if (arg.TryGetProperty("leafTyping", out var l) && l.ValueKind is JsonValueKind.True or JsonValueKind.False)
            siteAnimLeaf = l.GetBoolean();
        if (arg.TryGetProperty("particleErase", out var e) && e.ValueKind is JsonValueKind.True or JsonValueKind.False)
            siteAnimErase = e.GetBoolean();
        if (arg.TryGetProperty("clickRipple", out var r) && r.ValueKind is JsonValueKind.True or JsonValueKind.False)
            siteAnimRipple = r.GetBoolean();
        if (arg.TryGetProperty("iceSelection", out var ic) && ic.ValueKind is JsonValueKind.True or JsonValueKind.False)
            siteAnimIce = ic.GetBoolean();
        if (selected != null)
            _ = ApplySiteAnimationsAsync(selected);
    }

    async Task ApplySiteAnimationsAsync(Tab? tab)
    {
        if (exiting || IsDisposed || tab == null || tab.View?.CoreWebView2 is not { } page) return;
        if (!Web(tab.Url) || tab.Url.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase)) return;

        bool any = siteAnimMaster && (siteAnimLeaf || siteAnimErase || siteAnimRipple || siteAnimIce);
        if (!any)
        {
            const string offJs = """
            (() => {
              try {
                if (window.__klvSiteAnimCleanup) { window.__klvSiteAnimCleanup(); window.__klvSiteAnimCleanup = null; }
                document.getElementById('klv-site-anim-cv')?.remove();
                document.getElementById('klv-site-sel-style')?.remove();
                document.getElementById('klv-site-sel-box')?.remove();
                document.getElementById('klv-site-sel-glyphs')?.remove();
              } catch {}
            })()
            """;
            try { await page.ExecuteScriptAsync(offJs); } catch { }
            return;
        }

        string cfgJson = JsonSerializer.Serialize(new
        {
            master = siteAnimMaster,
            leaf = siteAnimLeaf,
            erase = siteAnimErase,
            ripple = siteAnimRipple,
            ice = siteAnimIce,
            winter = winterThemeActive
        });

        string injectAnimJs = $$"""
        (() => {
          try {
            window.__klvSiteAnimCfg = {{cfgJson}};
            if (window.__klvSiteAnimReady) return;
            if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            window.__klvSiteAnimReady = true;

            const ALLOWED_TYPES = new Set(['text', 'search', 'email', 'url', '']);
            const SKIP_SELECTOR = 'pre, code, .monaco-editor, .cm-editor, [contenteditable="true"], [contenteditable=""]';

            function isAllowedEditable(el) {
              if (!el || el.nodeType !== 1) return false;
              if (el.closest && el.closest(SKIP_SELECTOR)) return false;
              const tag = el.tagName;
              if (tag === 'TEXTAREA') return true;
              if (tag === 'INPUT') {
                const tp = (el.type || 'text').toLowerCase();
                return tp !== 'password' && ALLOWED_TYPES.has(tp);
              }
              return false;
            }

            if (!document.getElementById('klv-site-sel-style')) {
              const sst = document.createElement('style');
              sst.id = 'klv-site-sel-style';
              sst.textContent = `
                ::selection, *::selection {
                  background: transparent !important;
                  background-color: transparent !important;
                  color: inherit !important;
                }
                #klv-site-sel-box {
                  position: fixed; inset: 0; pointer-events: none;
                  z-index: 2147483644; opacity: 0;
                  transition: opacity 0.12s ease;
                }
                .klv-site-sel-line {
                  position: fixed; top: 0; left: 0; pointer-events: none;
                  border: 1.25px solid rgba(255,255,255,0.58);
                  background: rgba(255,255,255,0.055);
                  box-shadow: 0 0 10px rgba(200,230,255,0.16);
                  border-radius: 6px;
                  transform: translate3d(0,0,0);
                  transition: transform 0.1s cubic-bezier(0.22,1,0.36,1), width 0.1s cubic-bezier(0.22,1,0.36,1), height 0.1s cubic-bezier(0.22,1,0.36,1);
                  will-change: transform, width, height;
                }
                html.klv-sel-fallback ::selection,
                html.klv-sel-fallback *::selection {
                  background: rgba(255,255,255,0.16) !important;
                  background-color: rgba(255,255,255,0.16) !important;
                  color: #ffffff !important;
                  text-shadow: 0 0 6px rgba(220,240,255,0.28) !important;
                }
                #klv-site-sel-glyphs {
                  position: fixed; inset: 0; pointer-events: none;
                  z-index: 2147483643; overflow: hidden; opacity: 0;
                  transition: opacity 0.12s ease;
                }
                .klv-site-sel-glyph {
                  position: fixed; margin: 0; padding: 0;
                  color: transparent !important;
                  -webkit-text-stroke: 0.7px rgba(255,255,255,0.55);
                  text-shadow: 0 0 6px rgba(220,240,255,0.35);
                  paint-order: stroke fill;
                  white-space: pre; pointer-events: none; user-select: none;
                }
              `;
              (document.head || document.documentElement).appendChild(sst);
            }
            let selBox = document.getElementById('klv-site-sel-box');
            if (!selBox) {
              selBox = document.createElement('div');
              selBox.id = 'klv-site-sel-box';
              selBox.setAttribute('aria-hidden', 'true');
              document.documentElement.appendChild(selBox);
            }
            let selGlyphs = document.getElementById('klv-site-sel-glyphs');
            if (!selGlyphs) {
              selGlyphs = document.createElement('div');
              selGlyphs.id = 'klv-site-sel-glyphs';
              selGlyphs.setAttribute('aria-hidden', 'true');
              document.documentElement.appendChild(selGlyphs);
            }

            let cv = document.getElementById('klv-site-anim-cv');
            if (!cv) {
              cv = document.createElement('canvas');
              cv.id = 'klv-site-anim-cv';
              cv.setAttribute('aria-hidden', 'true');
              cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483645;';
              document.documentElement.appendChild(cv);
            }
            const ctx = cv.getContext('2d');
            if (!ctx) return;

            let leaves = [], particles = [], ripples = [], selRects = [];
            let raf = 0, alive = true, lastSelAt = 0;

            function resize() {
              const dpr = Math.min(window.devicePixelRatio || 1, 2);
              cv.width = Math.floor(window.innerWidth * dpr);
              cv.height = Math.floor(window.innerHeight * dpr);
              ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            }
            resize();

            function caretCoords(el) {
              const rect = el.getBoundingClientRect();
              const pos = el.selectionStart != null ? el.selectionStart : (el.value ? el.value.length : 0);
              const cs = getComputedStyle(el);
              const mirror = document.createElement('span');
              mirror.style.cssText = 'position:fixed;visibility:hidden;white-space:pre;top:-9999px;left:-9999px;font:' + cs.font + ';letter-spacing:' + cs.letterSpacing;
              mirror.textContent = (el.value || '').slice(0, pos) || ' ';
              document.body.appendChild(mirror);
              const w = mirror.getBoundingClientRect().width;
              mirror.remove();
              const padL = parseFloat(cs.paddingLeft) || 0;
              return {
                x: Math.min(rect.right - 10, Math.max(rect.left + 8, rect.left + padL + w - (el.scrollLeft || 0))),
                y: rect.top + Math.min(rect.height * 0.52, 24)
              };
            }

            function accent() {
              return (window.__klvSiteAnimCfg && window.__klvSiteAnimCfg.winter) ? '#8ae8ff' : '#8774e1';
            }

            function schedule() {
              if (!alive || raf || document.hidden) return;
              raf = requestAnimationFrame(tick);
            }

            function onInput(e) {
              const cfg = window.__klvSiteAnimCfg;
              if (!cfg || !cfg.master || !cfg.leaf || document.hidden) return;
              const el = e.target;
              if (!isAllowedEditable(el)) return;
              const ch = e.data;
              if (!ch || ch.length > 2 || !ch.trim()) return;
              const pt = caretCoords(el);
              const drop = 104 + Math.random() * 68;
              leaves.push({
                ch, tx: pt.x, ty: pt.y,
                sx: pt.x + (Math.random() - 0.5) * 26, sy: pt.y - drop,
                t: 0, dur: 1120 + Math.random() * 340,
                amp: 8 + Math.random() * 14, freq: 2.2 + Math.random() * 1.4,
                rot: (Math.random() - 0.5) * 0.9,
                color: cfg.winter ? '#e8f8ff' : '#ffffff',
                glow: accent()
              });
              if (leaves.length > 40) leaves.shift();
              schedule();
            }

            function onKeyDown(e) {
              const cfg = window.__klvSiteAnimCfg;
              if (!cfg || !cfg.master || !cfg.erase || document.hidden) return;
              if (e.key !== 'Backspace' && e.key !== 'Delete') return;
              const el = e.target;
              if (!isAllowedEditable(el)) return;
              const pt = caretCoords(el);
              const col = accent();
              for (let i = 0; i < 14; i++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 0.8 + Math.random() * 2.4;
                particles.push({
                  x: pt.x + (Math.random() - 0.5) * 8,
                  y: pt.y + (Math.random() - 0.5) * 8,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd - 0.6,
                  sz: 1.8 + Math.random() * 2.2,
                  life: 0, dur: 450 + Math.random() * 200, color: col
                });
              }
              if (particles.length > 140) particles.splice(0, particles.length - 140);
              schedule();
            }

            function onPointerDown(e) {
              const cfg = window.__klvSiteAnimCfg;
              if (!cfg || !cfg.master || !cfg.ripple || document.hidden) return;
              ripples.push({ x: e.clientX, y: e.clientY, t: 0, dur: 460, color: accent() });
              if (ripples.length > 10) ripples.shift();
              schedule();
            }

            const SITE_GLYPH_CAP = 750;
            const SITE_MAX_LINES = 24;
            let selRaf = 0, selRO = null, selMO = null, selObserved = null;
            function disconnectSelObservers() {
              if (selRO) { try { selRO.disconnect(); } catch {} selRO = null; }
              if (selMO) { try { selMO.disconnect(); } catch {} selMO = null; }
              selObserved = null;
            }
            function hideSiteSel(keepFallback) {
              disconnectSelObservers();
              selRects = [];
              selBox.style.opacity = '0';
              selBox.textContent = '';
              selGlyphs.style.opacity = '0';
              selGlyphs.textContent = '';
              if (!keepFallback) document.documentElement.classList.remove('klv-sel-fallback');
            }
            function isClippedHidden(cs) {
              const clip = cs.clip || '';
              if (/rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)/.test(clip)) return true;
              const cp = cs.clipPath || '';
              if (/inset\(\s*(?:50|100)%/.test(cp)) return true;
              return false;
            }
            function isElVisible(el) {
              let cur = el, depth = 0;
              while (cur && cur.nodeType === 1 && depth < 40) {
                if (cur.getAttribute && cur.getAttribute('aria-hidden') === 'true') return false;
                if (cur.tagName === 'DETAILS' && !cur.open && (!el.closest || !el.closest('summary'))) return false;
                const cls = typeof cur.className === 'string' ? cur.className : '';
                if (/\b(sr-only|visually-hidden|screen-reader-text)\b/.test(cls)) return false;
                const cs = getComputedStyle(cur);
                if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
                if (parseFloat(cs.opacity) <= 0.05) return false;
                if (isClippedHidden(cs)) return false;
                cur = cur.parentElement;
                depth++;
              }
              return true;
            }
            function getClipBounds(el, vw, vh) {
              let left = 0, top = 0, right = vw, bottom = vh;
              let cur = el, depth = 0;
              while (cur && cur.nodeType === 1 && cur !== document.documentElement && depth < 40) {
                const cs = getComputedStyle(cur);
                const ovx = cs.overflowX, ovy = cs.overflowY;
                if (ovx === 'hidden' || ovx === 'clip' || ovx === 'auto' || ovx === 'scroll' ||
                    ovy === 'hidden' || ovy === 'clip' || ovy === 'auto' || ovy === 'scroll') {
                  const cr = cur.getBoundingClientRect();
                  if (ovx === 'hidden' || ovx === 'clip' || ovx === 'auto' || ovx === 'scroll') {
                    left = Math.max(left, cr.left);
                    right = Math.min(right, cr.right);
                  }
                  if (ovy === 'hidden' || ovy === 'clip' || ovy === 'auto' || ovy === 'scroll') {
                    top = Math.max(top, cr.top);
                    bottom = Math.min(bottom, cr.bottom);
                  }
                  if (right <= left || bottom <= top) return null;
                }
                cur = cur.parentElement;
                depth++;
              }
              return { left, top, right, bottom };
            }
            function clipRect(r, cb) {
              if (!cb || (r.width <= 1 && r.height <= 1)) return null;
              const left = Math.max(r.left, cb.left);
              const top = Math.max(r.top, cb.top);
              const right = Math.min(r.right, cb.right);
              const bottom = Math.min(r.bottom, cb.bottom);
              if (right - left <= 2 || bottom - top <= 2) return null;
              return { left, top, right, bottom };
            }
            function observeHost(hostEl) {
              if (!hostEl || hostEl === selObserved) return;
              disconnectSelObservers();
              selObserved = hostEl;
              if (typeof ResizeObserver === 'function') {
                try { selRO = new ResizeObserver(onSelectionChange); selRO.observe(hostEl); } catch {}
              }
              if (typeof MutationObserver === 'function') {
                try { selMO = new MutationObserver(onSelectionChange); selMO.observe(hostEl, { childList: true, subtree: true, characterData: true }); } catch {}
              }
            }
            function mergeLineRects(raw) {
              const sorted = raw
                .filter(r => (r.right - r.left) > 2 && (r.bottom - r.top) > 2)
                .sort((a, b) => Math.abs(a.top - b.top) < 6 ? a.left - b.left : a.top - b.top);
              const lines = [];
              for (const r of sorted) {
                const prev = lines[lines.length - 1];
                if (prev) {
                  const overlapY = Math.min(prev.bottom, r.bottom) - Math.max(prev.top, r.top);
                  const minH = Math.min(prev.bottom - prev.top, r.bottom - r.top);
                  if (overlapY > minH * 0.45 && r.left <= prev.right + 18) {
                    prev.left = Math.min(prev.left, r.left);
                    prev.top = Math.min(prev.top, r.top);
                    prev.right = Math.max(prev.right, r.right);
                    prev.bottom = Math.max(prev.bottom, r.bottom);
                    continue;
                  }
                }
                lines.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
              }
              return lines;
            }
            function renderSiteSel() {
              selRaf = 0;
              const cfg = window.__klvSiteAnimCfg;
              if (!cfg || !cfg.master || !cfg.ice || document.hidden) { hideSiteSel(false); return; }
              const sel = window.getSelection();
              if (!sel || sel.isCollapsed || !sel.rangeCount) { hideSiteSel(false); return; }
              if (!sel.toString().trim()) { hideSiteSel(false); return; }
              const range = sel.getRangeAt(0);
              const node = range.commonAncestorContainer;
              const hostEl = node.nodeType === 1 ? node : node.parentElement;
              if (hostEl && hostEl.closest && hostEl.closest('pre, code, .monaco-editor, .cm-editor')) {
                hideSiteSel(false); return;
              }
              const vw = window.innerWidth, vh = window.innerHeight;
              const rawRects = [];
              const textNodes = [];
              const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
              let cur = range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer : walker.nextNode();
              let scanned = 0;
              while (cur && scanned < 2000) {
                scanned++;
                if (range.intersectsNode(cur) && cur.textContent && cur.textContent.trim().length > 0) {
                  const pEl = cur.parentElement;
                  if (pEl && isElVisible(pEl)) {
                    const cb = getClipBounds(pEl, vw, vh);
                    if (cb) {
                      let anyVis = false;
                      try {
                        const sr = document.createRange();
                        sr.setStart(cur, (cur === range.startContainer) ? range.startOffset : 0);
                        sr.setEnd(cur, (cur === range.endContainer) ? range.endOffset : cur.textContent.length);
                        for (const r of sr.getClientRects()) {
                          const cr = clipRect(r, cb);
                          if (cr) { rawRects.push(cr); anyVis = true; }
                        }
                      } catch {}
                      if (anyVis) textNodes.push({ tn: cur, cb });
                    }
                  }
                }
                if (cur === range.commonAncestorContainer) break;
                cur = walker.nextNode();
              }
              try {
                const imgs = hostEl && hostEl.querySelectorAll ? hostEl.querySelectorAll('img') : [];
                for (const img of imgs) {
                  if (range.intersectsNode(img) && isElVisible(img)) {
                    const cb = getClipBounds(img, vw, vh);
                    const cr = clipRect(img.getBoundingClientRect(), cb);
                    if (cr && (cr.right - cr.left) > 4 && (cr.bottom - cr.top) > 4) rawRects.push(cr);
                  }
                }
              } catch {}
              const lines = mergeLineRects(rawRects);
              if (!lines.length) { hideSiteSel(false); return; }

              if (lines.length > SITE_MAX_LINES) {
                hideSiteSel(true);
                document.documentElement.classList.add('klv-sel-fallback');
                return;
              }

              observeHost(hostEl);
              const padX = 5, padY = 1.5;
              for (let i = 0; i < lines.length; i++) {
                const b = lines[i];
                let el = selBox.children[i];
                if (!el) {
                  el = document.createElement('div');
                  el.className = 'klv-site-sel-line';
                  selBox.appendChild(el);
                }
                el.style.transform = `translate3d(${(b.left - padX).toFixed(1)}px, ${(b.top - padY).toFixed(1)}px, 0)`;
                el.style.width = `${Math.max(4, b.right - b.left + padX * 2).toFixed(1)}px`;
                el.style.height = `${Math.max(4, b.bottom - b.top + padY * 2).toFixed(1)}px`;
              }
              while (selBox.children.length > lines.length) selBox.lastElementChild.remove();
              selBox.style.opacity = '1';

              const frag = document.createDocumentFragment();
              let rendered = 0, hitCap = false;
              for (const item of textNodes) {
                if (hitCap) break;
                const tn = item.tn, cb = item.cb;
                const pEl = tn.parentElement;
                const cs = pEl ? getComputedStyle(pEl) : null;
                const start = (tn === range.startContainer) ? range.startOffset : 0;
                const end = (tn === range.endContainer) ? range.endOffset : tn.textContent.length;
                for (let i = start; i < end; i++) {
                  const ch = tn.textContent[i];
                  if (!ch || !ch.trim()) continue;
                  try {
                    const cr = document.createRange();
                    cr.setStart(tn, i);
                    cr.setEnd(tn, i + 1);
                    const b = cr.getBoundingClientRect();
                    if (b.width <= 0.5 || b.height <= 0.5) continue;
                    if (b.bottom < cb.top || b.top > cb.bottom || b.right < cb.left || b.left > cb.right) continue;
                    if (rendered >= SITE_GLYPH_CAP) { hitCap = true; break; }
                    const sp = document.createElement('span');
                    sp.className = 'klv-site-sel-glyph';
                    sp.textContent = ch;
                    sp.style.left = b.left.toFixed(1) + 'px';
                    sp.style.top = b.top.toFixed(1) + 'px';
                    sp.style.lineHeight = b.height.toFixed(1) + 'px';
                    if (cs) {
                      sp.style.fontFamily = cs.fontFamily;
                      sp.style.fontSize = cs.fontSize;
                      sp.style.fontWeight = cs.fontWeight;
                      sp.style.fontStyle = cs.fontStyle;
                      sp.style.letterSpacing = cs.letterSpacing;
                    }
                    frag.appendChild(sp);
                    rendered++;
                  } catch {}
                }
              }
              selGlyphs.textContent = '';
              if (hitCap) {
                hideSiteSel(true);
                document.documentElement.classList.add('klv-sel-fallback');
              } else {
                document.documentElement.classList.remove('klv-sel-fallback');
                selGlyphs.appendChild(frag);
                selGlyphs.style.opacity = rendered ? '1' : '0';
              }
            }
            function onSelectionChange() {
              if (!selRaf) selRaf = requestAnimationFrame(renderSiteSel);
            }
            function onSelHideEvent() {
              hideSiteSel(false);
            }
            function onSelKey(e) {
              if (e.key === 'Escape') hideSiteSel(false);
            }
            function onSelPointerReset() {
              setTimeout(onSelectionChange, 0);
            }

            function onVis() {
              if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; }
              else if (!document.hidden && (leaves.length || particles.length || ripples.length || selRects.length)) schedule();
            }

            function tick(now) {
              raf = 0;
              if (!alive || document.hidden) return;
              const cfg = window.__klvSiteAnimCfg;
              ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

              // Selection is rendered cleanly via #klv-site-sel-box + #klv-site-sel-glyphs

              leaves = leaves.filter(l => {
                l.t += 16.6;
                const p = Math.min(1, l.t / l.dur);
                const ease = 1 - Math.pow(1 - p, 3);
                const sway = Math.sin(p * Math.PI * l.freq) * l.amp * (1 - p);
                const x = l.sx + (l.tx - l.sx) * ease + sway;
                const y = l.sy + (l.ty - l.sy) * ease;
                const rot = l.rot * (1 - p) + Math.sin(p * Math.PI * 2) * 0.25 * (1 - p);
                const sx = 0.65 + 0.35 * Math.abs(Math.cos(p * Math.PI * 1.5));
                ctx.save();
                ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sx, 1);
                ctx.globalAlpha = Math.min(1, p * 2.2) * (1 - (p > 0.88 ? (p - 0.88) / 0.12 : 0));
                ctx.font = '600 15px Manrope, Segoe UI, sans-serif';
                ctx.fillStyle = l.color;
                ctx.shadowColor = l.glow;
                ctx.shadowBlur = p > 0.78 ? 10 : 4;
                ctx.fillText(l.ch, -4, 5);
                ctx.restore();
                return p < 1;
              });

              particles = particles.filter(pt => {
                pt.life += 16.6;
                const p = Math.min(1, pt.life / pt.dur);
                pt.x += pt.vx; pt.y += pt.vy; pt.vx *= 0.96; pt.vy += 0.04;
                ctx.save();
                ctx.globalAlpha = 1 - p;
                ctx.fillStyle = pt.color;
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, pt.sz * (1 - p * 0.5), 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
                return p < 1;
              });

              ripples = ripples.filter(rp => {
                rp.t += 16.6;
                const p = Math.min(1, rp.t / rp.dur);
                const ease = 1 - Math.pow(1 - p, 2.2);
                const rad = 4 + ease * 38;
                ctx.save();
                ctx.globalAlpha = (1 - p) * 0.55;
                ctx.strokeStyle = rp.color;
                ctx.lineWidth = Math.max(0.8, 2.2 * (1 - p));
                ctx.beginPath();
                ctx.arc(rp.x, rp.y, rad, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
                return p < 1;
              });

              if (leaves.length || particles.length || ripples.length) {
                raf = requestAnimationFrame(tick);
              }
            }

            window.addEventListener('resize', resize, { passive: true });
            window.addEventListener('resize', onSelectionChange, { passive: true });
            window.addEventListener('wheel', onSelectionChange, { passive: true, capture: true });
            window.addEventListener('blur', onSelHideEvent, { passive: true });
            window.addEventListener('pagehide', onSelHideEvent, { passive: true });
            document.addEventListener('scroll', onSelectionChange, { passive: true, capture: true });
            document.addEventListener('input', onInput, { passive: true, capture: true });
            document.addEventListener('keydown', onKeyDown, { passive: true, capture: true });
            document.addEventListener('keydown', onSelKey, { passive: true, capture: true });
            document.addEventListener('mousedown', onSelPointerReset, { passive: true, capture: true });
            document.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
            document.addEventListener('pointerdown', onSelPointerReset, { passive: true, capture: true });
            document.addEventListener('selectionchange', onSelectionChange, { passive: true });
            document.addEventListener('visibilitychange', onVis, { passive: true });
            document.addEventListener('visibilitychange', onSelHideEvent, { passive: true });

            window.__klvSiteAnimCleanup = () => {
              alive = false;
              if (raf) cancelAnimationFrame(raf);
              raf = 0;
              disconnectSelObservers();
              window.removeEventListener('resize', resize);
              window.removeEventListener('resize', onSelectionChange);
              window.removeEventListener('wheel', onSelectionChange, { capture: true });
              window.removeEventListener('blur', onSelHideEvent);
              window.removeEventListener('pagehide', onSelHideEvent);
              document.removeEventListener('scroll', onSelectionChange, { capture: true });
              document.removeEventListener('input', onInput, { capture: true });
              document.removeEventListener('keydown', onKeyDown, { capture: true });
              document.removeEventListener('keydown', onSelKey, { capture: true });
              document.removeEventListener('mousedown', onSelPointerReset, { capture: true });
              document.removeEventListener('pointerdown', onPointerDown, { capture: true });
              document.removeEventListener('pointerdown', onSelPointerReset, { capture: true });
              document.removeEventListener('selectionchange', onSelectionChange);
              document.removeEventListener('visibilitychange', onVis);
              document.removeEventListener('visibilitychange', onSelHideEvent);
              if (selRaf) cancelAnimationFrame(selRaf);
              selRaf = 0;
              document.getElementById('klv-site-sel-style')?.remove();
              document.getElementById('klv-site-sel-box')?.remove();
              document.getElementById('klv-site-sel-glyphs')?.remove();
              document.documentElement.classList.remove('klv-sel-fallback');
              window.__klvSiteAnimReady = false;
            };
          } catch {}
        })()
        """;
        try { await page.ExecuteScriptAsync(injectAnimJs); } catch { }
    }
}
