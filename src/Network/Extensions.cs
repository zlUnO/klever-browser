using System.IO.Compression;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;

namespace Klever;

sealed record ExtensionMeta(
    string id,
    string runtimeId,
    string name,
    string source,
    string sourceUrl,
    string folder,
    string compatibility,
    List<string> notes,
    string version = "",
    string icon = "");

sealed partial class Browser
{
    static readonly HttpClient extHttp = CreateExtensionHttp();
    static readonly Regex ChromeIdRegex = new(@"^[a-p]{32}$", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly Regex AmoAddonRegex = new(@"^/(?:[a-z]{2}(?:-[a-z]{2})?/)?firefox/addon/([^/?#]+)", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly string[] GeckoOnlyPermissions = ["contextualIdentities", "pkcs11", "experiments", "dns", "theme", "find", "menus.overrideContext", "captivePortal", "browserSettings", "geckoProfiler", "normandyAddonStudy"];

    string ExtensionsRoot => Path.Combine(profile, "Extensions");
    string ExtensionsMetaFile => Path.Combine(ExtensionsRoot, "extensions.json");
    string PinnedExtensionsFile => Path.Combine(ExtensionsRoot, "pinned.json");
    HashSet<string> pinnedExtensions = new(StringComparer.OrdinalIgnoreCase);
    bool pinnedExtensionsLoaded;
    Form? activeExtensionPopup;

    void EnsurePinnedExtensions()
    {
        if (pinnedExtensionsLoaded) return;
        pinnedExtensionsLoaded = true;
        try
        {
            if (File.Exists(PinnedExtensionsFile))
            {
                var arr = JsonSerializer.Deserialize<List<string>>(File.ReadAllText(PinnedExtensionsFile)) ?? [];
                pinnedExtensions = new HashSet<string>(arr, StringComparer.OrdinalIgnoreCase);
            }
        }
        catch { pinnedExtensions = new(StringComparer.OrdinalIgnoreCase); }
    }

    void SavePinnedExtensions()
    {
        try
        {
            Directory.CreateDirectory(ExtensionsRoot);
            string tmp = PinnedExtensionsFile + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(pinnedExtensions.ToArray()));
            File.Move(tmp, PinnedExtensionsFile, true);
        }
        catch { }
    }
    List<ExtensionMeta> extensionMeta = [];
    bool extensionMetaLoaded;

    static readonly HttpClient sharedExtensionHttp = BuildExtensionHttp();
    static HttpClient BuildExtensionHttp()
    {
        var handler = new HttpClientHandler { AllowAutoRedirect = true, MaxAutomaticRedirections = 5 };
        var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(45) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
        return client;
    }
    static HttpClient CreateExtensionHttp() => sharedExtensionHttp;

    void EnsureExtensionMeta()
    {
        if (extensionMetaLoaded) return;
        extensionMetaLoaded = true;
        try
        {
            if (File.Exists(ExtensionsMetaFile))
                extensionMeta = JsonSerializer.Deserialize<List<ExtensionMeta>>(File.ReadAllText(ExtensionsMetaFile)) ?? [];
        }
        catch (JsonException) { try { File.Move(ExtensionsMetaFile, ExtensionsMetaFile + ".broken-" + DateTime.UtcNow.Ticks); } catch (IOException) { } extensionMeta = []; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { extensionMeta = []; }
    }

    void SaveExtensionMeta()
    {
        Directory.CreateDirectory(ExtensionsRoot);
        var tmp = ExtensionsMetaFile + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(extensionMeta));
        File.Move(tmp, ExtensionsMetaFile, true);
    }

    internal static bool TryParseStoreUrl(string? raw, out string store, out string idOrSlug)
    {
        store = "";
        idOrSlug = "";
        if (!Uri.TryCreate(raw?.Trim(), UriKind.Absolute, out var uri)) return false;
        if (uri.Scheme is not ("http" or "https")) return false;
        string host = uri.IdnHost.ToLowerInvariant();

        if (host is "chromewebstore.google.com" or "chrome.google.com")
        {
            var parts = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
            // chromewebstore.google.com/detail/<slug>/<id> or /detail/<id>
            // chrome.google.com/webstore/detail/<slug>/<id> or /webstore/detail/<id>
            int detailIdx = Array.FindIndex(parts, p => p.Equals("detail", StringComparison.OrdinalIgnoreCase));
            if (detailIdx >= 0)
            {
                for (int i = parts.Length - 1; i > detailIdx; i--)
                {
                    if (ChromeIdRegex.IsMatch(parts[i]))
                    {
                        store = "chrome";
                        idOrSlug = parts[i].ToLowerInvariant();
                        return true;
                    }
                }
            }
            return false;
        }

        if (host == "addons.mozilla.org")
        {
            if (uri.AbsolutePath.EndsWith(".xpi", StringComparison.OrdinalIgnoreCase))
            {
                store = "firefox-xpi";
                idOrSlug = uri.AbsoluteUri;
                return true;
            }
            var m = AmoAddonRegex.Match(uri.AbsolutePath);
            if (m.Success)
            {
                store = "firefox";
                idOrSlug = Uri.UnescapeDataString(m.Groups[1].Value);
                return true;
            }
        }
        return false;
    }

    void CheckStorePage(Tab tab, string url)
    {
        if (selected != tab) return;
        if (TryParseStoreUrl(url, out string store, out string id))
            Send(new { storePrompt = new { store, id, url } });
        else
            Send(new { storePrompt = (object?)null });
    }

    async Task HandleExtensions(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "list":
                await PublishExtensions();
                break;
            case "installUrl":
                string url = arg.TryGetProperty("url", out var u) ? u.GetString()?.Trim() ?? "" : "";
                await InstallExtensionFromUrl(url);
                break;
            case "installFile":
                bool pickFolder = arg.TryGetProperty("folder", out var f) && f.ValueKind == JsonValueKind.True;
                BeginInvoke(() => _ = InstallExtensionFromPicker(pickFolder));
                break;
            case "toggle":
                await ToggleExtension(arg.TryGetProperty("id", out var tid) ? tid.GetString() ?? "" : "");
                break;
            case "remove":
                await RemoveExtension(arg.TryGetProperty("id", out var rid) ? rid.GetString() ?? "" : "");
                break;
            case "openPopup":
                await OpenExtensionPopupAsync(arg.TryGetProperty("id", out var pid) ? pid.GetString() ?? "" : "");
                break;
            case "openOptions":
                await OpenExtensionOptionsAsync(arg.TryGetProperty("id", out var oid) ? oid.GetString() ?? "" : "");
                break;
            case "pin":
                TogglePinExtension(arg.TryGetProperty("id", out var pinId) ? pinId.GetString() ?? "" : "");
                await PublishExtensions();
                break;
        }
    }

    async Task PublishExtensions(string status = "", string error = "")
    {
        try
        {
            EnsureExtensionMeta();
            EnsurePinnedExtensions();
            var owner = shell.CoreWebView2.Profile;
            var installed = (await owner.GetBrowserExtensionsAsync())
                .Where(e => e.Name != ShieldName)
                .ToList();

            var items = new List<object>();
            foreach (var ext in installed)
            {
                var meta = extensionMeta.FirstOrDefault(m => m.runtimeId == ext.Id)
                    ?? extensionMeta.FirstOrDefault(m => m.name == ext.Name);
                var uiInfo = ReadManifestUiInfo(meta?.folder, ext.Id);
                items.Add(new
                {
                    id = ext.Id,
                    name = ext.Name,
                    enabled = ext.IsEnabled,
                    source = meta?.source ?? "local",
                    sourceUrl = meta?.sourceUrl ?? "",
                    compatibility = meta?.compatibility ?? "ok",
                    notes = meta?.notes ?? [],
                    version = meta?.version ?? "",
                    icon = meta?.icon ?? "",
                    description = uiInfo.description,
                    manifestVersion = uiInfo.manifestVersion,
                    permissions = uiInfo.permissions,
                    hasPopup = uiInfo.popupUrl.Length > 0,
                    hasOptions = uiInfo.optionsUrl.Length > 0,
                    popupUrl = uiInfo.popupUrl,
                    optionsUrl = uiInfo.optionsUrl,
                    pinned = pinnedExtensions.Contains(ext.Id)
                });
            }
            Send(new { extensions = new { items, status, error } });
        }
        catch (Exception ex)
        {
            Send(new { extensions = new { items = Array.Empty<object>(), status = "", error = ex.Message } });
        }
    }

    async Task InstallExtensionFromUrl(string rawUrl)
    {
        if (!TryParseStoreUrl(rawUrl, out string store, out string idOrSlug))
        {
            await PublishExtensions(error: "Укажите ссылку на страницу расширения Chrome Web Store или addons.mozilla.org");
            return;
        }

        Send(new { extensions = new { items = Array.Empty<object>(), status = "Скачивание расширения…", error = "", busy = true } });
        try
        {
            byte[] packageBytes;
            string sourceLabel;
            string safeKey;

            if (store == "chrome")
            {
                string ver = ExtractMajorBuild(engine.BrowserVersionString);
                string downloadUrl = $"https://clients2.google.com/service/update2/crx?response=redirect&prodversion={Uri.EscapeDataString(ver)}&acceptformat=crx2,crx3&x=id%3D{Uri.EscapeDataString(idOrSlug)}%26uc";
                packageBytes = await extHttp.GetByteArrayAsync(downloadUrl);
                sourceLabel = "chrome";
                safeKey = "chrome-" + idOrSlug;
            }
            else if (store == "firefox-xpi")
            {
                packageBytes = await extHttp.GetByteArrayAsync(idOrSlug);
                sourceLabel = "firefox";
                safeKey = "fx-" + SanitizeKey(Path.GetFileNameWithoutExtension(new Uri(idOrSlug).AbsolutePath));
            }
            else
            {
                string apiUrl = $"https://addons.mozilla.org/api/v5/addons/addon/{Uri.EscapeDataString(idOrSlug)}/";
                string apiJson = await extHttp.GetStringAsync(apiUrl);
                using var doc = JsonDocument.Parse(apiJson);
                if (!doc.RootElement.TryGetProperty("current_version", out var curVer) ||
                    !curVer.TryGetProperty("file", out var fileObj) ||
                    !fileObj.TryGetProperty("url", out var xpiUrlProp) ||
                    xpiUrlProp.GetString() is not string xpiUrl ||
                    !Uri.TryCreate(xpiUrl, UriKind.Absolute, out var xpiUri) ||
                    xpiUri.Scheme != "https")
                {
                    await PublishExtensions(error: "Не удалось получить ссылку на файл .xpi из каталога Mozilla");
                    return;
                }
                packageBytes = await extHttp.GetByteArrayAsync(xpiUri);
                sourceLabel = "firefox";
                safeKey = "fx-" + SanitizeKey(idOrSlug);
            }

            await UnpackAndLoadExtension(packageBytes, safeKey, sourceLabel, rawUrl, confirmFirefoxWarning: true);
        }
        catch (Exception ex)
        {
            await PublishExtensions(error: "Ошибка установки: " + ex.Message);
        }
    }

    async Task InstallExtensionFromPicker(bool pickFolder)
    {
        try
        {
            if (pickFolder)
            {
                using var dlg = new FolderBrowserDialog
                {
                    Description = "Выберите распакованную папку расширения с файлом manifest.json",
                    UseDescriptionForTitle = true
                };
                if (dlg.ShowDialog(this) != DialogResult.OK) return;
                await LoadUnpackedFolder(dlg.SelectedPath, "local", dlg.SelectedPath, confirmFirefoxWarning: true);
            }
            else
            {
                using var dlg = new OpenFileDialog
                {
                    Title = "Установить расширение",
                    Filter = "Пакеты расширений|*.crx;*.xpi;*.zip|Все файлы|*.*"
                };
                if (dlg.ShowDialog(this) != DialogResult.OK) return;
                string path = dlg.FileName;
                string ext = Path.GetExtension(path).ToLowerInvariant();
                string source = ext == ".xpi" ? "firefox" : ext == ".crx" ? "chrome" : "local";
                byte[] bytes = await File.ReadAllBytesAsync(path);
                string safeKey = SanitizeKey(Path.GetFileNameWithoutExtension(path)) + "-" + Guid.NewGuid().ToString("N")[..6];
                await UnpackAndLoadExtension(bytes, safeKey, source, path, confirmFirefoxWarning: true);
            }
        }
        catch (Exception ex)
        {
            await PublishExtensions(error: "Не удалось открыть расширение: " + ex.Message);
        }
    }

    async Task UnpackAndLoadExtension(byte[] rawBytes, string safeKey, string source, string sourceUrl, bool confirmFirefoxWarning)
    {
        byte[] zipBytes = StripCrxHeader(rawBytes);
        Directory.CreateDirectory(ExtensionsRoot);
        string targetDir = Path.Combine(ExtensionsRoot, safeKey);
        if (Directory.Exists(targetDir)) Directory.Delete(targetDir, true);
        Directory.CreateDirectory(targetDir);

        string loadDir;
        using (var ms = new MemoryStream(zipBytes))
            loadDir = ExtractZipSafe(ms, targetDir);

        await LoadUnpackedFolder(loadDir, source, sourceUrl, confirmFirefoxWarning, cleanupOnAbort: targetDir);
    }

    async Task LoadUnpackedFolder(string folder, string source, string sourceUrl, bool confirmFirefoxWarning, string? cleanupOnAbort = null)
    {
        string manifestPath = Path.Combine(folder, "manifest.json");
        if (!File.Exists(manifestPath))
        {
            if (cleanupOnAbort != null && Directory.Exists(cleanupOnAbort)) Directory.Delete(cleanupOnAbort, true);
            await PublishExtensions(error: "В пакете не найден файл manifest.json");
            return;
        }

        InspectManifest(folder, source, out string extName, out string compatibility, out var notes, out string extVersion, out string extIcon);
        if (compatibility == "warning" && confirmFirefoxWarning && notes.Count > 0)
        {
            string summary = string.Join("\n• ", notes);
            var answer = MessageBox.Show(
                this,
                $"Расширение «{extName}» содержит особенности, которые могут работать с ошибками или не запуститься в Chromium WebView2:\n\n• {summary}\n\nВсё равно попробовать установить?",
                "Клевер · Проверка совместимости",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning);
            if (answer != DialogResult.Yes)
            {
                if (cleanupOnAbort != null && Directory.Exists(cleanupOnAbort)) Directory.Delete(cleanupOnAbort, true);
                await PublishExtensions(status: "Установка отменена пользователем");
                return;
            }
        }

        if (exiting) return;
        var owner = shell.CoreWebView2.Profile;
        var loaded = await owner.AddBrowserExtensionAsync(folder);

        EnsureExtensionMeta();
        extensionMeta.RemoveAll(m => m.runtimeId == loaded.Id);
        extensionMeta.Add(new ExtensionMeta(
            Guid.NewGuid().ToString("N")[..12],
            loaded.Id,
            loaded.Name,
            source,
            sourceUrl,
            folder,
            compatibility,
            notes,
            extVersion,
            extIcon));
        SaveExtensionMeta();

        Notify($"Расширение установлено: {loaded.Name}");
        await PublishExtensions(status: compatibility == "warning"
            ? $"Установлено с предупреждением: {loaded.Name}"
            : $"Установлено: {loaded.Name}");
    }

    async Task ToggleExtension(string runtimeId)
    {
        if (string.IsNullOrEmpty(runtimeId)) return;
        try
        {
            var ext = (await shell.CoreWebView2.Profile.GetBrowserExtensionsAsync())
                .FirstOrDefault(e => e.Id == runtimeId && e.Name != ShieldName);
            if (ext == null) { await PublishExtensions(error: "Расширение не найдено"); return; }
            await ext.EnableAsync(!ext.IsEnabled);
            await PublishExtensions();
        }
        catch (Exception ex)
        {
            await PublishExtensions(error: "Ошибка переключения: " + ex.Message);
        }
    }

    async Task RemoveExtension(string runtimeId)
    {
        if (string.IsNullOrEmpty(runtimeId)) return;
        try
        {
            EnsureExtensionMeta();
            var ext = (await shell.CoreWebView2.Profile.GetBrowserExtensionsAsync())
                .FirstOrDefault(e => e.Id == runtimeId && e.Name != ShieldName);
            if (ext != null) await ext.RemoveAsync();

            var meta = extensionMeta.FirstOrDefault(m => m.runtimeId == runtimeId);
            if (meta != null)
            {
                extensionMeta.Remove(meta);
                SaveExtensionMeta();
                TryDeleteManagedFolder(meta.folder);
            }
            Notify("Расширение удалено");
            await PublishExtensions();
        }
        catch (Exception ex)
        {
            await PublishExtensions(error: "Ошибка удаления: " + ex.Message);
        }
    }

    void TryDeleteManagedFolder(string folder)
    {
        try
        {
            if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) return;
            string fullRoot = Path.GetFullPath(ExtensionsRoot).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            string fullTarget = Path.GetFullPath(folder);
            if (fullTarget.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                Directory.Delete(fullTarget, true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }

    internal static byte[] StripCrxHeader(byte[] bytes)
    {
        // Plain ZIP (PK\x03\x04)
        if (bytes.Length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B && bytes[2] == 0x03 && bytes[3] == 0x04)
            return bytes;

        // CRX magic "Cr24"
        if (bytes.Length >= 12 && bytes[0] == 'C' && bytes[1] == 'r' && bytes[2] == '2' && bytes[3] == '4')
        {
            uint version = BitConverter.ToUInt32(bytes, 4);
            if (version == 3)
            {
                uint headerLen = BitConverter.ToUInt32(bytes, 8);
                long offset = 12L + headerLen;
                if (offset >= bytes.Length) throw new InvalidDataException("Повреждённый заголовок CRX3");
                return bytes[(int)offset..];
            }
            if (version == 2 && bytes.Length >= 16)
            {
                uint pubKeyLen = BitConverter.ToUInt32(bytes, 8);
                uint sigLen = BitConverter.ToUInt32(bytes, 12);
                long offset = 16L + pubKeyLen + sigLen;
                if (offset >= bytes.Length) throw new InvalidDataException("Повреждённый заголовок CRX2");
                return bytes[(int)offset..];
            }
        }
        throw new InvalidDataException("Файл не является корректным архивом CRX/XPI/ZIP");
    }

    internal static string ExtractZipSafe(Stream zipStream, string targetDir)
    {
        const long maxTotalBytes = 150L * 1024 * 1024;
        const int maxEntries = 5000;
        string fullRoot = Path.GetFullPath(targetDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        long total = 0;
        int count = 0;

        using var archive = new ZipArchive(zipStream, ZipArchiveMode.Read, leaveOpen: false);
        foreach (var entry in archive.Entries)
        {
            if (++count > maxEntries) throw new InvalidDataException("Слишком много файлов в архиве расширения");
            if (string.IsNullOrEmpty(entry.Name)) continue;

            string dest = Path.GetFullPath(Path.Combine(targetDir, entry.FullName.Replace('/', Path.DirectorySeparatorChar)));
            if (!dest.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Обнаружен небезопасный путь в архиве");

            Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
            using var input = entry.Open();
            using var output = File.Create(dest);
            byte[] copyBuf = new byte[8192];
            int read;
            while ((read = input.Read(copyBuf, 0, copyBuf.Length)) > 0)
            {
                total += read;
                if (total > maxTotalBytes) throw new InvalidDataException("Архив расширения превышает допустимый размер (150 МБ)");
                output.Write(copyBuf, 0, read);
            }
        }

        if (File.Exists(Path.Combine(targetDir, "manifest.json"))) return targetDir;
        var subDirs = Directory.GetDirectories(targetDir);
        if (subDirs.Length == 1 && File.Exists(Path.Combine(subDirs[0], "manifest.json")))
            return subDirs[0];
        return targetDir;
    }

    internal static void InspectManifest(string folder, string source, out string name, out string compatibility, out List<string> notes, out string version, out string iconData)
    {
        notes = [];
        compatibility = "ok";
        version = "";
        iconData = "";
        name = Path.GetFileName(folder);
        string manifestPath = Path.Combine(folder, "manifest.json");
        using var doc = JsonDocument.Parse(File.ReadAllText(manifestPath));
        var root = doc.RootElement;

        if (root.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String)
        {
            string raw = n.GetString() ?? name;
            name = raw.StartsWith("__MSG_", StringComparison.Ordinal) ? ResolveLocalizedName(folder, raw) : raw;
        }

        if (root.TryGetProperty("version", out var verEl) && verEl.ValueKind == JsonValueKind.String)
            version = verEl.GetString() ?? "";
        if (root.TryGetProperty("icons", out var iconsEl) && iconsEl.ValueKind == JsonValueKind.Object)
        {
            string? best = null;
            foreach (string sz in new[] { "48", "32", "64", "128", "16" })
                if (iconsEl.TryGetProperty(sz, out var p) && p.ValueKind == JsonValueKind.String) { best = p.GetString(); break; }
            if (best != null)
            {
                string iconPath = Path.GetFullPath(Path.Combine(folder, best.Replace('/', Path.DirectorySeparatorChar)));
                string fullDir = Path.GetFullPath(folder).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                if (iconPath.StartsWith(fullDir, StringComparison.OrdinalIgnoreCase) && File.Exists(iconPath) && new FileInfo(iconPath).Length <= 32768)
                {
                    string ext = Path.GetExtension(iconPath).ToLowerInvariant();
                    if (ext is ".png" or ".jpg" or ".jpeg" or ".webp")
                    {
                        string mime = ext switch { ".jpg" or ".jpeg" => "image/jpeg", ".webp" => "image/webp", _ => "image/png" };
                        iconData = $"data:{mime};base64,{Convert.ToBase64String(File.ReadAllBytes(iconPath))}";
                    }
                }
            }
        }
        int mv = root.TryGetProperty("manifest_version", out var mvEl) && mvEl.TryGetInt32(out int v) ? v : 0;
        if (mv is not (2 or 3))
        {
            compatibility = "warning";
            notes.Add($"Нестандартная версия manifest_version: {mv}");
        }
        else if (mv == 2)
        {
            compatibility = "warning";
            notes.Add("Manifest V2: поддержка MV2 в Chromium ограничена, возможны ошибки.");
        }

        if (source == "firefox")
        {
            compatibility = "warning";
            notes.Add("Пакет .xpi создан для Firefox (Gecko). Совместимость с Chromium WebView2 экспериментальная.");
        }

        if ((root.TryGetProperty("browser_specific_settings", out var bss) && bss.TryGetProperty("gecko", out _)) ||
            (root.TryGetProperty("applications", out var apps) && apps.TryGetProperty("gecko", out _)))
        {
            compatibility = "warning";
            notes.Add("Найдены настройки Gecko (browser_specific_settings.gecko).");
        }

        if (root.TryGetProperty("sidebar_action", out _))
        {
            compatibility = "warning";
            notes.Add("Используется Firefox sidebar_action (не поддерживается в WebView2).");
        }

        if (root.TryGetProperty("theme", out _))
        {
            compatibility = "warning";
            notes.Add("Обнаружена тема оформления Firefox (не поддерживается в WebView2).");
        }

        if (mv == 3 && root.TryGetProperty("background", out var bg) && bg.TryGetProperty("scripts", out _) && !bg.TryGetProperty("service_worker", out _))
        {
            compatibility = "warning";
            notes.Add("MV3 использует background.scripts вместо service_worker (может не запуститься в Chromium).");
        }

        if (root.TryGetProperty("permissions", out var perms) && perms.ValueKind == JsonValueKind.Array)
        {
            var unsupported = perms.EnumerateArray()
                .Where(p => p.ValueKind == JsonValueKind.String)
                .Select(p => p.GetString()!)
                .Where(p => GeckoOnlyPermissions.Contains(p, StringComparer.OrdinalIgnoreCase) || (mv == 3 && p == "webRequestBlocking"))
                .Distinct()
                .ToList();
            if (unsupported.Count > 0)
            {
                compatibility = "warning";
                notes.Add("Несовместимые разрешения: " + string.Join(", ", unsupported));
            }
        }
    }

    static string ResolveLocalizedName(string folder, string msgKey)
    {
        string key = msgKey.Trim('_');
        if (key.StartsWith("MSG_", StringComparison.Ordinal)) key = key[4..];
        foreach (string lang in new[] { "ru", "en", "en_US", "en_GB" })
        {
            string file = Path.Combine(folder, "_locales", lang, "messages.json");
            if (!File.Exists(file)) continue;
            try
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(file));
                foreach (var prop in doc.RootElement.EnumerateObject())
                {
                    if (prop.Name.Equals(key, StringComparison.OrdinalIgnoreCase) &&
                        prop.Value.TryGetProperty("message", out var m) &&
                        m.GetString() is string resolved &&
                        resolved.Length > 0)
                        return resolved;
                }
            }
            catch (Exception ex) when (ex is IOException or JsonException) { }
        }
        return msgKey;
    }

    static string ExtractMajorBuild(string? version)
    {
        if (string.IsNullOrWhiteSpace(version)) return "131.0.0.0";
        var m = Regex.Match(version, @"\d+\.\d+\.\d+\.\d+");
        return m.Success ? m.Value : "131.0.0.0";
    }

    static string SanitizeKey(string value)
    {
        string clean = Regex.Replace(value.ToLowerInvariant(), @"[^a-z0-9_-]", "-").Trim('-');
        return string.IsNullOrEmpty(clean) ? "ext" : clean[..Math.Min(clean.Length, 48)];
    }

    sealed record ExtensionUiInfo(string popupUrl, string optionsUrl, string description, int manifestVersion, string[] permissions);

    static string BuildExtUrl(string runtimeId, string? relativePath)
    {
        if (string.IsNullOrWhiteSpace(relativePath)) return "";
        string clean = relativePath.Trim().TrimStart('/');
        if (clean.Length == 0 || clean.Contains("..", StringComparison.Ordinal)) return "";
        return $"chrome-extension://{runtimeId}/{clean}";
    }

    static ExtensionUiInfo ReadManifestUiInfo(string? folder, string runtimeId)
    {
        if (string.IsNullOrWhiteSpace(folder)) return new("", "", "", 0, []);
        string manifestPath = Path.Combine(folder, "manifest.json");
        if (!File.Exists(manifestPath)) return new("", "", "", 0, []);
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(manifestPath));
            var r = doc.RootElement;
            string popup = "";
            foreach (string key in new[] { "action", "browser_action", "page_action" })
            {
                if (r.TryGetProperty(key, out var act) && act.ValueKind == JsonValueKind.Object &&
                    act.TryGetProperty("default_popup", out var dp) && dp.ValueKind == JsonValueKind.String)
                {
                    popup = dp.GetString() ?? "";
                    if (popup.Length > 0) break;
                }
            }
            string options = "";
            if (r.TryGetProperty("options_ui", out var oui) && oui.ValueKind == JsonValueKind.Object &&
                oui.TryGetProperty("page", out var op) && op.ValueKind == JsonValueKind.String)
                options = op.GetString() ?? "";
            else if (r.TryGetProperty("options_page", out var op2) && op2.ValueKind == JsonValueKind.String)
                options = op2.GetString() ?? "";

            string desc = r.TryGetProperty("description", out var d) && d.ValueKind == JsonValueKind.String ? d.GetString() ?? "" : "";
            int mv = r.TryGetProperty("manifest_version", out var m) && m.TryGetInt32(out int mvVal) ? mvVal : 0;

            var perms = new List<string>();
            foreach (string pKey in new[] { "permissions", "host_permissions" })
            {
                if (r.TryGetProperty(pKey, out var arr) && arr.ValueKind == JsonValueKind.Array)
                {
                    foreach (var item in arr.EnumerateArray())
                        if (item.ValueKind == JsonValueKind.String && item.GetString() is { Length: > 0 } ps && perms.Count < 24)
                            perms.Add(ps);
                }
            }

            return new(BuildExtUrl(runtimeId, popup), BuildExtUrl(runtimeId, options), desc, mv, perms.Distinct().ToArray());
        }
        catch
        {
            return new("", "", "", 0, []);
        }
    }

    void TogglePinExtension(string runtimeId)
    {
        if (string.IsNullOrWhiteSpace(runtimeId)) return;
        EnsurePinnedExtensions();
        if (!pinnedExtensions.Remove(runtimeId))
            pinnedExtensions.Add(runtimeId);
        SavePinnedExtensions();
    }

    async Task OpenExtensionPopupAsync(string runtimeId)
    {
        if (string.IsNullOrWhiteSpace(runtimeId)) return;
        EnsureExtensionMeta();
        var owner = shell.CoreWebView2.Profile;
        var ext = (await owner.GetBrowserExtensionsAsync()).FirstOrDefault(x => x.Id == runtimeId);
        if (ext == null) { Notify("Расширение не найдено."); return; }
        if (!ext.IsEnabled) { Notify("Сначала включите расширение."); return; }
        var meta = extensionMeta.FirstOrDefault(m => m.runtimeId == ext.Id)
            ?? extensionMeta.FirstOrDefault(m => m.name == ext.Name);
        var info = ReadManifestUiInfo(meta?.folder, ext.Id);
        if (info.popupUrl.Length == 0)
        {
            if (info.optionsUrl.Length > 0)
            {
                NewTab(info.optionsUrl);
                return;
            }
            Notify("У этого расширения нет всплывающего окна (popup).");
            return;
        }
        BeginInvoke(() => _ = ShowExtensionPopupWindowAsync(ext.Name, info.popupUrl));
    }

    async Task ShowExtensionPopupWindowAsync(string title, string url)
    {
        try
        {
            activeExtensionPopup?.Close();
            var form = new Form
            {
                Text = title,
                Size = new Size(390, 540),
                StartPosition = FormStartPosition.Manual,
                FormBorderStyle = FormBorderStyle.SizableToolWindow,
                BackColor = Color.FromArgb(18, 22, 34),
                ShowInTaskbar = false,
                KeyPreview = true,
                TopMost = true
            };
            var wa = Screen.FromControl(this).WorkingArea;
            int px = Math.Clamp(Right - form.Width - 18, wa.Left + 8, wa.Right - form.Width - 8);
            int py = Math.Clamp(Top + 92, wa.Top + 8, wa.Bottom - form.Height - 8);
            form.Location = new Point(px, py);
            form.KeyDown += (_, e) => { if (e.KeyCode == Keys.Escape) form.Close(); };

            var wv = new Microsoft.Web.WebView2.WinForms.WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = form.BackColor };
            form.Controls.Add(wv);
            form.FormClosed += (_, _) => { if (activeExtensionPopup == form) activeExtensionPopup = null; wv.Dispose(); };
            activeExtensionPopup = form;
            form.Show(this);

            await wv.EnsureCoreWebView2Async(engine);
            if (form.IsDisposed) return;
            wv.CoreWebView2.Navigate(url);
        }
        catch (Exception ex)
        {
            Notify("Не удалось открыть окно расширения: " + ex.Message);
        }
    }

    async Task OpenExtensionOptionsAsync(string runtimeId)
    {
        if (string.IsNullOrWhiteSpace(runtimeId)) return;
        EnsureExtensionMeta();
        var owner = shell.CoreWebView2.Profile;
        var ext = (await owner.GetBrowserExtensionsAsync()).FirstOrDefault(x => x.Id == runtimeId);
        if (ext == null) { Notify("Расширение не найдено."); return; }
        var meta = extensionMeta.FirstOrDefault(m => m.runtimeId == ext.Id)
            ?? extensionMeta.FirstOrDefault(m => m.name == ext.Name);
        var info = ReadManifestUiInfo(meta?.folder, ext.Id);
        if (info.optionsUrl.Length == 0)
        {
            Notify("У этого расширения нет страницы настроек.");
            return;
        }
        NewTab(info.optionsUrl);
    }
}
