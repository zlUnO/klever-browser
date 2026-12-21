using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Klever;

sealed class ProfileSyncSelection
{
    public bool tabs { get; set; } = true;
    public bool vault { get; set; } = true;
    public bool bookmarks { get; set; } = true;
    public bool settings { get; set; } = true;
    public bool hotkeys { get; set; } = true;
    public bool sidebar { get; set; } = true;
    public bool vpn { get; set; } = false;
    public bool history { get; set; } = false;
}

sealed class ProfileSyncConfig
{
    public string serverUrl { get; set; } = "";
    public string account { get; set; } = "";
    public string token { get; set; } = "";
    public string lastEtag { get; set; } = "";
    public string lastSyncUtc { get; set; } = "";
    public string lastStatus { get; set; } = "";
    public ProfileSyncSelection selection { get; set; } = new();

    public static ProfileSyncConfig Load(string path)
    {
        try
        {
            if (!File.Exists(path)) return new();
            var cfg = JsonSerializer.Deserialize<ProfileSyncConfig>(File.ReadAllText(path));
            if (cfg == null) return new();
            cfg.selection ??= new();
            if (!string.IsNullOrEmpty(cfg.token) && cfg.token.StartsWith("dpapi:", StringComparison.Ordinal))
            {
                try
                {
                    byte[] enc = Convert.FromBase64String(cfg.token["dpapi:".Length..]);
                    byte[]? dec = Browser.TryDpapiUnprotect(enc);
                    if (dec != null)
                    {
                        cfg.token = Encoding.UTF8.GetString(dec);
                        CryptographicOperations.ZeroMemory(dec);
                    }
                    else
                    {
                        cfg.token = "";
                    }
                }
                catch { cfg.token = ""; }
            }
            return cfg;
        }
        catch { return new(); }
    }

    public void Save(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path) ?? ".");
        string storedToken = token;
        if (!string.IsNullOrEmpty(token) && !token.StartsWith("dpapi:", StringComparison.Ordinal))
        {
            byte[] raw = Encoding.UTF8.GetBytes(token);
            try
            {
                byte[]? enc = Browser.TryDpapiProtect(raw);
                if (enc != null)
                    storedToken = "dpapi:" + Convert.ToBase64String(enc);
            }
            finally
            {
                CryptographicOperations.ZeroMemory(raw);
            }
        }
        var diskCopy = new ProfileSyncConfig
        {
            serverUrl = serverUrl,
            account = account,
            token = storedToken,
            lastEtag = lastEtag,
            lastSyncUtc = lastSyncUtc,
            lastStatus = lastStatus,
            selection = selection
        };
        string tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(diskCopy, new JsonSerializerOptions { WriteIndented = true }));
        File.Move(tmp, path, true);
    }
}

sealed partial class Browser
{
    static readonly byte[] SyncMagic = "KSV2"u8.ToArray();
    const int SyncPbkdf2Iterations = 310_000;
    static readonly HttpClient SyncHttp = new() { Timeout = TimeSpan.FromSeconds(45) };

    ProfileSyncConfig syncCfg = new();
    string syncPassphraseSession = "";
    bool syncBusy;

    string ProfileSyncFile => Path.Combine(profile, "profile-sync.json");

    void InitProfileSync()
    {
        syncCfg = ProfileSyncConfig.Load(ProfileSyncFile);
    }

    void PublishSyncState(string? error = null, bool conflict = false)
    {
        Send(new
        {
            sync = new
            {
                serverUrl = syncCfg.serverUrl,
                account = syncCfg.account,
                hasToken = !string.IsNullOrEmpty(syncCfg.token),
                hasPassphrase = !string.IsNullOrEmpty(syncPassphraseSession),
                lastSyncUtc = syncCfg.lastSyncUtc,
                lastStatus = error ?? syncCfg.lastStatus,
                hasError = !string.IsNullOrEmpty(error),
                busy = syncBusy,
                conflict,
                selection = syncCfg.selection
            }
        });
    }

    void HandleSync(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "get":
                PublishSyncState();
                break;

            case "saveConfig":
                ReadSyncInputs(arg);
                syncCfg.Save(ProfileSyncFile);
                PublishSyncState();
                break;

            case "exportFile":
                ReadSyncInputs(arg);
                syncCfg.Save(ProfileSyncFile);
                BeginInvoke(ExportSyncFileDialog);
                break;

            case "importFile":
                ReadSyncInputs(arg);
                syncCfg.Save(ProfileSyncFile);
                string mergeMode = arg.TryGetProperty("mode", out var mm) ? mm.GetString() ?? "merge" : "merge";
                BeginInvoke(() => ImportSyncFileDialog(mergeMode == "replace"));
                break;

            case "push":
            case "pull":
            case "sync":
                ReadSyncInputs(arg);
                syncCfg.Save(ProfileSyncFile);
                _ = RunServerSyncAsync(action);
                break;
        }
    }

    void ReadSyncInputs(JsonElement arg)
    {
        if (arg.TryGetProperty("serverUrl", out var su) && su.ValueKind == JsonValueKind.String)
            syncCfg.serverUrl = (su.GetString() ?? "").Trim().TrimEnd('/');
        if (arg.TryGetProperty("account", out var ac) && ac.ValueKind == JsonValueKind.String)
            syncCfg.account = (ac.GetString() ?? "").Trim();
        if (arg.TryGetProperty("token", out var tk) && tk.ValueKind == JsonValueKind.String)
        {
            string v = (tk.GetString() ?? "").Trim();
            if (v.Length > 0) syncCfg.token = v;
        }
        if (arg.TryGetProperty("passphrase", out var pp) && pp.ValueKind == JsonValueKind.String)
        {
            string v = pp.GetString() ?? "";
            if (v.Length > 0) syncPassphraseSession = v;
        }
        if (arg.TryGetProperty("selection", out var sel) && sel.ValueKind == JsonValueKind.Object)
        {
            syncCfg.selection = new ProfileSyncSelection
            {
                tabs = ReadSyncBool(sel, "tabs", syncCfg.selection.tabs),
                vault = ReadSyncBool(sel, "vault", syncCfg.selection.vault),
                bookmarks = ReadSyncBool(sel, "bookmarks", syncCfg.selection.bookmarks),
                settings = ReadSyncBool(sel, "settings", syncCfg.selection.settings),
                hotkeys = ReadSyncBool(sel, "hotkeys", syncCfg.selection.hotkeys),
                sidebar = ReadSyncBool(sel, "sidebar", syncCfg.selection.sidebar),
                vpn = ReadSyncBool(sel, "vpn", syncCfg.selection.vpn),
                history = ReadSyncBool(sel, "history", syncCfg.selection.history)
            };
        }
    }

    static bool ReadSyncBool(JsonElement obj, string prop, bool fallback)
    {
        if (!obj.TryGetProperty(prop, out var el)) return fallback;
        return el.ValueKind == JsonValueKind.True || (el.ValueKind != JsonValueKind.False && fallback);
    }

    static byte[] EncryptSyncBundle(byte[] plain, string passphrase)
    {
        byte[] salt = RandomNumberGenerator.GetBytes(16);
        byte[] nonce = RandomNumberGenerator.GetBytes(12);
        byte[] key = Rfc2898DeriveBytes.Pbkdf2(passphrase, salt, SyncPbkdf2Iterations, HashAlgorithmName.SHA256, 32);
        byte[] cipher = new byte[plain.Length];
        byte[] tag = new byte[16];
        using (var aes = new AesGcm(key, 16))
            aes.Encrypt(nonce, plain, cipher, tag, SyncMagic);
        CryptographicOperations.ZeroMemory(key);

        byte[] output = new byte[4 + 16 + 12 + 16 + cipher.Length];
        Buffer.BlockCopy(SyncMagic, 0, output, 0, 4);
        Buffer.BlockCopy(salt, 0, output, 4, 16);
        Buffer.BlockCopy(nonce, 0, output, 20, 12);
        Buffer.BlockCopy(tag, 0, output, 32, 16);
        Buffer.BlockCopy(cipher, 0, output, 48, cipher.Length);
        return output;
    }

    static byte[] DecryptSyncBundle(byte[] blob, string passphrase)
    {
        if (blob.Length < 48 || !blob.AsSpan(0, 4).SequenceEqual(SyncMagic))
            throw new InvalidDataException("Неверный формат файла синхронизации.");
        byte[] salt = blob.AsSpan(4, 16).ToArray();
        byte[] nonce = blob.AsSpan(20, 12).ToArray();
        byte[] tag = blob.AsSpan(32, 16).ToArray();
        byte[] cipher = blob.AsSpan(48).ToArray();
        byte[] key = Rfc2898DeriveBytes.Pbkdf2(passphrase, salt, SyncPbkdf2Iterations, HashAlgorithmName.SHA256, 32);
        byte[] plain = new byte[cipher.Length];
        try
        {
            using var aes = new AesGcm(key, 16);
            aes.Decrypt(nonce, cipher, tag, plain, SyncMagic);
            return plain;
        }
        finally
        {
            CryptographicOperations.ZeroMemory(key);
        }
    }

    byte[] BuildLocalSyncPayload()
    {
        var files = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        void AddFile(string name, bool enabled)
        {
            if (!enabled) return;
            string p = Path.Combine(profile, name);
            if (!File.Exists(p)) return;
            files[name] = Convert.ToBase64String(File.ReadAllBytes(p));
        }

        var s = syncCfg.selection;
        AddFile("tabs.json", s.tabs);
        AddFile("workspaces.json", s.tabs);
        AddFile("vault.bin", s.vault);
        AddFile("bookmarks.json", s.bookmarks);
        AddFile("browser.json", s.settings);
        AddFile("studio.json", s.settings);
        AddFile("hotkeys.json", s.hotkeys);
        AddFile("snippets.json", s.hotkeys);
        AddFile("sidebar.json", s.sidebar);
        AddFile("vpn.json", s.vpn);
        AddFile("history.json", s.history);

        var bundle = new
        {
            schema = 2,
            updatedAt = DateTime.UtcNow.ToString("O"),
            account = syncCfg.account,
            files
        };
        return JsonSerializer.SerializeToUtf8Bytes(bundle);
    }

    int ApplyRemoteSyncPayload(byte[] plain, bool replace)
    {
        using var doc = JsonDocument.Parse(plain);
        if (!doc.RootElement.TryGetProperty("files", out var files) || files.ValueKind != JsonValueKind.Object)
            throw new InvalidDataException("Отсутствует блок files в архиве синхронизации.");

        Directory.CreateDirectory(profile);
        int count = 0;
        foreach (var prop in files.EnumerateObject())
        {
            string name = Path.GetFileName(prop.Name);
            if (string.IsNullOrEmpty(name) || prop.Value.ValueKind != JsonValueKind.String) continue;
            string target = Path.Combine(profile, name);
            if (!replace && File.Exists(target) && name.Equals("vault.bin", StringComparison.OrdinalIgnoreCase))
            {
                // In merge mode, keep a local backup copy before replacing encrypted vault.bin
                File.Copy(target, target + ".pre-merge", true);
            }
            byte[] data = Convert.FromBase64String(prop.Value.GetString() ?? "");
            string tmp = target + ".sync.tmp";
            File.WriteAllBytes(tmp, data);
            File.Move(tmp, target, true);
            count++;
        }
        return count;
    }

    void ExportSyncFileDialog()
    {
        if (string.IsNullOrEmpty(syncPassphraseSession))
        {
            PublishSyncState("Введите кодовую фразу шифрования (E2E) перед экспортом.");
            return;
        }
        using var dlg = new SaveFileDialog
        {
            Title = "Экспорт зашифрованного профиля Клевер",
            Filter = "Klever Sync (*.klvsync)|*.klvsync|Binary (*.bin)|*.bin",
            FileName = "klever-sync.klvsync"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            byte[] blob = EncryptSyncBundle(BuildLocalSyncPayload(), syncPassphraseSession);
            File.WriteAllBytes(dlg.FileName, blob);
            syncCfg.lastSyncUtc = DateTime.UtcNow.ToString("O");
            syncCfg.lastStatus = "Экспортировано в файл: " + Path.GetFileName(dlg.FileName);
            syncCfg.Save(ProfileSyncFile);
            PublishSyncState();
        }
        catch (Exception ex)
        {
            PublishSyncState("Ошибка экспорта: " + ex.Message);
        }
    }

    void ImportSyncFileDialog(bool replace)
    {
        if (string.IsNullOrEmpty(syncPassphraseSession))
        {
            PublishSyncState("Введите кодовую фразу шифрования (E2E) перед импортом.");
            return;
        }
        using var dlg = new OpenFileDialog
        {
            Title = "Импорт зашифрованного профиля Клевер",
            Filter = "Klever Sync (*.klvsync;*.bin)|*.klvsync;*.bin|All files (*.*)|*.*"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            byte[] plain = DecryptSyncBundle(File.ReadAllBytes(dlg.FileName), syncPassphraseSession);
            int applied = ApplyRemoteSyncPayload(plain, replace);
            syncCfg.lastSyncUtc = DateTime.UtcNow.ToString("O");
            syncCfg.lastStatus = $"Импортировано файлов: {applied} ({(replace ? "замена" : "слияние")}). Перезапустите браузер.";
            syncCfg.Save(ProfileSyncFile);
            PublishSyncState();
        }
        catch (CryptographicException)
        {
            PublishSyncState("Неверная кодовая фраза шифрования.");
        }
        catch (Exception ex)
        {
            PublishSyncState("Ошибка импорта: " + ex.Message);
        }
    }

    async Task RunServerSyncAsync(string mode)
    {
        if (syncBusy) return;
        if (string.IsNullOrWhiteSpace(syncCfg.serverUrl) || !Uri.TryCreate(syncCfg.serverUrl, UriKind.Absolute, out var baseUri))
        {
            PublishSyncState("Укажите корректный URL self-hosted сервера (например https://sync.example.com).");
            return;
        }
        if (string.IsNullOrEmpty(syncCfg.token))
        {
            PublishSyncState("Укажите токен доступа (Bearer token) для сервера.");
            return;
        }
        if (string.IsNullOrEmpty(syncPassphraseSession))
        {
            PublishSyncState("Введите кодовую фразу шифрования (E2E).");
            return;
        }

        syncBusy = true;
        PublishSyncState("Синхронизация с сервером...");
        try
        {
            string syncUrl = baseUri.AbsoluteUri.TrimEnd('/') + "/v1/sync";

            if (mode == "pull")
            {
                using var req = new HttpRequestMessage(HttpMethod.Get, syncUrl);
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", syncCfg.token);
                using var resp = await SyncHttp.SendAsync(req);
                if (!resp.IsSuccessStatusCode)
                {
                    PublishSyncState("Ошибка загрузки с сервера (" + (int)resp.StatusCode + ").");
                    return;
                }
                byte[] plain = DecryptSyncBundle(await resp.Content.ReadAsByteArrayAsync(), syncPassphraseSession);
                int count = ApplyRemoteSyncPayload(plain, replace: false);
                if (resp.Headers.ETag != null) syncCfg.lastEtag = resp.Headers.ETag.Tag;
                syncCfg.lastSyncUtc = DateTime.UtcNow.ToString("O");
                syncCfg.lastStatus = $"Скачано файлов: {count}. Перезапустите браузер.";
                syncCfg.Save(ProfileSyncFile);
                PublishSyncState();
                return;
            }

            if (mode == "sync" && !string.IsNullOrEmpty(syncCfg.lastEtag))
            {
                using var headReq = new HttpRequestMessage(HttpMethod.Get, syncUrl);
                headReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", syncCfg.token);
                headReq.Headers.TryAddWithoutValidation("If-None-Match", syncCfg.lastEtag);
                using var headResp = await SyncHttp.SendAsync(headReq);
                if (headResp.StatusCode == System.Net.HttpStatusCode.OK && headResp.Headers.ETag != null && headResp.Headers.ETag.Tag != syncCfg.lastEtag)
                {
                    syncBusy = false;
                    PublishSyncState("На сервере более новая ревизия. Выберите «Отправить» или «Скачать».", conflict: true);
                    return;
                }
            }

            // Push encrypted blob with optional optimistic locking
            byte[] cipherBlob = EncryptSyncBundle(BuildLocalSyncPayload(), syncPassphraseSession);
            using var putContent = new ByteArrayContent(cipherBlob);
            putContent.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            using var putReq = new HttpRequestMessage(HttpMethod.Put, syncUrl) { Content = putContent };
            putReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", syncCfg.token);
            if (mode == "sync" && !string.IsNullOrEmpty(syncCfg.lastEtag))
                putReq.Headers.TryAddWithoutValidation("If-Match", syncCfg.lastEtag);

            using var putResp = await SyncHttp.SendAsync(putReq);
            if (putResp.StatusCode == System.Net.HttpStatusCode.PreconditionFailed)
            {
                syncBusy = false;
                PublishSyncState("Конфликт ревизий (412). Нажмите «Скачать» или «Отправить» для принудительной перезаписи.", conflict: true);
                return;
            }
            if (!putResp.IsSuccessStatusCode)
            {
                PublishSyncState("Ошибка отправки на сервер (" + (int)putResp.StatusCode + ").");
                return;
            }
            if (putResp.Headers.ETag != null) syncCfg.lastEtag = putResp.Headers.ETag.Tag;
            syncCfg.lastSyncUtc = DateTime.UtcNow.ToString("O");
            syncCfg.lastStatus = "Зашифровано и отправлено на сервер.";
            syncCfg.Save(ProfileSyncFile);
            PublishSyncState();
        }
        catch (CryptographicException)
        {
            PublishSyncState("Неверная кодовая фраза шифрования.");
        }
        catch (Exception ex)
        {
            StartupLog("[sync] error: " + ex.GetType().Name);
            PublishSyncState("Ошибка синхронизации: " + ex.GetType().Name);
        }
        finally
        {
            syncBusy = false;
            PublishSyncState();
        }
    }
}
