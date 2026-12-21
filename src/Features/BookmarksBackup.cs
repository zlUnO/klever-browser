using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Klever;

sealed partial class Browser
{
    void HandleBookmarksIo(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "importHtml":
                ImportBookmarksHtml();
                break;
            case "exportHtml":
                if (arg.TryGetProperty("bookmarks", out var list))
                    ExportBookmarksHtml(list);
                break;
            case "backupZip":
                ExportProfileZip();
                break;
            case "restoreZip":
                ImportProfileZip();
                break;
        }
    }

    void ImportBookmarksHtml()
    {
        using var dialog = new OpenFileDialog
        {
            Title = "Импорт закладок (Chrome / Firefox / Opera HTML)",
            Filter = "HTML закладки|*.html;*.htm|Все файлы|*.*"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            string html = File.ReadAllText(dialog.FileName);
            var parsed = ParseNetscapeBookmarks(html);
            if (parsed.Count == 0) { Notify("В файле не найдено закладок http/https."); return; }
            Send(new { importedBookmarks = parsed });
            Notify($"Импортировано закладок: {parsed.Count}");
        }
        catch (Exception ex) { Notify("Ошибка импорта закладок: " + ex.Message); }
    }

    static List<object> ParseNetscapeBookmarks(string html)
    {
        var result = new List<object>();
        var folderStack = new Stack<string>();
        var lines = html.Split('\n');
        var h3Rx = new Regex(@"<H3[^>]*>(.*?)</H3>", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        var aRx = new Regex(@"<A[^>]+HREF\s*=\s*[""']([^""']+)[""'][^>]*>(.*?)</A>", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (string rawLine in lines)
        {
            string line = rawLine.Trim();
            if (line.Length == 0) continue;

            var h3 = h3Rx.Match(line);
            if (h3.Success)
            {
                string folder = WebUtility.HtmlDecode(Regex.Replace(h3.Groups[1].Value, "<.*?>", "")).Trim();
                folderStack.Push(folder.Length > 60 ? folder[..60] : folder);
                continue;
            }
            if (line.StartsWith("</DL>", StringComparison.OrdinalIgnoreCase) && folderStack.Count > 0)
            {
                folderStack.Pop();
                continue;
            }
            var am = aRx.Match(line);
            if (!am.Success) continue;
            string url = WebUtility.HtmlDecode(am.Groups[1].Value).Trim();
            if (!Web(url) || !seen.Add(url)) continue;
            string title = WebUtility.HtmlDecode(Regex.Replace(am.Groups[2].Value, "<.*?>", "")).Trim();
            if (title.Length == 0) title = url;
            if (title.Length > 120) title = title[..120];
            string folderName = folderStack.Count > 0 ? folderStack.Peek() : "";
            result.Add(new { url, title, folder = folderName });
            if (result.Count >= 2000) break;
        }
        return result;
    }

    void ExportBookmarksHtml(JsonElement bookmarks)
    {
        using var dialog = new SaveFileDialog
        {
            Title = "Экспорт закладок в HTML",
            Filter = "HTML закладки|*.html",
            FileName = $"klever-bookmarks-{DateTime.Now:yyyy-MM-dd}.html"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var sb = new StringBuilder();
            sb.AppendLine("<!DOCTYPE NETSCAPE-Bookmark-file-1>");
            sb.AppendLine("<!-- This is an automatically generated file. -->");
            sb.AppendLine("<META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html; charset=UTF-8\">");
            sb.AppendLine("<TITLE>Bookmarks</TITLE>");
            sb.AppendLine("<H1>Закладки Клевера</H1>");
            sb.AppendLine("<DL><p>");

            var grouped = new Dictionary<string, List<(string url, string title)>>(StringComparer.OrdinalIgnoreCase);
            if (bookmarks.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in bookmarks.EnumerateArray())
                {
                    string url = item.TryGetProperty("url", out var u) ? u.GetString() ?? "" : "";
                    string title = item.TryGetProperty("title", out var t) ? t.GetString() ?? "" : url;
                    string folder = item.TryGetProperty("folder", out var f) ? f.GetString() ?? "" : "";
                    if (!Web(url)) continue;
                    if (!grouped.TryGetValue(folder, out var list))
                    {
                        list = [];
                        grouped[folder] = list;
                    }
                    list.Add((url, title));
                }
            }

            foreach (var (folder, items) in grouped)
            {
                if (folder.Length > 0)
                {
                    sb.AppendLine($"    <DT><H3>{WebUtility.HtmlEncode(folder)}</H3>");
                    sb.AppendLine("    <DL><p>");
                    foreach (var (url, title) in items)
                        sb.AppendLine($"        <DT><A HREF=\"{WebUtility.HtmlEncode(url)}\">{WebUtility.HtmlEncode(title)}</A>");
                    sb.AppendLine("    </DL><p>");
                }
                else
                {
                    foreach (var (url, title) in items)
                        sb.AppendLine($"    <DT><A HREF=\"{WebUtility.HtmlEncode(url)}\">{WebUtility.HtmlEncode(title)}</A>");
                }
            }
            sb.AppendLine("</DL><p>");
            File.WriteAllText(dialog.FileName, sb.ToString(), new UTF8Encoding(false));
            Notify("Закладки экспортированы.");
        }
        catch (Exception ex) { Notify("Ошибка экспорта закладок: " + ex.Message); }
    }

    void ExportProfileZip()
    {
        using var dialog = new SaveFileDialog
        {
            Title = "Резервная копия профиля Клевера (без паролей и cookies)",
            Filter = "Архив ZIP|*.zip",
            FileName = $"klever-backup-{DateTime.Now:yyyy-MM-dd}.zip"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            Save();
            if (File.Exists(dialog.FileName)) File.Delete(dialog.FileName);
            using var zip = ZipFile.Open(dialog.FileName, ZipArchiveMode.Create);
            string[] allowFiles = ["browser.json", "vpn.json", "extensions.json", "containers.json", "focus.json", "wallpaper.jpg"];
            foreach (string name in allowFiles)
            {
                string full = Path.Combine(profile, name);
                if (File.Exists(full))
                    zip.CreateEntryFromFile(full, name, CompressionLevel.Optimal);
            }
            Notify("Резервная копия сохранена (без cookies, кэша и паролей).");
        }
        catch (Exception ex) { Notify("Ошибка резервного копирования: " + ex.Message); }
    }

    void ImportProfileZip()
    {
        using var dialog = new OpenFileDialog
        {
            Title = "Восстановить профиль из резервной копии ZIP",
            Filter = "Архив ZIP|*.zip"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        if (MessageBox.Show(this,
                "Восстановить настройки, закладки, темы, сниппеты и правила из выбранного архива?\n\nТекущие файлы будут сохранены с расширением .bak.\nПосле восстановления потребуется перезапустить Клевер.",
                "Клевер · Восстановление", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
            return;
        try
        {
            HashSet<string> allowed = new(StringComparer.OrdinalIgnoreCase) { "browser.json", "vpn.json", "extensions.json", "containers.json", "focus.json", "wallpaper.jpg" };
            using var zip = ZipFile.OpenRead(dialog.FileName);
            int restored = 0;
            foreach (var entry in zip.Entries)
            {
                if (!allowed.Contains(entry.FullName)) continue;
                if (entry.Length > 40 * 1024 * 1024) continue;
                string dst = Path.Combine(profile, entry.FullName);
                if (File.Exists(dst)) File.Copy(dst, dst + ".bak", true);
                entry.ExtractToFile(dst, true);
                restored++;
            }
            Notify(restored > 0 ? $"Восстановлено файлов: {restored}. Перезапустите Клевер." : "В архиве нет файлов профиля.");
        }
        catch (Exception ex) { Notify("Ошибка восстановления: " + ex.Message); }
    }
}
