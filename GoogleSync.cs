using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Klever;

sealed class SyncSelection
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

sealed class SyncConfig
{
    public string clientId { get; set; } = "358009520144-bv13vn38vfsl5n6r5skl1uviq5i583lp.apps.googleusercontent.com";
    public string email { get; set; } = "";
    public string refreshToken { get; set; } = "";
    public string driveFileId { get; set; } = "";
    public string lastSyncUtc { get; set; } = "";
    public string lastRemoteUtc { get; set; } = "";
    public string lastStatus { get; set; } = "";
    public SyncSelection selection { get; set; } = new();

    public static SyncConfig Load(string path)
    {
        try
        {
            if (!File.Exists(path)) return new();
            var cfg = JsonSerializer.Deserialize<SyncConfig>(File.ReadAllText(path));
            if (cfg == null) return new();
            cfg.selection ??= new();
            return cfg;
        }
        catch { return new(); }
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
    const string SyncFileName = "klever-sync-v1.bin";
    const string SyncScope = "https://www.googleapis.com/auth/drive.appdata";
    static readonly byte[] SyncMagic = "KSV1"u8.ToArray();
    const int SyncPbkdf2Iterations = 310_000;

    static readonly HttpClient SyncHttp = new() { Timeout = TimeSpan.FromSeconds(45) };
    SyncConfig syncCfg = new();
    string syncAccessToken = "";
    DateTime syncTokenExpiresUtc = DateTime.MinValue;
    string syncPassphraseSession = "";
    bool syncBusy;

    string SyncConfigFile => Path.Combine(profile, "sync.json");

    void InitGoogleSync()
    {
        syncCfg = SyncConfig.Load(SyncConfigFile);
        if (string.IsNullOrWhiteSpace(syncCfg.clientId))
            syncCfg.clientId = "358009520144-bv13vn38vfsl5n6r5skl1uviq5i583lp.apps.googleusercontent.com";
    }

    void PublishSyncState(string? error = null, bool conflict = false, string? remoteTime = null)
    {
        Send(new
        {
            sync = new
            {
                clientId = syncCfg.clientId,
                signedIn = !string.IsNullOrEmpty(syncCfg.refreshToken),
                email = syncCfg.email,
                lastSyncUtc = syncCfg.lastSyncUtc,
                lastStatus = error ?? syncCfg.lastStatus,
                hasError = !string.IsNullOrEmpty(error),
                busy = syncBusy,
                conflict,
                remoteTime = remoteTime ?? "",
                hasPassphrase = !string.IsNullOrEmpty(syncPassphraseSession),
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
                if (arg.TryGetProperty("clientId", out var cid) && cid.ValueKind == JsonValueKind.String)
                    syncCfg.clientId = (cid.GetString() ?? "").Trim();
                if (arg.TryGetProperty("passphrase", out var pp) && pp.ValueKind == JsonValueKind.String)
                {
                    var val = pp.GetString() ?? "";
                    if (val.Length > 0) syncPassphraseSession = val;
                }
                if (arg.TryGetProperty("selection", out var sel) && sel.ValueKind == JsonValueKind.Object)
                {
                    syncCfg.selection = new SyncSelection
                    {
                        tabs = ReadBool(sel, "tabs", syncCfg.selection.tabs),
                        vault = ReadBool(sel, "vault", syncCfg.selection.vault),
                        bookmarks = ReadBool(sel, "bookmarks", syncCfg.selection.bookmarks),
                        settings = ReadBool(sel, "settings", syncCfg.selection.settings),
                        hotkeys = ReadBool(sel, "hotkeys", syncCfg.selection.hotkeys),
                        sidebar = ReadBool(sel, "sidebar", syncCfg.selection.sidebar),
                        vpn = ReadBool(sel, "vpn", syncCfg.selection.vpn),
                        history = ReadBool(sel, "history", syncCfg.selection.history)
                    };
                }
                syncCfg.Save(SyncConfigFile);
                PublishSyncState();
                break;

            case "signIn":
                if (arg.TryGetProperty("clientId", out var scid) && scid.ValueKind == JsonValueKind.String)
                    syncCfg.clientId = (scid.GetString() ?? "").Trim();
                if (arg.TryGetProperty("passphrase", out var spp) && spp.ValueKind == JsonValueKind.String && (spp.GetString() ?? "").Length > 0)
                    syncPassphraseSession = spp.GetString() ?? "";
                syncCfg.Save(SyncConfigFile);
                _ = SyncSignInAsync();
                break;

            case "signOut":
                syncCfg.refreshToken = "";
                syncCfg.email = "";
                syncCfg.driveFileId = "";
                syncAccessToken = "";
                syncTokenExpiresUtc = DateTime.MinValue;
                syncPassphraseSession = "";
                syncCfg.lastStatus = "Выполнен выход";
                syncCfg.Save(SyncConfigFile);
                PublishSyncState();
                break;

            case "sync":
            case "push":
            case "pull":
                if (arg.TryGetProperty("passphrase", out var ppx) && ppx.ValueKind == JsonValueKind.String && (ppx.GetString() ?? "").Length > 0)
                    syncPassphraseSession = ppx.GetString() ?? "";
                _ = RunSyncAsync(action);
                break;
        }
    }

    static bool ReadBool(JsonElement obj, string prop, bool fallback)
    {
        if (!obj.TryGetProperty(prop, out var el)) return fallback;
        return el.ValueKind == JsonValueKind.True || (el.ValueKind != JsonValueKind.False && fallback);
    }

    static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    async Task SyncSignInAsync()
    {
        if (syncBusy) return;
        if (string.IsNullOrWhiteSpace(syncCfg.clientId))
        {
            PublishSyncState("Укажите Google OAuth Desktop Client ID.");
            return;
        }

        syncBusy = true;
        PublishSyncState("Ожидание входа в Google...");
        try
        {
            int port = GetFreeLoopbackPort();
            string redirectUri = $"http://127.0.0.1:{port}/";
            string verifier = Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
            string challenge = Base64UrlEncode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
            string state = Base64UrlEncode(RandomNumberGenerator.GetBytes(16));

            string authUrl = "https://accounts.google.com/o/oauth2/v2/auth"
                + "?response_type=code"
                + "&client_id=" + Uri.EscapeDataString(syncCfg.clientId)
                + "&redirect_uri=" + Uri.EscapeDataString(redirectUri)
                + "&scope=" + Uri.EscapeDataString(SyncScope)
                + "&code_challenge=" + Uri.EscapeDataString(challenge)
                + "&code_challenge_method=S256"
                + "&access_type=offline"
                + "&prompt=consent"
                + "&state=" + Uri.EscapeDataString(state);

            using var listener = new HttpListener();
            listener.Prefixes.Add(redirectUri);
            listener.Start();

            Process.Start(new ProcessStartInfo(authUrl) { UseShellExecute = true });

            var ctxTask = listener.GetContextAsync();
            var completed = await Task.WhenAny(ctxTask, Task.Delay(TimeSpan.FromMinutes(3)));
            if (completed != ctxTask)
            {
                PublishSyncState("Время ожидания входа истекло.");
                return;
            }

            var ctx = await ctxTask;
            string? code = ctx.Request.QueryString["code"];
            string? gotState = ctx.Request.QueryString["state"];
            string? err = ctx.Request.QueryString["error"];

            byte[] html = Encoding.UTF8.GetBytes(
                string.IsNullOrEmpty(err) && gotState == state && !string.IsNullOrEmpty(code)
                    ? "<html><meta charset=utf-8><body style='font-family:Segoe UI;background:#0e1621;color:#fff;padding:40px'><h2>Готово!</h2><p>Можно закрыть эту вкладку и вернуться в Клевер.</p></body></html>"
                    : "<html><meta charset=utf-8><body style='font-family:Segoe UI;background:#0e1621;color:#fff;padding:40px'><h2>Вход отменён</h2><p>Вернитесь в Клевер и попробуйте снова.</p></body></html>");
            ctx.Response.ContentType = "text/html; charset=utf-8";
            ctx.Response.ContentLength64 = html.Length;
            await ctx.Response.OutputStream.WriteAsync(html);
            ctx.Response.Close();

            if (!string.IsNullOrEmpty(err) || gotState != state || string.IsNullOrEmpty(code))
            {
                PublishSyncState("Не удалось завершить вход в Google.");
                return;
            }

            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["code"] = code,
                ["client_id"] = syncCfg.clientId,
                ["redirect_uri"] = redirectUri,
                ["grant_type"] = "authorization_code",
                ["code_verifier"] = verifier
            });

            using var resp = await SyncHttp.PostAsync("https://oauth2.googleapis.com/token", form);
            string body = await resp.Content.ReadAsStringAsync();
            if (!resp.IsSuccessStatusCode)
            {
                PublishSyncState("Ошибка обмена OAuth-кода (" + (int)resp.StatusCode + ").");
                return;
            }

            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            syncAccessToken = root.TryGetProperty("access_token", out var at) ? at.GetString() ?? "" : "";
            int expiresIn = root.TryGetProperty("expires_in", out var ex) ? ex.GetInt32() : 3500;
            syncTokenExpiresUtc = DateTime.UtcNow.AddSeconds(Math.Max(60, expiresIn - 60));
            if (root.TryGetProperty("refresh_token", out var rt) && !string.IsNullOrEmpty(rt.GetString()))
                syncCfg.refreshToken = rt.GetString() ?? "";

            syncCfg.email = await FetchGoogleEmailAsync();
            syncCfg.lastStatus = "Подключено";
            syncCfg.Save(SyncConfigFile);
            PublishSyncState();
        }
        catch (Exception ex)
        {
            StartupLog("[sync] signIn error: " + ex.GetType().Name);
            PublishSyncState("Ошибка входа в Google: " + ex.GetType().Name);
        }
        finally
        {
            syncBusy = false;
            PublishSyncState();
        }
    }

    async Task<bool> EnsureSyncAccessTokenAsync()
    {
        if (!string.IsNullOrEmpty(syncAccessToken) && DateTime.UtcNow < syncTokenExpiresUtc)
            return true;
        if (string.IsNullOrEmpty(syncCfg.refreshToken) || string.IsNullOrEmpty(syncCfg.clientId))
            return false;

        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = syncCfg.clientId,
            ["refresh_token"] = syncCfg.refreshToken,
            ["grant_type"] = "refresh_token"
        });
        using var resp = await SyncHttp.PostAsync("https://oauth2.googleapis.com/token", form);
        if (!resp.IsSuccessStatusCode) return false;
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        var root = doc.RootElement;
        syncAccessToken = root.TryGetProperty("access_token", out var at) ? at.GetString() ?? "" : "";
        int expiresIn = root.TryGetProperty("expires_in", out var ex) ? ex.GetInt32() : 3500;
        syncTokenExpiresUtc = DateTime.UtcNow.AddSeconds(Math.Max(60, expiresIn - 60));
        return !string.IsNullOrEmpty(syncAccessToken);
    }

    async Task<string> FetchGoogleEmailAsync()
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", syncAccessToken);
            using var resp = await SyncHttp.SendAsync(req);
            if (!resp.IsSuccessStatusCode) return "";
            using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
            if (doc.RootElement.TryGetProperty("user", out var u) && u.TryGetProperty("emailAddress", out var em))
                return em.GetString() ?? "";
        }
        catch { }
        return "";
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
            throw new InvalidDataException("Invalid sync bundle format.");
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
            schema = 1,
            updatedAt = DateTime.UtcNow.ToString("O"),
            files
        };
        return JsonSerializer.SerializeToUtf8Bytes(bundle);
    }

    void ApplyRemoteSyncPayload(byte[] plain)
    {
        using var doc = JsonDocument.Parse(plain);
        if (!doc.RootElement.TryGetProperty("files", out var files) || files.ValueKind != JsonValueKind.Object)
            throw new InvalidDataException("Missing files map in sync bundle.");

        Directory.CreateDirectory(profile);
        foreach (var prop in files.EnumerateObject())
        {
            string name = Path.GetFileName(prop.Name);
            if (string.IsNullOrEmpty(name) || prop.Value.ValueKind != JsonValueKind.String) continue;
            byte[] data = Convert.FromBase64String(prop.Value.GetString() ?? "");
            string target = Path.Combine(profile, name);
            string tmp = target + ".sync.tmp";
            File.WriteAllBytes(tmp, data);
            File.Move(tmp, target, true);
        }
    }

    async Task<(string? fileId, string? modifiedTime)> FindRemoteSyncFileAsync()
    {
        string url = "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q="
            + Uri.EscapeDataString($"name='{SyncFileName}' and trashed=false")
            + "&fields=files(id,name,modifiedTime)";
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", syncAccessToken);
        using var resp = await SyncHttp.SendAsync(req);
        if (!resp.IsSuccessStatusCode) return (null, null);
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        if (doc.RootElement.TryGetProperty("files", out var arr) && arr.GetArrayLength() > 0)
        {
            var first = arr[0];
            return (
                first.TryGetProperty("id", out var idEl) ? idEl.GetString() : null,
                first.TryGetProperty("modifiedTime", out var mt) ? mt.GetString() : null
            );
        }
        return (null, null);
    }

    async Task RunSyncAsync(string mode)
    {
        if (syncBusy) return;
        if (string.IsNullOrEmpty(syncCfg.refreshToken))
        {
            PublishSyncState("Сначала войдите в Google.");
            return;
        }
        if (string.IsNullOrEmpty(syncPassphraseSession))
        {
            PublishSyncState("Введите кодовую фразу шифрования (E2E).");
            return;
        }

        syncBusy = true;
        PublishSyncState("Синхронизация...");
        try
        {
            if (!await EnsureSyncAccessTokenAsync())
            {
                PublishSyncState("Не удалось обновить токен Google. Войдите снова.");
                return;
            }

            var (remoteId, remoteTime) = await FindRemoteSyncFileAsync();
            if (!string.IsNullOrEmpty(remoteId)) syncCfg.driveFileId = remoteId;

            if (mode == "sync" && !string.IsNullOrEmpty(remoteId) && !string.IsNullOrEmpty(remoteTime) && !string.IsNullOrEmpty(syncCfg.lastSyncUtc))
            {
                if (DateTime.TryParse(remoteTime, out var rtUtc) && DateTime.TryParse(syncCfg.lastRemoteUtc, out var prevRt))
                {
                    if (rtUtc > prevRt.AddSeconds(2))
                    {
                        syncBusy = false;
                        PublishSyncState("На Google есть более новая копия. Выберите «Отправить» или «Скачать».", conflict: true, remoteTime: remoteTime);
                        return;
                    }
                }
            }

            if (mode == "pull" || (mode == "sync" && !string.IsNullOrEmpty(remoteId) && string.IsNullOrEmpty(syncCfg.lastSyncUtc)))
            {
                if (string.IsNullOrEmpty(remoteId))
                {
                    PublishSyncState("В облаке пока нет резервной копии.");
                    return;
                }
                using var req = new HttpRequestMessage(HttpMethod.Get, $"https://www.googleapis.com/drive/v3/files/{Uri.EscapeDataString(remoteId)}?alt=media");
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", syncAccessToken);
                using var resp = await SyncHttp.SendAsync(req);
                if (!resp.IsSuccessStatusCode)
                {
                    PublishSyncState("Ошибка загрузки с Google (" + (int)resp.StatusCode + ").");
                    return;
                }
                byte[] encrypted = await resp.Content.ReadAsByteArrayAsync();
                byte[] plain = DecryptSyncBundle(encrypted, syncPassphraseSession);
                ApplyRemoteSyncPayload(plain);
                syncCfg.lastSyncUtc = DateTime.UtcNow.ToString("O");
                syncCfg.lastRemoteUtc = remoteTime ?? syncCfg.lastSyncUtc;
                syncCfg.lastStatus = "Скачано и применено";
                syncCfg.Save(SyncConfigFile);
                PublishSyncState();
                return;
            }

            // Push
            byte[] payload = BuildLocalSyncPayload();
            byte[] cipherBlob = EncryptSyncBundle(payload, syncPassphraseSession);

            HttpResponseMessage uploadResp;
            if (string.IsNullOrEmpty(remoteId))
            {
                string boundary = "klever-" + Guid.NewGuid().ToString("N");
                using var mp = new MultipartContent("related", boundary);
                var meta = new StringContent(JsonSerializer.Serialize(new { name = SyncFileName, parents = new[] { "appDataFolder" } }), Encoding.UTF8, "application/json");
                var fileContent = new ByteArrayContent(cipherBlob);
                fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
                mp.Add(meta);
                mp.Add(fileContent);
                using var req = new HttpRequestMessage(HttpMethod.Post, "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime") { Content = mp };
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", syncAccessToken);
                uploadResp = await SyncHttp.SendAsync(req);
            }
            else
            {
                var fileContent = new ByteArrayContent(cipherBlob);
                fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
                using var req = new HttpRequestMessage(HttpMethod.Patch, $"https://www.googleapis.com/upload/drive/v3/files/{Uri.EscapeDataString(remoteId)}?uploadType=media&fields=id,modifiedTime") { Content = fileContent };
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", syncAccessToken);
                uploadResp = await SyncHttp.SendAsync(req);
            }

            using (uploadResp)
            {
                if (!uploadResp.IsSuccessStatusCode)
                {
                    PublishSyncState("Ошибка выгрузки на Google (" + (int)uploadResp.StatusCode + ").");
                    return;
                }
                using var doc = JsonDocument.Parse(await uploadResp.Content.ReadAsStringAsync());
                if (doc.RootElement.TryGetProperty("id", out var idEl)) syncCfg.driveFileId = idEl.GetString() ?? "";
                if (doc.RootElement.TryGetProperty("modifiedTime", out var mtEl)) syncCfg.lastRemoteUtc = mtEl.GetString() ?? "";
            }
            syncCfg.lastSyncUtc = DateTime.UtcNow.ToString("O");
            syncCfg.lastStatus = "Зашифровано и отправлено";
            syncCfg.Save(SyncConfigFile);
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
