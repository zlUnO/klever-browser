using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace Klever;

sealed partial class Browser
{
    const int DWMWA_CAPTION_COLOR = 35;

    sealed record AdaptivePalette(string Bg, string Surface, string Border, string Accent, string Accent2, string Glow);

    readonly ConcurrentDictionary<string, AdaptivePalette> adaptiveCache = new(StringComparer.OrdinalIgnoreCase);
    bool adaptiveThemeEnabled;
    bool winterThemeActive;
    bool winterSiteThemeEnabled = true;
    long adaptiveSeq;

    void InitAdaptiveTheme()
    {
        int ti = prefs.Number("theme", 0);
        adaptiveThemeEnabled = ti == 9;
        winterThemeActive = ti == 10;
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
        if (arg.TryGetProperty("enabled", out var en) && en.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            adaptiveThemeEnabled = en.GetBoolean();
            if (!adaptiveThemeEnabled)
            {
                ApplyDwmCaptionTint(null);
                Send(new { adaptiveTheme = new { reset = true } });
            }
            else if (selected != null)
            {
                _ = ExtractAndSendAdaptivePaletteAsync(selected, true);
            }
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
              if (!el) continue;
              const cs = getComputedStyle(el);
              const bg = parseRgb(cs.backgroundColor);
              if (bg) candidates.push({ rgb: bg, w: el.tagName === 'HEADER' ? 2 : 1 });
            }

            const accents = [];
            for (const el of Array.from(document.querySelectorAll('a, button, [role="button"], .btn')).slice(0, 45)) {
              const cs = getComputedStyle(el);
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

            return JSON.stringify({
              primary: toHex(base),
              accent: bestAccent ? toHex(bestAccent) : null,
              accent2: secondAccent ? toHex(secondAccent) : null,
              isDark: lum(base) < 0.5
            });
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
            if (adaptiveCache.Count > 128) adaptiveCache.Clear();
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

    void HandleWinterSiteTheme(JsonElement arg)
    {
        if (arg.TryGetProperty("active", out var act) && act.ValueKind is JsonValueKind.True or JsonValueKind.False)
            winterThemeActive = act.GetBoolean();
        if (arg.TryGetProperty("enabled", out var en) && en.ValueKind is JsonValueKind.True or JsonValueKind.False)
            winterSiteThemeEnabled = en.GetBoolean();
        if (selected != null)
            _ = ApplyWinterSiteThemeAsync(selected);
    }

    async Task ApplyWinterSiteThemeAsync(Tab? tab)
    {
        if (exiting || IsDisposed || tab == null || tab.View?.CoreWebView2 is not { } page) return;
        if (!Web(tab.Url) || tab.Url.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase)) return;

        bool enable = winterThemeActive && winterSiteThemeEnabled;
        if (!enable)
        {
            const string removeJs = """
            (() => {
              try {
                if (window.__klvWinterCleanup) { window.__klvWinterCleanup(); window.__klvWinterCleanup = null; }
                for (const id of ['klv-winter-site','klv-winter-specks','klv-winter-snow','klv-winter-glow','klv-winter-sleigh']) {
                  document.getElementById(id)?.remove();
                }
              } catch {}
            })()
            """;
            try { await page.ExecuteScriptAsync(removeJs); } catch { }
            return;
        }

        const string injectJs = """
        (() => {
          try {
            if (!document.getElementById('klv-winter-site')) {
              const st = document.createElement('style');
              st.id = 'klv-winter-site';
              st.textContent = `
                html, body { background-color: #0b1424 !important; color: #eef6ff !important; }
                header, nav, [role="banner"], [role="navigation"] {
                  background-color: rgba(11, 20, 36, 0.86) !important;
                  backdrop-filter: none !important;
                  border-color: rgba(138, 232, 255, 0.16) !important;
                }
                main, article, section, aside, footer, .card, [role="main"] {
                  background-color: #101d32 !important;
                  border-color: rgba(138, 232, 255, 0.16) !important;
                }
                input, textarea, select, button {
                  background-color: #162640 !important;
                  color: #eef6ff !important;
                  border-color: rgba(138, 232, 255, 0.22) !important;
                }
                p, span, li, td, th, label, h1, h2, h3, h4, h5, h6 { color: #eef6ff !important; }
                small, time, .muted, figcaption { color: #a9c3e0 !important; }
                a, a:visited { color: #7ce2ff !important; }
                a:hover { color: #a6f0ff !important; }
                img, video, canvas, svg, picture { filter: none !important; background-color: transparent !important; }
                ::-webkit-scrollbar { width: 10px; height: 10px; }
                ::-webkit-scrollbar-track { background: #0b1424; }
                ::-webkit-scrollbar-thumb { background: rgba(124, 226, 255, 0.28); border-radius: 999px; border: 2px solid #0b1424; }
                @keyframes klvSiteSleigh { 0%{transform:translateX(-160px);opacity:0} 10%{opacity:0.45} 90%{opacity:0.4} 100%{transform:translateX(calc(100vw + 180px));opacity:0} }
              `;
              (document.head || document.documentElement).appendChild(st);
            }

            const __isHuge = document.getElementsByTagName('*').length > 3500 || !!document.querySelector('pre code, .monaco-editor, .cm-editor');
            if (__isHuge || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

            if (!document.getElementById('klv-winter-glow')) {
              const g = document.createElement('div');
              g.id = 'klv-winter-glow';
              g.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483638;background:linear-gradient(180deg,rgba(138,232,255,0.09) 0%,transparent 76px),radial-gradient(circle at 0 0,rgba(224,247,255,0.22),transparent 120px),radial-gradient(circle at 100% 0,rgba(224,247,255,0.22),transparent 120px);';
              document.documentElement.appendChild(g);
            }

            if (!document.getElementById('klv-winter-sleigh')) {
              const sl = document.createElement('div');
              sl.id = 'klv-winter-sleigh';
              sl.style.cssText = 'position:fixed;top:6px;left:0;width:96px;height:22px;pointer-events:none;z-index:2147483639;opacity:0;animation:klvSiteSleigh 14s linear 8s infinite;';
              sl.innerHTML = '<svg viewBox="0 0 120 28" width="96" height="22"><g fill="rgba(235,247,255,0.75)"><ellipse cx="22" cy="18" rx="10" ry="4"/><rect x="10" y="21" width="24" height="2" rx="1"/><circle cx="20" cy="11" r="3"/><line x1="32" y1="17" x2="72" y2="15" stroke="rgba(255,216,117,0.5)" stroke-width="0.8"/><ellipse cx="66" cy="15" rx="7" ry="3"/><circle cx="74" cy="11" r="2"/><ellipse cx="88" cy="14" rx="7" ry="3"/><circle cx="96" cy="10" r="2"/></g></svg>';
              document.documentElement.appendChild(sl);
            }

            if (!document.getElementById('klv-winter-snow')) {
              const cv = document.createElement('canvas');
              cv.id = 'klv-winter-snow';
              cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483640;';
              document.documentElement.appendChild(cv);
              const ctx = cv.getContext('2d');
              let raf = 0, alive = true;
              const resize = () => { cv.width = window.innerWidth; cv.height = window.innerHeight; };
              resize();
              window.addEventListener('resize', resize, { passive: true });
              const flakes = Array.from({ length: 28 }, () => ({
                x: Math.random() * cv.width, y: Math.random() * cv.height,
                r: 1 + Math.random() * 1.8, vy: 0.35 + Math.random() * 0.7,
                vx: (Math.random() - 0.5) * 0.25, a: 0.22 + Math.random() * 0.32
              }));
              const bursts = [];
              const onDown = e => {
                if (!e.target?.closest?.('a,button,[role="button"]')) return;
                for (let i = 0; i < 3; i++) {
                  bursts.push({ x: e.clientX, y: e.clientY, vx: (Math.random()-0.5)*2, vy: -1-Math.random(), r: 1.5+Math.random(), t: 0 });
                }
              };
              document.addEventListener('pointerdown', onDown, { passive: true });
              const loop = () => {
                if (!alive) return;
                if (document.hidden) { raf = setTimeout(() => { if (alive) raf = requestAnimationFrame(loop); }, 500); return; }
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
                  ctx.globalAlpha = (1 - b.t / 38) * 0.7; ctx.fillStyle = '#a6f0ff';
                  ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
                }
                raf = requestAnimationFrame(loop);
              };
              raf = requestAnimationFrame(loop);
              window.__klvWinterCleanup = () => {
                alive = false;
                cancelAnimationFrame(raf);
                window.removeEventListener('resize', resize);
                document.removeEventListener('pointerdown', onDown);
              };
            }
          } catch {}
        })()
        """;
        try { await page.ExecuteScriptAsync(injectJs); } catch { }
    }
}
