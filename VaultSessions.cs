using Microsoft.Web.WebView2.Core;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Klever;

sealed class VaultCookieItem
{
    public string name { get; set; } = "";
    public string value { get; set; } = "";
    public string domain { get; set; } = "";
    public string path { get; set; } = "/";
    public double expires { get; set; }
    public bool httpOnly { get; set; }
    public bool secure { get; set; }
    public string sameSite { get; set; } = "lax";
}

sealed class VaultSession
{
    public string id { get; set; } = Guid.NewGuid().ToString("N");
    public string title { get; set; } = "";
    public string origin { get; set; } = "";
    public string domain { get; set; } = "";
    public string note { get; set; } = "";
    public string tokenMode { get; set; } = ""; // "", "discord", "localStorage", "sessionStorage", "cookie"
    public string tokenKey { get; set; } = "";
    public string tokenPreview { get; set; } = "";
    public List<VaultCookieItem> cookies { get; set; } = [];
    public Dictionary<string, string> localStorage { get; set; } = [];
    public Dictionary<string, string> sessionStorage { get; set; } = [];
    public bool pinned { get; set; }
    public long createdAt { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    public long updatedAt { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    public long lastUsedAt { get; set; }
}

sealed partial class Browser
{
    const int MaxSessionStorageBytes = 2 * 1024 * 1024;
    const string SessionExportWarning =
        "Внимание: файл/строка сессии даёт полный доступ к аккаунту без пароля и 2FA. Передавайте только себе или доверенным лицам.";

    static readonly byte[] VaultSessMagic = "KVS1"u8.ToArray();

    static string MaskTokenPreview(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "";
        string t = raw.Trim().Trim('"');
        if (t.Length <= 6) return "••••";
        return "••••" + t[^4..];
    }

    static string FormatDiscordTokenValue(string raw)
    {
        string trimmed = raw.Trim();
        if (trimmed.StartsWith('"') && trimmed.EndsWith('"') && trimmed.Length >= 2)
            return trimmed;
        return JsonSerializer.Serialize(trimmed);
    }

    static string ParseSameSiteToString(CoreWebView2CookieSameSiteKind kind) => kind switch
    {
        CoreWebView2CookieSameSiteKind.None => "none",
        CoreWebView2CookieSameSiteKind.Strict => "strict",
        _ => "lax"
    };

    static CoreWebView2CookieSameSiteKind ParseStringToSameSite(string? value) => (value ?? "").ToLowerInvariant() switch
    {
        "none" => CoreWebView2CookieSameSiteKind.None,
        "strict" => CoreWebView2CookieSameSiteKind.Strict,
        _ => CoreWebView2CookieSameSiteKind.Lax
    };

    static string GetOriginFromUrl(string? url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return "";
        return uri.GetLeftPart(UriPartial.Authority);
    }

    async Task<Dictionary<string, string>> ReadWebStorageAsync(CoreWebView2 page, string storageName)
    {
        var result = new Dictionary<string, string>();
        try
        {
            string script = $$"""
(() => {
  try {
    const s = window.{{storageName}};
    const out = {};
    let total = 0;
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      const v = s.getItem(k) ?? "";
      total += k.length + v.length;
      if (total > {{MaxSessionStorageBytes}}) break;
      out[k] = v;
    }
    return JSON.stringify(out);
  } catch {
    return "{}";
  }
})()
""";
            string raw = await page.ExecuteScriptAsync(script);
            string? json = JsonSerializer.Deserialize<string>(raw);
            if (!string.IsNullOrEmpty(json))
                result = JsonSerializer.Deserialize<Dictionary<string, string>>(json) ?? [];
        }
        catch { }
        return result;
    }

    async Task<List<VaultCookieItem>> ReadSiteCookiesAsync(CoreWebView2 page, string url)
    {
        var items = new List<VaultCookieItem>();
        try
        {
            var list = await page.CookieManager.GetCookiesAsync(url);
            foreach (var c in list)
            {
                double exp = 0;
                if (c.Expires != DateTime.MinValue && c.Expires.Year > 1971)
                    exp = new DateTimeOffset(c.Expires.ToUniversalTime()).ToUnixTimeSeconds();
                items.Add(new VaultCookieItem
                {
                    name = c.Name,
                    value = c.Value,
                    domain = c.Domain,
                    path = string.IsNullOrEmpty(c.Path) ? "/" : c.Path,
                    expires = exp,
                    httpOnly = c.IsHttpOnly,
                    secure = c.IsSecure,
                    sameSite = ParseSameSiteToString(c.SameSite)
                });
            }
        }
        catch { }
        return items;
    }

    async Task ClearSiteCookiesAsync(CoreWebView2 page, string url)
    {
        try
        {
            var list = await page.CookieManager.GetCookiesAsync(url);
            foreach (var c in list)
            {
                try { page.CookieManager.DeleteCookie(c); } catch { }
            }
        }
        catch { }
    }

    static string BuildRestoreStorageScript(string targetOrigin, Dictionary<string, string> ls, Dictionary<string, string> ss, bool clearExisting)
    {
        string originJson = JsonSerializer.Serialize(targetOrigin);
        string lsJson = JsonSerializer.Serialize(ls);
        string ssJson = JsonSerializer.Serialize(ss);
        string clr = clearExisting ? "true" : "false";
        return $$"""
(() => {
  try {
    if (location.origin !== {{originJson}}) return;
    if ({{clr}}) {
      try { window.localStorage.clear(); } catch {}
      try { window.sessionStorage.clear(); } catch {}
    }
    const ls = {{lsJson}};
    for (const [k, v] of Object.entries(ls)) {
      try { window.localStorage.setItem(k, v); } catch {}
    }
    const ss = {{ssJson}};
    for (const [k, v] of Object.entries(ss)) {
      try { window.sessionStorage.setItem(k, v); } catch {}
    }
  } catch {}
})();
""";
    }

    async Task HandleVaultSessionActionAsync(JsonElement arg, string action)
    {
        if (vaultLocked || vaultData == null)
        {
            PublishVaultState(error: "Сначала разблокируйте хранилище");
            return;
        }
        string GetStr(string name) => arg.TryGetProperty(name, out var p) ? p.GetString() ?? "" : "";
        bool GetBool(string name) => arg.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.True;
        long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        TouchVaultActivity();

        switch (action)
        {
            case "sessionCapture":
            {
                var page = selected?.View?.CoreWebView2;
                string url = selected?.Url ?? "";
                if (page == null || !Web(url))
                {
                    PublishVaultState(error: "Откройте сайт во вкладке, чтобы сохранить сессию");
                    return;
                }
                string origin = GetOriginFromUrl(url);
                string domain = VaultNormalizeDomain(url);
                var cookies = await ReadSiteCookiesAsync(page, url);
                var ls = await ReadWebStorageAsync(page, "localStorage");
                var ss = await ReadWebStorageAsync(page, "sessionStorage");

                string tokenMode = "";
                string tokenKey = "";
                string tokenPreview = "";
                if (domain.Contains("discord.com") && ls.TryGetValue("token", out var dt))
                {
                    tokenMode = "discord";
                    tokenKey = "token";
                    tokenPreview = MaskTokenPreview(dt);
                }

                string existingId = GetStr("id");
                var existing = string.IsNullOrEmpty(existingId) ? null : vaultData.sessions.Find(s => s.id == existingId);
                if (existing != null)
                {
                    existing.origin = origin;
                    existing.domain = domain;
                    existing.cookies = cookies;
                    existing.localStorage = ls;
                    existing.sessionStorage = ss;
                    if (!string.IsNullOrEmpty(tokenPreview))
                    {
                        existing.tokenMode = tokenMode;
                        existing.tokenKey = tokenKey;
                        existing.tokenPreview = tokenPreview;
                    }
                    existing.updatedAt = now;
                    SaveVaultEncrypted();
                    PublishVaultState(status: $"Сессия «{existing.title}» обновлена ({cookies.Count} cookies, {ls.Count + ss.Count} storage)");
                }
                else
                {
                    string title = GetStr("title").Trim();
                    if (title.Length == 0)
                    {
                        int countForDomain = vaultData.sessions.Count(s => s.domain.Equals(domain, StringComparison.OrdinalIgnoreCase)) + 1;
                        title = $"{domain} #{countForDomain}";
                    }
                    vaultData.sessions.Insert(0, new VaultSession
                    {
                        title = title,
                        origin = origin,
                        domain = domain,
                        note = GetStr("note"),
                        tokenMode = tokenMode,
                        tokenKey = tokenKey,
                        tokenPreview = tokenPreview,
                        cookies = cookies,
                        localStorage = ls,
                        sessionStorage = ss,
                        createdAt = now,
                        updatedAt = now,
                        lastUsedAt = now
                    });
                    SaveVaultEncrypted();
                    PublishVaultState(status: $"Сохранена сессия «{title}» ({cookies.Count} cookies, {ls.Count + ss.Count} storage)");
                }
                break;
            }

            case "sessionApply":
            {
                var s = vaultData.sessions.Find(x => x.id == GetStr("id"));
                if (s == null) { PublishVaultState(error: "Сессия не найдена"); return; }
                var page = selected?.View?.CoreWebView2;
                if (page == null)
                {
                    if (!string.IsNullOrEmpty(s.origin)) NewTab(s.origin);
                    PublishVaultState(error: "Откройте вкладку для применения сессии");
                    return;
                }
                string targetUrl = !string.IsNullOrEmpty(s.origin) ? s.origin : ("https://" + s.domain);
                string currentOrigin = GetOriginFromUrl(selected?.Url);

                await ClearSiteCookiesAsync(page, targetUrl);
                foreach (var ci in s.cookies)
                {
                    try
                    {
                        var ck = page.CookieManager.CreateCookie(ci.name, ci.value, ci.domain, string.IsNullOrEmpty(ci.path) ? "/" : ci.path);
                        ck.IsHttpOnly = ci.httpOnly;
                        ck.IsSecure = ci.secure;
                        ck.SameSite = ParseStringToSameSite(ci.sameSite);
                        if (ci.expires > 0)
                            ck.Expires = DateTimeOffset.FromUnixTimeSeconds((long)ci.expires).UtcDateTime;
                        page.CookieManager.AddOrUpdateCookie(ck);
                    }
                    catch { }
                }

                // Inject one-shot pre-document script so SPAs (Discord, Telegram Web, etc.) boot with restored storage.
                string restoreJs = BuildRestoreStorageScript(targetUrl, s.localStorage, s.sessionStorage, clearExisting: true);
                string scriptId = "";
                try
                {
                    scriptId = await page.AddScriptToExecuteOnDocumentCreatedAsync(restoreJs);
                }
                catch { }

                if (currentOrigin.Equals(targetUrl, StringComparison.OrdinalIgnoreCase))
                    page.Reload();
                else
                    page.Navigate(targetUrl);

                if (!string.IsNullOrEmpty(scriptId))
                {
                    _ = Task.Delay(5000).ContinueWith(_ =>
                    {
                        try { BeginInvoke(() => { try { page.RemoveScriptToExecuteOnDocumentCreated(scriptId); } catch { } }); }
                        catch { }
                    });
                }

                s.lastUsedAt = now;
                SaveVaultEncrypted();
                PublishVaultState(status: $"Выполнен вход в сессию «{s.title}»");
                break;
            }

            case "sessionTokenApply":
            {
                string preset = GetStr("preset");
                string rawToken = GetStr("token").Trim();
                string key = GetStr("key").Trim();
                string title = GetStr("title").Trim();
                bool save = GetBool("save");
                if (string.IsNullOrEmpty(rawToken))
                {
                    PublishVaultState(error: "Вставьте токен");
                    return;
                }

                var page = selected?.View?.CoreWebView2;
                string url = GetStr("origin").Trim();
                if (string.IsNullOrEmpty(url)) url = selected?.Url ?? "";
                if (preset == "discord" && !url.Contains("discord.com", StringComparison.OrdinalIgnoreCase))
                    url = "https://discord.com/app";
                if (page == null || !Web(url))
                {
                    PublishVaultState(error: "Откройте целевой сайт во вкладке");
                    return;
                }
                string origin = GetOriginFromUrl(url);
                string domain = VaultNormalizeDomain(url);

                var ls = new Dictionary<string, string>();
                var ss = new Dictionary<string, string>();
                var cookies = new List<VaultCookieItem>();

                if (preset == "discord")
                {
                    key = "token";
                    ls[key] = FormatDiscordTokenValue(rawToken);
                }
                else if (preset == "sessionStorage")
                {
                    if (string.IsNullOrEmpty(key)) key = "token";
                    ss[key] = rawToken;
                }
                else if (preset == "cookie")
                {
                    if (string.IsNullOrEmpty(key)) key = "token";
                    try
                    {
                        var ck = page.CookieManager.CreateCookie(key, rawToken, domain, "/");
                        ck.IsSecure = origin.StartsWith("https://", StringComparison.OrdinalIgnoreCase);
                        page.CookieManager.AddOrUpdateCookie(ck);
                    }
                    catch { }
                    cookies.Add(new VaultCookieItem
                    {
                        name = key,
                        value = rawToken,
                        domain = domain,
                        path = "/",
                        secure = origin.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                    });
                }
                else
                {
                    if (string.IsNullOrEmpty(key)) key = "token";
                    ls[key] = rawToken;
                }

                if (ls.Count > 0 || ss.Count > 0)
                {
                    string js = BuildRestoreStorageScript(origin, ls, ss, clearExisting: false);
                    string sid = "";
                    try { sid = await page.AddScriptToExecuteOnDocumentCreatedAsync(js); } catch { }
                    if (GetOriginFromUrl(selected?.Url).Equals(origin, StringComparison.OrdinalIgnoreCase))
                        page.Reload();
                    else
                        page.Navigate(url);
                    if (!string.IsNullOrEmpty(sid))
                    {
                        _ = Task.Delay(5000).ContinueWith(_ =>
                        {
                            try { BeginInvoke(() => { try { page.RemoveScriptToExecuteOnDocumentCreated(sid); } catch { } }); }
                            catch { }
                        });
                    }
                }
                else
                {
                    page.Reload();
                }

                if (save)
                {
                    string name = title.Length > 0 ? title : $"{domain} ({MaskTokenPreview(rawToken)})";
                    vaultData.sessions.Insert(0, new VaultSession
                    {
                        title = name,
                        origin = origin,
                        domain = domain,
                        tokenMode = preset,
                        tokenKey = key,
                        tokenPreview = MaskTokenPreview(rawToken),
                        cookies = cookies,
                        localStorage = ls,
                        sessionStorage = ss,
                        createdAt = now,
                        updatedAt = now,
                        lastUsedAt = now
                    });
                    SaveVaultEncrypted();
                    PublishVaultState(status: $"Токен применён и сохранён как «{name}»");
                }
                else
                {
                    PublishVaultState(status: $"Токен применён для {domain}");
                }
                break;
            }

            case "sessionClear":
            {
                var page = selected?.View?.CoreWebView2;
                string url = selected?.Url ?? "";
                if (page == null || !Web(url))
                {
                    PublishVaultState(error: "Откройте сайт во вкладке");
                    return;
                }
                await ClearSiteCookiesAsync(page, url);
                try { await page.ExecuteScriptAsync("try{localStorage.clear();sessionStorage.clear();}catch{}"); } catch { }
                page.Reload();
                PublishVaultState(status: "Сессия текущего сайта очищена");
                break;
            }

            case "sessionEdit":
            {
                var s = vaultData.sessions.Find(x => x.id == GetStr("id"));
                if (s == null) return;
                string t = GetStr("title").Trim();
                if (t.Length > 0) s.title = t;
                s.note = GetStr("note");
                s.updatedAt = now;
                SaveVaultEncrypted();
                PublishVaultState(status: "Сессия обновлена");
                break;
            }

            case "sessionPin":
            {
                var s = vaultData.sessions.Find(x => x.id == GetStr("id"));
                if (s == null) return;
                s.pinned = !s.pinned;
                SaveVaultEncrypted();
                PublishVaultState();
                break;
            }

            case "sessionDelete":
                vaultData.sessions.RemoveAll(x => x.id == GetStr("id"));
                SaveVaultEncrypted();
                PublishVaultState(status: "Сессия удалена");
                break;

            case "sessionCopyCode":
            {
                var s = vaultData.sessions.Find(x => x.id == GetStr("id"));
                if (s == null) return;
                var warn = MessageBox.Show(this, SessionExportWarning + "\n\nСкопировать строку сессии в буфер обмена?", "Клевер · Экспорт сессии", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
                if (warn != DialogResult.Yes) return;
                string json = JsonSerializer.Serialize(s, VaultJsonOpts);
                string code = "KLVSESS:" + Convert.ToBase64String(Encoding.UTF8.GetBytes(json));
                CopyVaultSecret(code, "Код сессии");
                break;
            }

            case "sessionExportFile":
            {
                var s = vaultData.sessions.Find(x => x.id == GetStr("id"));
                if (s == null) return;
                string pw = GetStr("password");
                BeginInvoke(() => PromptSessionExportFile(s, pw));
                break;
            }

            case "sessionImportFile":
                BeginInvoke(() => PromptSessionImportFile(GetStr("password")));
                break;

            case "sessionImportCode":
                ImportSessionFromCode(GetStr("code"), GetStr("password"));
                break;
        }
    }

    byte[] EncryptSessionPayload(VaultSession s, string password)
    {
        byte[] salt = RandomNumberGenerator.GetBytes(VaultSaltLen);
        byte[] key = DeriveKey(password, salt);
        byte[] plain = JsonSerializer.SerializeToUtf8Bytes(s, VaultJsonOpts);
        byte[] nonce = RandomNumberGenerator.GetBytes(VaultNonceLen);
        byte[] tag = new byte[VaultTagLen];
        byte[] cipher = new byte[plain.Length];
        byte[] header = new byte[4 + 1 + VaultSaltLen];
        VaultSessMagic.CopyTo(header, 0);
        header[4] = 1;
        salt.CopyTo(header, 5);
        using (var aes = new AesGcm(key, VaultTagLen))
            aes.Encrypt(nonce, plain, cipher, tag, header);
        CryptographicOperations.ZeroMemory(plain);
        CryptographicOperations.ZeroMemory(key);
        byte[] blob = new byte[header.Length + nonce.Length + tag.Length + cipher.Length];
        header.CopyTo(blob, 0);
        nonce.CopyTo(blob, header.Length);
        tag.CopyTo(blob, header.Length + nonce.Length);
        cipher.CopyTo(blob, header.Length + nonce.Length + tag.Length);
        return blob;
    }

    VaultSession? DecryptSessionPayload(byte[] blob, string password)
    {
        int headerLen = 4 + 1 + VaultSaltLen;
        if (blob.Length < headerLen + VaultNonceLen + VaultTagLen) return null;
        if (!blob.AsSpan(0, 4).SequenceEqual(VaultSessMagic) || blob[4] != 1) return null;
        byte[] salt = blob.AsSpan(5, VaultSaltLen).ToArray();
        byte[] key = DeriveKey(password, salt);
        byte[] nonce = blob.AsSpan(headerLen, VaultNonceLen).ToArray();
        byte[] tag = blob.AsSpan(headerLen + VaultNonceLen, VaultTagLen).ToArray();
        byte[] cipher = blob.AsSpan(headerLen + VaultNonceLen + VaultTagLen).ToArray();
        byte[] plain = new byte[cipher.Length];
        try
        {
            using var aes = new AesGcm(key, VaultTagLen);
            aes.Decrypt(nonce, cipher, tag, plain, blob.AsSpan(0, headerLen));
            return JsonSerializer.Deserialize<VaultSession>(plain);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plain);
            CryptographicOperations.ZeroMemory(key);
        }
    }

    void PromptSessionExportFile(VaultSession s, string password)
    {
        bool enc = !string.IsNullOrEmpty(password) && password.Length >= 4;
        var res = MessageBox.Show(this, SessionExportWarning + "\n\nПродолжить экспорт?", "Клевер · Экспорт сессии", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
        if (res != DialogResult.Yes) return;
        using var dlg = new SaveFileDialog
        {
            Title = "Экспорт сессии",
            FileName = enc ? $"{s.domain}.klvsess" : $"{s.domain}-session.json",
            Filter = enc ? "Зашифрованная сессия|*.klvsess" : "JSON|*.json"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            if (enc)
                File.WriteAllBytes(dlg.FileName, EncryptSessionPayload(s, password));
            else
                File.WriteAllText(dlg.FileName, JsonSerializer.Serialize(s, new JsonSerializerOptions { WriteIndented = true }), Encoding.UTF8);
            PublishVaultState(status: "Сессия экспортирована: " + Path.GetFileName(dlg.FileName));
        }
        catch (Exception ex) { PublishVaultState(error: "Ошибка экспорта сессии: " + ex.Message); }
    }

    void PromptSessionImportFile(string password)
    {
        if (vaultLocked || vaultData == null) return;
        using var dlg = new OpenFileDialog
        {
            Title = "Импорт сессии",
            Filter = "Сессия Klever / JSON|*.klvsess;*.json|Все файлы|*.*"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            byte[] raw = File.ReadAllBytes(dlg.FileName);
            if (raw.Length > 8 * 1024 * 1024) { PublishVaultState(error: "Файл сессии слишком большой (>8 МБ)"); return; }
            VaultSession? imported;
            if (raw.Length > 4 && raw.AsSpan(0, 4).SequenceEqual(VaultSessMagic))
            {
                if (string.IsNullOrEmpty(password)) { PublishVaultState(error: "Укажите пароль для расшифровки .klvsess"); return; }
                imported = DecryptSessionPayload(raw, password);
            }
            else
            {
                imported = JsonSerializer.Deserialize<VaultSession>(raw);
            }
            if (imported == null || string.IsNullOrWhiteSpace(imported.domain))
            {
                PublishVaultState(error: "Некорректный формат файла сессии");
                return;
            }
            imported.id = Guid.NewGuid().ToString("N");
            imported.updatedAt = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            vaultData.sessions.Insert(0, imported);
            SaveVaultEncrypted();
            PublishVaultState(status: $"Импортирована сессия «{imported.title}»");
        }
        catch (Exception ex) { PublishVaultState(error: "Не удалось импортировать сессию: " + ex.Message); }
    }

    void ImportSessionFromCode(string code, string password)
    {
        if (vaultLocked || vaultData == null) return;
        string trimmed = code.Trim();
        if (trimmed.Length == 0) { PublishVaultState(error: "Вставьте строку сессии"); return; }
        if (trimmed.Length > 6 * 1024 * 1024) { PublishVaultState(error: "Строка сессии слишком длинная"); return; }
        try
        {
            VaultSession? imported;
            if (trimmed.StartsWith("KLVSESS:", StringComparison.Ordinal))
            {
                byte[] bytes = Convert.FromBase64String(trimmed[8..]);
                imported = JsonSerializer.Deserialize<VaultSession>(bytes);
            }
            else if (trimmed.StartsWith('{'))
            {
                imported = JsonSerializer.Deserialize<VaultSession>(trimmed);
            }
            else
            {
                byte[] bytes = Convert.FromBase64String(trimmed);
                if (bytes.Length > 4 && bytes.AsSpan(0, 4).SequenceEqual(VaultSessMagic))
                    imported = DecryptSessionPayload(bytes, password);
                else
                    imported = JsonSerializer.Deserialize<VaultSession>(bytes);
            }
            if (imported == null || string.IsNullOrWhiteSpace(imported.domain))
            {
                PublishVaultState(error: "Некорректный код сессии");
                return;
            }
            imported.id = Guid.NewGuid().ToString("N");
            imported.updatedAt = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            vaultData.sessions.Insert(0, imported);
            SaveVaultEncrypted();
            PublishVaultState(status: $"Импортирована сессия «{imported.title}»");
        }
        catch (Exception ex) { PublishVaultState(error: "Не удалось распознать код сессии: " + ex.Message); }
    }
}
