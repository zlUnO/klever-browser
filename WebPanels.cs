using System.Buffers.Binary;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Klever;

// Хранение конфигурации

static class V30Storage
{
    static readonly JsonSerializerOptions Options = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true,
        MaxDepth = 32
    };

    public static T Load<T>(string path) where T : class, new()
    {
        try
        {
            if (!File.Exists(path))
                return new();

            using var stream = new FileStream(
                path,
                FileMode.Open,
                FileAccess.Read,
                FileShare.ReadWrite | FileShare.Delete
            );

            return JsonSerializer.Deserialize<T>(stream, Options) ?? new();
        }
        catch (JsonException)
        {
            try
            {
                string backup = path + ".broken-" +
                    DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff");

                File.Move(path, backup);
            }
            catch (Exception ex) when (
                ex is IOException or UnauthorizedAccessException)
            {
            }
        }
        catch (Exception ex) when (
            ex is IOException or UnauthorizedAccessException)
        {
        }

        return new();
    }

    public static void Save<T>(string path, T value)
    {
        string fullPath = Path.GetFullPath(path);

        Directory.CreateDirectory(
            Path.GetDirectoryName(fullPath) ?? "."
        );

        string temp = fullPath + "." +
            Guid.NewGuid().ToString("N") + ".tmp";

        try
        {
            using (var stream = new FileStream(
                temp,
                FileMode.CreateNew,
                FileAccess.Write,
                FileShare.None))
            {
                JsonSerializer.Serialize(stream, value, Options);
                stream.Flush(true);
            }

            File.Move(temp, fullPath, true);
        }
        finally
        {
            try
            {
                if (File.Exists(temp))
                    File.Delete(temp);
            }
            catch (Exception ex) when (
                ex is IOException or UnauthorizedAccessException)
            {
            }
        }
    }
}

sealed class SidebarCustomItem
{
    public string id { get; set; } =
        "sb-" + Guid.NewGuid().ToString("N")[..12];

    public string title { get; set; } = "";
    public string url { get; set; } = "";
    public string icon { get; set; } = "globe";
    public string color { get; set; } = "#8774e1";
    public string mode { get; set; } = "panel";
    public bool hidden { get; set; } = false;
}

sealed class SidebarConfig
{
    public List<string> hiddenBuiltins { get; set; } = [];
    public List<SidebarCustomItem> customItems { get; set; } = [];

    public int panelWidth { get; set; } = 420;

    public static SidebarConfig Load(string path) =>
        V30Storage.Load<SidebarConfig>(path);

    public void Save(string path) =>
        V30Storage.Save(path, this);
}

sealed class QuickSnippet
{
    public string id { get; set; } =
        "sn-" + Guid.NewGuid().ToString("N")[..12];

    public string label { get; set; } = "";
    public string text { get; set; } = "";
}

sealed class QuickSnippetsConfig
{
    public bool trackClipboard { get; set; } = false;

    public List<QuickSnippet> items { get; set; } = [];

    public static QuickSnippetsConfig Load(string path) =>
        V30Storage.Load<QuickSnippetsConfig>(path);

    public void Save(string path) =>
        V30Storage.Save(path, this);
}

sealed partial class Browser
{
    const int V30MinPanelWidth = 340;
    const int V30MaxPanelWidth = 620;
    const int V30PanelHeaderHeight = 40;

    const int V30MaxCachedPanels = 3;
    const int V30MaxSidebarItems = 50;
    const int V30MaxSnippets = 500;

    const int V30MaxSnippetLength = 10000;
    const int V30MaxPngBytes = 64 * 1024 * 1024;
    const long V30MaxImagePixels = 32_000_000;

    SidebarConfig sidebarCfg = new();
    QuickSnippetsConfig quickSnippetsCfg = new();

    Dictionary<string, string> customHotkeys =
        new(StringComparer.OrdinalIgnoreCase);

    readonly Dictionary<string, WebView2> webPanelViews =
        new(StringComparer.OrdinalIgnoreCase);

    readonly Dictionary<string, long> v30PanelUsage =
        new(StringComparer.OrdinalIgnoreCase);

    readonly HashSet<WebView2> v30InitializingPanels = [];

    string activeWebPanelId = "";

    bool webPanelMuted;
    bool v30ImageBusy;

    long v30UsageCounter;

    string SidebarFile =>
        Path.Combine(profile, "sidebar.json");

    string QuickSnippetsFile =>
        Path.Combine(profile, "snippets.json");

    string HotkeysFile =>
        Path.Combine(profile, "hotkeys.json");

    static readonly HashSet<string> V30BuiltinKeys =
        new(StringComparer.Ordinal)
        {
            "home",
            "bookmarks",
            "history",
            "downloads",
            "extensions",
            "vpn",
            "shield",
            "vault",
            "ai",
            "game",
            "theme",
            "settings"
        };

    static readonly Dictionary<string, string> V30DefaultHotkeys =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["newTab"] = "Ctrl+T",
            ["closeTab"] = "Ctrl+W",
            ["reopenTab"] = "Ctrl+Shift+T",
            ["cmdPalette"] = "Ctrl+K",
            ["reader"] = "Ctrl+Alt+R",
            ["gameMode"] = "Ctrl+Shift+G",
            ["vtabs"] = "Ctrl+Alt+V",
            ["vault"] = "Ctrl+Shift+P",
            ["downloads"] = "Ctrl+J",
            ["history"] = "Ctrl+H",
            ["bookmarks"] = "Ctrl+Shift+B",
            ["screenshot"] = "Ctrl+Shift+S",
            ["reload"] = "Ctrl+R",
            ["find"] = "Ctrl+F"
        };

    // Инициализация

    void InitV30()
    {
        sidebarCfg = SidebarConfig.Load(SidebarFile);
        quickSnippetsCfg = QuickSnippetsConfig.Load(QuickSnippetsFile);

        sidebarCfg.hiddenBuiltins ??= [];
        sidebarCfg.customItems ??= [];
        quickSnippetsCfg.items ??= [];

        sidebarCfg.panelWidth = Math.Clamp(
            sidebarCfg.panelWidth,
            V30MinPanelWidth,
            V30MaxPanelWidth
        );

        sidebarCfg.hiddenBuiltins = sidebarCfg.hiddenBuiltins
            .Where(x => x != null && V30BuiltinKeys.Contains(x))
            .Distinct(StringComparer.Ordinal)
            .ToList();

        var sidebarIds = new HashSet<string>(
            StringComparer.OrdinalIgnoreCase
        );

        var validItems = new List<SidebarCustomItem>();

        foreach (var item in sidebarCfg.customItems)
        {
            if (item == null ||
                !V30TryWebUrl(item.url, out var uri))
            {
                continue;
            }

            if (string.IsNullOrWhiteSpace(item.id) ||
                item.id.Length > 100 ||
                !sidebarIds.Add(item.id))
            {
                item.id = "sb-" + Guid.NewGuid().ToString("N")[..12];
                sidebarIds.Add(item.id);
            }

            item.title = V30Limit(
                string.IsNullOrWhiteSpace(item.title)
                    ? uri.Host
                    : item.title.Trim(),
                100
            );

            item.url = uri.AbsoluteUri;
            item.mode = item.mode == "tab" ? "tab" : "panel";
            item.color = V30Color(item.color);
            item.icon = V30Icon(item.icon);

            validItems.Add(item);
        }

        sidebarCfg.customItems = validItems;

        var snippetIds = new HashSet<string>(
            StringComparer.OrdinalIgnoreCase
        );

        quickSnippetsCfg.items = quickSnippetsCfg.items
            .Where(item =>
                item != null &&
                !string.IsNullOrWhiteSpace(item.label) &&
                !string.IsNullOrWhiteSpace(item.text))
            .ToList();

        foreach (var snippet in quickSnippetsCfg.items)
        {
            if (string.IsNullOrWhiteSpace(snippet.id) ||
                snippet.id.Length > 100 ||
                !snippetIds.Add(snippet.id))
            {
                snippet.id = "sn-" +
                    Guid.NewGuid().ToString("N")[..12];

                snippetIds.Add(snippet.id);
            }
        }

        customHotkeys = LoadHotkeys();
    }

    // Проверка входящих данных

    static string V30String(JsonElement arg, string key)
    {
        if (arg.ValueKind != JsonValueKind.Object)
            return "";

        return arg.TryGetProperty(key, out var value) &&
               value.ValueKind == JsonValueKind.String
            ? value.GetString() ?? ""
            : "";
    }

    static bool V30Int(
        JsonElement arg,
        string key,
        out int result)
    {
        result = 0;

        return arg.ValueKind == JsonValueKind.Object &&
               arg.TryGetProperty(key, out var value) &&
               value.ValueKind == JsonValueKind.Number &&
               value.TryGetInt32(out result);
    }

    static string V30Limit(string value, int max)
    {
        if (value.Length <= max)
            return value;

        int length = max;

        if (length > 0 && char.IsHighSurrogate(value[length - 1]))
            length--;

        return value[..length];
    }

    static string V30Color(string? value)
    {
        return value is { Length: 7 } &&
               value[0] == '#' &&
               value.AsSpan(1).ToString().All(Uri.IsHexDigit)
            ? value
            : "#8774e1";
    }

    static string V30Icon(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) ||
            value.Length > 40)
        {
            return "globe";
        }

        return value.All(c =>
            char.IsAsciiLetterOrDigit(c) ||
            c is '-' or '_')
            ? value
            : "globe";
    }

    static bool V30TryWebUrl(
        string? value,
        out Uri uri)
    {
        uri = null!;

        if (string.IsNullOrWhiteSpace(value) ||
            value.Length > 4096 ||
            value.Any(char.IsControl))
        {
            return false;
        }

        if (!Uri.TryCreate(
            value.Trim(),
            UriKind.Absolute,
            out var parsed))
        {
            return false;
        }

        if (parsed.Scheme != Uri.UriSchemeHttp &&
            parsed.Scheme != Uri.UriSchemeHttps)
        {
            return false;
        }

        if (string.IsNullOrWhiteSpace(parsed.Host) ||
            !string.IsNullOrEmpty(parsed.UserInfo))
        {
            return false;
        }

        uri = parsed;
        return true;
    }

    // Сохранение конфигурации

    bool V30SaveSidebar(SidebarConfig next)
    {
        try
        {
            next.Save(SidebarFile);
            sidebarCfg = next;

            return true;
        }
        catch (Exception ex) when (
            ex is IOException or UnauthorizedAccessException)
        {
            Notify("Не удалось сохранить настройки боковой панели.");

            PublishV30State();
            return false;
        }
    }

    SidebarConfig V30CopySidebar()
    {
        return new SidebarConfig
        {
            panelWidth = sidebarCfg.panelWidth,
            hiddenBuiltins = [.. sidebarCfg.hiddenBuiltins],
            customItems = sidebarCfg.customItems.Select(x => new SidebarCustomItem
            {
                id = x.id,
                title = x.title,
                url = x.url,
                icon = x.icon,
                color = x.color,
                mode = x.mode,
                hidden = x.hidden
            }).ToList()
        };
    }

    bool V30SaveSnippets(QuickSnippetsConfig next)
    {
        try
        {
            next.Save(QuickSnippetsFile);
            quickSnippetsCfg = next;

            return true;
        }
        catch (Exception ex) when (
            ex is IOException or UnauthorizedAccessException)
        {
            Notify("Не удалось сохранить сниппеты.");

            PublishV30State();
            return false;
        }
    }

    Dictionary<string, string> LoadHotkeys()
    {
        var raw = V30Storage.Load<Dictionary<string, string>>(
            HotkeysFile
        );

        var result = new Dictionary<string, string>(
            StringComparer.OrdinalIgnoreCase
        );

        foreach (var pair in raw)
        {
            if (!V30DefaultHotkeys.ContainsKey(pair.Key))
                continue;

            string? normalized = V30NormalizeHotkey(pair.Value);

            if (normalized == null)
                continue;

            string command = V30DefaultHotkeys.Keys.First(
                key => string.Equals(
                    key,
                    pair.Key,
                    StringComparison.OrdinalIgnoreCase
                )
            );

            result[command] = normalized;
        }

        return result;
    }

    void SaveHotkeys()
    {
        try
        {
            V30Storage.Save(HotkeysFile, customHotkeys);
        }
        catch (Exception ex) when (
            ex is IOException or UnauthorizedAccessException)
        {
            customHotkeys = LoadHotkeys();

            Notify("Не удалось сохранить горячие клавиши.");
        }
    }

    void PublishV30State()
    {
        if (exiting || IsDisposed || Disposing)
            return;

        Send(new
        {
            sidebar = sidebarCfg,
            activeWebPanelId,
            webPanelMuted,
            quickSnippets = quickSnippetsCfg,
            hotkeys = customHotkeys
        });
    }

    // Управление веб-панелями

    bool V30PanelAlive(string id, WebView2 view)
    {
        return !exiting &&
               !IsDisposed &&
               !Disposing &&
               !view.IsDisposed &&
               webPanelViews.TryGetValue(id, out var current) &&
               ReferenceEquals(view, current);
    }

    static void V30SetPanelMuted(WebView2 view, bool muted)
    {
        if (view.IsDisposed)
            return;

        try
        {
            if (view.CoreWebView2 is { } core &&
                core.IsMuted != muted)
            {
                core.IsMuted = muted;
            }
        }
        catch (Exception ex) when (
            ex is COMException or InvalidOperationException)
        {
        }
    }

    void V30SyncPanelAudio()
    {
        foreach (var pair in webPanelViews)
        {
            bool active = string.Equals(
                pair.Key,
                activeWebPanelId,
                StringComparison.OrdinalIgnoreCase
            );

            V30SetPanelMuted(
                pair.Value,
                !active || webPanelMuted || full
            );
        }
    }

    void V30TouchPanel(string id)
    {
        v30PanelUsage[id] = ++v30UsageCounter;
    }

    void V30TrimPanelCache()
    {
        while (webPanelViews.Count > V30MaxCachedPanels)
        {
            string? victim = webPanelViews.Keys
                .Where(id => !string.Equals(
                    id,
                    activeWebPanelId,
                    StringComparison.OrdinalIgnoreCase
                ))
                .OrderBy(id =>
                    v30PanelUsage.TryGetValue(id, out var usage)
                        ? usage
                        : 0)
                .FirstOrDefault();

            if (victim == null)
                break;

            V30RemovePanel(victim);
        }
    }

    void V30RemovePanel(string id)
    {
        v30PanelUsage.Remove(id);

        if (!webPanelViews.Remove(id, out var view))
            return;

        v30InitializingPanels.Remove(view);

        try
        {
            if (!view.IsDisposed)
            {
                V30SetPanelMuted(view, true);

                view.Visible = false;
                Controls.Remove(view);
                view.Dispose();
            }
        }
        catch (Exception ex) when (
            ex is COMException or InvalidOperationException)
        {
            try
            {
                view.Dispose();
            }
            catch (Exception disposeError) when (
                disposeError is COMException or InvalidOperationException)
            {
            }
        }
    }

    void ShutdownWebPanels()
    {
        activeWebPanelId = "";

        foreach (string id in webPanelViews.Keys.ToArray())
            V30RemovePanel(id);

        webPanelViews.Clear();
        v30PanelUsage.Clear();
        v30InitializingPanels.Clear();
    }

    void DisposeWebPanel(string id)
    {
        if (string.Equals(
            activeWebPanelId,
            id,
            StringComparison.OrdinalIgnoreCase))
        {
            activeWebPanelId = "";
        }

        V30RemovePanel(id);

        if (!exiting && !IsDisposed && !Disposing)
            Place();
    }

    void V30ClosePanel()
    {
        activeWebPanelId = "";

        V30SyncPanelAudio();

        if (!exiting && !IsDisposed)
        {
            Place();
            PublishV30State();
        }
    }

    // Единый расчёт ширины для Place и основной страницы.

    int V30PanelWidthPx(int totalWidth)
    {
        if (totalWidth <= 0)
            return 0;

        int requested = Px(Math.Clamp(
            sidebarCfg.panelWidth,
            V30MinPanelWidth,
            V30MaxPanelWidth
        ));

        int minimum = Px(320);
        int pageReserve = Px(240);

        int available = Math.Max(
            0,
            totalWidth - pageReserve
        );

        // На очень узком окне не выходим за его границы.
        if (available < minimum)
            return Math.Min(totalWidth, minimum);

        return Math.Min(requested, available);
    }

    int WebPanelOffsetPx(int totalWidth)
    {
        if (full ||
            string.IsNullOrEmpty(activeWebPanelId) ||
            !webPanelViews.TryGetValue(activeWebPanelId, out var view) ||
            view.IsDisposed)
        {
            return 0;
        }

        return V30PanelWidthPx(totalWidth);
    }

    void PlaceWebPanel(Rectangle contentRect)
    {
        int width = V30PanelWidthPx(contentRect.Width);
        int headerHeight = Px(V30PanelHeaderHeight);

        foreach (var pair in webPanelViews.ToArray())
        {
            var view = pair.Value;

            if (view.IsDisposed)
                continue;

            bool active =
                !full &&
                width > 0 &&
                contentRect.Height > headerHeight &&
                string.Equals(
                    pair.Key,
                    activeWebPanelId,
                    StringComparison.OrdinalIgnoreCase
                );

            if (!active)
            {
                if (view.Visible)
                    view.Visible = false;

                V30SetPanelMuted(view, true);
                continue;
            }

            var bounds = new Rectangle(
                contentRect.Left,
                contentRect.Top + headerHeight,
                width,
                contentRect.Height - headerHeight
            );

            if (view.Bounds != bounds)
                view.Bounds = bounds;

            if (!view.Visible)
                view.Visible = true;

            V30SetPanelMuted(view, webPanelMuted);

            if (view.Parent == this &&
                Controls.GetChildIndex(view) != 0)
            {
                view.BringToFront();
            }
        }
    }

    async Task OpenWebPanelAsync(string id)
    {
        if (exiting ||
            IsDisposed ||
            Disposing ||
            string.IsNullOrWhiteSpace(id))
        {
            return;
        }

        if (string.Equals(
            activeWebPanelId,
            id,
            StringComparison.OrdinalIgnoreCase))
        {
            V30ClosePanel();
            return;
        }

        var item = sidebarCfg.customItems.FirstOrDefault(
            x => string.Equals(
                x.id,
                id,
                StringComparison.OrdinalIgnoreCase
            )
        );

        if (item == null || !V30TryWebUrl(item.url, out var uri))
        {
            Notify("Не удалось определить адрес веб-панели.");
            return;
        }

        if (item.mode == "tab")
        {
            NewTab(uri.AbsoluteUri);
            return;
        }

        id = item.id;
        activeWebPanelId = id;

        V30TouchPanel(id);

        if (!webPanelViews.TryGetValue(id, out var view) ||
            view.IsDisposed)
        {
            V30RemovePanel(id);

            view = new WebView2
            {
                DefaultBackgroundColor = BackColor,
                Visible = false,
                TabStop = true,
                Margin = Padding.Empty
            };

            webPanelViews[id] = view;

            Controls.Add(view);

            V30TouchPanel(id);
            V30TrimPanelCache();
        }

        V30SyncPanelAudio();

        Place();
        PublishV30State();

        if (view.CoreWebView2 != null ||
            !v30InitializingPanels.Add(view))
        {
            return;
        }

        try
        {
            await startupFilter.Task;

            if (!V30PanelAlive(id, view))
                return;

            await view.EnsureCoreWebView2Async(engine);

            if (!V30PanelAlive(id, view))
                return;

            var core = view.CoreWebView2;

            if (core == null)
                throw new InvalidOperationException(
                    "WebView2 не был инициализирован."
                );

            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsStatusBarEnabled = false;

            // Веб-панелям не требуется доступ к сообщениям оболочки.
            core.Settings.IsWebMessageEnabled = false;

            core.IsMuted =
                webPanelMuted ||
                full ||
                activeWebPanelId != id;

            core.NavigationStarting += (_, e) =>
            {
                if (!V30PanelAlive(id, view))
                {
                    e.Cancel = true;
                    return;
                }

                if (e.Uri == "about:blank")
                    return;

                if (!V30TryWebUrl(e.Uri, out var _ignored))
                    e.Cancel = true;
            };

            core.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;

                if (!V30PanelAlive(id, view) ||
                    !e.IsUserInitiated)
                {
                    return;
                }

                if (V30TryWebUrl(e.Uri, out var destination))
                    NewTab(destination.AbsoluteUri);
            };

            core.ProcessFailed += (_, e) =>
            {
                if (e.ProcessFailedKind !=
                        CoreWebView2ProcessFailedKind.BrowserProcessExited &&
                    e.ProcessFailedKind !=
                        CoreWebView2ProcessFailedKind.RenderProcessExited)
                {
                    return;
                }

                if (!V30PanelAlive(id, view) || !IsHandleCreated)
                    return;

                try
                {
                    BeginInvoke(new Action(() =>
                    {
                        if (!V30PanelAlive(id, view))
                            return;

                        bool wasActive = activeWebPanelId == id;

                        DisposeWebPanel(id);

                        if (wasActive)
                            Notify("Веб-панель завершила работу. Откройте её повторно.");

                        PublishV30State();
                    }));
                }
                catch (InvalidOperationException)
                {
                }
            };

            core.Navigate(uri.AbsoluteUri);
        }
        catch (Exception ex) when (
            ex is COMException or
            InvalidOperationException or
            ArgumentException or
            OperationCanceledException or
            WebView2RuntimeNotFoundException)
        {
            if (V30PanelAlive(id, view))
            {
                bool wasActive = activeWebPanelId == id;

                DisposeWebPanel(id);

                if (wasActive)
                    Notify("Не удалось открыть веб-панель: " + ex.Message);
            }
        }
        finally
        {
            v30InitializingPanels.Remove(view);
        }

        if (!exiting && !IsDisposed && !Disposing)
        {
            Place();
            PublishV30State();
        }
    }

    void V30PanelCommand(string action)
    {
        if (string.IsNullOrEmpty(activeWebPanelId) ||
            !webPanelViews.TryGetValue(activeWebPanelId, out var view) ||
            view.IsDisposed)
        {
            return;
        }

        try
        {
            var core = view.CoreWebView2;

            switch (action)
            {
                case "wpBack":
                    if (core?.CanGoBack == true)
                        core.GoBack();
                    break;

                case "wpReload":
                    core?.Reload();
                    break;

                case "wpMute":
                    webPanelMuted = !webPanelMuted;

                    V30SyncPanelAudio();
                    PublishV30State();
                    break;

                case "wpOpenTab":
                {
                    string? url = core?.Source;

                    if (!V30TryWebUrl(url, out var current))
                    {
                        var item = sidebarCfg.customItems
                            .FirstOrDefault(x => x.id == activeWebPanelId);

                        if (!V30TryWebUrl(item?.url, out current))
                        {
                            Notify("Не удалось определить адрес страницы.");
                            return;
                        }
                    }

                    V30ClosePanel();
                    NewTab(current.AbsoluteUri);
                    break;
                }
            }
        }
        catch (Exception ex) when (
            ex is COMException or InvalidOperationException)
        {
            Notify("Веб-панель временно недоступна.");
        }
    }

    // Настройка боковой панели

    void V30SaveSidebarItem(JsonElement arg)
    {
        string id = V30String(arg, "id").Trim();
        string title = V30String(arg, "title").Trim();
        string url = V30String(arg, "url").Trim();

        string mode = V30String(arg, "mode") == "tab"
            ? "tab"
            : "panel";

        if (!V30TryWebUrl(url, out var uri))
        {
            Notify("Введите корректный адрес сайта.");
            return;
        }

        url = uri.AbsoluteUri;

        if (title.Length == 0)
            title = uri.Host;

        title = V30Limit(title, 100);

        var next = V30CopySidebar();

        int index = next.customItems.FindIndex(x =>
            string.Equals(
                x.id,
                id,
                StringComparison.OrdinalIgnoreCase
            )
        );

        var existing = index >= 0
            ? next.customItems[index]
            : null;

        if (id.Length > 0 && existing == null)
        {
            Notify("Этот пункт уже не существует.");
            return;
        }

        if (existing == null &&
            next.customItems.Count >= V30MaxSidebarItems)
        {
            Notify($"Можно добавить до {V30MaxSidebarItems} сайтов.");
            return;
        }

        bool duplicate = next.customItems.Any(item =>
            !string.Equals(
                item.id,
                id,
                StringComparison.OrdinalIgnoreCase
            ) &&
            item.mode == mode &&
            string.Equals(
                item.url,
                url,
                StringComparison.Ordinal
            )
        );

        if (duplicate)
        {
            Notify("Этот сайт уже добавлен.");
            return;
        }

        var item = new SidebarCustomItem
        {
            title = title,
            url = url,
            mode = mode,
            icon = V30Icon(V30String(arg, "icon")),
            color = V30Color(V30String(arg, "color"))
        };

        if (existing != null)
        {
            item.id = existing.id;
            item.hidden = arg.TryGetProperty("hidden", out var hidEl) && (hidEl.ValueKind is JsonValueKind.True or JsonValueKind.False) ? hidEl.GetBoolean() : existing.hidden;
            next.customItems[index] = item;
        }
        else
        {
            next.customItems.Add(item);
        }

        if (!V30SaveSidebar(next))
            return;

        // При изменении URL нельзя оставлять старый WebView.
        if (existing != null &&
            (existing.url != item.url || existing.mode != item.mode))
        {
            DisposeWebPanel(existing.id);
        }

        PublishV30State();

        Notify(existing == null
            ? "Сайт добавлен на боковую панель."
            : "Настройки сайта сохранены.");
    }

    void V30MoveSidebarItem(JsonElement arg)
    {
        string id = V30String(arg, "id");

        if (!V30Int(arg, "dir", out int direction) ||
            direction is not (-1 or 1))
        {
            return;
        }

        var next = V30CopySidebar();

        int index = next.customItems.FindIndex(x => x.id == id);
        int destination = index + direction;

        if (index < 0 ||
            destination < 0 ||
            destination >= next.customItems.Count)
        {
            return;
        }

        (next.customItems[index], next.customItems[destination]) =
            (next.customItems[destination], next.customItems[index]);

        if (V30SaveSidebar(next))
            PublishV30State();
    }

    // Сниппеты

    void V30SnippetSave(JsonElement arg)
    {
        string label = V30String(arg, "label").Trim();
        string text = V30String(arg, "text");

        if (string.IsNullOrWhiteSpace(label) ||
            string.IsNullOrWhiteSpace(text))
        {
            Notify("Заполните название и текст сниппета.");
            return;
        }

        if (label.Length > 80 ||
            text.Length > V30MaxSnippetLength)
        {
            Notify("Превышен допустимый размер сниппета.");
            return;
        }

        if (quickSnippetsCfg.items.Count >= V30MaxSnippets)
        {
            Notify($"Можно сохранить до {V30MaxSnippets} сниппетов.");
            return;
        }

        if (quickSnippetsCfg.items.Any(item =>
            item.label == label && item.text == text))
        {
            Notify("Такой сниппет уже существует.");
            return;
        }

        var next = new QuickSnippetsConfig
        {
            trackClipboard = quickSnippetsCfg.trackClipboard,
            items = [.. quickSnippetsCfg.items]
        };

        next.items.Add(new QuickSnippet
        {
            label = label,
            text = text
        });

        if (V30SaveSnippets(next))
        {
            PublishV30State();
            Notify("Сниппет сохранён.");
        }
    }

    void V30CopyText(string text)
    {
        if (string.IsNullOrEmpty(text))
            return;

        if (text.Length > 100_000)
        {
            Notify("Текст слишком большой для копирования.");
            return;
        }

        try
        {
            Clipboard.SetText(text, TextDataFormat.UnicodeText);

            Notify("Скопировано в буфер обмена.");
        }
        catch (Exception ex) when (
            ex is ExternalException or
            ThreadStateException or
            ArgumentException)
        {
            Notify("Буфер обмена недоступен. Попробуйте ещё раз.");
        }
    }

    // Горячие клавиши

    static string? V30NormalizeHotkey(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) ||
            value.Length > 80)
        {
            return null;
        }

        string[] parts = value.Split(
            '+',
            StringSplitOptions.TrimEntries
        );

        if (parts.Length is < 1 or > 4 ||
            parts.Any(string.IsNullOrEmpty))
        {
            return null;
        }

        bool ctrl = false;
        bool shift = false;
        bool alt = false;

        string key = "";

        foreach (string part in parts)
        {
            switch (part.ToUpperInvariant())
            {
                case "CTRL":
                case "CONTROL":
                    if (ctrl) return null;
                    ctrl = true;
                    break;

                case "SHIFT":
                    if (shift) return null;
                    shift = true;
                    break;

                case "ALT":
                    if (alt) return null;
                    alt = true;
                    break;

                default:
                    if (key.Length != 0)
                        return null;

                    key = part;
                    break;
            }
        }

        if (key.Length == 0)
            return null;

        if (key.Length == 1 &&
            char.IsAsciiLetterOrDigit(key[0]))
        {
            key = key.ToUpperInvariant();
        }
        else if (Regex.IsMatch(
            key,
            @"^F(?:[1-9]|1[0-9]|2[0-4])$",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
        {
            key = key.ToUpperInvariant();
        }
        else
        {
            key = key.ToUpperInvariant() switch
            {
                "SPACE" => "Space",
                "ENTER" => "Enter",
                "BACKSPACE" => "Backspace",
                "DELETE" => "Delete",
                "INSERT" => "Insert",
                "HOME" => "Home",
                "END" => "End",
                "PAGEUP" => "PageUp",
                "PAGEDOWN" => "PageDown",
                "UP" or "ARROWUP" => "Up",
                "DOWN" or "ARROWDOWN" => "Down",
                "LEFT" or "ARROWLEFT" => "Left",
                "RIGHT" or "ARROWRIGHT" => "Right",
                _ => ""
            };

            if (key.Length == 0)
                return null;
        }

        bool functionKey =
            key.Length >= 2 &&
            key[0] == 'F' &&
            int.TryParse(key[1..], out _);

        if (!ctrl && !alt && !functionKey)
            return null;

        var result = new List<string>(4);

        if (ctrl) result.Add("Ctrl");
        if (shift) result.Add("Shift");
        if (alt) result.Add("Alt");

        result.Add(key);

        string combination = string.Join("+", result);

        return combination switch
        {
            "Alt+F4" => null,
            "Ctrl+Alt+Delete" => null,
            _ => combination
        };
    }

    void V30SetHotkey(JsonElement arg)
    {
        string cmd = V30String(arg, "cmd").Trim();

        if (!V30DefaultHotkeys.TryGetValue(cmd, out var standard))
            return;

        if (!arg.TryGetProperty("keys", out var keysElement) ||
            keysElement.ValueKind != JsonValueKind.String)
        {
            return;
        }

        string raw = keysElement.GetString()?.Trim() ?? "";

        string? keys = raw.Length == 0
            ? standard
            : V30NormalizeHotkey(raw);

        if (keys == null)
        {
            Notify("Недопустимое сочетание клавиш.");
            PublishV30State();
            return;
        }

        foreach (var pair in V30DefaultHotkeys)
        {
            if (string.Equals(
                pair.Key,
                cmd,
                StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            string current = customHotkeys.TryGetValue(
                pair.Key,
                out var custom)
                ? custom
                : pair.Value;

            if (string.Equals(
                current,
                keys,
                StringComparison.OrdinalIgnoreCase))
            {
                Notify("Это сочетание уже используется другой командой.");

                PublishV30State();
                return;
            }
        }

        string canonical = V30DefaultHotkeys.Keys.First(key =>
            string.Equals(
                key,
                cmd,
                StringComparison.OrdinalIgnoreCase
            )
        );

        if (keys == standard)
            customHotkeys.Remove(canonical);
        else
            customHotkeys[canonical] = keys;

        SaveHotkeys();
        PublishV30State();
    }

    // Проверка и экспорт скриншотов

    static byte[]? DecodePngDataUrl(string dataUrl)
    {
        const string prefix = "data:image/png;base64,";

        if (string.IsNullOrEmpty(dataUrl) ||
            !dataUrl.StartsWith(
                prefix,
                StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        int length = dataUrl.Length - prefix.Length;

        if (length < 44 ||
            length > ((V30MaxPngBytes + 2L) / 3L) * 4L)
        {
            return null;
        }

        byte[] bytes;

        try
        {
            bytes = Convert.FromBase64String(
                dataUrl[prefix.Length..]
            );
        }
        catch (FormatException)
        {
            return null;
        }

        if (bytes.Length < 33 ||
            bytes.Length > V30MaxPngBytes)
        {
            return null;
        }

        ReadOnlySpan<byte> signature =
            [137, 80, 78, 71, 13, 10, 26, 10];

        if (!bytes.AsSpan(0, 8).SequenceEqual(signature))
            return null;

        if (BinaryPrimitives.ReadUInt32BigEndian(
                bytes.AsSpan(8, 4)) != 13 ||
            !bytes.AsSpan(12, 4).SequenceEqual("IHDR"u8))
        {
            return null;
        }

        uint width = BinaryPrimitives.ReadUInt32BigEndian(
            bytes.AsSpan(16, 4)
        );

        uint height = BinaryPrimitives.ReadUInt32BigEndian(
            bytes.AsSpan(20, 4)
        );

        if (width == 0 ||
            height == 0 ||
            width > 16384 ||
            height > 16384 ||
            (long)width * height > V30MaxImagePixels)
        {
            return null;
        }

        return bytes;
    }

    void CopyAnnotatedPng(string dataUrl)
    {
        _ = V30ExportPngAsync(dataUrl, true);
    }

    void SaveAnnotatedPng(string dataUrl)
    {
        _ = V30ExportPngAsync(dataUrl, false);
    }

    async Task V30ExportPngAsync(
        string dataUrl,
        bool copy)
    {
        if (v30ImageBusy || exiting || IsDisposed)
            return;

        v30ImageBusy = true;

        try
        {
            byte[]? bytes = await Task.Run(
                () => DecodePngDataUrl(dataUrl)
            );

            if (exiting || IsDisposed || Disposing)
                return;

            if (bytes == null)
            {
                Notify("Некорректное или слишком большое изображение.");
                return;
            }

            if (copy)
            {
                await V30CopyPngAsync(bytes);
                return;
            }

            using var dialog = new SaveFileDialog
            {
                Title = "Сохранить скриншот",
                Filter = "Изображение PNG (*.png)|*.png",
                DefaultExt = "png",
                AddExtension = true,
                OverwritePrompt = true,
                RestoreDirectory = true,
                CheckPathExists = true,

                FileName =
                    $"Klever-{DateTime.Now:yyyy-MM-dd_HH-mm-ss}.png"
            };

            if (dialog.ShowDialog(this) != DialogResult.OK)
                return;

            string file = dialog.FileName;

            await Task.Run(() =>
            {
                // Проверяем, что PNG действительно декодируется.
                using var stream = new MemoryStream(bytes, false);

                using var image = Image.FromStream(
                    stream,
                    false,
                    true
                );

                if (image.RawFormat.Guid != ImageFormat.Png.Guid)
                    throw new InvalidDataException("Некорректный формат.");

                string temp = file + "." +
                    Guid.NewGuid().ToString("N") + ".tmp";

                try
                {
                    File.WriteAllBytes(temp, bytes);
                    File.Move(temp, file, true);
                }
                finally
                {
                    try
                    {
                        if (File.Exists(temp))
                            File.Delete(temp);
                    }
                    catch (Exception ex) when (
                        ex is IOException or UnauthorizedAccessException)
                    {
                    }
                }
            });

            if (!exiting && !IsDisposed)
                Notify("Скриншот сохранён.");
        }
        catch (Exception ex) when (
            ex is IOException or
            UnauthorizedAccessException or
            ExternalException or
            ArgumentException or
            InvalidOperationException or
            OutOfMemoryException or
            NotSupportedException)
        {
            if (!exiting && !IsDisposed)
            {
                Notify(copy
                    ? "Не удалось скопировать скриншот."
                    : "Не удалось сохранить скриншот.");
            }
        }
        finally
        {
            v30ImageBusy = false;
        }
    }

    async Task V30CopyPngAsync(byte[] bytes)
    {
        using var bitmap = await Task.Run(() =>
        {
            using var stream = new MemoryStream(bytes, false);

            using var source = Image.FromStream(
                stream,
                false,
                true
            );

            if (source.RawFormat.Guid != ImageFormat.Png.Guid)
                throw new InvalidDataException("Некорректный PNG.");

            // Отдельный Bitmap не зависит от времени жизни MemoryStream.
            return new Bitmap(source);
        });

        if (exiting || IsDisposed || Disposing)
            return;

        for (int attempt = 0; attempt < 3; attempt++)
        {
            try
            {
                Clipboard.SetImage(bitmap);

                Notify(
                    $"Скриншот {bitmap.Width}×{bitmap.Height} скопирован."
                );

                return;
            }
            catch (ExternalException) when (attempt < 2)
            {
                await Task.Delay(100 * (attempt + 1));

                if (exiting || IsDisposed || Disposing)
                    return;
            }
        }
    }

    // Эквалайзер вкладок

    async Task ApplyAudioEqPresetAsync(JsonElement arg)
    {
        string preset = V30String(arg, "preset");

        if (preset is not (
            "flat" or
            "voice" or
            "music" or
            "bass" or
            "night" or
            "game"))
        {
            return;
        }

        Tab? target = selected;

        if (arg.TryGetProperty("tabId", out _))
        {
            if (!V30Int(arg, "tabId", out int tabId))
                return;

            target = tabs.Find(t => t.Id == tabId);
        }

        // Если нужная вкладка закрыта, не меняем звук другой.
        if (target?.View?.CoreWebView2 is not { } page)
            return;

        var (low, mid, high, compressor) = preset switch
        {
            "voice" => (-2, 5, 2, false),
            "music" => (3, -1, 3, false),
            "bass" => (7, -1, 1, false),
            "night" => (-2, 1, -2, true),
            "game" => (4, 2, 4, false),
            _ => (0, 0, 0, false)
        };

        string values = JsonSerializer.Serialize(new
        {
            low,
            mid,
            high,
            compressor,
            flat = preset == "flat"
        });

        string script = """
        (() => {
          try {
            const values = __KLEVER_EQ_VALUES__;

            const mediaList = Array.from(
              document.querySelectorAll('video,audio')
            );

            const media =
              mediaList.find(m =>
                !m.paused && !m.ended && !m.muted && m.volume > 0
              ) ||
              mediaList.find(m => !m.paused && !m.ended) ||
              mediaList.find(m => m.readyState >= 2) ||
              mediaList[0];

            if (!media) return 'none';

            const AC = window.AudioContext || window.webkitAudioContext;

            if (!AC) return 'unsupported';

            const root = window.__kleverV30Audio ||
              (window.__kleverV30Audio = {
                nodes: new WeakMap(),
                context: null
              });

            let graph = root.nodes.get(media);

            if (!graph && values.flat) return 'ok';

            if (!graph) {
              const sourceUrl = media.currentSrc || media.src || '';

              // Не подключаем заведомо недоступные междоменные потоки.
              if (sourceUrl && !media.crossOrigin) {
                try {
                  const url = new URL(sourceUrl, location.href);

                  if (
                    (url.protocol === 'http:' || url.protocol === 'https:') &&
                    url.origin !== location.origin
                  ) {
                    return 'cross-origin';
                  }
                } catch {
                  return 'source';
                }
              }

              if (!root.context || root.context.state === 'closed') {
                root.context = new AC();
              }

              const ctx = root.context;

              if (ctx.state === 'suspended') {
                ctx.resume().catch(() => {});

                if (ctx.state !== 'running') {
                  return 'suspended';
                }
              }

              const low = ctx.createBiquadFilter();
              const mid = ctx.createBiquadFilter();
              const high = ctx.createBiquadFilter();
              const comp = ctx.createDynamicsCompressor();
              const gain = ctx.createGain();

              low.type = 'lowshelf';
              low.frequency.value = 180;

              mid.type = 'peaking';
              mid.frequency.value = 1400;
              mid.Q.value = 1;

              high.type = 'highshelf';
              high.frequency.value = 5000;

              comp.threshold.value = 0;
              comp.ratio.value = 1;
              comp.knee.value = 0;

              low.connect(mid);
              mid.connect(high);
              high.connect(comp);
              comp.connect(gain);
              gain.connect(ctx.destination);

              let src;

              try {
                src = ctx.createMediaElementSource(media);
                src.connect(low);
              } catch {
                if (src) {
                  try {
                    src.connect(ctx.destination);
                  } catch {}
                }

                gain.disconnect();
                return 'busy';
              }

              graph = {ctx, src, low, mid, high, comp, gain};

              root.nodes.set(media, graph);
            }

            const g = graph;
            const now = g.ctx.currentTime;

            if (g.ctx.state === 'suspended') {
              g.ctx.resume().catch(() => {});
            }

            const smooth = (param, value) => {
              param.cancelScheduledValues(now);
              param.setTargetAtTime(value, now, 0.035);
            };

            smooth(g.low.gain, values.low);
            smooth(g.mid.gain, values.mid);
            smooth(g.high.gain, values.high);

            smooth(g.comp.threshold, values.compressor ? -24 : 0);
            smooth(g.comp.ratio, values.compressor ? 6 : 1);
            smooth(g.comp.knee, values.compressor ? 12 : 0);

            smooth(g.comp.attack, 0.005);
            smooth(g.comp.release, 0.25);

            // Небольшой запас громкости для усиленных частот.
            const boost = Math.max(
              0,
              values.low,
              values.mid,
              values.high
            );

            const headroom = values.compressor
              ? 0.86
              : Math.pow(10, -boost * 0.45 / 20);

            smooth(g.gain.gain, headroom);

            return 'ok';
          } catch {
            return 'error';
          }
        })()
        """.Replace("__KLEVER_EQ_VALUES__", values);

        try
        {
            string result = await page.ExecuteScriptAsync(script);

            if (exiting || IsDisposed)
                return;

            string? status = JsonSerializer.Deserialize<string>(result);

            switch (status)
            {
                case "ok":
                    break;

                case "none":
                    Notify("На вкладке не найден аудио- или видеоплеер.");
                    break;

                case "cross-origin":
                    Notify("Сайт ограничивает обработку этого аудиопотока.");
                    break;

                case "suspended":
                    Notify("Запустите воспроизведение на странице и повторите.");
                    break;

                case "busy":
                    Notify("Плеер уже использует собственную обработку звука.");
                    break;

                case "unsupported":
                    Notify("Web Audio API недоступен на этой странице.");
                    break;

                default:
                    Notify("Не удалось применить пресет эквалайзера.");
                    break;
            }
        }
        catch (Exception ex) when (
            ex is COMException or
            InvalidOperationException or
            JsonException or
            OperationCanceledException)
        {
            if (!exiting && !IsDisposed)
                Notify("Эквалайзер временно недоступен.");
        }
    }

    // Основной диспетчер команд v30

    void HandleV30(JsonElement arg)
    {
        if (exiting ||
            IsDisposed ||
            Disposing ||
            arg.ValueKind != JsonValueKind.Object)
        {
            return;
        }

        string action = V30String(arg, "action");

        if (action.Length == 0)
            return;

        switch (action)
        {
            case "get":
                PublishV30State();
                break;

            // Боковая панель

            case "sidebarToggleBuiltin":
            {
                string key = V30String(arg, "key");

                if (!V30BuiltinKeys.Contains(key))
                    return;

                var next = V30CopySidebar();

                if (!next.hiddenBuiltins.Remove(key))
                    next.hiddenBuiltins.Add(key);

                if (V30SaveSidebar(next))
                    PublishV30State();

                break;
            }

            case "sidebarSaveItem":
                V30SaveSidebarItem(arg);
                break;

            case "sidebarDeleteItem":
            {
                string id = V30String(arg, "id");

                if (string.IsNullOrWhiteSpace(id))
                    return;

                var next = V30CopySidebar();

                if (next.customItems.RemoveAll(x => x.id == id) == 0)
                    return;

                if (!V30SaveSidebar(next))
                    return;

                DisposeWebPanel(id);
                PublishV30State();

                Notify("Сайт удалён с боковой панели.");
                break;
            }

            case "sidebarMoveItem":
                V30MoveSidebarItem(arg);
                break;

            case "sidebarToggleItem":
            {
                string id = V30String(arg, "id");

                if (string.IsNullOrWhiteSpace(id))
                    return;

                var next = V30CopySidebar();
                var target = next.customItems.Find(x => x.id == id);

                if (target == null)
                    return;

                target.hidden = !target.hidden;

                if (V30SaveSidebar(next))
                    PublishV30State();

                break;
            }

            case "sidebarReset":
            {
                var next = V30CopySidebar();
                next.hiddenBuiltins.Clear();

                foreach (var it in next.customItems)
                    it.hidden = false;

                if (V30SaveSidebar(next))
                {
                    PublishV30State();
                    Notify("Боковая панель сброшена по умолчанию.");
                }

                break;
            }

            // Веб-панели

            case "wpToggle":
            {
                string id = V30String(arg, "id");

                if (id.Length is > 0 and <= 100)
                    _ = OpenWebPanelAsync(id);

                break;
            }

            case "wpClose":
                V30ClosePanel();
                break;

            case "wpResize":
            {
                if (!V30Int(arg, "width", out int width))
                    return;

                width = Math.Clamp(
                    width,
                    V30MinPanelWidth,
                    V30MaxPanelWidth
                );

                if (width == sidebarCfg.panelWidth)
                    return;

                var next = V30CopySidebar();
                next.panelWidth = width;

                if (V30SaveSidebar(next))
                {
                    Place();
                    PublishV30State();
                }

                break;
            }

            case "wpBack":
            case "wpReload":
            case "wpMute":
            case "wpOpenTab":
                V30PanelCommand(action);
                break;

            // Скриншоты

            case "annotCopy":
            case "annotSave":
            {
                // Извлекаем строку до выхода из обработчика JsonDocument.
                string dataUrl = V30String(arg, "dataUrl");

                if (string.IsNullOrEmpty(dataUrl))
                {
                    Notify("Изображение отсутствует.");
                    return;
                }

                if (v30ImageBusy)
                {
                    Notify("Подождите завершения предыдущей операции.");
                    return;
                }

                if (action == "annotCopy")
                    CopyAnnotatedPng(dataUrl);
                else
                    SaveAnnotatedPng(dataUrl);

                break;
            }

            // Эквалайзер

            case "eqPreset":
                _ = ApplyAudioEqPresetAsync(arg.Clone());
                break;

            // Сниппеты

            case "snippetSave":
                V30SnippetSave(arg);
                break;

            case "snippetDelete":
            {
                string id = V30String(arg, "id");

                if (string.IsNullOrWhiteSpace(id))
                    return;

                var next = new QuickSnippetsConfig
                {
                    trackClipboard = quickSnippetsCfg.trackClipboard,
                    items = [.. quickSnippetsCfg.items]
                };

                if (next.items.RemoveAll(x => x.id == id) == 0)
                    return;

                if (V30SaveSnippets(next))
                {
                    PublishV30State();
                    Notify("Сниппет удалён.");
                }

                break;
            }

            case "snippetTrack":
            {
                if (!arg.TryGetProperty("enabled", out var enabled) ||
                    enabled.ValueKind is not (
                        JsonValueKind.True or JsonValueKind.False))
                {
                    return;
                }

                var next = new QuickSnippetsConfig
                {
                    trackClipboard = enabled.GetBoolean(),
                    items = [.. quickSnippetsCfg.items]
                };

                if (V30SaveSnippets(next))
                    PublishV30State();

                break;
            }

            case "copyText":
                V30CopyText(V30String(arg, "text"));
                break;

            // Горячие клавиши

            case "hotkeySet":
                V30SetHotkey(arg);
                break;

            case "hotkeyResetAll":
            {
                var previous = customHotkeys;

                customHotkeys = new Dictionary<string, string>(
                    StringComparer.OrdinalIgnoreCase
                );

                try
                {
                    V30Storage.Save(HotkeysFile, customHotkeys);

                    Notify("Горячие клавиши сброшены.");
                }
                catch (Exception ex) when (
                    ex is IOException or UnauthorizedAccessException)
                {
                    customHotkeys = previous;

                    Notify("Не удалось сбросить горячие клавиши.");
                }

                PublishV30State();
                break;
            }
        }
    }
}