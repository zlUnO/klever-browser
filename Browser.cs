using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Text.Json;
using System.Runtime.InteropServices;
using Timer = System.Windows.Forms.Timer;

namespace Klever;

sealed partial class Browser : Form
{
    readonly WebView2 shell = new();
    readonly List<Tab> tabs = [];
    readonly Stack<string> closed = new();
    readonly Timer sleeper = new() { Interval = 15000 }, writer = new() { Interval = 650 };
    readonly Timer titleTimer = new() { Interval = 100 };
    readonly Prefs prefs;
    readonly string file, profile;
    readonly bool test;
    Task pendingSave = Task.CompletedTask;
    bool importing;
    const string Home = "https://ui.klever.invalid/";
    CoreWebView2Environment engine = null!;
    Tab selected = null!;
    int next, top = 92, left = 56, right;
    bool ready, exiting, full;
    FormWindowState previous;
    Rectangle beforeFull;
    FormWindowState lastVisible = FormWindowState.Normal;
    string Wallpaper => Path.Combine(profile, "wallpaper.jpg");
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
    [DllImport("dwmapi.dll")]
    static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size);
    int cornerMode;

    void UpdateFrame()
    {
        int mode = !full && WindowState == FormWindowState.Normal ? 2 : 1;
        if (cornerMode == mode || !IsHandleCreated) return;
        cornerMode = mode;
        if (OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000))
            DwmSetWindowAttribute(Handle, 33, ref mode, sizeof(int));
        Send(new { maximized = mode == 1 });
    }

    public void ShowExisting()
    {
        if (WindowState == FormWindowState.Minimized) WindowState = lastVisible;
        Activate();
    }

    public Browser(string folder, bool smoke, bool incognito = false, bool secondaryWindow = false)
    {
        test = smoke;
        incognitoMode = incognito;
        this.secondaryWindow = secondaryWindow;
        profile = folder;
        file = Path.Combine(profile, "browser.json");
        prefs = incognito ? new Prefs() : Prefs.Load(file);
        InitDownloads();
        InitVpn();
        InitFeatures();
        InitVault();
        InitUpdater();
        InitV27();
        InitStudio();
        InitV30();
        Text = "Клевер";
        using (var icoStream = Program.Resource("clover.ico")) Icon = new Icon(icoStream);
        FormBorderStyle = FormBorderStyle.None;
        BackColor = Color.FromArgb(14, 23, 30);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen!.WorkingArea;
        MaximizedBounds = new Rectangle(Point.Empty, area.Size);
        MinimumSize = new Size(720, 470);
        Size = new Size(Math.Min(area.Width, prefs.width > 0 ? prefs.width : 1360),
            Math.Min(area.Height, prefs.height > 0 ? prefs.height : 854));
        shell.DefaultBackgroundColor = BackColor;
        Controls.Add(shell);
        InitStartupCheck();
        ShowGreeting(false);
        Resize += (_, _) => Place();
        DpiChanged += (_, _) => Place();
        Shown += async (_, _) => await Start();
        writer.Tick += (_, _) => Save();
        titleTimer.Tick += (_, _) => { titleTimer.Stop(); Sync(); };
        sleeper.Tick += async (_, _) => await SleepTabs();
        FormClosing += (_, e) => {
            if (!test && (tabs.Any(t => t.Audio) || downloads.Count > 0) &&
                MessageBox.Show(this, downloads.Count > 0 ? "Есть незавершённые загрузки. Прервать их и выйти?" : "Вкладка воспроизводит звук. Выйти из браузера?", "Клевер",
                    MessageBoxButtons.YesNo) != DialogResult.Yes) { e.Cancel = true; return; }
            exiting = true;
            sleeper.Stop();
            if (ready && !incognitoMode && !secondaryWindow) Save();
            ShutdownVpn();
            ShutdownFeatures();
            ShutdownVault();
            ShutdownUpdater();
            ShutdownWebPanels();
            DisposeParkedDownloadHosts();
            StopAgentServer();
        };
        FormClosed += (_, _) => { sleeper.Dispose(); writer.Dispose(); titleTimer.Dispose(); downloadTimer.Dispose(); };
    }

    static readonly (byte[] head, byte[] css, byte[] mid, byte[] js, byte[] tail) shellBundle = BuildShellBundle();
    static (byte[], byte[], byte[], byte[], byte[]) BuildShellBundle()
    {
        var template = Program.Read("index.html");
        const string style = "/* klever-styles */", script = "<!-- klever-code -->";
        int head = template.IndexOf(style, StringComparison.Ordinal), body = template.IndexOf(script, StringComparison.Ordinal);
        using var cssMs = new MemoryStream(128 * 1024);
        foreach (string name in new[] { "ui", "style", "chrome", "sites", "design", "widgets", "extensions", "vpn", "features", "v10", "polish2026", "vault", "tgweb", "v27", "v30", "v31" })
        {
            using var part = Program.Resource(name + ".css");
            part.CopyTo(cssMs);
            cssMs.WriteByte(10);
        }
        using var jsMs = new MemoryStream(256 * 1024);
        foreach (string name in new[] { "ui", "chrome", "sites", "design", "widgets", "extensions", "vpn", "features", "v10", "style", "polish2026", "vault", "v27", "v30", "v31" })
        {
            using var part = Program.Resource(name + ".js");
            part.CopyTo(jsMs);
            jsMs.Write("\n;\n"u8);
        }
        return (
            System.Text.Encoding.UTF8.GetBytes(template[..head]),
            cssMs.ToArray(),
            System.Text.Encoding.UTF8.GetBytes(template[(head + style.Length)..body]),
            jsMs.ToArray(),
            System.Text.Encoding.UTF8.GetBytes(template[(body + script.Length)..])
        );
    }
    // Only the embedded script bundle gets this document's nonce. Preferences arrive later via IPC.
    static MemoryStream ShellDocument(string nonce)
    {
        var b = shellBundle;
        var page = new MemoryStream(b.head.Length + b.css.Length + b.mid.Length + b.js.Length + b.tail.Length + 64);
        page.Write(b.head);
        page.Write(b.css);
        page.Write(b.mid);
        page.Write(System.Text.Encoding.UTF8.GetBytes($"<script nonce=\"{nonce}\">"));
        page.Write(b.js);
        page.Write("</script>"u8);
        page.Write(b.tail);
        page.Position = 0;
        return page;
    }

    async Task Start()
    {
        try
        {
            if(checkingStartup)_=CheckStartup();
            Place();
            if (prefs.maximized || Width == Screen.FromControl(this).WorkingArea.Width) Maximize();
            var envOptions = new CoreWebView2EnvironmentOptions { AreBrowserExtensionsEnabled=true, AdditionalBrowserArguments = BuildVpnBrowserArgs() + BuildDohArgs() + BuildVideoBrowserArgs() + (prefs.webrtcProtect ? " --force-webrtc-ip-handling-policy=disable_non_proxied_udp" : "") };
            engine = await CoreWebView2Environment.CreateAsync(null, Path.Combine(profile, "WebView"), envOptions);
            if (exiting) return;
            await shell.EnsureCoreWebView2Async(engine);
            if (exiting) return;
            var ui = shell.CoreWebView2;
            WatchStartup(ui);
            ui.Settings.AreDevToolsEnabled = ui.Settings.AreDefaultContextMenusEnabled =
                ui.Settings.IsZoomControlEnabled = ui.Settings.IsPinchZoomEnabled =
                ui.Settings.AreBrowserAcceleratorKeysEnabled = false;
            ui.Settings.IsNonClientRegionSupportEnabled = true;
            shell.AllowExternalDrop = false;
            BindKeys(shell);
            ui.AddWebResourceRequestedFilter(Home + "*", CoreWebView2WebResourceContext.All);
            ui.WebResourceRequested += (_, e) => {
                string name = e.Request.Uri[Home.Length..];
                if(name.Length==0){
                    StartupLog("shell resource page");
                    string nonce=Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(18));
                    e.Response=engine.CreateWebResourceResponse(ShellDocument(nonce),200,"OK",
                        "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\n"+
                        $"Content-Security-Policy: default-src 'none'; script-src 'nonce-{nonce}'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'");
                    return;
                }
                if (name.StartsWith("wallpaper?", StringComparison.Ordinal) && File.Exists(Wallpaper))
                {
                    e.Response = engine.CreateWebResourceResponse(new FileStream(Wallpaper, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete),
                        200, "OK", "Content-Type: image/jpeg\r\nCache-Control: no-store");
                    return;
                }
                if (name.StartsWith("wallpaper-video?", StringComparison.Ordinal) && prefs.liveWallpaperPath.Length > 0 && File.Exists(prefs.liveWallpaperPath))
                {
                    string mime = prefs.liveWallpaperPath.EndsWith(".webm", StringComparison.OrdinalIgnoreCase) ? "video/webm" : "video/mp4";
                    e.Response = engine.CreateWebResourceResponse(new FileStream(prefs.liveWallpaperPath, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete),
                        200, "OK", $"Content-Type: {mime}\r\nCache-Control: no-store");
                    return;
                }
                var (resource, type) = name switch {
                    "Manrope.ttf" => (name, "font/ttf"),
                    _ when name.EndsWith(".jpg", StringComparison.Ordinal) &&
                        typeof(Program).Assembly.GetManifestResourceInfo(name) != null => (name, "image/jpeg"),
                    _ => ("", "")
                };
                e.Response = resource.Length == 0 ? engine.CreateWebResourceResponse(null, 404, "Missing", "") :
                    engine.CreateWebResourceResponse(Program.Resource(resource), 200, "OK",
                    "Content-Type: " + type + "\r\nCache-Control: " + "private, max-age=3600");
            };
            ui.NavigationStarting += (_, e) => { if(e.Uri != Home)e.Cancel = true; };
            ui.NewWindowRequested += (_, e) => e.Handled = true;
            ui.WebMessageReceived += (_, e) => {
                if (e.Source != Home || exiting) return;
                try { Receive(JsonSerializer.Deserialize<JsonElement>(e.WebMessageAsJson)); }
                catch (Exception ex) { Notify(ex.Message); }
            };
            LoadShell();
        }
        catch (WebView2RuntimeNotFoundException) when (!test && !exiting)
        {
            const string download = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
            if (MessageBox.Show(this, "Для открытия сайтов нужен Microsoft Edge WebView2 Runtime.\n\n" +
                "Скачать установщик с сайта Microsoft через системный браузер? " +
                "После установки снова откройте Клевер.", "Клевер · Первый запуск",
                MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
            {
                try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(download) { UseShellExecute = true })?.Dispose(); }
                catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
                {
                    MessageBox.Show(this, "Откройте ссылку в браузере и установите WebView2 Runtime.\n" + download, Text);
                }
            }
            Close();
        }
        catch (Exception ex) when (!exiting)
        {
            if (test) { Environment.ExitCode = 1; File.WriteAllText("smoke.log", ex.ToString()); }
            else MessageBox.Show(this, "Не удалось запустить WebView2.\n" + ex.Message, Text);
            Close();
        }
        catch (Exception) when (exiting) { }
    }

    void Receive(JsonElement msg)
    {
        string action = msg.GetProperty("cmd").GetString()!;
        msg.TryGetProperty("arg", out var arg);
        if (action == "ready")
        {
            StartupLog("ready");
            if (!ready)
            {
                if (prefs.On("restore", true) || vpn.restoreOnce)
                {
                    if (prefs.sessionItems.Count > 0)
                    {
                        foreach (var item in prefs.sessionItems)
                            tabs.Add(new(++next) { Url = Web(item.url) ? item.url : "", Title = item.title ?? "", Pinned = item.pinned, Group = item.group ?? "", StackId = item.stackId ?? "" });
                    }
                    else
                    {
                        foreach (string url in prefs.session)
                            tabs.Add(new(++next) { Url = Web(url) ? url : "" });
                    }
                    if (vpn.restoreOnce) { vpn.restoreOnce = false; vpn.Save(VpnFile); }
                }
                StartupLog($"restoring {tabs.Count} tabs (restore={prefs.On("restore", true)}, sessionItems={prefs.sessionItems.Count}, session={prefs.session.Count}, active={prefs.active})");
                if (tabs.Count == 0) tabs.Add(new(++next));
                ready = true;
                if(cover is {} greeting)_=WaitForPaint(greeting);
                sleeper.Start();
                StartFilterWhenReady();
            }
            Send(new { init = true, prefs.options, prefs.history, wallpaper = File.Exists(Wallpaper), liveWallpaper = prefs.liveWallpaperPath.Length > 0 && File.Exists(prefs.liveWallpaperPath), liveWallpaperExt = Path.GetExtension(prefs.liveWallpaperPath), incognito = incognitoMode, maximized = cornerMode == 1 });
            if (Program.StartupVpnOn) { vpn.enabled = true; vpn.Save(VpnFile); ApplyVpnRuntimeState(); }
            else if (Program.StartupVpnOff) { vpn.enabled = false; vpn.Save(VpnFile); ApplyVpnRuntimeState(); }
            if (Program.StartupUrl.Length > 0 && Web(Program.StartupUrl)) NewTab(Program.StartupUrl);
            // Instantiate WebView2 ONLY for the active tab immediately; background tabs stay lazy until clicked.
            SelectTab(selected ?? tabs[Math.Clamp(prefs.active, 0, tabs.Count - 1)]);
            StartupLog("active tab selected");
            // Defer secondary panel state broadcasts until after the active frame paints.
            BeginInvoke(() => {
                if (exiting) return;
                PublishDownloads();
                ShieldState();
                PublishVpn();
                PublishPrivacyState();
                PublishV10State();
                PublishFingerprintState();
                _ = PublishExtensions();
                PublishVaultState();
                InitAgentControl();
            });
            if (test && !checkingStartup) _ = Environment.GetCommandLineArgs().Contains("--frames") ? FrameTest() :
                Environment.GetCommandLineArgs().Contains("--bench") ? Benchmark() : Smoke();
            return;
        }
        if (!ready) return;
        var page = selected.View?.CoreWebView2;
        switch (action)
        {
            case "about":
                Send(new {
                    about = typeof(Program).Assembly.GetName().Version!.ToString(3),
                    runtime = engine.BrowserVersionString,
                    notices = new Dictionary<string, string> {
                        ["Правила блокировки"] = Program.Read("NOTICE.md"),
                        ["Manrope"] = Program.Read("OFL.txt"),
                        ["Microsoft WebView2 SDK"] = Program.Read("WebView2-LICENSE.txt") + "\n" + Program.Read("WebView2-NOTICE.txt"),
                        [".NET и Windows Desktop"] = Program.Read("Dotnet-LICENSE.txt") + "\n" + Program.Read("Desktop-LICENSE.txt"),
                        ["Компоненты .NET"] = Program.Read("Dotnet-NOTICES.txt")
                    }
                });
                break;
            case "welcome": ShowGreeting(true);break;
            case "painted": StartupLog("page painted");cover?.Ready();break;
            case "shield":if(startupFilter.Task.IsCompleted)_ = ConfigureShield(arg.Clone());break;
            case "extensions":_ = HandleExtensions(arg.Clone());break;
            case "vault":HandleVault(arg.Clone());break;
            case "updater":HandleUpdater(arg.Clone());break;
            case "v27":HandleV27(arg.Clone());break;
            case "ai":HandleAi(arg.Clone());break;
            case "v30":HandleV30(arg.Clone());break;
            case "studio":HandleStudio(arg.Clone());break;
            case "translate":HandleTranslate(arg.Clone());break;
            case "smartSearch":HandleSmartSearch(arg.Clone());break;
            case "darkMode":HandleDarkMode(arg.Clone());break;
            case "videoPerf":HandleVideoPerf(arg.Clone());break;
            case "shell-overlay": { string id = arg.TryGetProperty("id", out var oid) ? oid.GetString() ?? "" : ""; bool op = arg.TryGetProperty("open", out var oop) && oop.ValueKind == JsonValueKind.True; SetShellOverlay(id, op); break; }
            case "importCookies":BeginInvoke(PromptCookieImport);break;
            case "historyImport":BeginInvoke(()=>HandleHistoryImport(arg.Clone()));break;
            case "privacy":HandlePrivacy(arg.Clone());break;
            case "features":HandleFeatures(arg.Clone());break;
            case "bookmarksIo":BeginInvoke(()=>HandleBookmarksIo(arg.Clone()));break;
            case "v10":HandleV10(arg.Clone());break;
            case "fingerprint":BeginInvoke(()=>HandleFingerprint(arg.Clone()));break;
            case "pinTab":
                if (Find(arg) is Tab pt) { pt.Pinned = !pt.Pinned; Sync(); Dirty(); }
                break;
            case "groupTab":
                if (arg.TryGetProperty("id", out var gid) && Find(gid) is Tab gt)
                {
                    gt.Group = arg.TryGetProperty("group", out var gv) ? gv.GetString() ?? "" : "";
                    Sync(); Dirty();
                }
                break;
            case "vpn":_ = HandleVpn(arg.Clone());break;
            case "find":_ = FindInPage(arg.Clone());break;
            case "marked" when test:
                if (arg.GetInt32() == selected.Id) tabRendered?.TrySetResult(selected.Id);
                break;
            case "layout":
                left = arg[0].GetInt32(); top = arg[1].GetInt32(); right = arg[2].GetInt32();
                if(!placing)Place(); break;
            case "options":
                int oldSleep = prefs.Number("sleep", 5);
                prefs.options = arg.Clone(); Dirty();
                if (oldSleep > 0 && prefs.Number("sleep", 5) <= 0)
                {
                    foreach (var item in tabs.Where(v => v.Asleep))
                    {
                        item.View?.CoreWebView2?.Resume();
                        item.Asleep = false;
                    }
                    Sync();
                }
                break;
            case "clearHistory":
                prefs.history.Clear(); Dirty(); Send(new { prefs.history }); break;
            case "forget":
                prefs.history.RemoveAll(v => v.url == arg.GetString());
                Dirty(); Send(new { prefs.history }); break;
            case "transfer": HandleDownload(arg); break;
            case "clearData": _ = ClearData(); break;
            case "pickWallpaper": BeginInvoke(PickWallpaper); break;
            case "resetWallpaper":
                File.Delete(Wallpaper);
                Send(new { wallpaper = false }); break;
            case "new": NewTab(); break;
            case "open": { string openUrl = arg.GetString()!; if (!TryHandleKleverProtocol(openUrl)) Navigate(selected, openUrl); break; }
            case "newUrl": if (Web(arg.GetString())) NewTab(arg.GetString()!); break;
            case "select": if (Find(arg) is Tab t) SelectTab(t); break;
            case "keep":
                selected.Keep = !selected.Keep;
                Sync(); break;
            case "close": if (Find(arg) is Tab c) CloseTab(c); break;
            case "mute":
                if (Find(arg)?.View?.CoreWebView2 is { } audio) { audio.IsMuted = !audio.IsMuted; Sync(); }
                break;
            case "move":
                if (Find(arg[0]) is Tab src && Find(arg[1]) is Tab dst)
                {
                    int index = tabs.IndexOf(dst);
                    tabs.Remove(src); tabs.Insert(index, src); Sync(); Dirty();
                }
                break;
            case "restore": Reopen(); break;
            case "back": if (page?.CanGoBack == true) page.GoBack(); break;
            case "forward": if (page?.CanGoForward == true) page.GoForward(); break;
            case "reload": if (selected.Busy) page?.Stop(); else page?.Reload(); break;
            case "archive":
                var owner = page ?? shell.CoreWebView2;
                if (owner.IsDefaultDownloadDialogOpen) owner.CloseDefaultDownloadDialog();
                else owner.OpenDefaultDownloadDialog();
                break;
            case "zoom":
                if (selected.View is { } w) w.ZoomFactor = Math.Clamp(arg.GetDouble(), .25, 4);
                Sync(); break;
            case "min": WindowState = FormWindowState.Minimized; break;
            case "max": Maximize(); break;
            case "quit": Close(); break;
            case "full": Fullscreen(!full); break;
            case "focus": selected.View?.Focus(); break;
        }
    }

    async void PickWallpaper()
    {
        if (importing) return;
        using var dialog = new OpenFileDialog { Title = "Обои Клевера", Filter = "Изображения|*.png;*.jpg;*.jpeg;*.bmp" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        importing = true;
        string path = dialog.FileName;
        try
        {
            await Task.Run(() => ImportWallpaper(path));
            Send(new { wallpaper = true });
        }
        catch (Exception ex) { Notify("Не удалось открыть обои. " + ex.Message); }
        finally { importing = false; }
    }

    void ImportWallpaper(string path)
    {
            if (new FileInfo(path).Length > 32 * 1024 * 1024) throw new IOException("Выберите файл до 32 МБ");
            using var source = Image.FromFile(path);
            if ((long)source.Width * source.Height > 50000000) throw new IOException("Изображение больше 50 Мп");
            double scale = Math.Min(1, 3200d / Math.Max(source.Width, source.Height));
            using var preview = new Bitmap(source, Math.Max(1, (int)(source.Width * scale)), Math.Max(1, (int)(source.Height * scale)));
            string tmp = Wallpaper + ".tmp";
            try
            {
                preview.Save(tmp, System.Drawing.Imaging.ImageFormat.Jpeg);
                File.Move(tmp, Wallpaper, true);
            }
            catch
            {
                try { if (File.Exists(tmp)) File.Delete(tmp); } catch (IOException) { }
                throw;
            }
    }

    Tab? Find(JsonElement value) => tabs.Find(t => t.Id == value.GetInt32());
    void Send(object message)
    {
        if (!ready || exiting || IsDisposed || shell.IsDisposed || shell.CoreWebView2 is not { } ui) return;
        try { ui.PostWebMessageAsJson(JsonSerializer.Serialize(message)); }
        catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or InvalidOperationException or ObjectDisposedException) { }
    }
    void Notify(string text) => Send(new { toast = text });
    void Dirty() { writer.Stop(); writer.Start(); }
    static bool IsSaveableTabUrl(string? url) =>
        !string.IsNullOrWhiteSpace(url) &&
        !url.Equals("about:blank", StringComparison.OrdinalIgnoreCase) &&
        !url.StartsWith(Home, StringComparison.OrdinalIgnoreCase) &&
        Web(url);

    void Save()
    {
        if (incognitoMode || secondaryWindow) return;
        writer.Stop();
        bool keepSession = prefs.On("restore", true) || vpn.restoreOnce;
        var saveTabs = keepSession
            ? tabs.Where(t => IsSaveableTabUrl(t.Url)).ToList()
            : [];
        prefs.session = saveTabs.Select(t => t.Url).ToList();
        prefs.sessionItems = saveTabs
            .Select(t => new TabSessionItem(t.Url, t.Title, t.Pinned, t.Group, t.StackId, string.IsNullOrEmpty(t.WsId) ? "default" : t.WsId))
            .ToList();
        prefs.active = Math.Max(0, selected != null ? saveTabs.IndexOf(selected) : 0);
        if (!full && WindowState != FormWindowState.Minimized)
        {
            prefs.maximized = WindowState == FormWindowState.Maximized;
            var size = prefs.maximized ? RestoreBounds.Size : Size;
            prefs.width = size.Width; prefs.height = size.Height;
        }
        var snapshot = prefs.Snapshot();
        if (exiting)
        {
            try { pendingSave.GetAwaiter().GetResult(); } catch { }
            try
            {
                snapshot.Save(file);
                StartupLog($"saved {snapshot.sessionItems.Count} tabs on exit (keepSession={keepSession}, active={snapshot.active})");
            }
            catch (Exception ex) { StartupLog($"save on exit FAILED: {ex.Message}"); }
            return;
        }
        pendingSave = pendingSave.ContinueWith(_ => {
            try { snapshot.Save(file); }
            catch (Exception ex) {
                if (!exiting && !IsDisposed && IsHandleCreated)
                {
                    try { BeginInvoke(() => { if (!exiting && !IsDisposed) Notify("Ошибка сохранения. " + ex.Message); }); }
                    catch (Exception iex) when (iex is ObjectDisposedException or InvalidOperationException) { }
                }
            }
        }, TaskScheduler.Default);
    }

    async Task ClearData()
    {
        try
        {
            await shell.CoreWebView2.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.AllSite |
                CoreWebView2BrowsingDataKinds.DiskCache | CoreWebView2BrowsingDataKinds.BrowsingHistory);
            prefs.history.Clear(); Dirty(); Send(new { prefs.history }); Notify("Данные сайтов и история очищены");
        }
        catch (Exception ex) { Notify(ex.Message); }
    }

    void Maximize()
    {
        var monitor = Screen.FromControl(this);
        MaximizedBounds = new Rectangle(Point.Empty, monitor.WorkingArea.Size);
        WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
    }
    void Fullscreen(bool on)
    {
        if (on == full) return;
        full = on;
        if (on)
        {
            previous = WindowState;
            WindowState = FormWindowState.Normal;
            beforeFull = Bounds;
            Bounds = Screen.FromControl(this).Bounds;
            Send(new { full, site = selected.Url });
        }
        else
        {
            Bounds = beforeFull;
            WindowState = previous;
            Send(new { full });
        }
        Place();
    }

    int Px(int units) => (int)Math.Round(units * DeviceDpi / 96.0);
    int Edge => full || WindowState == FormWindowState.Maximized ? 0 : Px(4);
    bool placing;
    readonly HashSet<string> openShellOverlays = new(StringComparer.OrdinalIgnoreCase);

    void SetShellOverlay(string name, bool open)
    {
        if (string.IsNullOrWhiteSpace(name)) return;
        bool changed = open ? openShellOverlays.Add(name) : openShellOverlays.Remove(name);
        if (!changed) return;
        bool hide = openShellOverlays.Count > 0;
        if (selected?.View is { IsDisposed: false } v && Web(selected.Url))
            v.Visible = !hide;
        foreach (var kv in webPanelViews)
            if (!kv.Value.IsDisposed) kv.Value.Visible = !hide && kv.Key == activeWebPanelId;
        if (!hide && !exiting) Place();
    }
    void Place()
    {
        if (WindowState == FormWindowState.Minimized || exiting) return;
        UpdateFrame();
        lastVisible = WindowState;
        var rect = ClientRectangle;
        rect.Inflate(-Edge, -Edge);
        shell.Bounds = rect;
        if(cover!=null)cover.Bounds=rect;
        if (!full) rect = Rectangle.FromLTRB(rect.Left + Px(left), rect.Top + Px(top),
            Math.Max(rect.Left + Px(left + 1), rect.Right - Px(right)), rect.Bottom);
        PlaceWebPanel(rect);
        int wpOff = WebPanelOffsetPx(rect.Width);
        if (wpOff > 0) rect = Rectangle.FromLTRB(rect.Left + wpOff, rect.Top, Math.Max(rect.Left + wpOff + 1, rect.Right), rect.Bottom);
        if (splitTabId >= 0 && !full)
        {
            var applied=(left,top,right);
            placing=true;
            try{PlaceSplit(rect);}finally{placing=false;}
            if(applied!=(left,top,right)&&!exiting)BeginInvoke(Place);
        }
        else if (selected?.View is { } view && view.Bounds!=rect){
            // WebView2 resizing can pump messages. Reconcile any newer bounds after it returns.
            var applied=(left,top,right);
            placing=true;
            try{view.Bounds=rect; if(openShellOverlays.Count>0)view.Visible=false;}finally{placing=false;}
            if(applied!=(left,top,right)&&!exiting)BeginInvoke(Place);
        }
    }

    protected override void WndProc(ref Message m)
    {
        base.WndProc(ref m);
        if (m.Msg != 0x84 || Edge == 0) return;
        var p = PointToClient(new Point(m.LParam.ToInt32()));
        bool l = p.X < Edge, r = p.X >= Width - Edge, u = p.Y < Edge, d = p.Y >= Height - Edge;
        if (l || r || u || d)
            m.Result = u ? (l ? 13 : r ? 14 : 12) : d ? (l ? 16 : r ? 17 : 15) : l ? 10 : 11;
    }
}
