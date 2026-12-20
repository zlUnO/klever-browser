using System.Globalization;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Klever;

sealed record ParsedCookie(
    string Name,
    string Value,
    string Domain,
    string Path,
    bool Secure,
    bool HttpOnly,
    string SameSite,
    DateTime? ExpiresUtc);

sealed partial class Browser
{
    void PromptCookieImport()
    {
        try
        {
            using var dialog = new OpenFileDialog
            {
                Title = "Импорт куки из файла (cookies.txt, JSON или cookies.sqlite)",
                Filter = "Файлы куки|*.txt;*.json;*.sqlite;*.sqlite3;*.db|Все файлы|*.*"
            };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;

            string path = dialog.FileName;
            if (new FileInfo(path).Length > 10 * 1024 * 1024)
            {
                Send(new { cookieImport = new { ok = false, message = "Файл слишком большой (максимум 10 МБ).", imported = 0, skipped = 0 } });
                Notify("Файл куки превышает 10 МБ");
                return;
            }

            string ext = Path.GetExtension(path).ToLowerInvariant();
            bool isSqlite = ext is ".sqlite" or ".sqlite3" or ".db";
            List<ParsedCookie> cookies;
            int skipped;
            if (!isSqlite)
            {
                using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
                byte[] magic = new byte[16];
                int read = fs.Read(magic, 0, magic.Length);
                if (read == 16 && System.Text.Encoding.ASCII.GetString(magic, 0, 15) == "SQLite format 3")
                    isSqlite = true;
            }
            if (isSqlite)
            {
                byte[] db = ReadSharedFileBytes(path);
                if (db.Length < 100 || System.Text.Encoding.ASCII.GetString(db, 0, 15) != "SQLite format 3")
                    throw new InvalidDataException("Файл повреждён, пуст или не является базой SQLite 3.");
                var reader = new SimpleSqliteReader(db);
                (cookies, skipped) = reader.ReadFirefoxCookies();
            }
            else
            {
                string content = File.ReadAllText(path);
                (cookies, skipped) = ParseCookieFile(content, ext);
            }
            var manager = shell.CoreWebView2.CookieManager;
            int imported = 0;

            foreach (var c in cookies)
            {
                try
                {
                    var cookie = manager.CreateCookie(c.Name, c.Value, c.Domain, c.Path);
                    cookie.IsSecure = c.Secure;
                    cookie.IsHttpOnly = c.HttpOnly;
                    cookie.SameSite = c.SameSite switch
                    {
                        "none" => CoreWebView2CookieSameSiteKind.None,
                        "strict" => CoreWebView2CookieSameSiteKind.Strict,
                        _ => CoreWebView2CookieSameSiteKind.Lax
                    };
                    if (c.ExpiresUtc is DateTime exp)
                    {
                        if (exp <= DateTime.UtcNow) { skipped++; continue; }
                        cookie.Expires = exp;
                    }
                    manager.AddOrUpdateCookie(cookie);
                    imported++;
                }
                catch (Exception ex) when (ex is ArgumentException or System.Runtime.InteropServices.COMException)
                {
                    skipped++;
                }
            }

            string msg = isSqlite
                ? $"Импортировано {imported} cookies из {Path.GetFileName(path)}" + (skipped > 0 ? $" (пропущено: {skipped})" : "")
                : $"Импортировано: {imported}, пропущено: {skipped}";
            Send(new { cookieImport = new { ok = true, message = msg, imported, skipped } });
            Notify(isSqlite ? msg : "Куки: " + msg);
        }
        catch (Exception ex)
        {
            Send(new { cookieImport = new { ok = false, message = "Ошибка импорта: " + ex.Message, imported = 0, skipped = 0 } });
            Notify("Не удалось импортировать куки: " + ex.Message);
        }
    }

    internal static (List<ParsedCookie> cookies, int skipped) ParseCookieFile(string content, string extension)
    {
        string trimmed = content.TrimStart('\uFEFF', ' ', '\t', '\r', '\n');
        if (extension.Equals(".json", StringComparison.OrdinalIgnoreCase) || trimmed.StartsWith('[') || trimmed.StartsWith('{'))
            return ParseJsonCookies(trimmed);
        return ParseNetscapeCookies(content);
    }

    static (List<ParsedCookie> cookies, int skipped) ParseNetscapeCookies(string content)
    {
        var result = new List<ParsedCookie>();
        int skipped = 0;

        foreach (string rawLine in content.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries))
        {
            string line = rawLine;
            bool httpOnly = false;
            if (line.StartsWith("#HttpOnly_", StringComparison.OrdinalIgnoreCase))
            {
                httpOnly = true;
                line = line["#HttpOnly_".Length..];
            }
            else if (line.TrimStart().StartsWith('#') || string.IsNullOrWhiteSpace(line))
            {
                continue;
            }

            var parts = line.Split('\t');
            if (parts.Length < 7) { skipped++; continue; }

            string domain = parts[0].Trim();
            string path = parts[2].Trim();
            bool secure = parts[3].Trim().Equals("TRUE", StringComparison.OrdinalIgnoreCase);
            string expiryStr = parts[4].Trim();
            string name = parts[5].Trim();
            string value = parts[6];

            if (result.Count >= 5000 || !IsValidCookieEntry(name, value, domain, ref path)) { skipped++; continue; }

            DateTime? expiresUtc = null;
            if (long.TryParse(expiryStr, NumberStyles.Integer, CultureInfo.InvariantCulture, out long unixSec) && unixSec > 0)
            {
                try { expiresUtc = DateTimeOffset.FromUnixTimeSeconds(unixSec).UtcDateTime; }
                catch (ArgumentOutOfRangeException) { skipped++; continue; }
            }

            result.Add(new ParsedCookie(name, value, domain, path, secure, httpOnly, "lax", expiresUtc));
        }

        return (result, skipped);
    }

    static (List<ParsedCookie> cookies, int skipped) ParseJsonCookies(string content)
    {
        var result = new List<ParsedCookie>();
        int skipped = 0;

        using var doc = JsonDocument.Parse(content);
        JsonElement list = doc.RootElement;
        if (list.ValueKind == JsonValueKind.Object && list.TryGetProperty("cookies", out var nested) && nested.ValueKind == JsonValueKind.Array)
            list = nested;

        if (list.ValueKind != JsonValueKind.Array)
            throw new JsonException("Ожидается JSON-массив куки.");

        foreach (var item in list.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) { skipped++; continue; }

            string name = GetString(item, "name");
            string value = GetString(item, "value");
            string domain = GetString(item, "domain");
            string path = GetString(item, "path");
            if (result.Count >= 5000 || !IsValidCookieEntry(name, value, domain, ref path)) { skipped++; continue; }

            bool secure = GetBool(item, "secure");
            bool httpOnly = GetBool(item, "httpOnly");
            string sameSiteRaw = GetString(item, "sameSite").ToLowerInvariant();
            string sameSite = sameSiteRaw switch
            {
                "no_restriction" or "none" => "none",
                "strict" => "strict",
                _ => "lax"
            };
            if (sameSite == "none") secure = true;

            DateTime? expiresUtc = null;
            double unixSeconds = 0;
            bool hasExpiry = TryGetDouble(item, "expirationDate", out unixSeconds) ||
                             TryGetDouble(item, "expires", out unixSeconds) ||
                             TryGetDouble(item, "expiry", out unixSeconds);
            if (hasExpiry && unixSeconds > 0)
            {
                try { expiresUtc = DateTimeOffset.FromUnixTimeSeconds((long)unixSeconds).UtcDateTime; }
                catch (ArgumentOutOfRangeException) { skipped++; continue; }
            }

            result.Add(new ParsedCookie(name, value, domain, path, secure, httpOnly, sameSite, expiresUtc));
        }

        return (result, skipped);
    }

    static bool IsValidCookieEntry(string name, string value, string domain, ref string path)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Length > 256 || name.Any(c => char.IsControl(c) || c is ';' or '=' or ' '))
            return false;
        if (value.Length > 16384 || value.Any(char.IsControl))
            return false;

        string checkDomain = domain.TrimStart('.');
        if (string.IsNullOrWhiteSpace(checkDomain) || checkDomain.Any(c => char.IsControl(c) || c is ' ' or '/' or ';' or ':'))
            return false;

        if (string.IsNullOrWhiteSpace(path)) path = "/";
        if (!path.StartsWith('/') || path.Any(char.IsControl))
            return false;

        return true;
    }

    static string GetString(JsonElement obj, string prop) =>
        obj.TryGetProperty(prop, out var el) && el.ValueKind == JsonValueKind.String ? el.GetString() ?? "" : "";

    static bool GetBool(JsonElement obj, string prop) =>
        obj.TryGetProperty(prop, out var el) && el.ValueKind == JsonValueKind.True;

    static bool TryGetDouble(JsonElement obj, string prop, out double value)
    {
        value = 0;
        if (!obj.TryGetProperty(prop, out var el)) return false;
        if (el.ValueKind == JsonValueKind.Number) return el.TryGetDouble(out value);
        if (el.ValueKind == JsonValueKind.String)
            return double.TryParse(el.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out value);
        return false;
    }

    static byte[] ReadSharedFileBytes(string path)
    {
        try
        {
            using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var ms = new MemoryStream();
            fs.CopyTo(ms);
            return ms.ToArray();
        }
        catch (IOException)
        {
            string tmp = Path.Combine(Path.GetTempPath(), "klv_ck_" + Guid.NewGuid().ToString("N") + ".sqlite");
            try
            {
                File.Copy(path, tmp, true);
                return File.ReadAllBytes(tmp);
            }
            finally
            {
                try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
            }
        }
    }
}
