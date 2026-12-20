using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Klever;

sealed class SidebarCustomItem
{
    public string id { get; set; } = "sb-" + Guid.NewGuid().ToString("N")[..8];
    public string title { get; set; } = "";
    public string url { get; set; } = "";
    public string icon { get; set; } = "globe";
    public string color { get; set; } = "#8774e1";
    public string mode { get; set; } = "panel"; // "panel" | "tab"
}

sealed class SidebarConfig
{
    public List<string> hiddenBuiltins { get; set; } = [];
    public List<SidebarCustomItem> customItems { get; set; } = [];
    public int panelWidth { get; set; } = 420;

    public static SidebarConfig Load(string path)
    {
        try
        {
            if (File.Exists(path))
                return JsonSerializer.Deserialize<SidebarConfig>(File.ReadAllText(path)) ?? new();
        }
        catch (JsonException)
        {
            try { File.Move(path, path + ".broken-" + DateTime.UtcNow.Ticks); } catch (IOException) { }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
        return new();
    }

    public void Save(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path) ?? ".");
        string tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        File.Move(tmp, path, true);
    }
}

sealed class QuickSnippet
{
    public string id { get; set; } = "sn-" + Guid.NewGuid().ToString("N")[..8];
    public string label { get; set; } = "";
    public string text { get; set; } = "";
}

sealed class QuickSnippetsConfig
{
    public bool trackClipboard { get; set; } = true;
    public List<QuickSnippet> items { get; set; } = [];

    public static QuickSnippetsConfig Load(string path)
    {
        try
        {
            if (File.Exists(path))
                return JsonSerializer.Deserialize<QuickSnippetsConfig>(File.ReadAllText(path)) ?? new();
        }
        catch (JsonException)
        {
            try { File.Move(path, path + ".broken-" + DateTime.UtcNow.Ticks); } catch (IOException) { }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
        return new();
    }

    public void Save(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path) ?? ".");
        string tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        File.Move(tmp, path, true);
    }
}

sealed partial class Browser
{
    SidebarConfig sidebarCfg = new();
    QuickSnippetsConfig quickSnippetsCfg = new();
    Dictionary<string, string> customHotkeys = new(StringComparer.OrdinalIgnoreCase);

    readonly Dictionary<string, WebView2> webPanelViews = new(StringComparer.OrdinalIgnoreCase);
    string activeWebPanelId = "";
    bool webPanelMuted;

    string SidebarFile => Path.Combine(profile, "sidebar.json");
    string QuickSnippetsFile => Path.Combine(profile, "snippets.json");
    string HotkeysFile => Path.Combine(profile, "hotkeys.json");

    void InitV30()
    {
        sidebarCfg = SidebarConfig.Load(SidebarFile);
        quickSnippetsCfg = QuickSnippetsConfig.Load(QuickSnippetsFile);
        customHotkeys = LoadHotkeys();
    }

    Dictionary<string, string> LoadHotkeys()
    {
        try
        {
            if (File.Exists(HotkeysFile))
                return JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(HotkeysFile))
                    ?? new(StringComparer.OrdinalIgnoreCase);
        }
        catch (JsonException)
        {
            try { File.Move(HotkeysFile, HotkeysFile + ".broken-" + DateTime.UtcNow.Ticks); } catch (IOException) { }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
        return new(StringComparer.OrdinalIgnoreCase);
    }

    void SaveHotkeys()
    {
        try
        {
            Directory.CreateDirectory(profile);
            string tmp = HotkeysFile + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(customHotkeys, new JsonSerializerOptions { WriteIndented = true }));
            File.Move(tmp, HotkeysFile, true);
        }
        catch (IOException) { }
    }

    void ShutdownWebPanels()
    {
        foreach (var kv in webPanelViews.ToArray())
        {
            try { Controls.Remove(kv.Value); } catch { }
            try { if (!kv.Value.IsDisposed) kv.Value.Dispose(); } catch { }
        }
        webPanelViews.Clear();
        activeWebPanelId = "";
    }

    void PublishV30State()
    {
        Send(new
        {
            sidebar = sidebarCfg,
            activeWebPanelId,
            webPanelMuted,
            quickSnippets = quickSnippetsCfg,
            hotkeys = customHotkeys
        });
    }

    void PlaceWebPanel(Rectangle contentRect)
    {
        foreach (var kv in webPanelViews)
        {
            if (kv.Key == activeWebPanelId && !full)
            {
                int w = Math.Clamp(Px(sidebarCfg.panelWidth), Px(320), Math.Max(Px(320), contentRect.Width - Px(240)));
                int headerH = Px(40);
                var bounds = new Rectangle(contentRect.Left, contentRect.Top + headerH, w, Math.Max(1, contentRect.Height - headerH));
                if (kv.Value.Bounds != bounds) kv.Value.Bounds = bounds;
                if (!kv.Value.Visible) kv.Value.Visible = true;
                kv.Value.BringToFront();
            }
            else if (kv.Value.Visible)
            {
                kv.Value.Visible = false;
            }
        }
    }

    int WebPanelOffsetPx(int totalWidth)
    {
        if (string.IsNullOrEmpty(activeWebPanelId) || full) return 0;
        if (!webPanelViews.ContainsKey(activeWebPanelId)) return 0;
        return Math.Clamp(Px(sidebarCfg.panelWidth), Px(320), Math.Max(Px(320), totalWidth - Px(240)));
    }

    async Task OpenWebPanelAsync(string id)
    {
        if (activeWebPanelId == id)
        {
            activeWebPanelId = "";
            Place();
            PublishV30State();
            return;
        }
        var item = sidebarCfg.customItems.FirstOrDefault(x => x.id == id);
        if (item == null || !Web(item.url)) return;

        activeWebPanelId = id;
        if (!webPanelViews.TryGetValue(id, out var view) || view.IsDisposed)
        {
            view = new WebView2 { DefaultBackgroundColor = BackColor, Visible = false };
            webPanelViews[id] = view;
            Controls.Add(view);
            Place();
            try
            {
                await startupFilter.Task;
                if (exiting || view.IsDisposed) return;
                await view.EnsureCoreWebView2Async(engine);
                if (exiting || view.IsDisposed) return;
                view.CoreWebView2.Settings.AreHostObjectsAllowed = false;
                view.CoreWebView2.Settings.IsStatusBarEnabled = false;
                view.CoreWebView2.IsMuted = webPanelMuted;
                view.CoreWebView2.Navigate(item.url);
            }
            catch (Exception ex) when (ex is COMException or InvalidOperationException or ObjectDisposedException)
            {
                Notify("Не удалось открыть веб-панель: " + ex.Message);
            }
        }
        Place();
        PublishV30State();
    }

    void DisposeWebPanel(string id)
    {
        if (webPanelViews.Remove(id, out var view))
        {
            try { Controls.Remove(view); } catch { }
            try { if (!view.IsDisposed) view.Dispose(); } catch { }
        }
        if (activeWebPanelId == id) activeWebPanelId = "";
        Place();
    }

    void HandleV30(JsonElement arg)
    {
        if (!arg.TryGetProperty("action", out var aEl)) return;
        string action = aEl.GetString() ?? "";
        switch (action)
        {
            case "get":
                PublishV30State();
                break;

            // --- Sidebar customization ---
            case "sidebarToggleBuiltin":
            {
                string key = arg.TryGetProperty("key", out var kEl) ? kEl.GetString() ?? "" : "";
                if (key.Length == 0) return;
                if (sidebarCfg.hiddenBuiltins.Contains(key)) sidebarCfg.hiddenBuiltins.Remove(key);
                else sidebarCfg.hiddenBuiltins.Add(key);
                try { sidebarCfg.Save(SidebarFile); } catch (IOException) { }
                PublishV30State();
                break;
            }
            case "sidebarSaveItem":
            {
                string id = arg.TryGetProperty("id", out var iEl) ? (iEl.GetString() ?? "").Trim() : "";
                string title = arg.TryGetProperty("title", out var tEl) ? (tEl.GetString() ?? "").Trim() : "";
                string url = arg.TryGetProperty("url", out var uEl) ? (uEl.GetString() ?? "").Trim() : "";
                string icon = arg.TryGetProperty("icon", out var icEl) ? (icEl.GetString() ?? "globe") : "globe";
                string color = arg.TryGetProperty("color", out var cEl) ? (cEl.GetString() ?? "#8774e1") : "#8774e1";
                string mode = arg.TryGetProperty("mode", out var mEl) ? (mEl.GetString() ?? "panel") : "panel";
                if (!Web(url)) { Notify("Введите корректный адрес (https://...)."); return; }
                if (title.Length == 0) title = Uri.TryCreate(url, UriKind.Absolute, out var uu) ? uu.Host : "Сайт";
                var existing = sidebarCfg.customItems.FirstOrDefault(x => x.id == id);
                if (existing != null)
                {
                    existing.title = title; existing.url = url; existing.icon = icon;
                    existing.color = color; existing.mode = mode == "tab" ? "tab" : "panel";
                }
                else
                {
                    sidebarCfg.customItems.Add(new SidebarCustomItem
                    {
                        title = title, url = url, icon = icon, color = color,
                        mode = mode == "tab" ? "tab" : "panel"
                    });
                }
                try { sidebarCfg.Save(SidebarFile); } catch (IOException) { }
                PublishV30State();
                break;
            }
            case "sidebarDeleteItem":
            {
                string id = arg.TryGetProperty("id", out var iEl) ? iEl.GetString() ?? "" : "";
                sidebarCfg.customItems.RemoveAll(x => x.id == id);
                DisposeWebPanel(id);
                try { sidebarCfg.Save(SidebarFile); } catch (IOException) { }
                PublishV30State();
                break;
            }
            case "sidebarMoveItem":
            {
                string id = arg.TryGetProperty("id", out var iEl) ? iEl.GetString() ?? "" : "";
                int dir = arg.TryGetProperty("dir", out var dEl) ? dEl.GetInt32() : 0;
                int idx = sidebarCfg.customItems.FindIndex(x => x.id == id);
                int dst = idx + dir;
                if (idx >= 0 && dst >= 0 && dst < sidebarCfg.customItems.Count)
                {
                    (sidebarCfg.customItems[idx], sidebarCfg.customItems[dst]) = (sidebarCfg.customItems[dst], sidebarCfg.customItems[idx]);
                    try { sidebarCfg.Save(SidebarFile); } catch (IOException) { }
                    PublishV30State();
                }
                break;
            }

            // --- Web Panels ---
            case "wpToggle":
            {
                string id = arg.TryGetProperty("id", out var iEl) ? iEl.GetString() ?? "" : "";
                _ = OpenWebPanelAsync(id);
                break;
            }
            case "wpClose":
                activeWebPanelId = "";
                Place();
                PublishV30State();
                break;
            case "wpResize":
                if (arg.TryGetProperty("width", out var wEl))
                {
                    sidebarCfg.panelWidth = Math.Clamp(wEl.GetInt32(), 340, 620);
                    try { sidebarCfg.Save(SidebarFile); } catch (IOException) { }
                    Place();
                }
                break;
            case "wpBack":
                if (webPanelViews.TryGetValue(activeWebPanelId, out var bv) && bv.CoreWebView2?.CanGoBack == true)
                    bv.CoreWebView2.GoBack();
                break;
            case "wpReload":
                if (webPanelViews.TryGetValue(activeWebPanelId, out var rv))
                    rv.CoreWebView2?.Reload();
                break;
            case "wpMute":
                webPanelMuted = !webPanelMuted;
                if (webPanelViews.TryGetValue(activeWebPanelId, out var mv) && mv.CoreWebView2 != null)
                    mv.CoreWebView2.IsMuted = webPanelMuted;
                PublishV30State();
                break;
            case "wpOpenTab":
                if (sidebarCfg.customItems.FirstOrDefault(x => x.id == activeWebPanelId) is { } wpi)
                {
                    NewTab(wpi.url);
                    activeWebPanelId = "";
                    Place();
                    PublishV30State();
                }
                break;

            // --- Screenshot Annotator ---
            case "annotCopy":
                if (arg.TryGetProperty("dataUrl", out var cd))
                    BeginInvoke(() => CopyAnnotatedPng(cd.GetString() ?? ""));
                break;
            case "annotSave":
                if (arg.TryGetProperty("dataUrl", out var sd))
                    BeginInvoke(() => SaveAnnotatedPng(sd.GetString() ?? ""));
                break;

            // --- Audio EQ Presets ---
            case "eqPreset":
                _ = ApplyAudioEqPresetAsync(arg.Clone());
                break;

            // --- Quick Snippets & Clipboard ---
            case "snippetSave":
            {
                string label = arg.TryGetProperty("label", out var lEl) ? (lEl.GetString() ?? "").Trim() : "";
                string text = arg.TryGetProperty("text", out var txEl) ? (txEl.GetString() ?? "") : "";
                if (label.Length == 0 || text.Length == 0) return;
                quickSnippetsCfg.items.Add(new QuickSnippet { label = label, text = text });
                try { quickSnippetsCfg.Save(QuickSnippetsFile); } catch (IOException) { }
                PublishV30State();
                break;
            }
            case "snippetDelete":
            {
                string id = arg.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "" : "";
                quickSnippetsCfg.items.RemoveAll(x => x.id == id);
                try { quickSnippetsCfg.Save(QuickSnippetsFile); } catch (IOException) { }
                PublishV30State();
                break;
            }
            case "snippetTrack":
                if (arg.TryGetProperty("enabled", out var en))
                {
                    quickSnippetsCfg.trackClipboard = en.GetBoolean();
                    try { quickSnippetsCfg.Save(QuickSnippetsFile); } catch (IOException) { }
                    PublishV30State();
                }
                break;
            case "copyText":
                if (arg.TryGetProperty("text", out var cp) && cp.GetString() is { Length: > 0 } txt)
                {
                    try { Clipboard.SetText(txt); Notify("Скопировано в буфер обмена."); }
                    catch (ExternalException) { Notify("Буфер обмена занят."); }
                }
                break;

            // --- Custom Hotkeys ---
            case "hotkeySet":
            {
                string cmd = arg.TryGetProperty("cmd", out var cEl) ? (cEl.GetString() ?? "").Trim() : "";
                string keys = arg.TryGetProperty("keys", out var kEl) ? (kEl.GetString() ?? "").Trim() : "";
                if (cmd.Length == 0) return;
                if (keys.Length == 0) customHotkeys.Remove(cmd);
                else customHotkeys[cmd] = keys;
                SaveHotkeys();
                PublishV30State();
                break;
            }
            case "hotkeyResetAll":
                customHotkeys.Clear();
                SaveHotkeys();
                PublishV30State();
                Notify("Горячие клавиши сброшены по умолчанию.");
                break;
        }
    }

    static byte[]? DecodePngDataUrl(string dataUrl)
    {
        const string prefix = "data:image/png;base64,";
        if (!dataUrl.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) return null;
        try { return Convert.FromBase64String(dataUrl[prefix.Length..]); }
        catch (FormatException) { return null; }
    }

    void CopyAnnotatedPng(string dataUrl)
    {
        var bytes = DecodePngDataUrl(dataUrl);
        if (bytes == null) return;
        try
        {
            using var ms = new MemoryStream(bytes);
            using var bmp = new Bitmap(ms);
            Clipboard.SetImage(bmp);
            Notify($"Скриншот ({bmp.Width}×{bmp.Height}) скопирован в буфер обмена.");
        }
        catch (Exception ex) { Notify("Не удалось скопировать скриншот: " + ex.Message); }
    }

    void SaveAnnotatedPng(string dataUrl)
    {
        var bytes = DecodePngDataUrl(dataUrl);
        if (bytes == null) return;
        using var dlg = new SaveFileDialog
        {
            Title = "Сохранить скриншот",
            Filter = "PNG изображение|*.png",
            FileName = $"klever-shot-{DateTime.Now:yyyyMMdd-HHmmss}.png"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            File.WriteAllBytes(dlg.FileName, bytes);
            Notify("Скриншот сохранён.");
        }
        catch (Exception ex) { Notify("Ошибка сохранения PNG: " + ex.Message); }
    }

    async Task ApplyAudioEqPresetAsync(JsonElement arg)
    {
        string preset = arg.TryGetProperty("preset", out var pEl) ? (pEl.GetString() ?? "flat") : "flat";
        Tab? target = selected;
        if (arg.TryGetProperty("tabId", out var tid))
            target = tabs.Find(t => t.Id == tid.GetInt32()) ?? selected;
        if (target?.View?.CoreWebView2 is not { } page) return;

        var (low, mid, high, comp) = preset switch
        {
            "voice" => (-2, 5, 2, false),
            "music" => (3, -1, 3, false),
            "bass" => (7, -1, 1, false),
            "night" => (-2, 1, -2, true),
            "game" => (4, 2, 4, false),
            _ => (0, 0, 0, false)
        };
        string js = $$"""
        (()=>{try{
          const media=document.querySelector('video,audio');
          if(!media)return 'none';
          const g=window.__klvEq||(window.__klvEq={});
          if(!g.ctx){
            const AC=window.AudioContext||window.webkitAudioContext;
            if(!AC)return 'no-ac';
            g.ctx=new AC();
            g.src=g.ctx.createMediaElementSource(media);
            g.low=g.ctx.createBiquadFilter();g.low.type='lowshelf';g.low.frequency.value=220;
            g.mid=g.ctx.createBiquadFilter();g.mid.type='peaking';g.mid.frequency.value=1400;g.mid.Q.value=1;
            g.high=g.ctx.createBiquadFilter();g.high.type='highshelf';g.high.frequency.value=4500;
            g.comp=g.ctx.createDynamicsCompressor();
            g.src.connect(g.low);g.low.connect(g.mid);g.mid.connect(g.high);g.high.connect(g.comp);g.comp.connect(g.ctx.destination);
          }
          if(g.ctx.state==='suspended')g.ctx.resume().catch(()=>{});
          g.low.gain.value={{low}};g.mid.gain.value={{mid}};g.high.gain.value={{high}};
          g.comp.threshold.value={{(comp ? -24 : 0)}};g.comp.ratio.value={{(comp ? 6 : 1)}};
          return 'ok';
        }catch(e){return 'cors';} })()
        """;
        try
        {
            string res = await page.ExecuteScriptAsync(js);
            if (res.Contains("cors")) Notify("Эквалайзер недоступен для этого потока (CORS).");
        }
        catch { }
    }
}
