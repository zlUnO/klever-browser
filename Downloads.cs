using Microsoft.Web.WebView2.Core;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;

namespace Klever;

sealed record DownloadItem(string id, string path, string site, DateTime date, long bytes, long total, string status);

sealed partial class Browser
{
    readonly Dictionary<string, CoreWebView2DownloadOperation> downloads = [];
    readonly Dictionary<string, Microsoft.Web.WebView2.WinForms.WebView2> downloadOwners = [];
    readonly List<Microsoft.Web.WebView2.WinForms.WebView2> parkedDownloadHosts = [];
    readonly System.Windows.Forms.Timer downloadTimer = new() { Interval = 300 };

    void InitDownloads()
    {
        prefs.transfers = prefs.transfers.Select(d => d.status is "active" or "paused"
            ? d with { status = "stopped" } : d).ToList();
        downloadTimer.Tick += (_, _) =>
        {
            downloadTimer.Stop();
            foreach (var id in downloads.Keys.ToArray()) RefreshDownload(id);
            PublishDownloads();
        };
    }

    static string DownloadCategory(string fileName)
    {
        string ext = Path.GetExtension(fileName).ToLowerInvariant();
        return ext switch
        {
            ".jpg" or ".jpeg" or ".png" or ".gif" or ".webp" or ".svg" or ".bmp" or ".ico" => "Изображения",
            ".zip" or ".rar" or ".7z" or ".tar" or ".gz" or ".bz2" => "Архивы",
            ".exe" or ".msi" or ".msix" or ".dmg" or ".apk" => "Установщики",
            ".pdf" or ".doc" or ".docx" or ".xls" or ".xlsx" or ".ppt" or ".pptx" or ".txt" or ".md" or ".csv" => "Документы",
            ".mp4" or ".mkv" or ".webm" or ".avi" or ".mov" => "Видео",
            ".mp3" or ".wav" or ".flac" or ".ogg" or ".m4a" => "Аудио",
            _ => "Разное"
        };
    }

    void PublishDownloads() => Send(new
    {
        transfers = prefs.transfers.Select(d => new
        {
            d.id,
            name = Path.GetFileName(d.path),
            category = DownloadCategory(d.path),
            d.site,
            d.date,
            d.bytes,
            d.total,
            d.status
        })
    });

    void OnDownload(object? sender, CoreWebView2DownloadStartingEventArgs e)
    {
        var op = e.DownloadOperation;
        string id = Guid.NewGuid().ToString("N");
        string site = Uri.TryCreate(op.Uri, UriKind.Absolute, out var u) ? u.Host : "";
        if (test)
        {
            e.ResultFilePath = Path.Combine(profile, "sample-" + id + ".txt");
        }
        else if (prefs.smartDownloads && !string.IsNullOrEmpty(e.ResultFilePath))
        {
            try
            {
                string fileName = Path.GetFileName(e.ResultFilePath);
                string baseDir = Path.GetDirectoryName(e.ResultFilePath) ?? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                string cat = DownloadCategory(fileName);
                string targetDir = prefs.downloadFolders.TryGetValue(cat, out var custom) && Directory.Exists(custom)
                    ? custom
                    : Path.Combine(baseDir, cat);
                Directory.CreateDirectory(targetDir);
                e.ResultFilePath = Path.Combine(targetDir, fileName);
            }
            catch { }
        }
        e.Handled = true;
        downloads.Add(id, op);
        if (sender is CoreWebView2 srcCore)
        {
            var owner = tabs.FirstOrDefault(t => t.View?.CoreWebView2 == srcCore)?.View
                ?? parkedDownloadHosts.FirstOrDefault(v => !v.IsDisposed && v.CoreWebView2 == srcCore);
            if (owner != null) downloadOwners[id] = owner;
        }
        prefs.transfers.Insert(0, new(id, e.ResultFilePath, site, DateTime.Now, 0, -1, "active"));
        op.BytesReceivedChanged += (_, _) => { if (!exiting && !downloadTimer.Enabled) downloadTimer.Start(); };
        op.StateChanged += (_, _) =>
        {
            if (exiting) return;
            RefreshDownload(id);
            PublishDownloads();
        };
        RefreshDownload(id);
        PublishDownloads();
        Dirty();
        Send(new { downloadStarted = new { id, name = Path.GetFileName(e.ResultFilePath), category = DownloadCategory(e.ResultFilePath) } });
        Notify("Загрузка · " + Path.GetFileName(e.ResultFilePath) + "   —   Ctrl+J");
    }

    static bool IsOpStateError(Exception ex) =>
        ex is COMException or InvalidOperationException or ObjectDisposedException;

    void RefreshDownload(string id)
    {
        int i = prefs.transfers.FindIndex(d => d.id == id);
        if (i < 0 || !downloads.TryGetValue(id, out var op)) return;
        var item = prefs.transfers[i];
        string state;
        string path = item.path;
        long bytes = item.bytes;
        long total = item.total;
        try
        {
            state = op.State switch
            {
                CoreWebView2DownloadState.Completed => "done",
                CoreWebView2DownloadState.InProgress => "active",
                _ when op.InterruptReason == CoreWebView2DownloadInterruptReason.UserCanceled => "canceled",
                _ when op.CanResume => "paused",
                _ => "stopped"
            };
            if (!string.IsNullOrEmpty(op.ResultFilePath)) path = op.ResultFilePath;
            bytes = op.BytesReceived;
            total = (long)(op.TotalBytesToReceive ?? 0);
        }
        catch (Exception ex) when (IsOpStateError(ex))
        {
            state = item.status == "done" ? "done" : "stopped";
        }
        prefs.transfers[i] = item with
        {
            path = path,
            bytes = bytes,
            total = total,
            status = state
        };
        if (state is "done" or "stopped" or "canceled")
        {
            downloads.Remove(id);
            downloadOwners.Remove(id);
            ReleaseParkedDownloadHosts();
            int last;
            while (prefs.transfers.Count > 150 && (last = prefs.transfers.FindLastIndex(d => !downloads.ContainsKey(d.id))) >= 0)
                prefs.transfers.RemoveAt(last);
        }
        if (state != item.status) Dirty();
    }

    bool HasActiveDownloads(Microsoft.Web.WebView2.WinForms.WebView2 view) =>
        downloadOwners.Any(kv => kv.Value == view && downloads.ContainsKey(kv.Key));

    void ParkDownloadHost(Microsoft.Web.WebView2.WinForms.WebView2 view)
    {
        if (view.IsDisposed || parkedDownloadHosts.Contains(view)) return;
        view.Visible = false;
        view.SendToBack();
        parkedDownloadHosts.Add(view);
    }

    void ReleaseParkedDownloadHosts()
    {
        foreach (var host in parkedDownloadHosts.ToArray())
        {
            if (HasActiveDownloads(host)) continue;
            parkedDownloadHosts.Remove(host);
            try { Controls.Remove(host); } catch { }
            try { if (!host.IsDisposed) host.Dispose(); } catch { }
        }
    }

    void DisposeParkedDownloadHosts()
    {
        foreach (var host in parkedDownloadHosts.ToArray())
        {
            parkedDownloadHosts.Remove(host);
            try { Controls.Remove(host); } catch { }
            try { if (!host.IsDisposed) host.Dispose(); } catch { }
        }
        downloadOwners.Clear();
    }

    bool TryDownloadAction(string id, CoreWebView2DownloadOperation op, Action<CoreWebView2DownloadOperation> invoke, bool requireInProgress, bool allowCanResume = false)
    {
        try
        {
            var state = op.State;
            bool ok = state == CoreWebView2DownloadState.InProgress
                || (!requireInProgress && state != CoreWebView2DownloadState.Completed)
                || (allowCanResume && op.CanResume);
            if (!ok) return false;
            invoke(op);
            return true;
        }
        catch (Exception ex) when (IsOpStateError(ex))
        {
            // WebView2 returns 0x8007139F when the download finished, interrupted,
            // or transitioned state concurrently before the UI command arrived.
            return false;
        }
    }

    async void HandleDownload(JsonElement arg)
    {
        if (!arg.TryGetProperty("action", out var actionProp)) return;
        var action = actionProp.GetString();
        if (action == "clear")
        {
            prefs.transfers.RemoveAll(d => !downloads.ContainsKey(d.id));
            PublishDownloads(); Dirty(); return;
        }
        if (!arg.TryGetProperty("id", out var idProp) || idProp.GetString() is not { Length: > 0 } id) return;
        var item = prefs.transfers.Find(d => d.id == id);
        if (item == null) return;
        if (downloads.TryGetValue(id, out var op))
        {
            if (action == "pause" && item.status == "active")
            {
                TryDownloadAction(id, op, d => d.Pause(), requireInProgress: true);
                RefreshDownload(id);
            }
            else if (action == "resume")
            {
                try
                {
                    if (op.CanResume && op.State != CoreWebView2DownloadState.Completed)
                        op.Resume();
                }
                catch (Exception ex) when (IsOpStateError(ex)) { }
                RefreshDownload(id);
            }
            else if (action == "cancel")
            {
                bool canceled = TryDownloadAction(id, op, d => d.Cancel(), requireInProgress: true, allowCanResume: true);
                RefreshDownload(id);
                if (!canceled && downloads.ContainsKey(id))
                {
                    // Operation was already in a non-cancelable state; drop stale handle and mark canceled if not done.
                    downloads.Remove(id);
                    downloadOwners.Remove(id);
                    ReleaseParkedDownloadHosts();
                    int idx = prefs.transfers.FindIndex(d => d.id == id);
                    if (idx >= 0 && prefs.transfers[idx].status is "active" or "paused")
                    {
                        prefs.transfers[idx] = prefs.transfers[idx] with { status = "canceled" };
                        Dirty();
                    }
                }
            }
            else if (action == "remove")
            {
                RefreshDownload(id);
                if (!downloads.ContainsKey(id))
                {
                    prefs.transfers.RemoveAll(d => d.id == id);
                    Dirty();
                }
            }
            else
            {
                RefreshDownload(id);
            }
        }
        else if (action == "remove") { prefs.transfers.Remove(item); Dirty(); }
        else if (action == "sha256" && item.status == "done")
        {
            if (!File.Exists(item.path)) { Notify("Файл перемещён или удалён."); return; }
            try
            {
                string hash = await Task.Run(() =>
                {
                    using var fs = File.OpenRead(item.path);
                    return Convert.ToHexString(SHA256.HashData(fs)).ToLowerInvariant();
                });
                try { Clipboard.SetText(hash); Notify($"SHA-256 скопирован: {hash[..16]}…"); }
                catch (ExternalException) { Notify("Буфер обмена занят. Попробуйте ещё раз."); }
            }
            catch (Exception ex) { Notify("Не удалось посчитать SHA-256: " + ex.Message); }
            return;
        }
        else if (action == "open" && item.status == "done")
        {
            if (!Path.IsPathFullyQualified(item.path) || !File.Exists(item.path))
            {
                Notify("Файл перемещён или удалён"); return;
            }
            try { Process.Start(new ProcessStartInfo(item.path) { UseShellExecute = true })?.Dispose(); }
            catch (Exception ex) { Notify("Не удалось открыть файл: " + ex.Message); }
            return;
        }
        else if (action == "folder" && item.status == "done")
        {
            if (!Path.IsPathFullyQualified(item.path) || !File.Exists(item.path))
            {
                Notify("Файл перемещён или удалён"); return;
            }
            var info = new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"));
            info.Arguments = "/select,\"" + item.path.Replace("\"", "") + "\"";
            try { Process.Start(info)?.Dispose(); }
            catch (Exception ex) { Notify("Не удалось открыть папку: " + ex.Message); }
        }
        PublishDownloads();
    }
}
