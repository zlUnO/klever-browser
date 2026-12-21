using System.Diagnostics;
using System.IO.Compression;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Klever;

sealed class UpdaterConfig
{
    public const string DefaultRepo = "zlUnO/klever-browser";

    public string repo { get; set; } = DefaultRepo;
    public bool autoCheck { get; set; } = true;
    public string skippedVersion { get; set; } = "";
    public string lastEtag { get; set; } = "";
    public string lastLatestTag { get; set; } = "";
    public DateTime lastCheckedUtc { get; set; } = DateTime.MinValue;

    public static UpdaterConfig Load(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                var cfg = JsonSerializer.Deserialize<UpdaterConfig>(File.ReadAllText(path)) ?? new();
                if (string.IsNullOrWhiteSpace(cfg.repo)) cfg.repo = DefaultRepo;
                return cfg;
            }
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
        string dir = Path.GetDirectoryName(path) ?? ".";
        Directory.CreateDirectory(dir);
        string tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        File.Move(tmp, path, true);
    }
}

sealed record ReleaseInfo(
    string tagName,
    string version,
    string name,
    string body,
    string htmlUrl,
    string assetName,
    string assetUrl,
    long assetSize,
    string expectedSha256,
    string sumsUrl,
    string deltaUrl = "",
    long deltaSize = 0,
    string uiPatchUrl = "",
    long uiPatchSize = 0
);

sealed partial class Browser
{
    UpdaterConfig updaterCfg = new();
    ReleaseInfo? availableRelease;
    bool updaterChecking;
    bool updaterDownloading;
    string updaterStatus = "";
    string updaterStatusKind = "idle"; // idle | checking | uptodate | available | downloading | error
    CancellationTokenSource? updaterCts;
    bool startupUpdateChecked;
    string nativeUpdateShownFor = "";

    string UpdaterFile => Path.Combine(profile, "updater.json");

    static readonly Regex RepoRegex = new(@"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$", RegexOptions.Compiled);
    static readonly HashSet<string> AllowedDownloadHosts = new(StringComparer.OrdinalIgnoreCase)
    {
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com"
    };

    static readonly HttpClient sharedRedirectHttp = new(new HttpClientHandler { AllowAutoRedirect = false })
    {
        Timeout = TimeSpan.FromSeconds(10)
    };
    static readonly HttpClient sharedUpdaterHttp = BuildUpdaterHttp();
    static HttpClient BuildUpdaterHttp()
    {
        var handler = new HttpClientHandler
        {
            AllowAutoRedirect = true,
            MaxAutomaticRedirections = 5
        };
        var client = new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan };
        client.DefaultRequestHeaders.UserAgent.ParseAdd($"KleverBrowser/{CurrentAppVersion}");
        client.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        return client;
    }

    static string CurrentAppVersion
    {
        get
        {
            var v = typeof(Program).Assembly.GetName().Version;
            return v == null ? "1.0.33" : $"{v.Major}.{v.Minor}.{Math.Max(0, v.Build)}";
        }
    }

    void InitUpdater()
    {
        updaterCfg = UpdaterConfig.Load(UpdaterFile);
    }

    void ShutdownUpdater()
    {
        try { updaterCts?.Cancel(); } catch (ObjectDisposedException) { }
        try { updaterCts?.Dispose(); } catch (ObjectDisposedException) { }
        updaterCts = null;
    }

    void ScheduleStartupUpdateCheck()
    {
        if (startupUpdateChecked || test || checkingStartup || exiting) return;
        startupUpdateChecked = true;
        if (string.IsNullOrWhiteSpace(updaterCfg.repo)) updaterCfg.repo = UpdaterConfig.DefaultRepo;
        StartupLog($"[updater] scheduled repo={updaterCfg.repo} cur={CurrentAppVersion} autoCheck={updaterCfg.autoCheck}");
        if (!updaterCfg.autoCheck || !IsValidRepo(updaterCfg.repo)) return;
        _ = Task.Run(async () =>
        {
            try
            {
                await Task.Delay(2000);
                for (int i = 0; i < 60 && !ready && !exiting && !IsDisposed; i++)
                    await Task.Delay(250);
                if (exiting || IsDisposed || !ready) return;
                await CheckForUpdatesAsync(manual: false);
            }
            catch (Exception ex) { StartupLog("updater startup check error: " + ex.GetType().Name); }
        });
    }

    static bool IsValidRepo(string? repo) =>
        !string.IsNullOrWhiteSpace(repo) && RepoRegex.IsMatch(repo.Trim());

    static bool IsAllowedHttpsDownload(string? url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
        if (!string.Equals(uri.Scheme, "https", StringComparison.OrdinalIgnoreCase)) return false;
        return AllowedDownloadHosts.Contains(uri.Host);
    }

    static bool TryParseReleaseVersion(string? raw, out Version ver, out string normalized)
    {
        ver = new Version(0, 0, 0);
        normalized = "";
        if (string.IsNullOrWhiteSpace(raw)) return false;
        string s = raw.Trim();
        if (s.StartsWith('v') || s.StartsWith('V')) s = s[1..];
        int dash = s.IndexOfAny(['-', '+']);
        if (dash >= 0) s = s[..dash];
        var parts = s.Split('.');
        if (parts.Length < 2 || parts.Length > 4) return false;
        var nums = new int[parts.Length];
        for (int i = 0; i < parts.Length; i++)
        {
            if (!int.TryParse(parts[i], out int n) || n < 0) return false;
            nums[i] = n;
        }
        ver = parts.Length switch
        {
            2 => new Version(nums[0], nums[1], 0),
            3 => new Version(nums[0], nums[1], nums[2]),
            _ => new Version(nums[0], nums[1], nums[2], nums[3])
        };
        normalized = parts.Length <= 3 ? $"{ver.Major}.{ver.Minor}.{ver.Build}" : ver.ToString();
        return true;
    }

    void PublishUpdaterState(bool openModal = false)
    {
        var r = availableRelease;
        Send(new
        {
            updater = new
            {
                currentVersion = CurrentAppVersion,
                repo = updaterCfg.repo,
                autoCheck = updaterCfg.autoCheck,
                skippedVersion = updaterCfg.skippedVersion,
                checking = updaterChecking,
                downloading = updaterDownloading,
                status = updaterStatus,
                statusKind = updaterStatusKind,
                openModal,
                release = r == null ? null : new
                {
                    r.tagName,
                    r.version,
                    r.name,
                    body = r.body.Length > 2500 ? r.body[..2500] + "…" : r.body,
                    r.htmlUrl,
                    r.assetName,
                    r.assetSize,
                    hasHash = r.expectedSha256.Length > 0 || r.sumsUrl.Length > 0
                }
            }
        });
    }

    void HandleUpdater(JsonElement arg)
    {
        if (!arg.TryGetProperty("action", out var actEl)) return;
        string action = actEl.GetString() ?? "";
        switch (action)
        {
            case "get":
                PublishUpdaterState();
                break;
            case "save":
                string repo = arg.TryGetProperty("repo", out var rp) ? (rp.GetString() ?? "").Trim() : updaterCfg.repo;
                // Strip leading https://github.com/ if user pasted a full URL
                if (repo.StartsWith("https://github.com/", StringComparison.OrdinalIgnoreCase))
                    repo = repo["https://github.com/".Length..].TrimEnd('/');
                if (repo.EndsWith(".git", StringComparison.OrdinalIgnoreCase))
                    repo = repo[..^4];
                if (repo.Length > 0 && !IsValidRepo(repo))
                {
                    updaterStatus = "Неверный формат. Укажите owner/repo (например, username/Klever).";
                    updaterStatusKind = "error";
                    PublishUpdaterState();
                    return;
                }
                bool resetDefault = repo.Length == 0;
                updaterCfg.repo = resetDefault ? UpdaterConfig.DefaultRepo : repo;
                if (arg.TryGetProperty("autoCheck", out var ac)) updaterCfg.autoCheck = ac.GetBoolean();
                try { updaterCfg.Save(UpdaterFile); } catch (IOException) { }
                updaterStatus = resetDefault ? $"Сброшено на репозиторий по умолчанию: {UpdaterConfig.DefaultRepo}." : "Настройки обновлений сохранены.";
                updaterStatusKind = "idle";
                PublishUpdaterState();
                break;
            case "check":
                _ = CheckForUpdatesAsync(manual: true);
                break;
            case "skip":
                if (availableRelease != null)
                {
                    updaterCfg.skippedVersion = availableRelease.version;
                    try { updaterCfg.Save(UpdaterFile); } catch (IOException) { }
                }
                updaterStatus = "Эта версия пропущена.";
                updaterStatusKind = "idle";
                PublishUpdaterState();
                break;
            case "install":
                if (availableRelease != null && !updaterDownloading)
                    _ = DownloadAndInstallUpdateAsync(availableRelease);
                break;
            case "cancel":
                try { updaterCts?.Cancel(); } catch (ObjectDisposedException) { }
                break;
            case "openRelease":
                if (availableRelease != null && IsAllowedHttpsDownload(availableRelease.htmlUrl))
                    NewTab(availableRelease.htmlUrl);
                break;
        }
    }

    async Task CheckForUpdatesAsync(bool manual)
    {
        if (updaterChecking || updaterDownloading) return;
        string repo = updaterCfg.repo.Trim();
        if (!IsValidRepo(repo))
        {
            if (manual)
            {
                updaterStatus = "Репозиторий GitHub не указан.";
                updaterStatusKind = "error";
                PublishUpdaterState();
            }
            return;
        }

        updaterChecking = true;
        if (manual)
        {
            updaterStatus = "Проверка обновлений…";
            updaterStatusKind = "checking";
            PublishUpdaterState();
        }

        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            string apiUrl = $"https://api.github.com/repos/{repo}/releases/latest";
            using var req = new HttpRequestMessage(HttpMethod.Get, apiUrl);
            if (!manual && !string.IsNullOrEmpty(updaterCfg.lastEtag))
                req.Headers.TryAddWithoutValidation("If-None-Match", updaterCfg.lastEtag);

            using var resp = await sharedUpdaterHttp.SendAsync(req, cts.Token);
            if (resp.StatusCode == System.Net.HttpStatusCode.NotModified)
            {
                updaterCfg.lastCheckedUtc = DateTime.UtcNow;
                try { updaterCfg.Save(UpdaterFile); } catch (IOException) { }
                // Still compare cached latest tag against current version (handles rollback or skipped reset)
                if (TryParseReleaseVersion(updaterCfg.lastLatestTag, out var cachedVer, out var cachedNorm))
                {
                    TryParseReleaseVersion(CurrentAppVersion, out var curVer, out _);
                    if (cachedVer > curVer && !string.Equals(updaterCfg.skippedVersion, cachedNorm, StringComparison.OrdinalIgnoreCase))
                        await TryCheckViaRedirectAsync(repo, manual, cts.Token);
                }
                return;
            }

            if (!resp.IsSuccessStatusCode)
            {
                // Rate-limit-proof fallback: github.com/{repo}/releases/latest redirect (zero API quota!)
                bool isRateLimit = resp.StatusCode is System.Net.HttpStatusCode.Forbidden or (System.Net.HttpStatusCode)429;
                if (isRateLimit || (int)resp.StatusCode >= 500)
                {
                    bool handled = await TryCheckViaRedirectAsync(repo, manual, cts.Token);
                    if (handled) return;
                }
                if (manual)
                {
                    updaterStatus = resp.StatusCode == System.Net.HttpStatusCode.NotFound
                        ? "Релизы пока не найдены."
                        : isRateLimit
                            ? "Не удалось получить релиз через GitHub. Попробуйте позже."
                            : $"Ошибка проверки (HTTP {(int)resp.StatusCode}).";
                    updaterStatusKind = "error";
                }
                return;
            }

            if (resp.Headers.ETag != null)
                updaterCfg.lastEtag = resp.Headers.ETag.Tag;
            updaterCfg.lastCheckedUtc = DateTime.UtcNow;
            try { updaterCfg.Save(UpdaterFile); } catch (IOException) { }

            using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync(cts.Token));
            var root = doc.RootElement;
            string tag = root.TryGetProperty("tag_name", out var t) ? t.GetString() ?? "" : "";
            if (!TryParseReleaseVersion(tag, out var remoteVer, out var normVer))
            {
                if (manual) { updaterStatus = "Не удалось распознать версию релиза."; updaterStatusKind = "error"; }
                return;
            }

            updaterCfg.lastLatestTag = normVer;
            try { updaterCfg.Save(UpdaterFile); } catch (IOException) { }
            string effectiveVer = Program.EffectiveVersion(CurrentAppVersion);
            TryParseReleaseVersion(effectiveVer, out var localVer, out _);
            if (remoteVer <= localVer)
            {
                availableRelease = null;
                if (manual)
                {
                    updaterStatus = $"У вас последняя версия (v{effectiveVer}).";
                    updaterStatusKind = "uptodate";
                }
                return;
            }

            // Pick best Windows x64 asset (.exe or .zip) and matching binary delta patch if present
            string assetName = "", assetUrl = "", expectedSha = "", sumsUrl = "", deltaUrl = "", uiPatchUrl = "";
            long assetSize = 0, deltaSize = 0, uiPatchSize = 0;
            string normVer3 = NormalizeSemVer3(normVer);
            string expectedDeltaName = $"klever-delta-{NormalizeSemVer3(CurrentAppVersion)}-to-{normVer3}.bin";
            string expectedUiPatchName = $"klever-ui-{normVer3}.zip";
            int bestScore = -1;
            if (root.TryGetProperty("assets", out var assets) && assets.ValueKind == JsonValueKind.Array)
            {
                foreach (var a in assets.EnumerateArray())
                {
                    string an = a.TryGetProperty("name", out var nEl) ? nEl.GetString() ?? "" : "";
                    string au = a.TryGetProperty("browser_download_url", out var uEl) ? uEl.GetString() ?? "" : "";
                    long sz = a.TryGetProperty("size", out var sEl) && sEl.TryGetInt64(out var sv) ? sv : 0;
                    string digest = a.TryGetProperty("digest", out var dEl) ? dEl.GetString() ?? "" : "";

                    if (!IsAllowedHttpsDownload(au)) continue;

                    if (an.Equals("SHA256SUMS.txt", StringComparison.OrdinalIgnoreCase) ||
                        an.Equals("checksums.txt", StringComparison.OrdinalIgnoreCase))
                    {
                        sumsUrl = au;
                        continue;
                    }

                    if (an.Equals(expectedDeltaName, StringComparison.OrdinalIgnoreCase))
                    {
                        deltaUrl = au;
                        deltaSize = sz;
                        continue;
                    }

                    if (an.Equals(expectedUiPatchName, StringComparison.OrdinalIgnoreCase)
                        || (uiPatchUrl.Length == 0 && an.Equals("klever-ui-patch.zip", StringComparison.OrdinalIgnoreCase)))
                    {
                        uiPatchUrl = au;
                        uiPatchSize = sz;
                        if (bestScore < 0)
                        {
                            assetName = an;
                            expectedSha = digest.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase)
                                ? digest[7..].Trim().ToLowerInvariant()
                                : "";
                        }
                        continue;
                    }

                    string low = an.ToLowerInvariant();
                    if (!low.EndsWith(".exe") && !low.EndsWith(".zip")) continue;

                    int score = 0;
                    if (low.EndsWith(".exe")) score += 4;
                    if (low.Contains("win-x64") || low.Contains("x64")) score += 3;
                    if (low.Contains("klever") || low.Contains("клевер")) score += 2;
                    if (score > bestScore)
                    {
                        bestScore = score;
                        assetName = an;
                        assetUrl = au;
                        assetSize = sz;
                        expectedSha = digest.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase)
                            ? digest[7..].Trim().ToLowerInvariant()
                            : "";
                    }
                }
            }

            string relName = root.TryGetProperty("name", out var rn) ? rn.GetString() ?? tag : tag;
            string relBody = root.TryGetProperty("body", out var rb) ? rb.GetString() ?? "" : "";
            string htmlUrl = root.TryGetProperty("html_url", out var hu) ? hu.GetString() ?? "" : "";

            availableRelease = new ReleaseInfo(tag, normVer, relName, relBody, htmlUrl, assetName, assetUrl, assetSize, expectedSha, sumsUrl, deltaUrl, deltaSize, uiPatchUrl, uiPatchSize);
            updaterStatus = $"Доступна версия v{normVer}.";
            updaterStatusKind = "available";

            updaterChecking = false;
            bool skipped = !manual && string.Equals(updaterCfg.skippedVersion, normVer, StringComparison.OrdinalIgnoreCase);
            bool showPopup = (!skipped || manual) && !exiting && !IsDisposed;
            StartupLog($"[updater] latestTag={tag} remote={remoteVer} local={localVer} skipped={skipped} status=available popupShown={showPopup}");
            if (showPopup)
                PublishUpdaterState(openModal: true);
            else if (!exiting && !IsDisposed)
                PublishUpdaterState();
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or IOException)
        {
            // Try rate-limit-free redirect fallback once before reporting error
            try
            {
                using var fbCts = new CancellationTokenSource(TimeSpan.FromSeconds(8));
                if (await TryCheckViaRedirectAsync(repo, manual, fbCts.Token)) return;
            }
            catch (Exception fbEx) { LogErr("updater-redirect-fallback", fbEx); }
            // Strict silence on startup when offline/error
            if (manual)
            {
                updaterStatus = "Не удалось проверить обновления. Проверьте соединение.";
                updaterStatusKind = "error";
            }
        }
        finally
        {
            updaterChecking = false;
            if (!exiting && !IsDisposed) PublishUpdaterState();
        }
    }

    async Task<bool> TryCheckViaRedirectAsync(string repo, bool manual, CancellationToken ct)
    {
        try
        {
            string url = $"https://github.com/{repo}/releases/latest";
            using var req = new HttpRequestMessage(HttpMethod.Head, url);
            req.Headers.UserAgent.ParseAdd($"KleverBrowser/{CurrentAppVersion}");
            using var resp = await sharedRedirectHttp.SendAsync(req, ct);
            Uri? loc = resp.Headers.Location;
            if (loc == null) return false;
            string locPath = loc.IsAbsoluteUri ? loc.AbsolutePath : loc.OriginalString;
            var m = Regex.Match(locPath, @"/releases/tag/([^/?#]+)", RegexOptions.IgnoreCase);
            if (!m.Success) return false;
            string tag = Uri.UnescapeDataString(m.Groups[1].Value);
            if (!TryParseReleaseVersion(tag, out var remoteVer, out var normVer)) return false;

            updaterCfg.lastCheckedUtc = DateTime.UtcNow;
            try { updaterCfg.Save(UpdaterFile); } catch (IOException) { }

            string effectiveVer = Program.EffectiveVersion(CurrentAppVersion);
            TryParseReleaseVersion(effectiveVer, out var localVer, out _);
            if (remoteVer <= localVer)
            {
                availableRelease = null;
                if (manual)
                {
                    updaterStatus = $"У вас последняя версия (v{effectiveVer}).";
                    updaterStatusKind = "uptodate";
                }
                return true;
            }

            // Probe direct asset download URL (Klever-win-x64.exe -> Klever.exe -> UI-only patch klever-ui-{ver}.zip)
            string baseDl = $"https://github.com/{repo}/releases/latest/download";
            string assetName = "Klever-win-x64.exe";
            string assetUrl = $"{baseDl}/{assetName}";
            string uiPatchUrl = "";
            try
            {
                using var probeReq = new HttpRequestMessage(HttpMethod.Head, assetUrl);
                using var probeResp = await sharedRedirectHttp.SendAsync(probeReq, ct);
                if (probeResp.StatusCode == System.Net.HttpStatusCode.NotFound)
                {
                    string uiName = $"klever-ui-{NormalizeSemVer3(normVer)}.zip";
                    using var uiReq = new HttpRequestMessage(HttpMethod.Head, $"{baseDl}/{uiName}");
                    using var uiResp = await sharedRedirectHttp.SendAsync(uiReq, ct);
                    if (uiResp.StatusCode == System.Net.HttpStatusCode.OK || uiResp.StatusCode == System.Net.HttpStatusCode.Redirect || uiResp.StatusCode == System.Net.HttpStatusCode.Found)
                    {
                        assetName = uiName;
                        assetUrl = "";
                        uiPatchUrl = $"{baseDl}/{uiName}";
                    }
                    else
                    {
                        assetName = "Klever.exe";
                        assetUrl = $"{baseDl}/{assetName}";
                    }
                }
            }
            catch (Exception ex) { LogErr("updater-asset-probe", ex); }

            string notesText = "Найдена новая версия на GitHub Releases.";
            try
            {
                string rnUrl = $"https://raw.githubusercontent.com/{repo}/{Uri.EscapeDataString(tag)}/RELEASE_NOTES.md";
                using var rnCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                rnCts.CancelAfter(TimeSpan.FromSeconds(3));
                using var rnReq = new HttpRequestMessage(HttpMethod.Get, rnUrl);
                rnReq.Headers.UserAgent.ParseAdd($"KleverBrowser/{CurrentAppVersion}");
                using var rnResp = await sharedUpdaterHttp.SendAsync(rnReq, rnCts.Token);
                if (rnResp.IsSuccessStatusCode)
                {
                    string body = (await rnResp.Content.ReadAsStringAsync(rnCts.Token)).Trim();
                    if (body.Length > 0) notesText = body;
                }
            }
            catch (Exception ex) { LogErr("updater-release-notes", ex); }

            string htmlUrl = $"https://github.com/{repo}/releases/tag/{Uri.EscapeDataString(tag)}";
            string sumsUrl = $"{baseDl}/SHA256SUMS.txt";
            availableRelease = new ReleaseInfo(
                tag, normVer, $"Клевер {tag}",
                notesText,
                htmlUrl, assetName, assetUrl, 0, "", sumsUrl, "", 0, uiPatchUrl, 0);
            updaterStatus = $"Доступна версия v{normVer}.";
            updaterStatusKind = "available";
            updaterChecking = false;

            bool skipped = !manual && string.Equals(updaterCfg.skippedVersion, normVer, StringComparison.OrdinalIgnoreCase);
            bool showPopup = (!skipped || manual) && !exiting && !IsDisposed;
            StartupLog($"[updater] fallback latestTag={tag} remote={remoteVer} local={localVer} skipped={skipped} status=available popupShown={showPopup}");
            if (showPopup)
                PublishUpdaterState(openModal: true);
            else if (!exiting && !IsDisposed)
                PublishUpdaterState();
            return true;
        }
        catch { return false; }
    }

    void ShowNativeUpdateDialog(ReleaseInfo rel)
    {
        if (rel == null || exiting || IsDisposed) return;
        if (string.Equals(nativeUpdateShownFor, rel.version, StringComparison.OrdinalIgnoreCase)) return;
        nativeUpdateShownFor = rel.version;

        void Display()
        {
            if (exiting || IsDisposed) return;
            try
            {
                using var dlg = new Form
                {
                    Text = $"Обновление Клевера — v{rel.version}",
                    Size = new Size(460, 290),
                    FormBorderStyle = FormBorderStyle.FixedDialog,
                    StartPosition = FormStartPosition.CenterParent,
                    MaximizeBox = false,
                    MinimizeBox = false,
                    TopMost = true,
                    BackColor = Color.FromArgb(22, 25, 34),
                    ForeColor = Color.FromArgb(238, 240, 246),
                    Font = new Font("Segoe UI", 9.5f)
                };

                var lblTitle = new Label
                {
                    Text = $"Доступна новая версия Клевера: v{rel.version}",
                    Font = new Font("Segoe UI", 11.5f, FontStyle.Bold),
                    ForeColor = Color.FromArgb(245, 247, 255),
                    Location = new Point(20, 18),
                    AutoSize = true
                };

                var lblSub = new Label
                {
                    Text = $"Текущая версия: v{CurrentAppVersion}  →  Новая: v{rel.version}",
                    ForeColor = Color.FromArgb(164, 174, 194),
                    Location = new Point(20, 44),
                    AutoSize = true
                };

                var notes = new TextBox
                {
                    Text = string.IsNullOrWhiteSpace(rel.body)
                        ? "Найдено обновление на GitHub Releases."
                        : rel.body.Replace("\r\n", "\n").Replace("\n", Environment.NewLine),
                    Multiline = true,
                    ReadOnly = true,
                    ScrollBars = ScrollBars.Vertical,
                    BorderStyle = BorderStyle.FixedSingle,
                    BackColor = Color.FromArgb(16, 18, 26),
                    ForeColor = Color.FromArgb(215, 222, 236),
                    Location = new Point(20, 72),
                    Size = new Size(404, 118)
                };

                var btnNow = new Button
                {
                    Text = "Обновить сейчас",
                    Location = new Point(20, 204),
                    Size = new Size(150, 34),
                    FlatStyle = FlatStyle.Flat,
                    BackColor = Color.FromArgb(135, 116, 225),
                    ForeColor = Color.White,
                    Cursor = Cursors.Hand
                };
                btnNow.FlatAppearance.BorderSize = 0;
                btnNow.Click += (_, _) =>
                {
                    dlg.DialogResult = DialogResult.OK;
                    dlg.Close();
                    _ = DownloadAndInstallUpdateAsync(rel);
                };

                var btnSkip = new Button
                {
                    Text = "Пропустить версию",
                    Location = new Point(178, 204),
                    Size = new Size(146, 34),
                    FlatStyle = FlatStyle.Flat,
                    BackColor = Color.FromArgb(38, 43, 56),
                    ForeColor = Color.FromArgb(220, 226, 238),
                    Cursor = Cursors.Hand
                };
                btnSkip.FlatAppearance.BorderSize = 0;
                btnSkip.Click += (_, _) =>
                {
                    updaterCfg.skippedVersion = rel.version;
                    try { updaterCfg.Save(UpdaterFile); } catch (IOException) { }
                    dlg.DialogResult = DialogResult.Ignore;
                    dlg.Close();
                };

                var btnLater = new Button
                {
                    Text = "Позже",
                    Location = new Point(332, 204),
                    Size = new Size(92, 34),
                    FlatStyle = FlatStyle.Flat,
                    BackColor = Color.FromArgb(38, 43, 56),
                    ForeColor = Color.FromArgb(220, 226, 238),
                    Cursor = Cursors.Hand
                };
                btnLater.FlatAppearance.BorderSize = 0;
                btnLater.Click += (_, _) =>
                {
                    dlg.DialogResult = DialogResult.Cancel;
                    dlg.Close();
                };

                dlg.Controls.AddRange([lblTitle, lblSub, notes, btnNow, btnSkip, btnLater]);
                dlg.AcceptButton = btnNow;
                dlg.CancelButton = btnLater;
                dlg.ShowDialog(this);
            }
            catch (Exception ex)
            {
                StartupLog("[updater] native dialog error: " + ex.GetType().Name);
            }
        }

        if (InvokeRequired)
            BeginInvoke((Action)Display);
        else
            Display();
    }

    // requires: rel != null && (IsAllowedHttpsDownload(rel.assetUrl) || IsAllowedHttpsDownload(rel.uiPatchUrl))
    // ensures: target dir write-checked, apply-update.ps1 uses UTF-8 BOM + -LiteralPath with rollback on error
    async Task DownloadAndInstallUpdateAsync(ReleaseInfo rel)
    {
        bool hasExeAsset = !string.IsNullOrEmpty(rel.assetUrl) && IsAllowedHttpsDownload(rel.assetUrl);
        bool hasUiPatch = !string.IsNullOrEmpty(rel.uiPatchUrl) && IsAllowedHttpsDownload(rel.uiPatchUrl);
        if (!hasExeAsset && !hasUiPatch)
        {
            if (IsAllowedHttpsDownload(rel.htmlUrl)) NewTab(rel.htmlUrl);
            return;
        }

        updaterDownloading = true;
        updaterStatus = "Скачивание обновления…";
        updaterStatusKind = "downloading";
        updaterCts?.Dispose();
        updaterCts = new CancellationTokenSource(TimeSpan.FromMinutes(10));
        var ct = updaterCts.Token;
        PublishUpdaterState(openModal: true);

        string tempDir = Path.Combine(Path.GetTempPath(), "KleverUpdate-" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(tempDir);
        string safeName = Path.GetFileName(rel.assetName);
        if (string.IsNullOrWhiteSpace(safeName)) safeName = "Klever-update.exe";
        string dlPath = Path.Combine(tempDir, safeName);

        try
        {
            string currentExe = Environment.ProcessPath ?? Process.GetCurrentProcess().MainModule?.FileName ?? "";
            if (string.IsNullOrEmpty(currentExe) || !File.Exists(currentExe))
                throw new InvalidOperationException("Не удалось определить путь к текущему Klever.exe.");

            string newExePath = "";
            bool usedDelta = false;

            string curVer3 = NormalizeSemVer3(CurrentAppVersion);
            string nextVer3 = NormalizeSemVer3(rel.version);

            // --- Fastest path: UI-only patch (klever-ui-{next}.zip) when no EXE is provided ---
            if (hasUiPatch && !hasExeAsset)
            {
                bool uiOk = await TryApplyUiPatchAsync(rel, nextVer3, tempDir, ct);
                if (uiOk)
                {
                    updaterDownloading = false;
                    updaterStatus = $"UI обновлён до v{nextVer3}! Перезапускаем…";
                    updaterStatusKind = "uptodate";
                    PublishUpdaterState();
                    try
                    {
                        var uiRestartPsi = new ProcessStartInfo(currentExe) { UseShellExecute = true };
                        Process.Start(uiRestartPsi);
                        BeginInvoke(() => { try { Close(); } catch { } });
                    }
                    catch (Exception rx) { LogUpdate($"ui-patch restart failed: {rx.Message}"); }
                    return;
                }
                throw new InvalidOperationException("Не удалось применить UI-патч обновления.");
            }

            // --- Delta-first fast path: klever-delta-{cur}-to-{next}.bin ---
            string deltaName = $"klever-delta-{curVer3}-to-{nextVer3}.bin";
            string deltaPath = Path.Combine(tempDir, deltaName);
            string patchedExePath = Path.Combine(tempDir, "Klever.new.exe");

            var deltaCandidates = new List<string>();
            if (!string.IsNullOrEmpty(rel.deltaUrl) && IsAllowedHttpsDownload(rel.deltaUrl))
                deltaCandidates.Add(rel.deltaUrl);
            string cleanRepo = updaterCfg.repo.Trim();
            if (IsValidRepo(cleanRepo))
            {
                string directTagUrl = $"https://github.com/{cleanRepo}/releases/download/v{nextVer3}/{deltaName}";
                if (IsAllowedHttpsDownload(directTagUrl) && !deltaCandidates.Contains(directTagUrl, StringComparer.OrdinalIgnoreCase))
                    deltaCandidates.Add(directTagUrl);
            }

            if (deltaCandidates.Count == 0)
            {
                LogUpdate($"fallback->full: no valid delta URL for {deltaName} (repo={cleanRepo})");
            }
            else
            {
                string? lastDeltaReason = null;
                foreach (var dUrl in deltaCandidates)
                {
                    try
                    {
                        using var dResp = await sharedUpdaterHttp.GetAsync(dUrl, HttpCompletionOption.ResponseHeadersRead, ct);
                        if (!dResp.IsSuccessStatusCode)
                        {
                            lastDeltaReason = $"delta HTTP {(int)dResp.StatusCode} ({deltaName})";
                            continue;
                        }

                        long dTotal = dResp.Content.Headers.ContentLength ?? rel.deltaSize;
                        long dReceived = 0;
                        await using (var dNet = await dResp.Content.ReadAsStreamAsync(ct))
                        await using (var dFs = File.Create(deltaPath))
                        {
                            byte[] dBuf = new byte[32 * 1024];
                            int dn;
                            while ((dn = await dNet.ReadAsync(dBuf, ct)) > 0)
                            {
                                await dFs.WriteAsync(dBuf.AsMemory(0, dn), ct);
                                dReceived += dn;
                            }
                        }

                        if (dReceived <= 0)
                        {
                            lastDeltaReason = $"delta empty ({deltaName})";
                            continue;
                        }

                        string patchLabel = FormatPatchSize(dReceived);
                        updaterStatus = $"Применение дельта-патча ({patchLabel})…";
                        PublishUpdaterState(openModal: true);
                        Send(new
                        {
                            updateProgress = new
                            {
                                percent = 100,
                                downloadedMb = Math.Round(dReceived / 1048576.0, 3),
                                totalMb = Math.Round(Math.Max(dTotal, dReceived) / 1048576.0, 3),
                                isDelta = true,
                                patchLabel
                            }
                        });

                        var patchRes = await Task.Run(() => ApplyDeltaPatchToNewExe(currentExe, deltaPath, patchedExePath), ct);
                        if (patchRes.Ok && File.Exists(patchedExePath))
                        {
                            newExePath = patchedExePath;
                            usedDelta = true;
                            LogUpdate($"delta OK: {deltaName} ({patchLabel}) applied {curVer3}->{nextVer3}");
                            updaterStatus = $"Дельта-патч ({patchLabel}) применён. Перезапуск…";
                            PublishUpdaterState(openModal: true);
                            break;
                        }
                        else
                        {
                            lastDeltaReason = $"ApplyPatch failed ({patchRes.Message})";
                            try { if (File.Exists(patchedExePath)) File.Delete(patchedExePath); } catch { }
                        }
                    }
                    catch (OperationCanceledException) { throw; }
                    catch (Exception dex)
                    {
                        lastDeltaReason = $"delta error ({dex.GetType().Name}: {dex.Message})";
                    }
                }

                if (!usedDelta && lastDeltaReason != null)
                    LogUpdate($"fallback->full: {lastDeltaReason}");
            }

            if (!usedDelta)
            {
            // Fetch optional SHA256SUMS.txt if release API didn't include asset digest
            string expectedHash = rel.expectedSha256;
            if (expectedHash.Length == 0 && rel.sumsUrl.Length > 0 && IsAllowedHttpsDownload(rel.sumsUrl))
            {
                try
                {
                    using var sumsResp = await sharedUpdaterHttp.GetAsync(rel.sumsUrl, ct);
                    if (sumsResp.IsSuccessStatusCode)
                    {
                        string sumsText = await sumsResp.Content.ReadAsStringAsync(ct);
                        foreach (var line in sumsText.Split('\n', StringSplitOptions.RemoveEmptyEntries))
                        {
                            var m = Regex.Match(line.Trim(), @"^([0-9a-fA-F]{64})\s+\*?(.+)$");
                            if (m.Success && Path.GetFileName(m.Groups[2].Value.Trim()).Equals(safeName, StringComparison.OrdinalIgnoreCase))
                            {
                                expectedHash = m.Groups[1].Value.ToLowerInvariant();
                                break;
                            }
                        }
                    }
                }
                catch { }
            }

            // Stream asset download with progress
            using (var resp = await sharedUpdaterHttp.GetAsync(rel.assetUrl, HttpCompletionOption.ResponseHeadersRead, ct))
            {
                resp.EnsureSuccessStatusCode();
                long total = resp.Content.Headers.ContentLength ?? rel.assetSize;
                long received = 0;
                int lastPct = -1;
                long lastSentMs = 0;
                var sw = Stopwatch.StartNew();

                await using var net = await resp.Content.ReadAsStreamAsync(ct);
                await using var fs = File.Create(dlPath);
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = await net.ReadAsync(buf, ct)) > 0)
                {
                    await fs.WriteAsync(buf.AsMemory(0, n), ct);
                    received += n;
                    int pct = total > 0 ? (int)Math.Clamp(received * 100L / total, 0, 100) : 0;
                    if (pct != lastPct || sw.ElapsedMilliseconds - lastSentMs >= 150)
                    {
                        lastPct = pct;
                        lastSentMs = sw.ElapsedMilliseconds;
                        Send(new
                        {
                            updateProgress = new
                            {
                                percent = pct,
                                downloadedMb = Math.Round(received / 1048576.0, 1),
                                totalMb = total > 0 ? Math.Round(total / 1048576.0, 1) : 0
                            }
                        });
                    }
                }
            }

            // Verify SHA-256 (fail-closed: refuse install if expected hash is missing or malformed)
            if (expectedHash.Length != 64)
            {
                throw new InvalidDataException("Отсутствует валидная контрольная сумма SHA-256 (SHA256SUMS.txt). Установка отменена в целях безопасности.");
            }
            updaterStatus = "Проверка контрольной суммы SHA-256…";
            PublishUpdaterState(openModal: true);
            string actual = await Task.Run(() =>
            {
                using var f = File.OpenRead(dlPath);
                return Convert.ToHexString(SHA256.HashData(f)).ToLowerInvariant();
            }, ct);
            if (!string.Equals(actual, expectedHash, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidDataException("Контрольная сумма SHA-256 не совпала. Обновление отменено.");
            }

            // Extract .exe if downloaded asset is a .zip
            newExePath = dlPath;
            if (dlPath.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
            {
                updaterStatus = "Распаковка обновления…";
                PublishUpdaterState(openModal: true);
                string extractDir = Path.Combine(tempDir, "extracted");
                Directory.CreateDirectory(extractDir);
                string fullRoot = Path.GetFullPath(extractDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                string? foundExe = null;
                long totalExtracted = 0;
                const long maxBytes = 350L * 1024 * 1024;
                using (var za = ZipFile.OpenRead(dlPath))
                {
                    foreach (var entry in za.Entries)
                    {
                        if (string.IsNullOrEmpty(entry.Name)) continue;
                        string dest = Path.GetFullPath(Path.Combine(extractDir, entry.FullName.Replace('/', Path.DirectorySeparatorChar)));
                        if (!dest.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                            throw new InvalidDataException("Обнаружен небезопасный путь в архиве обновления.");
                        Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
                        using var inp = entry.Open();
                        using var outp = File.Create(dest);
                        byte[] cb = new byte[16384];
                        int r;
                        while ((r = inp.Read(cb, 0, cb.Length)) > 0)
                        {
                            totalExtracted += r;
                            if (totalExtracted > maxBytes) throw new InvalidDataException("Архив обновления слишком велик.");
                            outp.Write(cb, 0, r);
                        }
                        if (foundExe == null && dest.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                            foundExe = dest;
                    }
                }
                if (foundExe == null) throw new InvalidDataException("В архиве не найден исполняемый файл .exe.");
                newExePath = foundExe;
            }
            } // end if (!usedDelta)

            // Check write permission to target directory BEFORE closing Klever
            string targetDir = Path.GetDirectoryName(currentExe) ?? AppContext.BaseDirectory;
            bool needElevation = false;
            try
            {
                string probe = Path.Combine(targetDir, ".klever-write-probe-" + Guid.NewGuid().ToString("N")[..8]);
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
            }
            catch (Exception wex) when (wex is UnauthorizedAccessException or IOException)
            {
                needElevation = true;
                LogUpdate($"target dir not writable without elevation ({wex.GetType().Name}): {targetDir}");
            }

            // Prepare safe single-quoted PowerShell literals (handles spaces, parens, brackets, Cyrillic)
            static string PsQuote(string s) => "'" + s.Replace("'", "''") + "'";
            int pid = Environment.ProcessId;
            string psPath = Path.Combine(tempDir, "apply-update.ps1");
            string tempLogPath = Path.Combine(Path.GetTempPath(), "klever-update.log");
            string uiOverridePath = Path.Combine(profile, "ui-override");

            string psScript = string.Join("\r\n", new[]
            {
                "$ErrorActionPreference = 'Continue'",
                $"$targetPid = {pid}",
                $"$src = {PsQuote(newExePath)}",
                $"$dst = {PsQuote(currentExe)}",
                $"$dstDir = {PsQuote(targetDir)}",
                "$bak = $dst + '.bak'",
                $"$tempDir = {PsQuote(tempDir)}",
                $"$logFile = {PsQuote(tempLogPath)}",
                $"$uiOverride = {PsQuote(uiOverridePath)}",
                $"$targetVer = {PsQuote(nextVer3)}",
                "function Write-UpdLog([string]$msg) {",
                "    $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $msg",
                "    try { Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8 } catch {}",
                "}",
                "Write-UpdLog ('=== Klever updater start: PID=' + $targetPid + ' targetVer=' + $targetVer + ' ===')",
                "Write-UpdLog ('SRC=' + $src)",
                "Write-UpdLog ('DST=' + $dst)",
                "try {",
                "    if (Get-Process -Id $targetPid -ErrorAction SilentlyContinue) {",
                "        Write-UpdLog 'Waiting for main process exit (up to 20s)...'",
                "        Wait-Process -Id $targetPid -Timeout 20 -ErrorAction SilentlyContinue",
                "    }",
                "} catch { Write-UpdLog ('Wait-Process note: ' + $_.Exception.Message) }",
                "$replaced = $false",
                "$lastErr = ''",
                "if (Test-Path -LiteralPath $bak) { Remove-Item -LiteralPath $bak -Force -ErrorAction SilentlyContinue }",
                "for ($i = 1; $i -le 15; $i++) {",
                "    try {",
                "        if ((Test-Path -LiteralPath $dst) -and -not (Test-Path -LiteralPath $bak)) {",
                "            Copy-Item -LiteralPath $dst -Destination $bak -Force -ErrorAction Stop",
                "        }",
                "        Copy-Item -LiteralPath $src -Destination $dst -Force -ErrorAction Stop",
                "        $replaced = $true",
                "        Write-UpdLog ('Replaced successfully on attempt ' + $i)",
                "        break",
                "    } catch {",
                "        $lastErr = $_.Exception.Message",
                "        Write-UpdLog ('Attempt ' + $i + ' failed: ' + $lastErr)",
                "        Start-Sleep -Milliseconds 400",
                "    }",
                "}",
                "if (-not $replaced) {",
                "    Write-UpdLog ('UPDATE FAILED: ' + $lastErr)",
                "    if (Test-Path -LiteralPath $bak) {",
                "        try {",
                "            Copy-Item -LiteralPath $bak -Destination $dst -Force -ErrorAction Stop",
                "            Write-UpdLog 'Rolled back DST from BAK.'",
                "        } catch { Write-UpdLog ('Rollback error: ' + $_.Exception.Message) }",
                "    }",
                "    try {",
                "        Add-Type -AssemblyName System.Windows.Forms",
                "        $nl = [Environment]::NewLine",
                "        $errMsg = 'Не удалось обновить Клевер.' + $nl + $nl + 'Причина: ' + $lastErr + $nl + $nl + 'Новый файл сохранён:' + $nl + $src + $nl + $nl + 'Лог: ' + $logFile",
                "        [System.Windows.Forms.MessageBox]::Show($errMsg, 'Клевер · Ошибка обновления', 'OK', 'Error') | Out-Null",
                "    } catch {}",
                "    exit 1",
                "}",
                "if (Test-Path -LiteralPath $bak) { Remove-Item -LiteralPath $bak -Force -ErrorAction SilentlyContinue }",
                "try {",
                "    $ovVerFile = Join-Path $uiOverride 'version.txt'",
                "    if (Test-Path -LiteralPath $ovVerFile) {",
                "        $ovRaw = (Get-Content -LiteralPath $ovVerFile -Raw -ErrorAction SilentlyContinue).Trim()",
                "        if ($ovRaw -and ([version]$ovRaw -le [version]$targetVer)) {",
                "            Remove-Item -LiteralPath $uiOverride -Recurse -Force -ErrorAction SilentlyContinue",
                "            Write-UpdLog ('Removed older ui-override v' + $ovRaw)",
                "        }",
                "    }",
                "} catch { Write-UpdLog ('ui-override cleanup note: ' + $_.Exception.Message) }",
                "try {",
                "    Start-Process -FilePath $dst -WorkingDirectory $dstDir",
                "    Write-UpdLog 'Relaunched updated EXE from target directory.'",
                "} catch { Write-UpdLog ('Relaunch error: ' + $_.Exception.Message) }",
                "Start-Sleep -Milliseconds 600",
                "try { Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue } catch {}",
                "Write-UpdLog '=== Klever updater finished ==='"
            });

            // Save PowerShell script as UTF-8 WITH BOM so Windows PowerShell 5.1 reads Cyrillic properly
            File.WriteAllText(psPath, psScript, new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));
            LogUpdate($"launching apply-update.ps1: src={newExePath} dst={currentExe} elevate={needElevation} pid={pid}");

            var psi = new ProcessStartInfo("powershell.exe")
            {
                WorkingDirectory = targetDir,
                UseShellExecute = needElevation,
                CreateNoWindow = !needElevation,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            psi.ArgumentList.Add("-NoProfile");
            psi.ArgumentList.Add("-ExecutionPolicy");
            psi.ArgumentList.Add("Bypass");
            psi.ArgumentList.Add("-WindowStyle");
            psi.ArgumentList.Add("Hidden");
            psi.ArgumentList.Add("-File");
            psi.ArgumentList.Add(psPath);
            if (needElevation) psi.Verb = "runas";
            Process.Start(psi)?.Dispose();

            updaterDownloading = false;
            updaterStatus = "Перезапуск для установки обновления…";
            PublishUpdaterState(openModal: false);

            exiting = true;
            try { if (ready && !incognitoMode && !secondaryWindow) Save(); } catch { }
            BeginInvoke(() => { Close(); Application.Exit(); });
        }
        catch (OperationCanceledException)
        {
            TryCleanTempDir(tempDir);
            updaterStatus = "Загрузка обновления отменена.";
            updaterStatusKind = "available";
        }
        catch (Exception ex)
        {
            TryCleanTempDir(tempDir);
            updaterStatus = "Ошибка обновления: " + ex.Message;
            updaterStatusKind = "error";
        }
        finally
        {
            updaterDownloading = false;
            if (!exiting && !IsDisposed) PublishUpdaterState(openModal: availableRelease != null && updaterStatusKind == "error");
        }
    }

    static void TryCleanTempDir(string dir)
    {
        try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch { }
    }
}


sealed partial class Browser
{
    static string NormalizeSemVer3(string? raw)
    {
        if (TryParseReleaseVersion(raw, out var ver, out _))
            return $"{ver.Major}.{Math.Max(0, ver.Minor)}.{Math.Max(0, ver.Build)}";
        if (string.IsNullOrWhiteSpace(raw)) return "0.0.0";
        string s = raw.Trim().TrimStart('v', 'V');
        int cut = s.IndexOfAny(['-', '+']);
        if (cut >= 0) s = s[..cut];
        return s;
    }

    static string FormatPatchSize(long bytes)
    {
        if (bytes < 1024) return $"{bytes} Б";
        if (bytes < 1024 * 1024) return $"{bytes / 1024.0:F1} КБ";
        return $"{bytes / 1048576.0:F2} МБ";
    }

    void LogUpdate(string line)
    {
        try
        {
            Directory.CreateDirectory(profile);
            string logPath = Path.Combine(profile, "update.log");
            File.AppendAllText(logPath, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss}  {line}{Environment.NewLine}", new UTF8Encoding(false));
        }
        catch { }
    }

    // Checks a release assets array for a binary delta patch (klever-delta-{cur}-to-{next}.bin) or legacy klever-ui-patch.zip.
    static bool TryFindDeltaPatchAsset(System.Text.Json.JsonElement releaseRoot, out string url, string? currentVersion = null, string? targetVersion = null)
    {
        url = "";
        if (!releaseRoot.TryGetProperty("assets", out var assets) || assets.ValueKind != System.Text.Json.JsonValueKind.Array)
            return false;
        string? exactName = (!string.IsNullOrWhiteSpace(currentVersion) && !string.IsNullOrWhiteSpace(targetVersion))
            ? $"klever-delta-{NormalizeSemVer3(currentVersion)}-to-{NormalizeSemVer3(targetVersion)}.bin"
            : null;
        string fallbackUrl = "";
        foreach (var a in assets.EnumerateArray())
        {
            string name = a.TryGetProperty("name", out var n) ? n.GetString() ?? "" : "";
            string au = a.TryGetProperty("browser_download_url", out var u) ? u.GetString() ?? "" : "";
            if (au.Length == 0) continue;
            if (exactName != null && name.Equals(exactName, StringComparison.OrdinalIgnoreCase))
            {
                url = au;
                return true;
            }
            if (fallbackUrl.Length == 0 && name.Equals("klever-ui-patch.zip", StringComparison.OrdinalIgnoreCase))
                fallbackUrl = au;
        }
        if (fallbackUrl.Length > 0)
        {
            url = fallbackUrl;
            return true;
        }
        return false;
    }

    async Task<bool> TryApplyUiPatchAsync(ReleaseInfo rel, string nextVer3, string tempDir, CancellationToken ct)
    {
        string uiZipName = Path.GetFileName(new Uri(rel.uiPatchUrl).AbsolutePath);
        if (string.IsNullOrWhiteSpace(uiZipName)) uiZipName = $"klever-ui-{nextVer3}.zip";
        string zipPath = Path.Combine(tempDir, uiZipName);

        try
        {
            updaterStatus = "Скачивание UI-патча…";
            PublishUpdaterState(openModal: true);

            using (var resp = await sharedUpdaterHttp.GetAsync(rel.uiPatchUrl, HttpCompletionOption.ResponseHeadersRead, ct))
            {
                if (!resp.IsSuccessStatusCode)
                {
                    LogUpdate($"ui-patch HTTP {(int)resp.StatusCode}: {rel.uiPatchUrl}");
                    return false;
                }
                await using var net = await resp.Content.ReadAsStreamAsync(ct);
                await using var fs = new FileStream(zipPath, FileMode.Create, FileAccess.Write, FileShare.None);
                await net.CopyToAsync(fs, ct);
            }

            // Optional SHA-256 verification via SHA256SUMS.txt
            if (!string.IsNullOrEmpty(rel.sumsUrl) && IsAllowedHttpsDownload(rel.sumsUrl))
            {
                try
                {
                    using var sumsResp = await sharedUpdaterHttp.GetAsync(rel.sumsUrl, ct);
                    if (sumsResp.IsSuccessStatusCode)
                    {
                        string sumsText = await sumsResp.Content.ReadAsStringAsync(ct);
                        foreach (var line in sumsText.Split('\n', StringSplitOptions.RemoveEmptyEntries))
                        {
                            var m = Regex.Match(line.Trim(), @"^([0-9a-fA-F]{64})\s+\*?(.+)$");
                            if (m.Success && Path.GetFileName(m.Groups[2].Value.Trim()).Equals(uiZipName, StringComparison.OrdinalIgnoreCase))
                            {
                                string expected = m.Groups[1].Value.ToLowerInvariant();
                                await using var vfs = File.OpenRead(zipPath);
                                string actual = Convert.ToHexString(await SHA256.HashDataAsync(vfs, ct)).ToLowerInvariant();
                                if (!string.Equals(actual, expected, StringComparison.OrdinalIgnoreCase))
                                {
                                    LogUpdate($"ui-patch sha256 mismatch: expected={expected} actual={actual}");
                                    return false;
                                }
                                break;
                            }
                        }
                    }
                }
                catch { }
            }

            string targetDir = Path.Combine(profile, "ui-override");
            string stagingDir = Path.Combine(profile, "ui-override.staging");
            string backupDir = Path.Combine(profile, "ui-override.bak");
            if (Directory.Exists(stagingDir)) Directory.Delete(stagingDir, true);
            Directory.CreateDirectory(stagingDir);
            string stagingFull = Path.GetFullPath(stagingDir) + Path.DirectorySeparatorChar;

            var allowedExts = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                ".html", ".css", ".js", ".jpg", ".jpeg", ".png", ".svg", ".ico", ".ttf", ".woff2", ".json", ".txt"
            };

            int extracted = 0;
            using (var archive = ZipFile.OpenRead(zipPath))
            {
                foreach (var entry in archive.Entries)
                {
                    if (string.IsNullOrEmpty(entry.Name)) continue;
                    string flatName = Path.GetFileName(entry.FullName);
                    if (string.IsNullOrWhiteSpace(flatName) || flatName.Contains("..")) continue;
                    if (!allowedExts.Contains(Path.GetExtension(flatName))) continue;
                    string destPath = Path.GetFullPath(Path.Combine(stagingDir, flatName));
                    if (!destPath.StartsWith(stagingFull, StringComparison.OrdinalIgnoreCase)) continue;
                    entry.ExtractToFile(destPath, overwrite: true);
                    extracted++;
                }
            }

            if (extracted == 0)
            {
                LogUpdate("ui-patch empty after filtering");
                try { Directory.Delete(stagingDir, true); } catch { }
                return false;
            }

            File.WriteAllText(Path.Combine(stagingDir, "version.txt"), nextVer3, new UTF8Encoding(false));

            if (Directory.Exists(backupDir)) Directory.Delete(backupDir, true);
            if (Directory.Exists(targetDir)) Directory.Move(targetDir, backupDir);
            Directory.Move(stagingDir, targetDir);
            try { if (Directory.Exists(backupDir)) Directory.Delete(backupDir, true); } catch { }

            Program.InitUiOverride(profile);
            LogUpdate($"ui-patch applied: v{nextVer3} ({extracted} files)");
            return true;
        }
        catch (Exception ex)
        {
            LogUpdate($"ui-patch failed: {ex.Message}");
            return false;
        }
    }

    static DeltaPatcher.Result ApplyDeltaPatchToNewExe(string baseExePath, string patchPath, string outputExePath) =>
        DeltaPatcher.ApplyPatch(baseExePath, patchPath, outputExePath);
}
