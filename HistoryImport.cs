using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Klever;

sealed record HistorySource(string id, string name, string path, string kind, long sizeBytes, string modified);

sealed partial class Browser
{
    static readonly (string id, string name, string relPath, string kind, Environment.SpecialFolder root)[] KnownHistoryBrowsers =
    [
        ("chrome", "Google Chrome", @"Google\Chrome\User Data\Default\History", "chromium", Environment.SpecialFolder.LocalApplicationData),
        ("edge", "Microsoft Edge", @"Microsoft\Edge\User Data\Default\History", "chromium", Environment.SpecialFolder.LocalApplicationData),
        ("brave", "Brave", @"BraveSoftware\Brave-Browser\User Data\Default\History", "chromium", Environment.SpecialFolder.LocalApplicationData),
        ("vivaldi", "Vivaldi", @"Vivaldi\User Data\Default\History", "chromium", Environment.SpecialFolder.LocalApplicationData),
        ("yandex", "Яндекс Браузер", @"Yandex\YandexBrowser\User Data\Default\History", "chromium", Environment.SpecialFolder.LocalApplicationData),
        ("opera", "Opera", @"Opera Software\Opera Stable\History", "chromium", Environment.SpecialFolder.ApplicationData),
        ("operagx", "Opera GX", @"Opera Software\Opera GX Stable\History", "chromium", Environment.SpecialFolder.ApplicationData),
    ];

    List<HistorySource> DiscoverHistorySources()
    {
        var list = new List<HistorySource>();
        foreach (var b in KnownHistoryBrowsers)
        {
            try
            {
                string full = Path.Combine(Environment.GetFolderPath(b.root), b.relPath);
                if (!File.Exists(full)) continue;
                var fi = new FileInfo(full);
                list.Add(new HistorySource(b.id, b.name, full, b.kind, fi.Length, fi.LastWriteTime.ToString("dd.MM.yyyy HH:mm")));
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
        }

        // Firefox profiles (places.sqlite only — never logins.json / key4.db / cookies.sqlite)
        try
        {
            string fxRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Mozilla\Firefox\Profiles");
            if (Directory.Exists(fxRoot))
            {
                int idx = 0;
                foreach (var dir in Directory.GetDirectories(fxRoot))
                {
                    string places = Path.Combine(dir, "places.sqlite");
                    if (!File.Exists(places)) continue;
                    var fi = new FileInfo(places);
                    string label = idx == 0 ? "Firefox" : $"Firefox ({Path.GetFileName(dir)})";
                    list.Add(new HistorySource($"firefox-{idx}", label, places, "firefox", fi.Length, fi.LastWriteTime.ToString("dd.MM.yyyy HH:mm")));
                    idx++;
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }

        return list;
    }

    void HandleHistoryImport(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "list":
                Send(new { historyImportSources = DiscoverHistorySources() });
                break;
            case "fromBrowser":
                string id = arg.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "" : "";
                var src = DiscoverHistorySources().FirstOrDefault(s => s.id == id);
                if (src == null)
                {
                    Notify("Файл истории выбранного браузера не найден.");
                    return;
                }
                ImportHistoryFromPath(src.path, src.kind, src.name);
                break;
            case "fromFile":
                PromptHistoryFileImport();
                break;
        }
    }

    void PromptHistoryFileImport()
    {
        using var dialog = new OpenFileDialog
        {
            Title = "Импорт истории (только URL, заголовки и даты)",
            Filter = "Файлы истории|*.json;*.html;*.htm;*.csv;*.sqlite;History|Все файлы|*.*"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        ImportHistoryFromPath(dialog.FileName, "auto", Path.GetFileName(dialog.FileName));
    }

    void ImportHistoryFromPath(string sourcePath, string kind, string label)
    {
        string? tempCopy = null;
        try
        {
            var rawVisits = new List<Visit>();
            int skipped = 0;

            string ext = Path.GetExtension(sourcePath).ToLowerInvariant();
            bool isSqlite = kind is "chromium" or "firefox" || ext == ".sqlite" ||
                            Path.GetFileName(sourcePath).Equals("History", StringComparison.OrdinalIgnoreCase);

            if (!isSqlite && File.Exists(sourcePath))
            {
                using var fs = new FileStream(sourcePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                byte[] magic = new byte[16];
                if (fs.Read(magic, 0, magic.Length) == 16 && Encoding.ASCII.GetString(magic) == "SQLite format 3\0")
                    isSqlite = true;
            }

            if (isSqlite)
            {
                tempCopy = Path.Combine(Path.GetTempPath(), $"klever-hist-{Guid.NewGuid():N}.sqlite");
                using (var src = new FileStream(sourcePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (var dst = File.Create(tempCopy))
                    src.CopyTo(dst);

                byte[] db = File.ReadAllBytes(tempCopy);
                var reader = new SimpleSqliteReader(db);
                if (kind == "firefox" || (kind == "auto" && reader.HasTable("moz_places")))
                    (rawVisits, skipped) = reader.ReadFirefoxHistory();
                else if (reader.HasTable("urls"))
                    (rawVisits, skipped) = reader.ReadChromiumHistory();
                else
                    throw new InvalidDataException("В базе SQLite не найдена таблица истории (urls / moz_places).");
            }
            else
            {
                if (new FileInfo(sourcePath).Length > 25 * 1024 * 1024)
                    throw new IOException("Файл превышает 25 МБ.");
                string text = File.ReadAllText(sourcePath);
                if (ext == ".json" || text.TrimStart().StartsWith('[') || text.TrimStart().StartsWith('{'))
                    (rawVisits, skipped) = ParseJsonHistory(text);
                else if (ext is ".html" or ".htm" || text.Contains("<a ", StringComparison.OrdinalIgnoreCase))
                    (rawVisits, skipped) = ParseHtmlHistory(text);
                else
                    (rawVisits, skipped) = ParseCsvHistory(text);
            }

            var existing = new HashSet<string>(prefs.history.Select(v => v.url), StringComparer.OrdinalIgnoreCase);
            int imported = 0, duplicates = 0;

            foreach (var v in rawVisits.OrderByDescending(x => x.date))
            {
                if (imported >= 5000) break;
                if (!Web(v.url)) { skipped++; continue; }
                if (!existing.Add(v.url)) { duplicates++; continue; }
                string title = SanitizeHistoryText(v.title, 200);
                prefs.history.Add(new Visit(v.url, title.Length > 0 ? title : v.url, v.date));
                imported++;
            }

            prefs.history = prefs.history.OrderByDescending(v => v.date).Take(5000).ToList();
            Dirty();
            Send(new { prefs.history, historyImportResult = new { ok = true, label, imported, skipped, duplicates } });
            Notify($"История ({label}): +{imported}, дубл.: {duplicates}, пропущ.: {skipped}");
        }
        catch (Exception ex)
        {
            Send(new { historyImportResult = new { ok = false, label, message = ex.Message, imported = 0, skipped = 0, duplicates = 0 } });
            Notify("Ошибка импорта истории: " + ex.Message);
        }
        finally
        {
            if (tempCopy != null)
            {
                try { File.Delete(tempCopy); } catch (IOException) { }
            }
        }
    }

    static string SanitizeHistoryText(string? value, int maxLen)
    {
        if (string.IsNullOrEmpty(value)) return "";
        var sb = new StringBuilder(Math.Min(value.Length, maxLen));
        foreach (char c in value)
        {
            if (!char.IsControl(c)) sb.Append(c);
            if (sb.Length >= maxLen) break;
        }
        return sb.ToString().Trim();
    }

    internal static (List<Visit> visits, int skipped) ParseJsonHistory(string text)
    {
        var list = new List<Visit>();
        int skipped = 0;
        using var doc = JsonDocument.Parse(text);
        var root = doc.RootElement;
        if (root.ValueKind == JsonValueKind.Object)
        {
            if (root.TryGetProperty("Browser History", out var ch) && ch.ValueKind == JsonValueKind.Array) root = ch;
            else if (root.TryGetProperty("history", out var hi) && hi.ValueKind == JsonValueKind.Array) root = hi;
        }
        if (root.ValueKind != JsonValueKind.Array) throw new JsonException("Ожидается JSON-массив истории.");

        foreach (var item in root.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) { skipped++; continue; }
            string url = item.TryGetProperty("url", out var u) && u.ValueKind == JsonValueKind.String ? u.GetString() ?? "" : "";
            string title = item.TryGetProperty("title", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() ?? "" : "";
            DateTime date = DateTime.Now;
            if (item.TryGetProperty("time_usec", out var tu) && tu.TryGetInt64(out long usec) && usec > 0)
                date = TryUnixMicrosToLocal(usec);
            else if (item.TryGetProperty("lastVisitTime", out var lvt) && lvt.TryGetDouble(out double ms) && ms > 0)
                date = TryUnixMillisToLocal((long)ms);
            else if (item.TryGetProperty("date", out var d) && d.ValueKind == JsonValueKind.String && DateTime.TryParse(d.GetString(), out var parsedDate))
                date = parsedDate;

            if (!Web(url)) { skipped++; continue; }
            list.Add(new Visit(url, title, date));
        }
        return (list, skipped);
    }

    internal static (List<Visit> visits, int skipped) ParseHtmlHistory(string html)
    {
        var list = new List<Visit>();
        int skipped = 0;
        var re = new Regex(@"<a\s+[^>]*href\s*=\s*[""']([^""']+)[""'][^>]*>(.*?)</a>", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        foreach (Match m in re.Matches(html))
        {
            string url = System.Net.WebUtility.HtmlDecode(m.Groups[1].Value.Trim());
            string title = System.Net.WebUtility.HtmlDecode(Regex.Replace(m.Groups[2].Value, "<.*?>", "").Trim());
            if (!Web(url)) { skipped++; continue; }
            list.Add(new Visit(url, title, DateTime.Now));
        }
        return (list, skipped);
    }

    internal static (List<Visit> visits, int skipped) ParseCsvHistory(string csv)
    {
        var list = new List<Visit>();
        int skipped = 0;
        foreach (string line in csv.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries))
        {
            if (line.StartsWith("url,", StringComparison.OrdinalIgnoreCase)) continue;
            var parts = line.Split(',', 3);
            if (parts.Length < 1) { skipped++; continue; }
            string url = parts[0].Trim().Trim('"');
            string title = parts.Length >= 2 ? parts[1].Trim().Trim('"') : "";
            DateTime date = DateTime.Now;
            if (parts.Length >= 3 && DateTime.TryParse(parts[2].Trim().Trim('"'), CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var d))
                date = d;
            if (!Web(url)) { skipped++; continue; }
            list.Add(new Visit(url, title, date));
        }
        return (list, skipped);
    }

    internal static DateTime TryWebKitMicrosToLocal(long micros)
    {
        if (micros <= 0) return DateTime.Now;
        try
        {
            var epoch = new DateTime(1601, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            return epoch.AddTicks(micros * 10).ToLocalTime();
        }
        catch (ArgumentOutOfRangeException) { return DateTime.Now; }
    }

    internal static DateTime TryUnixMicrosToLocal(long micros)
    {
        if (micros <= 0) return DateTime.Now;
        try { return DateTimeOffset.FromUnixTimeMilliseconds(micros / 1000).ToLocalTime().DateTime; }
        catch (ArgumentOutOfRangeException) { return DateTime.Now; }
    }

    static DateTime TryUnixMillisToLocal(long ms)
    {
        try { return DateTimeOffset.FromUnixTimeMilliseconds(ms).ToLocalTime().DateTime; }
        catch (ArgumentOutOfRangeException) { return DateTime.Now; }
    }

    // Minimal zero-dependency read-only SQLite3 B-tree reader for Chromium `urls` and Firefox `moz_places` tables.
    internal sealed class SimpleSqliteReader
    {
        readonly byte[] db;
        readonly int pageSize;
        readonly int usableSize;
        readonly int encoding; // 1=UTF8, 2=UTF16LE, 3=UTF16BE
        readonly Dictionary<string, (int rootPage, string sql)> tables = new(StringComparer.OrdinalIgnoreCase);

        public SimpleSqliteReader(byte[] data)
        {
            if (data.Length < 100 || Encoding.ASCII.GetString(data, 0, 16) != "SQLite format 3\0")
                throw new InvalidDataException("Файл не является корректной базой SQLite 3.");
            db = data;
            int rawPs = (data[16] << 8) | data[17];
            pageSize = rawPs == 1 ? 65536 : rawPs;
            if (pageSize < 512 || (pageSize & (pageSize - 1)) != 0)
                throw new InvalidDataException("Некорректный размер страницы SQLite.");
            usableSize = pageSize - data[20];
            encoding = (int)ReadBE(data, 56, 4);
            if (encoding == 0) encoding = 1;

            foreach (var row in ReadTableRows(1))
            {
                if (row.Length < 5) continue;
                string? type = row[0] as string;
                string? name = row[1] as string;
                long rootPage = AsInt(row[3]);
                string? sql = row[4] as string;
                if (type == "table" && !string.IsNullOrEmpty(name) && rootPage > 0 && !string.IsNullOrEmpty(sql))
                    tables[name] = ((int)rootPage, sql);
            }
        }

        public bool HasTable(string name) => tables.ContainsKey(name);

        public (List<Visit> visits, int skipped) ReadChromiumHistory()
        {
            var (root, sql) = tables["urls"];
            var cols = ParseCreateTableColumns(sql);
            int iUrl = cols.IndexOf("url");
            int iTitle = cols.IndexOf("title");
            int iTime = cols.IndexOf("last_visit_time");
            if (iUrl < 0) throw new InvalidDataException("Таблица urls не содержит столбец url.");

            var list = new List<Visit>();
            int skipped = 0;
            foreach (var row in ReadTableRows(root))
            {
                string url = iUrl < row.Length ? row[iUrl] as string ?? "" : "";
                if (!Web(url)) { skipped++; continue; }
                string title = iTitle >= 0 && iTitle < row.Length ? row[iTitle] as string ?? "" : "";
                long micros = iTime >= 0 && iTime < row.Length ? AsInt(row[iTime]) : 0;
                list.Add(new Visit(url, title, TryWebKitMicrosToLocal(micros)));
            }
            return (list, skipped);
        }

        public (List<Visit> visits, int skipped) ReadFirefoxHistory()
        {
            var (root, sql) = tables["moz_places"];
            var cols = ParseCreateTableColumns(sql);
            int iUrl = cols.IndexOf("url");
            int iTitle = cols.IndexOf("title");
            int iTime = cols.IndexOf("last_visit_date");
            if (iUrl < 0) throw new InvalidDataException("Таблица moz_places не содержит столбец url.");

            var list = new List<Visit>();
            int skipped = 0;
            foreach (var row in ReadTableRows(root))
            {
                string url = iUrl < row.Length ? row[iUrl] as string ?? "" : "";
                if (!Web(url)) { skipped++; continue; }
                string title = iTitle >= 0 && iTitle < row.Length ? row[iTitle] as string ?? "" : "";
                long micros = iTime >= 0 && iTime < row.Length ? AsInt(row[iTime]) : 0;
                list.Add(new Visit(url, title, TryUnixMicrosToLocal(micros)));
            }
            return (list, skipped);
        }

        public (List<ParsedCookie> cookies, int skipped) ReadFirefoxCookies()
        {
            if (!tables.TryGetValue("moz_cookies", out var tbl))
                throw new InvalidDataException("В базе SQLite не найдена таблица moz_cookies.");
            var cols = ParseCreateTableColumns(tbl.sql);
            int iHost = cols.IndexOf("host");
            int iPath = cols.IndexOf("path");
            int iName = cols.IndexOf("name");
            int iVal = cols.IndexOf("value");
            int iExp = cols.IndexOf("expiry");
            int iSec = cols.IndexOf("issecure");
            int iHttp = cols.IndexOf("ishttponly");
            int iSame = cols.IndexOf("samesite");
            if (iHost < 0 || iName < 0 || iVal < 0)
                throw new InvalidDataException("Таблица moz_cookies не содержит обязательные столбцы (host, name, value).");

            var list = new List<ParsedCookie>();
            int skipped = 0;
            foreach (var row in ReadTableRows(tbl.rootPage))
            {
                string host = iHost < row.Length ? (row[iHost] as string ?? "").Trim() : "";
                string name = iName < row.Length ? (row[iName] as string ?? "").Trim() : "";
                string val = iVal < row.Length ? (row[iVal] as string ?? "") : "";
                if (host.Length == 0 || name.Length == 0) { skipped++; continue; }
                string path = iPath >= 0 && iPath < row.Length ? (row[iPath] as string ?? "/") : "/";
                if (string.IsNullOrEmpty(path)) path = "/";
                long rawExp = iExp >= 0 && iExp < row.Length ? AsInt(row[iExp]) : 0;
                DateTime? expUtc = null;
                if (rawExp > 0)
                {
                    try
                    {
                        expUtc = rawExp > 10_000_000_000L
                            ? DateTimeOffset.FromUnixTimeMilliseconds(rawExp).UtcDateTime
                            : DateTimeOffset.FromUnixTimeSeconds(rawExp).UtcDateTime;
                    }
                    catch (ArgumentOutOfRangeException) { expUtc = null; }
                }
                bool secure = iSec >= 0 && iSec < row.Length && AsInt(row[iSec]) != 0;
                bool httpOnly = iHttp >= 0 && iHttp < row.Length && AsInt(row[iHttp]) != 0;
                long ss = iSame >= 0 && iSame < row.Length ? AsInt(row[iSame]) : 0;
                string sameSite = ss switch { 0 => "none", 2 => "strict", _ => "lax" };
                list.Add(new ParsedCookie(name, val, host, path, secure, httpOnly, sameSite, expUtc));
            }
            return (list, skipped);
        }

        static List<string> ParseCreateTableColumns(string sql)
        {
            var cols = new List<string>();
            int open = sql.IndexOf('(');
            int close = sql.LastIndexOf(')');
            if (open < 0 || close <= open) return cols;
            string inner = sql[(open + 1)..close];
            int depth = 0;
            var cur = new StringBuilder();
            var parts = new List<string>();
            foreach (char c in inner)
            {
                if (c == '(') depth++;
                else if (c == ')') depth--;
                if (c == ',' && depth == 0) { parts.Add(cur.ToString()); cur.Clear(); }
                else cur.Append(c);
            }
            if (cur.Length > 0) parts.Add(cur.ToString());

            foreach (var raw in parts)
            {
                string p = raw.Trim();
                if (p.Length == 0) continue;
                var m = Regex.Match(p, @"^[\""`'\[]?([A-Za-z_][A-Za-z0-9_]*)[\""`'\]\s]?");
                if (!m.Success) continue;
                string col = m.Groups[1].Value.ToLowerInvariant();
                if (col is "primary" or "unique" or "check" or "foreign" or "constraint") continue;
                cols.Add(col);
            }
            return cols;
        }

        List<object?[]> ReadTableRows(int rootPage)
        {
            var rows = new List<object?[]>();
            var visited = new HashSet<int>();
            WalkTablePage(rootPage, rows, visited);
            return rows;
        }

        void WalkTablePage(int pageNum, List<object?[]> rows, HashSet<int> visited)
        {
            if (pageNum < 1 || !visited.Add(pageNum)) return;
            long pageStart = (long)(pageNum - 1) * pageSize;
            if (pageStart + pageSize > db.Length) return;

            int headerOffset = (int)pageStart + (pageNum == 1 ? 100 : 0);
            byte pageType = db[headerOffset];
            int cellCount = (db[headerOffset + 3] << 8) | db[headerOffset + 4];
            int cellPtrStart = headerOffset + (pageType == 0x05 ? 12 : 8);

            if (pageType == 0x05)
            {
                for (int i = 0; i < cellCount; i++)
                {
                    int ptr = (db[cellPtrStart + i * 2] << 8) | db[cellPtrStart + i * 2 + 1];
                    int child = (int)ReadBE(db, (int)pageStart + ptr, 4);
                    WalkTablePage(child, rows, visited);
                }
                int rightMost = (int)ReadBE(db, headerOffset + 8, 4);
                WalkTablePage(rightMost, rows, visited);
            }
            else if (pageType == 0x0D)
            {
                for (int i = 0; i < cellCount; i++)
                {
                    int ptr = (db[cellPtrStart + i * 2] << 8) | db[cellPtrStart + i * 2 + 1];
                    int pos = (int)pageStart + ptr;
                    long payloadSize = ReadVarint(ref pos);
                    _ = ReadVarint(ref pos); // rowid
                    byte[] payload = ReadCellPayload(pos, (int)payloadSize);
                    rows.Add(ParseRecord(payload));
                }
            }
        }

        byte[] ReadCellPayload(int pos, int payloadSize)
        {
            int maxLocal = usableSize - 35;
            if (payloadSize <= maxLocal)
            {
                byte[] direct = new byte[payloadSize];
                Buffer.BlockCopy(db, pos, direct, 0, Math.Min(payloadSize, db.Length - pos));
                return direct;
            }

            int minLocal = ((usableSize - 12) * 32 / 255) - 23;
            int local = minLocal + ((payloadSize - minLocal) % (usableSize - 4));
            if (local > maxLocal) local = minLocal;

            byte[] result = new byte[payloadSize];
            Buffer.BlockCopy(db, pos, result, 0, local);
            int copied = local;
            int nextPage = (int)ReadBE(db, pos + local, 4);
            int guard = 0;

            while (copied < payloadSize && nextPage > 0 && ++guard < 10000)
            {
                long ovStart = (long)(nextPage - 1) * pageSize;
                if (ovStart + usableSize > db.Length) break;
                int chunk = Math.Min(payloadSize - copied, usableSize - 4);
                Buffer.BlockCopy(db, (int)ovStart + 4, result, copied, chunk);
                copied += chunk;
                nextPage = (int)ReadBE(db, (int)ovStart, 4);
            }
            return result;
        }

        object?[] ParseRecord(byte[] payload)
        {
            int pos = 0;
            long headerSize = ReadVarint(payload, ref pos);
            var types = new List<long>();
            while (pos < headerSize && pos < payload.Length)
                types.Add(ReadVarint(payload, ref pos));

            pos = (int)headerSize;
            var values = new object?[types.Count];
            for (int i = 0; i < types.Count; i++)
            {
                long st = types[i];
                if (st == 0) values[i] = null;
                else if (st == 1) { values[i] = pos < payload.Length ? (long)(sbyte)payload[pos++] : 0L; }
                else if (st == 2) { values[i] = pos + 2 <= payload.Length ? (long)(short)ReadBE(payload, pos, 2) : 0L; pos += 2; }
                else if (st == 3) { values[i] = pos + 3 <= payload.Length ? ReadSigned24(payload, pos) : 0L; pos += 3; }
                else if (st == 4) { values[i] = pos + 4 <= payload.Length ? (long)(int)ReadBE(payload, pos, 4) : 0L; pos += 4; }
                else if (st == 5) { values[i] = pos + 6 <= payload.Length ? ReadSigned48(payload, pos) : 0L; pos += 6; }
                else if (st == 6) { values[i] = pos + 8 <= payload.Length ? (long)ReadBE(payload, pos, 8) : 0L; pos += 8; }
                else if (st == 7) { values[i] = 0.0; pos += 8; }
                else if (st == 8) values[i] = 0L;
                else if (st == 9) values[i] = 1L;
                else if (st >= 12 && st % 2 == 0) { pos += (int)((st - 12) / 2); values[i] = null; }
                else if (st >= 13 && st % 2 == 1)
                {
                    int len = (int)((st - 13) / 2);
                    if (pos + len <= payload.Length)
                        values[i] = encoding switch
                        {
                            2 => Encoding.Unicode.GetString(payload, pos, len),
                            3 => Encoding.BigEndianUnicode.GetString(payload, pos, len),
                            _ => Encoding.UTF8.GetString(payload, pos, len)
                        };
                    pos += len;
                }
            }
            return values;
        }

        long ReadVarint(ref int pos) => ReadVarint(db, ref pos);

        static long ReadVarint(byte[] data, ref int pos)
        {
            long val = 0;
            for (int i = 0; i < 8 && pos < data.Length; i++)
            {
                byte b = data[pos++];
                val = (val << 7) | (uint)(b & 0x7F);
                if ((b & 0x80) == 0) return val;
            }
            if (pos < data.Length) val = (val << 8) | data[pos++];
            return val;
        }

        static ulong ReadBE(byte[] data, int offset, int bytes)
        {
            ulong v = 0;
            for (int i = 0; i < bytes && offset + i < data.Length; i++)
                v = (v << 8) | data[offset + i];
            return v;
        }

        static long ReadSigned24(byte[] data, int pos)
        {
            long v = (data[pos] << 16) | (data[pos + 1] << 8) | data[pos + 2];
            return (v & 0x800000) != 0 ? v - 0x1000000 : v;
        }

        static long ReadSigned48(byte[] data, int pos)
        {
            long v = (long)ReadBE(data, pos, 6);
            return (v & 0x800000000000L) != 0 ? v - 0x1000000000000L : v;
        }

        static long AsInt(object? v) => v is long l ? l : 0L;
    }
}
