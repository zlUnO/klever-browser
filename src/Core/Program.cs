using System.Reflection;
using System.Text.Json;
using Microsoft.Web.WebView2.WinForms;

namespace Klever;

static class Program
{
    internal static string StartupUrl = "";
    internal static bool StartupVpnOn;
    internal static bool StartupVpnOff;
    internal static int StartupAgentPort;
    internal static string StartupAgentToken = "";
    internal static bool DevShell;

    internal static string UiOverrideDir = "";
    internal static string UiOverrideVersion = "";

    static readonly HashSet<string> UiOverrideExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".html", ".css", ".js", ".jpg", ".jpeg", ".png", ".svg",
        ".ico", ".ttf", ".woff2", ".json", ".txt"
    };

    static string CurrentExeSemVer()
    {
        var v = Assembly.GetExecutingAssembly().GetName().Version;
        if (v == null) return "0.0.0";
        return $"{Math.Max(0, v.Major)}.{Math.Max(0, v.Minor)}.{Math.Max(0, v.Build)}";
    }

    static bool TryParseVer3(string raw, out Version parsed)
    {
        parsed = new Version(0, 0, 0);
        if (string.IsNullOrWhiteSpace(raw)) return false;
        string s = raw.Trim().TrimStart('v', 'V');
        int dash = s.IndexOf('-');
        if (dash >= 0) s = s[..dash];
        var parts = s.Split('.');
        if (parts.Length < 2) return false;
        int major = int.TryParse(parts[0], out var ma) && ma >= 0 ? ma : -1;
        int minor = int.TryParse(parts[1], out var mi) && mi >= 0 ? mi : -1;
        int patch = parts.Length >= 3 && int.TryParse(parts[2], out var pa) && pa >= 0 ? pa : 0;
        if (major < 0 || minor < 0) return false;
        parsed = new Version(major, minor, patch);
        return true;
    }

    internal static void InitUiOverride(string profileDir)
    {
        UiOverrideDir = "";
        UiOverrideVersion = "";
        if (string.IsNullOrWhiteSpace(profileDir)) return;
        try
        {
            string dir = Path.Combine(profileDir, "ui-override");
            if (!Directory.Exists(dir)) return;

            string ovRaw = "";
            string verTxt = Path.Combine(dir, "version.txt");
            string manifestJson = Path.Combine(dir, "manifest.json");
            if (File.Exists(verTxt))
            {
                ovRaw = File.ReadAllText(verTxt).Trim();
            }
            else if (File.Exists(manifestJson))
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(manifestJson));
                if (doc.RootElement.TryGetProperty("version", out var vEl))
                    ovRaw = vEl.GetString()?.Trim() ?? "";
            }

            if (!TryParseVer3(ovRaw, out var ovVer)) return;
            if (!TryParseVer3(CurrentExeSemVer(), out var exeVer)) exeVer = new Version(0, 0, 0);

            // Use override only when its version is >= the running EXE version
            if (ovVer >= exeVer)
            {
                UiOverrideDir = Path.GetFullPath(dir);
                UiOverrideVersion = $"{ovVer.Major}.{ovVer.Minor}.{ovVer.Build}";
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            UiOverrideDir = "";
            UiOverrideVersion = "";
        }
    }

    internal static string EffectiveVersion(string exeVersion)
    {
        if (!string.IsNullOrWhiteSpace(UiOverrideVersion)
            && TryParseVer3(UiOverrideVersion, out var ov)
            && TryParseVer3(exeVersion, out var ev)
            && ov > ev)
        {
            return UiOverrideVersion;
        }
        return exeVersion;
    }

    internal static Stream Resource(string file)
    {
        if (!string.IsNullOrEmpty(UiOverrideDir)
            && !string.IsNullOrWhiteSpace(file)
            && string.Equals(Path.GetFileName(file), file, StringComparison.Ordinal)
            && UiOverrideExtensions.Contains(Path.GetExtension(file)))
        {
            try
            {
                string candidate = Path.GetFullPath(Path.Combine(UiOverrideDir, file));
                if (candidate.StartsWith(UiOverrideDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
                    && File.Exists(candidate))
                {
                    var info = new FileInfo(candidate);
                    if (info.Length > 0)
                        return File.OpenRead(candidate);
                }
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
            {
                // Fall back to embedded resource
            }
        }
        return Assembly.GetExecutingAssembly().GetManifestResourceStream(file) ?? throw new FileNotFoundException(file);
    }

    internal static string Read(string file)
    {
        using var reader = new StreamReader(Resource(file));
        return reader.ReadToEnd();
    }

    static string? ArgValue(string[] args, string flag)
    {
        for (int i = 0; i < args.Length - 1; i++)
            if (args[i].Equals(flag, StringComparison.OrdinalIgnoreCase))
                return args[i + 1];
        return null;
    }

    internal static string ResolveDefaultProfile(string[] args)
    {
        string? custom = ArgValue(args, "--profile");
        if (!string.IsNullOrWhiteSpace(custom)) return custom;

        string exeDir = AppContext.BaseDirectory;
        bool portable = args.Contains("--portable") || File.Exists(Path.Combine(exeDir, "portable.flag"));
        if (portable) return Path.Combine(exeDir, "Profile");

        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Klever", "Profile");
    }

    [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AttachConsole(int dwProcessId);

    [STAThread]
    static void Main(string[] args)
    {
        // Single-EXE CLI mode talking to running Klever loopback agent API
        if (args.Contains("--cli"))
        {
            if (OperatingSystem.IsWindows())
                AttachConsole(-1); // ATTACH_PARENT_PROCESS so stdout/stderr appear in terminal
            string profileForCli = ResolveDefaultProfile(args);
            Environment.ExitCode = Browser.RunCli(args, profileForCli);
            return;
        }

        StartupUrl = ArgValue(args, "--url") ?? "";
        StartupVpnOn = args.Contains("--vpn-on");
        StartupVpnOff = args.Contains("--vpn-off");
        if (int.TryParse(ArgValue(args, "--agent-port"), out int ap) && ap is > 0 and < 65536)
            StartupAgentPort = ap;
        StartupAgentToken = ArgValue(args, "--agent-token") ?? "";
        DevShell = args.Contains("--dev-shell");

        ApplicationConfiguration.Initialize();
        bool test = args.Contains("--smoke") || args.Contains("--bench") || args.Contains("--startup-check") || args.Contains("--frames");
        bool incognito = args.Contains("--incognito");
        bool newWindow = args.Contains("--new-window");

        if (incognito)
        {
            string tempProfile = Path.Combine(Path.GetTempPath(), "Klever-incognito-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tempProfile);
            try
            {
                using var browser = new Browser(tempProfile, false, incognito: true);
                Application.Run(browser);
            }
            catch (Exception ex) { MessageBox.Show(ex.Message, "Клевер · Инкогнито"); }
            finally
            {
                try { if (Directory.Exists(tempProfile)) Directory.Delete(tempProfile, true); } catch { }
            }
            return;
        }

        if (newWindow)
        {
            string sharedProfile = ResolveDefaultProfile(args);
            Directory.CreateDirectory(sharedProfile);
            InitUiOverride(sharedProfile);
            try
            {
                using var browser = new Browser(sharedProfile, false, secondaryWindow: true);
                Application.Run(browser);
            }
            catch (Exception ex) { MessageBox.Show(ex.Message, "Клевер"); }
            return;
        }

        string instance = @"Local\Klever_Desktop" + (test ? "_test" : "");
        using var mutex = new Mutex(true, instance, out bool first);
        using var wake = new EventWaitHandle(false, EventResetMode.AutoReset, instance + "_show", out bool canWake);
        if (!first)
        {
            if (!canWake) wake.Set();
            else MessageBox.Show("Закройте окно предыдущей версии Клевера и повторите запуск.", "Клевер");
            return;
        }
        try
        {
            var profile = test ? Path.Combine(Path.GetTempPath(), "Klever-test-" + Guid.NewGuid())
                : ResolveDefaultProfile(args);
            if (args.Contains("--startup-check") && Guid.TryParse(args.Last(), out var checkId))
                profile = Path.Combine(Path.GetTempPath(), "Klever-launch-check-" + checkId);
            Directory.CreateDirectory(profile);
            if (!test) InitUiOverride(profile);
            using var browser = new Browser(profile, test);
            var listener = ThreadPool.RegisterWaitForSingleObject(wake, (_, _) =>
            {
                if (!browser.IsHandleCreated || browser.IsDisposed) return;
                try { browser.BeginInvoke(browser.ShowExisting); }
                catch (InvalidOperationException) { }
            }, null, Timeout.Infinite, false);
            Application.Run(browser);
            listener.Unregister(null);
        }
        catch (Exception ex) { MessageBox.Show(ex.Message, "Клевер"); }
    }
}

sealed class Tab(int id)
{
    public string ContainerId = "default";
    public string ContainerColor = "#8774e1";
    public string ContainerName = "Личный";
    public readonly int Id = id;
    public string Url = "", Title = "";
    public WebView2? View;
    public bool Busy, Suspending, Audio, Muted, Asleep, Back, Forward;
    public bool Parked, Keep, SafeGet, CanDrop;
    public bool Pinned;
    public string Group = "";
    public string StackId = "";
    public string WsId = "default";
    public int Gain = 100;
    public int EqLow, EqMid, EqHigh;
    public int ScrollY;
    public string RestoreUrl = "";
    public double Zoom = 1;
    public DateTime Inactive = DateTime.UtcNow;
    public DateTime LastPopupAt = DateTime.MinValue;
    public int PopupBurst;
    public bool HomographWarn;
    public string HomographReason = "";
}

sealed record Visit(string url, string title, DateTime date);

sealed class UserSnippet
{
    public string id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string name { get; set; } = "";
    public string pattern { get; set; } = "*";
    public string kind { get; set; } = "css";
    public string code { get; set; } = "";
    public bool enabled { get; set; } = true;
}

sealed record TabSessionItem(string url, string title, bool pinned, string group, string stackId, string wsId = "default");

sealed class TextTemplate
{
    public string id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string trigger { get; set; } = "";
    public string value { get; set; } = "";
}

sealed class Prefs
{
    public bool blockAds { get; set; } = true;
    public bool shieldAntiDetect { get; set; } = true;
    public bool shieldVideoSkip { get; set; } = true;
    public bool shieldTrackers { get; set; } = true;
    public bool webrtcProtect { get; set; } = true;
    public bool stripTracking { get; set; } = true;
    public bool httpsUpgrade { get; set; } = true;
    public bool antiClipboardHijack { get; set; } = true;
    public bool autoGameMode { get; set; } = false;
    public bool darkSites { get; set; } = false;
    public int darkBrightness { get; set; } = 96;
    public int darkContrast { get; set; } = 98;
    public string darkTint { get; set; } = "warm";
    public string videoSmoothMode { get; set; } = "auto";
    public string videoCodecPref { get; set; } = "auto";
    public int videoMaxRes { get; set; } = 0;
    public bool videoAutoStepDown { get; set; } = true;
    public bool videoGpuLayer { get; set; } = true;
    public bool smartDownloads { get; set; } = false;
    public bool linkPreview { get; set; } = false;
    public bool minerGuard { get; set; } = true;
    public bool clickjackGuard { get; set; } = true;
    public bool httpPasswordWarn { get; set; } = true;
    public bool shortUrlExpand { get; set; } = true;
    public bool autoMaxQuality { get; set; } = false;
    public bool themeTransition { get; set; } = true;
    public string tabIndicator { get; set; } = "line";
    public string weatherCity { get; set; } = "";
    public int agentPort { get; set; } = 0;
    public string agentToken { get; set; } = "";
    public string spellcheckLang { get; set; } = "ru-RU";
    public string dohMode { get; set; } = "system";
    public string dohCustom { get; set; } = "";
    public string translateLang { get; set; } = "ru";
    public bool winterSiteTheme { get; set; } = true;
    public int winterSiteSnow { get; set; } = 50;
    public string winterSiteAccent { get; set; } = "cyan";
    public bool winterSiteGarland { get; set; } = true;
    public bool winterSiteSleigh { get; set; } = true;
    public string winterSiteExcluded { get; set; } = "";
    public string liveWallpaperPath { get; set; } = "";
    public List<string> allowedSites { get; set; } = [];
    public List<string> darkExcluded { get; set; } = [];
    public Dictionary<string, Dictionary<string, string>> permissions { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, string> userAgents { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, double> siteZoom { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, string> siteNotes { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, List<string>> cosmeticRules { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, string> downloadFolders { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public List<UserSnippet> snippets { get; set; } = [];
    public List<TextTemplate> textTemplates { get; set; } = [];
    public string shieldRevision { get; set; } = "";
    public bool defaultBrowserPrompted { get; set; }
    public JsonElement? options { get; set; }
    public List<Visit> history { get; set; } = [];
    public List<DownloadItem> transfers { get; set; } = [];
    public List<string> session { get; set; } = [];
    public List<TabSessionItem> sessionItems { get; set; } = [];
    public FingerprintProfile? fingerprint { get; set; }
    public int active { get; set; }
    public bool maximized { get; set; }
    public int width { get; set; }
    public int height { get; set; }

    public int Number(string name, int fallback) =>
        options is JsonElement o && o.TryGetProperty(name, out var item) &&
        item.ValueKind == JsonValueKind.Number && item.TryGetInt32(out int n) ? n : fallback;

    public bool On(string name, bool fallback = false) =>
        options is JsonElement o && o.TryGetProperty(name, out var item) ? item.ValueKind == JsonValueKind.True : fallback;

    public static Prefs Load(string file)
    {
        if (!File.Exists(file)) return new();
        try { return JsonSerializer.Deserialize<Prefs>(File.ReadAllText(file)) ?? new(); }
        catch (JsonException) { File.Move(file, file + ".broken-" + DateTime.UtcNow.Ticks); return new(); }
    }

    public void Save(string file)
    {
        string? dir = Path.GetDirectoryName(file);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        string tmp = file + ".tmp";
        using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            JsonSerializer.Serialize(fs, this);
            fs.Flush(true);
        }
        File.Move(tmp, file, true);
    }

    public Prefs Snapshot()
    {
        var copy = (Prefs)MemberwiseClone();
        copy.history = [.. history];
        copy.transfers = [.. transfers];
        copy.allowedSites = [.. allowedSites];
        copy.darkExcluded = [.. darkExcluded];
        copy.snippets = snippets.Select(s => new UserSnippet { id = s.id, name = s.name, pattern = s.pattern, kind = s.kind, code = s.code, enabled = s.enabled }).ToList();
        copy.textTemplates = textTemplates.Select(t => new TextTemplate { id = t.id, trigger = t.trigger, value = t.value }).ToList();
        copy.permissions = permissions.ToDictionary(k => k.Key, v => new Dictionary<string, string>(v.Value, StringComparer.OrdinalIgnoreCase), StringComparer.OrdinalIgnoreCase);
        copy.userAgents = new Dictionary<string, string>(userAgents, StringComparer.OrdinalIgnoreCase);
        copy.siteZoom = new Dictionary<string, double>(siteZoom, StringComparer.OrdinalIgnoreCase);
        copy.siteNotes = new Dictionary<string, string>(siteNotes, StringComparer.OrdinalIgnoreCase);
        copy.cosmeticRules = cosmeticRules.ToDictionary(k => k.Key, v => new List<string>(v.Value), StringComparer.OrdinalIgnoreCase);
        copy.session = [.. session];
        copy.sessionItems = [.. sessionItems];
        copy.fingerprint = fingerprint == null ? null : System.Text.Json.JsonSerializer.Deserialize<FingerprintProfile>(System.Text.Json.JsonSerializer.Serialize(fingerprint));
        copy.downloadFolders = new Dictionary<string, string>(downloadFolders, StringComparer.OrdinalIgnoreCase);
        return copy;
    }
}
