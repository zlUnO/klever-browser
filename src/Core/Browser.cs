using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Text;
using System.Text.Json;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Timer = System.Windows.Forms.Timer;

namespace Klever;

sealed partial class Browser : Form
{
    readonly WebView2 shell = new();
    readonly List<Tab> tabs = [];
    readonly Stack<string> closed = [];

    readonly Timer sleeper = new() { Interval = 15000 };
    readonly Timer writer = new() { Interval = 650 };
    readonly Timer titleTimer = new() { Interval = 100 };

    readonly Prefs prefs;
    readonly string file, profile;
    readonly bool test;

    readonly HashSet<string> openShellOverlays =
        new(StringComparer.OrdinalIgnoreCase);

    const string Home = "https://ui.klever.invalid/";

    CoreWebView2Environment engine = null!;
    Tab selected = null!;

    Task pendingSave = Task.CompletedTask;

    readonly HashSet<string> autoUpgradedHttpsHosts = new(StringComparer.OrdinalIgnoreCase);
    int next, top = 92, left = 56, right;
    double currentRightWidth;
    int startRightWidth, targetRightWidth;
    long rightAnimStartTicks;
    const double RightAnimDurationMs = 180.0;
    System.Windows.Forms.Timer? rightAnimTimer;
    int cornerMode;

    bool ready, exiting, full, importing, placing;
    bool starting, sleeping, clearingData, placeQueued;

    FormWindowState previous;
    FormWindowState lastVisible = FormWindowState.Normal;

    Rectangle beforeFull;

    string Wallpaper => Path.Combine(profile, "wallpaper.jpg");

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(
        IntPtr hwnd, int attribute, ref int value, int size);

    [DllImport("dwmapi.dll")]
    static extern int DwmGetWindowAttribute(
        IntPtr hwnd, int attribute, out int value, int size);

    void UpdateFrame()
    {
        if (!IsHandleCreated || IsDisposed) return;

        int mode = !full && WindowState == FormWindowState.Normal ? 2 : 1;

        if (cornerMode == mode) return;

        cornerMode = mode;

        if (OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000))
            DwmSetWindowAttribute(Handle, 33, ref mode, sizeof(int));

        Send(new { maximized = mode == 1 });
    }

    public void ShowExisting()
    {
        if (exiting || IsDisposed) return;

        if (WindowState == FormWindowState.Minimized)
            WindowState = lastVisible;

        if (!Visible) Show();

        Activate();
    }

    public Browser(
        string folder,
        bool smoke,
        bool incognito = false,
        bool secondaryWindow = false)
    {
        test = smoke;
        incognitoMode = incognito;
        this.secondaryWindow = secondaryWindow;

        profile = folder;
        file = Path.Combine(profile, "browser.json");

        Directory.CreateDirectory(profile);

        prefs = incognito ? new Prefs() : Prefs.Load(file);

        InitDownloads();
        InitVpn();
        InitFeatures();
        InitVault();
        InitUpdater();
        InitV27();
        InitStudio();
        InitV30();
        InitProfileSync();
        InitContainers();
        InitFocusMode();
        InitCustomWidgets();
        HookDpiAdaptation();
        InitAdaptiveTheme();

        Text = "Клевер";

        using (var stream = Program.Resource("clover.ico"))
        using (var icon = new Icon(stream))
            Icon = (Icon)icon.Clone();

        FormBorderStyle = FormBorderStyle.None;
        BackColor = Color.FromArgb(14, 23, 30);
        StartPosition = FormStartPosition.CenterScreen;

        var area = Screen.PrimaryScreen?.WorkingArea
            ?? SystemInformation.WorkingArea;

        MaximizedBounds = new Rectangle(Point.Empty, area.Size);
        MinimumSize = new Size(720, 470);

        Size = new Size(
            Math.Min(area.Width, prefs.width > 0 ? prefs.width : 1360),
            Math.Min(area.Height, prefs.height > 0 ? prefs.height : 854)
        );

        shell.DefaultBackgroundColor = BackColor;
        shell.AllowExternalDrop = false;

        Controls.Add(shell);

        InitStartupCheck();
        ShowGreeting(false);

        Resize += (_, _) => Place();
        Deactivate += (_, _) => ResetShellOverlays();

        DpiChanged += (_, _) =>
        {
            cornerMode = 0;
            QueueBrowserPlace();
        };

        Shown += async (_, _) => await Start();

        writer.Tick += (_, _) => Save();

        titleTimer.Tick += (_, _) =>
        {
            titleTimer.Stop();

            if (!exiting && ready)
                Sync();
        };

        sleeper.Tick += async (_, _) =>
        {
            if (sleeping || exiting || !ready) return;

            sleeping = true;

            try
            {
                await SleepTabs();
            }
            catch (Exception ex) when (
                ex is COMException or InvalidOperationException
                or OperationCanceledException)
            {
                StartupLog("SleepTabs: " + ex.Message);
            }
            finally
            {
                sleeping = false;
            }
        };

        FormClosing += BrowserClosing;

        FormClosed += (_, _) =>
        {
            sleeper.Dispose();
            writer.Dispose();
            titleTimer.Dispose();
            downloadTimer.Dispose();
        };
    }

    void BrowserClosing(object? sender, FormClosingEventArgs e)
    {
        if (exiting) return;

        bool userClosing = e.CloseReason == CloseReason.UserClosing;
        bool downloading = downloads.Count > 0;
        bool playing = tabs.Any(t => t.Audio);

        if (!test && userClosing && (downloading || playing))
        {
            string message = downloading
                ? "Есть незавершённые загрузки. Прервать их и выйти?"
                : "Вкладка воспроизводит звук. Выйти из браузера?";

            if (MessageBox.Show(
                this, message, "Клевер",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question,
                MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            {
                e.Cancel = true;
                return;
            }
        }

        exiting = true;

        sleeper.Stop();
        writer.Stop();
        titleTimer.Stop();

        if (ready && !incognitoMode && !secondaryWindow)
            Save();

        void StopModule(Action stop)
        {
            try { stop(); }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine(ex);
            }
        }

        StopModule(ShutdownVpn);
        StopModule(ShutdownFeatures);
        StopModule(ShutdownVault);
        StopModule(ShutdownUpdater);
        StopModule(ShutdownWebPanels);
        StopModule(DisposeParkedDownloadHosts);
        StopModule(StopAgentServer);
        StopModule(CleanupEphemeralContainers);
        StopModule(DisposeNativePopups);
        StopModule(ShutdownTabAutoReload);
    }

    // Сборка интерфейса из встроенных ресурсов.

    static readonly Lazy<(
        byte[] prefix,
        byte[] suffix)> shellBundle = new(BuildShellBundle);

    static readonly object logErrLock = new();
    internal void LogErr(string module, Exception ex)
    {
        try
        {
            string dir = profile;
            if (string.IsNullOrWhiteSpace(dir)) return;
            Directory.CreateDirectory(dir);
            string logPath = Path.Combine(dir, "klever-errors.log");
            lock (logErrLock)
            {
                if (File.Exists(logPath) && new FileInfo(logPath).Length > 512 * 1024)
                {
                    string prev = logPath + ".1";
                    if (File.Exists(prev)) File.Delete(prev);
                    File.Move(logPath, prev);
                }
                string line = $"{DateTime.UtcNow:O} [{module}] {ex.GetType().Name}: {ex.Message}{Environment.NewLine}";
                File.AppendAllText(logPath, line);
            }
        }
        catch { }
    }

    static string StripCssCommentsSafe(string css)
    {
        var sb = new System.Text.StringBuilder(css.Length);
        char quote = '\0';
        bool prevSpace = false;
        int i = 0, n = css.Length;
        while (i < n)
        {
            char c = css[i];
            if (quote != '\0')
            {
                sb.Append(c);
                prevSpace = false;
                if (c == '\\' && i + 1 < n) { sb.Append(css[++i]); }
                else if (c == quote) { quote = '\0'; }
                i++;
                continue;
            }
            if (c == '"' || c == '\'')
            {
                quote = c;
                sb.Append(c);
                prevSpace = false;
                i++;
                continue;
            }
            if (c == '/' && i + 1 < n && css[i + 1] == '*')
            {
                i += 2;
                while (i + 1 < n && !(css[i] == '*' && css[i + 1] == '/')) i++;
                i += 2;
                continue;
            }
            if (c is '\r' or '\n' or '\t' or ' ')
            {
                if (!prevSpace && sb.Length > 0)
                {
                    sb.Append(' ');
                    prevSpace = true;
                }
                i++;
                continue;
            }
            prevSpace = false;
            sb.Append(c);
            i++;
        }
        return sb.ToString();
    }

    static (byte[], byte[]) BuildShellBundle()
    {
        string template = Program.Read("index.html");

        const string styleMarker = "/* klever-styles */";
        const string scriptMarker = "<!-- klever-code -->";

        int head = template.IndexOf(styleMarker, StringComparison.Ordinal);
        int body = template.IndexOf(scriptMarker, StringComparison.Ordinal);

        if (head < 0 || body < head + styleMarker.Length)
            throw new InvalidDataException(
                "В index.html отсутствуют маркеры подключения интерфейса.");

        string[] styles =
        [
            "ui", "style", "chrome", "sites", "design", "widgets",
            "extensions", "vpn", "features", "v10", "polish2026",
            "vault", "tgweb", "v27", "v30", "v31", "sync", "marketplace", "containers", "focus", "v37", "onboarding", "visuals", "animations", "winter", "v230", "obsidian", "v301", "shaders", "unified"
        ];

        string[] scripts =
        [
            "ui", "chrome", "sites", "design", "widgets",
            "extensions", "vpn", "features", "v10", "style",
            "polish2026", "vault", "v27", "v30", "v31", "i18n", "sync", "marketplace", "containers", "focus", "visuals", "animations", "winter", "v230", "icons", "v301", "shaders", "unified"
        ];

        using var css = new MemoryStream(256 * 1024);
        using var js = new MemoryStream(512 * 1024);

        foreach (string name in styles)
        {
            string rawCss = StripCssCommentsSafe(Program.Read(name + ".css"));
            byte[] cssBytes = Encoding.UTF8.GetBytes(rawCss);
            css.Write(cssBytes, 0, cssBytes.Length);
            css.WriteByte(10);
        }

        foreach (string name in scripts)
        {
            using var part = Program.Resource(name + ".js");

            part.CopyTo(js);
            js.Write("\n;\n"u8);
        }

        // Геометрия заголовка веб-панели приходит из нативного Place().
        js.Write(Encoding.UTF8.GetBytes("""
        (() => {
          const bridge = window.chrome?.webview;
          if (!bridge) return;

          let last = null;
          let frame = 0;

          function apply() {
            frame = 0;
            if (!last) return;

            const h = document.getElementById("wpHeader");
            const r = document.getElementById("wpResize");

            if (!h || !r) return;

            const [x,y,w,height] = last;

            h.style.left = x + "px";
            h.style.top = y + "px";
            h.style.height = height + "px";
            r.style.top = y + "px";

            if (!r.classList.contains("dragging")) {
              h.style.width = w + "px";
              r.style.left = (x + w - 3) + "px";
            }
          }

          bridge.addEventListener("message", e => {
            const data = e.data;

            if (Array.isArray(data?.webPanelBounds) &&
                data.webPanelBounds.length === 4 &&
                data.webPanelBounds.every(Number.isFinite)) {
              last = data.webPanelBounds;
            } else if (!data?.sidebar &&
                       !("activeWebPanelId" in (data || {}))) {
              return;
            }

            if (!frame) frame = requestAnimationFrame(apply);
          });
        })();
        """));

        using var prefix = new MemoryStream(css.Capacity + 32 * 1024);
        byte[] headBytes = Encoding.UTF8.GetBytes(template[..head]);
        prefix.Write(headBytes);
        css.WriteTo(prefix);
        byte[] midBytes = Encoding.UTF8.GetBytes(template[(head + styleMarker.Length)..body]);
        prefix.Write(midBytes);
        prefix.Write("<script nonce=\""u8);

        using var suffix = new MemoryStream(js.Capacity + 32 * 1024);
        suffix.Write("\">"u8);
        js.WriteTo(suffix);
        suffix.Write("</script>"u8);
        byte[] tailBytes = Encoding.UTF8.GetBytes(template[(body + scriptMarker.Length)..]);
        suffix.Write(tailBytes);

        return (prefix.ToArray(), suffix.ToArray());
    }

    static MemoryStream ShellDocument(string nonce)
    {
        var b = shellBundle.Value;
        byte[] nonceBytes = Encoding.UTF8.GetBytes(nonce);

        var page = new MemoryStream(b.prefix.Length + nonceBytes.Length + b.suffix.Length);
        page.Write(b.prefix);
        page.Write(nonceBytes);
        page.Write(b.suffix);
        page.Position = 0;

        return page;
    }

    // Запуск WebView2.

    string BuildBrowserEnvironmentArgs() => string.Join(" ",
        new[]
        {
            BuildVpnBrowserArgs(),
            BuildDohArgs(),
            BuildVideoBrowserArgs(),
            prefs.webrtcProtect
                ? "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"
                : ""
        }
        .Where(s => !string.IsNullOrWhiteSpace(s))
        .Select(s => s!.Trim()));

    async Task Start()
    {
        if (starting || exiting) return;

        starting = true;

        try
        {
            // Warm up embedded shell CSS/JS bundle in parallel with WebView2 engine startup
            _ = Task.Run(() => { _ = shellBundle.Value; });

            if (checkingStartup)
                _ = CheckStartup();

            Place();

            if (WindowState != FormWindowState.Maximized &&
                (prefs.maximized ||
                 Width == Screen.FromControl(this).WorkingArea.Width))
            {
                Maximize();
            }

            var options = new CoreWebView2EnvironmentOptions
            {
                AreBrowserExtensionsEnabled = true,
                AdditionalBrowserArguments = BuildBrowserEnvironmentArgs()
            };

            engine = await CoreWebView2Environment.CreateAsync(
                null,
                Path.Combine(profile, "WebView"),
                options
            );

            if (exiting || IsDisposed) return;

            await shell.EnsureCoreWebView2Async(engine);

            if (exiting || IsDisposed || shell.IsDisposed) return;

            var ui = shell.CoreWebView2;

            WatchStartup(ui);

            var settings = ui.Settings;

            settings.AreDevToolsEnabled = Program.DevShell;
            settings.AreDefaultContextMenusEnabled = false;
            settings.AreBrowserAcceleratorKeysEnabled = false;
            settings.AreHostObjectsAllowed = false;
            settings.IsZoomControlEnabled = false;
            settings.IsPinchZoomEnabled = false;
            settings.IsStatusBarEnabled = false;
            settings.IsNonClientRegionSupportEnabled = true;

            BindKeys(shell);

            ui.AddWebResourceRequestedFilter(
                Home + "*",
                CoreWebView2WebResourceContext.All
            );

            ui.WebResourceRequested += ShellResourceRequested;

            ui.NavigationStarting += (_, e) =>
            {
                if (!string.Equals(e.Uri, Home, StringComparison.Ordinal))
                    e.Cancel = true;
            };

            ui.NewWindowRequested += (_, e) => e.Handled = true;

            ui.WebMessageReceived += (_, e) =>
            {
                if (exiting ||
                    !string.Equals(e.Source, Home, StringComparison.Ordinal))
                {
                    return;
                }

                try
                {
                    using var document = JsonDocument.Parse(
                        e.WebMessageAsJson
                    );

                    Receive(document.RootElement);
                }
                catch (Exception ex) when (
                    ex is JsonException or InvalidOperationException
                    or ArgumentException or FormatException
                    or OverflowException or COMException
                    or IOException or UnauthorizedAccessException)
                {
                    StartupLog("Shell message: " + ex.Message);

                    if (!exiting)
                        Notify("Не удалось выполнить действие.");
                }
            };

            _ = shellBundle.Value;

            LoadShell();
        }
        catch (WebView2RuntimeNotFoundException) when (!test && !exiting)
        {
            const string download =
                "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

            if (MessageBox.Show(
                this,
                "Для работы Клевера необходим Microsoft Edge WebView2 Runtime.\n\n" +
                "Скачать установщик с официального сайта Microsoft?",
                "Клевер · Первый запуск",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Information) == DialogResult.Yes)
            {
                try
                {
                    System.Diagnostics.Process.Start(
                        new System.Diagnostics.ProcessStartInfo(download)
                        {
                            UseShellExecute = true
                        })?.Dispose();
                }
                catch (Exception ex) when (
                    ex is System.ComponentModel.Win32Exception
                    or InvalidOperationException)
                {
                    MessageBox.Show(
                        this,
                        "Установите WebView2 Runtime:\n" + download,
                        Text
                    );
                }
            }

            Close();
        }
        catch (Exception ex) when (!exiting)
        {
            if (test)
            {
                Environment.ExitCode = 1;

                try { File.WriteAllText("smoke.log", ex.ToString()); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
            else
            {
                MessageBox.Show(
                    this,
                    "Не удалось запустить Клевер.\n\n" + ex.Message,
                    Text,
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
            }

            Close();
        }
        catch (Exception) when (exiting) { }
    }

    void ShellResourceRequested(
        object? sender,
        CoreWebView2WebResourceRequestedEventArgs e)
    {
        string url = e.Request.Uri;

        if (!url.StartsWith(Home, StringComparison.Ordinal))
            return;

        string name = url[Home.Length..];

        try
        {
            if (name.Length == 0)
            {
                StartupLog("shell resource page");

                string nonce = Convert.ToBase64String(
                    RandomNumberGenerator.GetBytes(18)
                );

                string headers =
                    "Content-Type: text/html; charset=utf-8\r\n" +
                    "Cache-Control: no-store\r\n" +
                    "X-Content-Type-Options: nosniff\r\n" +
                    "Referrer-Policy: no-referrer\r\n" +
                    "Content-Security-Policy: " +
                    "default-src 'none'; " +
                    $"script-src 'nonce-{nonce}'; " +
                    "style-src 'unsafe-inline'; " +
                    "font-src 'self'; " +
                    "img-src 'self' data: blob: https:; " +
                    "media-src 'self'; " +
                    "object-src 'none'; " +
                    "base-uri 'none'; " +
                    "form-action 'none'; " +
                    "frame-ancestors 'none'";

                e.Response = engine.CreateWebResourceResponse(
                    ShellDocument(nonce), 200, "OK", headers
                );

                return;
            }

            if (name.StartsWith("wallpaper?", StringComparison.Ordinal) &&
                File.Exists(Wallpaper))
            {
                e.Response = BrowserFileResponse(
                    Wallpaper, "image/jpeg"
                );

                return;
            }

            if (name.StartsWith("wallpaper-video?", StringComparison.Ordinal) &&
                !string.IsNullOrWhiteSpace(prefs.liveWallpaperPath) &&
                File.Exists(prefs.liveWallpaperPath))
            {
                string mime = Path.GetExtension(prefs.liveWallpaperPath)
                    .ToLowerInvariant() switch
                {
                    ".webm" => "video/webm",
                    ".mp4" => "video/mp4",
                    ".m4v" => "video/mp4",
                    _ => ""
                };

                if (mime.Length > 0)
                {
                    e.Response = BrowserFileResponse(
                        prefs.liveWallpaperPath, mime
                    );

                    return;
                }
            }

            string type = name switch
            {
                "Manrope.ttf" => "font/ttf",

                _ when name.EndsWith(".jpg", StringComparison.Ordinal) &&
                    typeof(Program).Assembly
                        .GetManifestResourceInfo(name) != null
                    => "image/jpeg",

                _ => ""
            };

            if (type.Length > 0)
            {
                e.Response = engine.CreateWebResourceResponse(
                    Program.Resource(name),
                    200,
                    "OK",
                    $"Content-Type: {type}\r\n" +
                    "Cache-Control: private, max-age=3600\r\n" +
                    "X-Content-Type-Options: nosniff"
                );

                return;
            }
        }
        catch (Exception ex) when (
            ex is IOException or UnauthorizedAccessException
            or ArgumentException)
        {
            StartupLog("Resource: " + ex.Message);
        }

        e.Response = engine.CreateWebResourceResponse(
            null, 404, "Missing", "Cache-Control: no-store"
        );
    }

    CoreWebView2WebResourceResponse BrowserFileResponse(
        string path,
        string mime)
    {
        var stream = new FileStream(
            path,
            FileMode.Open,
            FileAccess.Read,
            FileShare.Read | FileShare.Delete,
            65536,
            FileOptions.SequentialScan
        );

        try
        {
            return engine.CreateWebResourceResponse(
                stream,
                200,
                "OK",
                $"Content-Type: {mime}\r\n" +
                "Cache-Control: no-store\r\n" +
                "X-Content-Type-Options: nosniff"
            );
        }
        catch
        {
            stream.Dispose();
            throw;
        }
    }

    // Восстановление вкладок и первоначальная синхронизация.

    void BrowserReady()
    {
        StartupLog("ready");

        bool first = !ready;

        if (first)
        {
            if (prefs.On("restore", true) || vpn.restoreOnce)
            {
                if (prefs.sessionItems.Count > 0)
                {
                    foreach (var item in prefs.sessionItems)
                    {
                        tabs.Add(new(++next)
                        {
                            Url = Web(item.url) ? item.url : "",
                            Title = item.title ?? "",
                            Pinned = item.pinned,
                            Group = item.group ?? "",
                            StackId = item.stackId ?? "",
                            WsId = string.IsNullOrWhiteSpace(item.wsId)
                                ? "default"
                                : item.wsId
                        });
                    }
                }
                else
                {
                    foreach (string url in prefs.session)
                    {
                        tabs.Add(new(++next)
                        {
                            Url = Web(url) ? url : ""
                        });
                    }
                }

                if (vpn.restoreOnce)
                {
                    vpn.restoreOnce = false;
                    vpn.Save(VpnFile);
                }
            }

            if (tabs.Count == 0)
                tabs.Add(new(++next));

            StartupLog($"Restoring {tabs.Count} tabs, active={prefs.active}");

            ready = true;

            if (cover is { } greeting)
                _ = WaitForPaint(greeting);

            sleeper.Start();
            StartFilterWhenReady();
        }
        else
        {
            openShellOverlays.Clear();

            if (!shell.IsDisposed)
                shell.SendToBack();
        }

        Send(new
        {
            init = true,
            prefs.options,
            prefs.history,
            wallpaper = File.Exists(Wallpaper),
            liveWallpaper =
                !string.IsNullOrWhiteSpace(prefs.liveWallpaperPath) &&
                File.Exists(prefs.liveWallpaperPath),
            liveWallpaperExt = Path.GetExtension(prefs.liveWallpaperPath),
            incognito = incognitoMode,
            maximized = cornerMode == 1,
            full
        });

        if (first && (Program.StartupVpnOn || Program.StartupVpnOff))
        {
            vpn.enabled = Program.StartupVpnOn;

            vpn.Save(VpnFile);
            ApplyVpnRuntimeState();
        }

        if (first &&
            Program.StartupUrl.Length > 0 &&
            Web(Program.StartupUrl))
        {
            NewTab(Program.StartupUrl);
        }

        if (selected == null)
        {
            SelectTab(tabs[Math.Clamp(
                prefs.active, 0, tabs.Count - 1
            )]);
        }
        else
        {
            SelectTab(selected);
        }

        StartupLog("active tab selected");

        BrowserPost(() =>
        {
            PublishDownloads();
            ShieldState();
            PublishVpn();
            PublishPrivacyState();
            PublishV10State();
            PublishFingerprintState();
            PublishV30State();

            _ = PublishExtensions();

            PublishVaultState();

            if (first)
                InitAgentControl();

            Place();
        });

        if (first && test && !checkingStartup)
        {
            string[] args = Environment.GetCommandLineArgs();

            _ = args.Contains("--frames")
                ? FrameTest()
                : args.Contains("--bench")
                    ? Benchmark()
                    : Smoke();
        }
    }

    void BrowserPost(Action action)
    {
        if (exiting || IsDisposed || !IsHandleCreated)
            return;

        try
        {
            BeginInvoke(new Action(() =>
            {
                if (!exiting && !IsDisposed)
                    action();
            }));
        }
        catch (InvalidOperationException) { }
    }

    // Сообщения от интерфейса.

    void Receive(JsonElement msg)
    {
        if (msg.ValueKind != JsonValueKind.Object ||
            !msg.TryGetProperty("cmd", out var command) ||
            command.ValueKind != JsonValueKind.String)
        {
            return;
        }

        string action = command.GetString() ?? "";

        msg.TryGetProperty("arg", out var arg);

        if (action == "ready")
        {
            BrowserReady();
            return;
        }

        if (!ready || exiting) return;

        var page = selected?.View?.CoreWebView2;

        switch (action)
        {
            case "about":
                Send(new
                {
                    about = typeof(Program).Assembly
                        .GetName().Version?.ToString(3) ?? "1.0.33",

                    runtime = engine.BrowserVersionString,

                    notices = new Dictionary<string, string>
                    {
                        ["Правила блокировки"] = Program.Read("NOTICE.md"),
                        ["Manrope"] = Program.Read("OFL.txt"),

                        ["Microsoft WebView2 SDK"] =
                            Program.Read("WebView2-LICENSE.txt") + "\n" +
                            Program.Read("WebView2-NOTICE.txt"),

                        [".NET и Windows Desktop"] =
                            Program.Read("Dotnet-LICENSE.txt") + "\n" +
                            Program.Read("Desktop-LICENSE.txt"),

                        ["Компоненты .NET"] =
                            Program.Read("Dotnet-NOTICES.txt")
                    }
                });
                break;

            case "welcome":
                ShowGreeting(true);
                break;

            case "painted":
                StartupLog("page painted");
                cover?.Ready();
                break;

            case "shield":
                if (startupFilter.Task.IsCompleted)
                    _ = ConfigureShield(arg.Clone());
                break;

            case "extensions": _ = HandleExtensions(arg.Clone()); break;
            case "vault": HandleVault(arg.Clone()); break;
            case "updater": HandleUpdater(arg.Clone()); break;
            case "v27": HandleV27(arg.Clone()); break;
            case "ai": HandleAi(arg.Clone()); break;
            case "v30": HandleV30(arg.Clone()); break;
            case "sync": HandleSync(arg.Clone()); break;
            case "containers": HandleContainers(arg.Clone()); break;
            case "focusMode": HandleFocus(arg.Clone()); break;
            case "rail-context-menu": HandleRailContextMenu(arg.Clone()); break;
            case "studio": HandleStudio(arg.Clone()); break;
            case "translate": HandleTranslate(arg.Clone()); break;
            case "v230": HandleV230(arg.Clone()); break;
            case "smartSearch": HandleSmartSearch(arg.Clone()); break;
            case "darkMode": HandleDarkMode(arg.Clone()); break;
            case "adaptiveTheme": HandleAdaptiveTheme(arg.Clone()); break;
            case "winterSiteTheme": HandleWinterSiteTheme(arg.Clone()); break;
            case "siteAnim": HandleSiteAnim(arg.Clone()); break;
            case "videoPerf": HandleVideoPerf(arg.Clone()); break;
            case "privacy": HandlePrivacy(arg.Clone()); break;
            case "features": HandleFeatures(arg.Clone()); break;
            case "v10": HandleV10(arg.Clone()); break;
            case "vpn": _ = HandleVpn(arg.Clone()); break;
            case "defaultBrowser": HandleDefaultBrowser(arg.Clone()); break;
            case "v301Widgets": HandleCustomWidgets(arg.Clone()); break;
            case "power": HandlePowerAction(arg.Clone()); break;
            case "find": _ = FindInPage(arg.Clone()); break;

            case "tabPreview": HandleTabPreviewMessage(arg.Clone()); break;
            case "mediaPopup": HandleMediaPopupMessage(arg.Clone()); break;
            case "quickMenu": HandleQuickMenuMessage(arg.Clone()); break;
            case "shell-overlay":
                if (arg.ValueKind == JsonValueKind.Object &&
                    arg.TryGetProperty("id", out var overlayId) &&
                    overlayId.ValueKind == JsonValueKind.String &&
                    arg.TryGetProperty("open", out var overlayOpen) &&
                    overlayOpen.ValueKind is JsonValueKind.True
                        or JsonValueKind.False)
                {
                    SetShellOverlay(
                        overlayId.GetString() ?? "",
                        overlayOpen.GetBoolean()
                    );
                }
                break;

            case "importCookies":
                BrowserPost(PromptCookieImport);
                break;

            case "historyImport":
            {
                var data = arg.Clone();
                BrowserPost(() => HandleHistoryImport(data));
                break;
            }

            case "bookmarksIo":
            {
                var data = arg.Clone();
                BrowserPost(() => HandleBookmarksIo(data));
                break;
            }

            case "fingerprint":
            {
                var data = arg.Clone();
                BrowserPost(() => HandleFingerprint(data));
                break;
            }

            case "pinTab":
                if (Find(arg) is Tab pinned)
                {
                    pinned.Pinned = !pinned.Pinned;
                    Sync();
                    Dirty();
                }
                break;

            case "groupTab":
                if (arg.ValueKind == JsonValueKind.Object &&
                    arg.TryGetProperty("id", out var groupId) &&
                    Find(groupId) is Tab grouped)
                {
                    grouped.Group =
                        arg.TryGetProperty("group", out var group) &&
                        group.ValueKind == JsonValueKind.String
                            ? group.GetString() ?? ""
                            : "";

                    Sync();
                    Dirty();
                }
                break;

            case "marked" when test:
                if (arg.ValueKind == JsonValueKind.Number &&
                    arg.TryGetInt32(out int rendered) &&
                    selected != null &&
                    rendered == selected.Id)
                {
                    tabRendered?.TrySetResult(selected.Id);
                }
                break;

            case "layout":
                ReceiveBrowserLayout(arg);
                break;

            case "options":
            {
                if (arg.ValueKind != JsonValueKind.Object) break;

                int oldSleep = prefs.Number("sleep", 5);

                prefs.options = arg.Clone();
                Dirty();

                if (oldSleep > 0 && prefs.Number("sleep", 5) <= 0)
                {
                    foreach (var item in tabs.Where(t => t.Asleep))
                    {
                        try
                        {
                            item.View?.CoreWebView2?.Resume();
                            item.Asleep = false;
                        }
                        catch (Exception ex) when (
                            ex is COMException or InvalidOperationException)
                        {
                            StartupLog("Resume: " + ex.Message);
                        }
                    }

                    Sync();
                }

                break;
            }

            case "clearHistory":
                prefs.history.Clear();
                Dirty();
                Send(new { prefs.history });
                break;

            case "forget":
                if (arg.ValueKind == JsonValueKind.String)
                {
                    string? url = arg.GetString();

                    prefs.history.RemoveAll(v => v.url == url);
                    Dirty();

                    Send(new { prefs.history });
                }
                break;

            case "transfer":
                HandleDownload(arg.Clone());
                break;

            case "clearData":
                _ = ClearData();
                break;

            case "pickWallpaper":
                BrowserPost(PickWallpaper);
                break;

            case "resetWallpaper":
                if (!importing)
                {
                    File.Delete(Wallpaper);
                    Send(new { wallpaper = false });
                }
                break;

            case "new":
                NewTab();
                break;

            case "open":
                if (arg.ValueKind == JsonValueKind.String &&
                    arg.GetString() is { Length: > 0 } urlToOpen &&
                    selected != null &&
                    !TryHandleKleverProtocol(urlToOpen))
                {
                    Navigate(selected, urlToOpen);
                }
                break;

            case "newUrl":
                if (arg.ValueKind == JsonValueKind.String &&
                    arg.GetString() is string newUrl &&
                    Web(newUrl))
                {
                    NewTab(newUrl);
                }
                break;

            case "select":
                if (Find(arg) is Tab target)
                    SelectTab(target);
                break;

            case "keep":
                if (selected != null)
                {
                    selected.Keep = !selected.Keep;
                    Sync();
                    Dirty();
                }
                break;

            case "close":
                if (Find(arg) is Tab closing)
                    CloseTab(closing);
                break;

            case "mute":
                if (Find(arg)?.View?.CoreWebView2 is { } audio)
                {
                    audio.IsMuted = !audio.IsMuted;
                    Sync();
                }
                break;

            case "move":
                if (arg.ValueKind == JsonValueKind.Array &&
                    arg.GetArrayLength() == 2 &&
                    Find(arg[0]) is Tab source &&
                    Find(arg[1]) is Tab destination &&
                    source != destination)
                {
                    int index = tabs.IndexOf(destination);

                    tabs.Remove(source);
                    tabs.Insert(index, source);

                    Sync();
                    Dirty();
                }
                break;

            case "restore":
                Reopen();
                break;

            case "back":
                if (page?.CanGoBack == true) page.GoBack();
                break;

            case "forward":
                if (page?.CanGoForward == true) page.GoForward();
                break;

            case "reload":
                if (selected?.Busy == true) page?.Stop();
                else page?.Reload();
                break;

            case "archive":
            {
                var owner = page ?? shell.CoreWebView2;

                if (owner == null) break;

                if (owner.IsDefaultDownloadDialogOpen)
                    owner.CloseDefaultDownloadDialog();
                else
                    owner.OpenDefaultDownloadDialog();

                break;
            }

            case "zoom":
                if (selected?.View is { IsDisposed: false } view &&
                    arg.ValueKind == JsonValueKind.Number &&
                    arg.TryGetDouble(out double zoom) &&
                    double.IsFinite(zoom))
                {
                    view.ZoomFactor = Math.Clamp(zoom, .25, 5);
                    Sync();
                }
                break;

            case "min":
                WindowState = FormWindowState.Minimized;
                break;

            case "max":
                Maximize();
                break;

            case "quit":
                Close();
                break;

            case "full":
                Fullscreen(!full);
                break;

            case "focus":
                if (openShellOverlays.Count == 0)
                    selected?.View?.Focus();
                break;
        }
    }

    void ReceiveBrowserLayout(JsonElement arg)
    {
        if (arg.ValueKind != JsonValueKind.Array ||
            arg.GetArrayLength() != 3 ||
            arg[0].ValueKind != JsonValueKind.Number ||
            arg[1].ValueKind != JsonValueKind.Number ||
            arg[2].ValueKind != JsonValueKind.Number ||
            !arg[0].TryGetInt32(out int l) ||
            !arg[1].TryGetInt32(out int t) ||
            !arg[2].TryGetInt32(out int r))
        {
            return;
        }

        l = Math.Clamp(l, 0, 2000);
        t = Math.Clamp(t, 0, 1000);
        r = Math.Clamp(r, 0, 3000);

        bool ltChanged = left != l || top != t;
        left = l;
        top = t;

        if (r != targetRightWidth || (rightAnimTimer?.Enabled != true && right != r))
        {
            AnimateRightWidthTo(r);
        }
        else if (ltChanged)
        {
            if (placing) QueueBrowserPlace();
            else Place();
        }
    }

    void AnimateRightWidthTo(int newTarget)
    {
        if (exiting || IsDisposed) return;

        if (rightAnimTimer == null)
        {
            rightAnimTimer = new System.Windows.Forms.Timer { Interval = 16 };
            rightAnimTimer.Tick += (_, _) => StepRightWidthAnimation();
        }

        rightAnimTimer.Stop();
        startRightWidth = right;
        currentRightWidth = right;
        targetRightWidth = newTarget;

        if (Math.Abs(targetRightWidth - startRightWidth) < 4 || !IsHandleCreated || !Visible)
        {
            right = targetRightWidth;
            currentRightWidth = targetRightWidth;
            if (placing) QueueBrowserPlace();
            else Place();
            InvalidateHostAndShell();
            return;
        }

        rightAnimStartTicks = System.Diagnostics.Stopwatch.GetTimestamp();
        rightAnimTimer.Start();
    }

    void StepRightWidthAnimation()
    {
        if (exiting || IsDisposed)
        {
            rightAnimTimer?.Stop();
            return;
        }

        double elapsedMs = (System.Diagnostics.Stopwatch.GetTimestamp() - rightAnimStartTicks) * 1000.0 / System.Diagnostics.Stopwatch.Frequency;
        double t = Math.Clamp(elapsedMs / RightAnimDurationMs, 0.0, 1.0);
        // ease-out cubic: 1 - (1 - t)^3
        double ease = 1.0 - Math.Pow(1.0 - t, 3.0);
        double nextPxD = startRightWidth + (targetRightWidth - startRightWidth) * ease;
        currentRightWidth = nextPxD;
        int nextPx = (int)Math.Round(nextPxD);

        if (right != nextPx)
        {
            right = nextPx;
            Place();
        }

        if (t >= 1.0)
        {
            rightAnimTimer?.Stop();
            right = targetRightWidth;
            currentRightWidth = targetRightWidth;
            Place();
            InvalidateHostAndShell();
        }
    }

    void InvalidateHostAndShell()
    {
        try
        {
            if (selected?.View is { IsDisposed: false } v)
            {
                v.Invalidate(true);
                v.Update();
            }
            if (!shell.IsDisposed)
            {
                shell.Invalidate(true);
                shell.Update();
            }
            Invalidate(true);
        }
        catch { }
    }

    // Пользовательские обои.

    async void PickWallpaper()
    {
        if (importing || exiting) return;

        importing = true;

        try
        {
            using var dialog = new OpenFileDialog
            {
                Title = "Выберите обои для Клевера",
                Filter = "Изображения|*.png;*.jpg;*.jpeg;*.bmp",
                CheckFileExists = true,
                RestoreDirectory = true
            };

            if (dialog.ShowDialog(this) != DialogResult.OK)
                return;

            string path = dialog.FileName;

            await Task.Run(() => ImportWallpaper(path));

            if (!exiting)
                Send(new { wallpaper = true });
        }
        catch (Exception ex) when (
            ex is IOException or UnauthorizedAccessException
            or ArgumentException or ExternalException
            or OutOfMemoryException)
        {
            Notify("Не удалось импортировать изображение. " + ex.Message);
        }
        finally
        {
            importing = false;
        }
    }

    void ImportWallpaper(string path)
    {
        if (new FileInfo(path).Length > 32 * 1024 * 1024)
            throw new IOException("Выберите файл до 32 МБ.");

        using var source = Image.FromFile(path);

        if ((long)source.Width * source.Height > 50_000_000)
            throw new IOException("Изображение больше 50 Мп.");

        double scale = Math.Min(
            1,
            3840d / Math.Max(source.Width, source.Height)
        );

        int w = Math.Max(1, (int)Math.Round(source.Width * scale));
        int h = Math.Max(1, (int)Math.Round(source.Height * scale));

        using var preview = new Bitmap(w, h);

        using (var g = Graphics.FromImage(preview))
        {
            g.Clear(Color.FromArgb(14, 23, 30));

            g.InterpolationMode =
                System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;

            g.PixelOffsetMode =
                System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;

            g.DrawImage(source, 0, 0, w, h);
        }

        string temp = Wallpaper + "." + Guid.NewGuid().ToString("N") + ".tmp";

        try
        {
            var codec = System.Drawing.Imaging.ImageCodecInfo
                .GetImageEncoders()
                .FirstOrDefault(c => c.MimeType == "image/jpeg");

            if (codec != null)
            {
                using var quality =
                    new System.Drawing.Imaging.EncoderParameters(1);

                quality.Param[0] = new System.Drawing.Imaging.EncoderParameter(
                    System.Drawing.Imaging.Encoder.Quality,
                    92L
                );

                preview.Save(temp, codec, quality);
            }
            else
            {
                preview.Save(temp, System.Drawing.Imaging.ImageFormat.Jpeg);
            }

            File.Move(temp, Wallpaper, true);
        }
        finally
        {
            try { File.Delete(temp); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    // IPC и сохранение состояния.

    Tab? Find(JsonElement value)
    {
        return value.ValueKind == JsonValueKind.Number &&
               value.TryGetInt32(out int id)
            ? tabs.Find(t => t.Id == id)
            : null;
    }

    void Send(object message)
    {
        if (!ready || exiting || IsDisposed || shell.IsDisposed)
            return;

        if (InvokeRequired)
        {
            BrowserPost(() => Send(message));
            return;
        }

        try
        {
            shell.CoreWebView2?.PostWebMessageAsJson(
                JsonSerializer.Serialize(message)
            );
        }
        catch (Exception ex) when (
            ex is COMException or InvalidOperationException)
        {
        }
    }

    void Notify(string text) => Send(new { toast = text });

    void Dirty()
    {
        if (exiting || incognitoMode || secondaryWindow)
            return;

        writer.Stop();
        writer.Start();
    }

    static bool IsSaveableTabUrl(string? url) =>
        !string.IsNullOrWhiteSpace(url) &&
        !url.Equals("about:blank", StringComparison.OrdinalIgnoreCase) &&
        !url.StartsWith(Home, StringComparison.OrdinalIgnoreCase) &&
        Web(url);

    void Save()
    {
        if (incognitoMode || secondaryWindow) return;

        writer.Stop();

        // Не создаём очередь из десятков снимков при медленном диске.
        if (!exiting && !pendingSave.IsCompleted)
        {
            writer.Start();
            return;
        }

        bool keepSession = prefs.On("restore", true) || vpn.restoreOnce;

        List<Tab> saveTabs = keepSession
            ? tabs.Where(t => IsSaveableTabUrl(t.Url)).ToList()
            : [];

        prefs.session = saveTabs.Select(t => t.Url).ToList();

        prefs.sessionItems = saveTabs.Select(t =>
            new TabSessionItem(
                t.Url,
                t.Title,
                t.Pinned,
                t.Group,
                t.StackId,
                string.IsNullOrEmpty(t.WsId) ? "default" : t.WsId
            )
        ).ToList();

        prefs.active = Math.Max(
            0,
            selected != null ? saveTabs.IndexOf(selected) : 0
        );

        if (!full && WindowState != FormWindowState.Minimized)
        {
            prefs.maximized = WindowState == FormWindowState.Maximized;

            Size size = prefs.maximized ? RestoreBounds.Size : Size;

            if (size.Width > 0 && size.Height > 0)
            {
                prefs.width = size.Width;
                prefs.height = size.Height;
            }
        }

        var snapshot = prefs.Snapshot();

        if (exiting)
        {
            try
            {
                if (!pendingSave.Wait(TimeSpan.FromSeconds(2))) StartupLog("Previous save timed out on exit");
            }
            catch (Exception ex)
            {
                StartupLog("Previous save: " + ex.Message);
            }

            try
            {
                snapshot.Save(file);

                StartupLog(
                    $"Saved {snapshot.sessionItems.Count} tabs on exit."
                );
            }
            catch (Exception ex)
            {
                StartupLog("Save on exit failed: " + ex.Message);
            }

            return;
        }

        pendingSave = Task.Run(() =>
        {
            try
            {
                snapshot.Save(file);
            }
            catch (Exception ex)
            {
                BrowserPost(() =>
                    Notify("Ошибка сохранения настроек. " + ex.Message)
                );
            }
        });
    }

    async Task ClearData()
    {
        if (clearingData || exiting ||
            shell.CoreWebView2?.Profile is not { } browserProfile)
        {
            return;
        }

        clearingData = true;

        try
        {
            await browserProfile.ClearBrowsingDataAsync(
                CoreWebView2BrowsingDataKinds.AllSite |
                CoreWebView2BrowsingDataKinds.DiskCache |
                CoreWebView2BrowsingDataKinds.BrowsingHistory
            );

            if (exiting) return;

            prefs.history.Clear();

            Dirty();
            Send(new { prefs.history });

            Notify("Данные сайтов и история очищены.");
        }
        catch (Exception ex)
        {
            Notify("Не удалось очистить данные. " + ex.Message);
        }
        finally
        {
            clearingData = false;
        }
    }

    // Управление окном.

    void Maximize()
    {
        if (full) Fullscreen(false);

        var monitor = Screen.FromControl(this);

        MaximizedBounds = new Rectangle(
            monitor.WorkingArea.Left - monitor.Bounds.Left,
            monitor.WorkingArea.Top - monitor.Bounds.Top,
            monitor.WorkingArea.Width,
            monitor.WorkingArea.Height
        );

        WindowState = WindowState == FormWindowState.Maximized
            ? FormWindowState.Normal
            : FormWindowState.Maximized;
    }

    void Fullscreen(bool on)
    {
        if (on == full || exiting) return;

        if (on)
        {
            var monitor = Screen.FromControl(this);

            previous = WindowState;

            beforeFull = WindowState == FormWindowState.Normal
                ? Bounds
                : RestoreBounds;

            full = true;

            WindowState = FormWindowState.Normal;
            Bounds = monitor.Bounds;

            Send(new { full, site = selected?.Url ?? "" });
        }
        else
        {
            full = false;

            if (beforeFull.Width > 0 && beforeFull.Height > 0)
                Bounds = beforeFull;

            WindowState = previous;

            Send(new { full });
        }

        Place();
    }

    int Px(int units) =>
        (int)Math.Round(units * DeviceDpi / 96.0);

    int Edge =>
        full || WindowState == FormWindowState.Maximized ? 0 : Px(4);

    // HTML-оверлеи должны находиться поверх всех дочерних WebView2.

    bool translatorDocked;

    // requires: name.Length <= 160 && !exiting
    // ensures: lightweight popups never raise opaque shell over website
    void SetShellOverlay(string name, bool open)
    {
        if (string.IsNullOrWhiteSpace(name) ||
            name.Length > 160 || exiting)
        {
            return;
        }

        // Never raise the full-window opaque shell over the website for lightweight popups/tooltips
        if (name is "#tabHoverCard" or "#mediaMini" or "#smartDrop" or "#sbMenu")
        {
            return;
        }

        // Dock translator as a right-hand side strip instead of covering the website
        if (name is "#transPopover" or "#translatePop" or "#v31TransPop")
        {
            if (translatorDocked == open) return;
            translatorDocked = open;
            Place();
            return;
        }

        bool changed = open
            ? openShellOverlays.Add(name)
            : openShellOverlays.Remove(name);

        if (!changed) return;

        if (openShellOverlays.Count > 0)
        {
            shell.BringToFront();

            if (open)
                shell.Focus();
        }
        else
        {
            shell.SendToBack();

            Place();
        }

        if (cover is { IsDisposed: false })
            cover.BringToFront();
    }

    void ResetShellOverlays()
    {
        if (exiting || IsDisposed) return;
        HideAllNativePopups();
        try
        {
            if (openShellOverlays.Count == 0 && !translatorDocked) return;
            openShellOverlays.Clear();
            translatorDocked = false;
            shell.SendToBack();
            Place();
            if (selected?.View is { IsDisposed: false } v && Web(selected.Url))
            {
                v.Visible = true;
                v.BringToFront();
            }
        }
        catch { }
    }

    void QueueBrowserPlace()
    {
        if (placeQueued || exiting || IsDisposed || !IsHandleCreated)
            return;

        placeQueued = true;

        BrowserPost(() =>
        {
            placeQueued = false;
            Place();
        });
    }

    (int x, int y, int w, int h)? lastPanelGeometry;

    void SyncBrowserPanelGeometry(Rectangle rect, int width)
    {
        if (width <= 0 || full || string.IsNullOrEmpty(activeWebPanelId))
        {
            lastPanelGeometry = null;
            return;
        }

        double factor = 96d / Math.Max(1, DeviceDpi);

        int x = (int)Math.Round((rect.Left - shell.Left) * factor);
        int y = (int)Math.Round((rect.Top - shell.Top) * factor);

        int w = (int)Math.Round(width * factor);
        int h = (int)Math.Round(Px(40) * factor);

        var geometry = (x, y, w, h);

        if (lastPanelGeometry == geometry) return;

        lastPanelGeometry = geometry;

        Send(new { webPanelBounds = new[] { x, y, w, h } });
    }

    void Place()
    {
        if (WindowState == FormWindowState.Minimized ||
            exiting || IsDisposed || shell.IsDisposed)
        {
            return;
        }

        if (placing)
        {
            QueueBrowserPlace();
            return;
        }

        placing = true;

        var applied = (left, top, right);

        try
        {
            UpdateFrame();
            lastVisible = WindowState;

            var rect = ClientRectangle;

            rect.Inflate(-Edge, -Edge);

            if (rect.Width <= 0 || rect.Height <= 0)
                return;

            if (shell.Bounds != rect)
                shell.Bounds = rect;

            if (cover is { IsDisposed: false } && cover.Bounds != rect)
                cover.Bounds = rect;

            if (!full)
            {
                int l = Math.Min(rect.Right - 1, rect.Left + Px(left));
                int t = Math.Min(rect.Bottom - 1, rect.Top + Px(top));
                int trWidth = translatorDocked ? Math.Min(Px(340), Math.Max(0, (rect.Right - l) - Px(320))) : 0;
                int r = Math.Max(l + 1, rect.Right - Px(right) - trWidth);

                rect = Rectangle.FromLTRB(l, t, r, rect.Bottom);
            }

            PlaceWebPanel(rect);

            int offset = WebPanelOffsetPx(rect.Width);

            SyncBrowserPanelGeometry(rect, offset);

            if (offset > 0)
            {
                int x = Math.Min(rect.Right - 1, rect.Left + offset);

                rect = Rectangle.FromLTRB(
                    x, rect.Top, rect.Right, rect.Bottom
                );
            }

            if (splitTabId >= 0 && !full)
            {
                PlaceSplit(rect);
            }
            else if (selected?.View is { IsDisposed: false } view &&
                     view.Bounds != rect)
            {
                view.Bounds = rect;
            }

            if (openShellOverlays.Count > 0)
                shell.BringToFront();

            if (cover is { IsDisposed: false })
                cover.BringToFront();
        }
        finally
        {
            placing = false;

            if (applied != (left, top, right))
                QueueBrowserPlace();
        }
    }

    // Изменение размеров безрамочного окна.

    protected override void WndProc(ref Message m)
    {
        base.WndProc(ref m);

        const int WM_NCHITTEST = 0x84;

        if (m.Msg != WM_NCHITTEST || Edge == 0)
            return;

        long packed = m.LParam.ToInt64();

        var point = PointToClient(new Point(
            unchecked((short)(packed & 0xffff)),
            unchecked((short)((packed >> 16) & 0xffff))
        ));

        int edge = Edge;

        bool l = point.X < edge;
        bool r = point.X >= ClientSize.Width - edge;
        bool u = point.Y < edge;
        bool d = point.Y >= ClientSize.Height - edge;

        if (l || r || u || d)
        {
            m.Result = u
                ? (l ? 13 : r ? 14 : 12)
                : d
                    ? (l ? 16 : r ? 17 : 15)
                    : l ? 10 : 11;
        }
    }
}