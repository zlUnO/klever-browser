using System.Diagnostics;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Klever;

sealed class CustomWidgetItem
{
    public string id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string title { get; set; } = "Виджет";
    public string kind { get; set; } = "custom"; // clock | pomodoro | notes | calc | checklist | countdown | stats | bookmarks | custom
    public string html { get; set; } = "";
    public string css { get; set; } = "";
    public string js { get; set; } = "";
    public int span { get; set; } = 1; // 1 = normal, 2 = wide
    public bool enabled { get; set; } = true;
}

sealed partial class Browser
{
    List<CustomWidgetItem> customWidgets = [];
    readonly Dictionary<int, System.Windows.Forms.Timer> tabAutoReloadTimers = [];
    string WidgetsFile => Path.Combine(profile, "widgets.json");

    static List<CustomWidgetItem> DefaultCustomWidgets() =>
    [
        new() { id = "w-stats", title = "Память и вкладки", kind = "stats", span = 1, enabled = false },
        new() { id = "w-clock", title = "Часы и дата", kind = "clock", span = 1, enabled = false },
        new() { id = "w-notes", title = "Быстрая заметка", kind = "notes", span = 1, enabled = false },
        new() { id = "w-pomo", title = "Помодоро", kind = "pomodoro", span = 1, enabled = false },
        new() { id = "w-calc", title = "Калькулятор", kind = "calc", span = 1, enabled = false },
        new() { id = "w-check", title = "Чек-лист", kind = "checklist", span = 1, enabled = false }
    ];

    void InitCustomWidgets()
    {
        try
        {
            if (File.Exists(WidgetsFile))
            {
                var list = JsonSerializer.Deserialize<List<CustomWidgetItem>>(File.ReadAllText(WidgetsFile));
                if (list is { Count: > 0 }) customWidgets = list;
            }
        }
        catch (Exception ex) { LogErr("widgets-load", ex); }
        if (customWidgets.Count == 0) customWidgets = DefaultCustomWidgets();
    }

    void SaveCustomWidgets()
    {
        try
        {
            Directory.CreateDirectory(profile);
            string tmp = WidgetsFile + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(customWidgets, new JsonSerializerOptions { WriteIndented = true }));
            File.Move(tmp, WidgetsFile, true);
        }
        catch (Exception ex) { LogErr("widgets-save", ex); }
    }

    void PublishCustomWidgets()
    {
        Send(new { v301Widgets = customWidgets });
    }

    void HandleCustomWidgets(JsonElement arg)
    {
        if (customWidgets.Count == 0) InitCustomWidgets();
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "get":
                PublishCustomWidgets();
                break;

            case "save":
            {
                string id = arg.TryGetProperty("id", out var iEl) ? iEl.GetString() ?? "" : "";
                var item = id.Length > 0 ? customWidgets.FirstOrDefault(w => w.id == id) : null;
                if (item == null)
                {
                    if (customWidgets.Count >= 24) { Notify("Максимум 24 виджета на главном экране."); return; }
                    item = new CustomWidgetItem();
                    customWidgets.Add(item);
                }
                if (arg.TryGetProperty("title", out var tEl)) item.title = (tEl.GetString() ?? "Виджет").Trim();
                if (arg.TryGetProperty("kind", out var kEl)) item.kind = (kEl.GetString() ?? "custom").Trim();
                if (arg.TryGetProperty("html", out var hEl)) item.html = hEl.GetString() ?? "";
                if (arg.TryGetProperty("css", out var cEl)) item.css = cEl.GetString() ?? "";
                if (arg.TryGetProperty("js", out var jEl)) item.js = jEl.GetString() ?? "";
                if (arg.TryGetProperty("span", out var sEl) && sEl.TryGetInt32(out int sp)) item.span = Math.Clamp(sp, 1, 2);
                if (arg.TryGetProperty("enabled", out var eEl) && eEl.ValueKind is JsonValueKind.True or JsonValueKind.False) item.enabled = eEl.GetBoolean();
                SaveCustomWidgets();
                PublishCustomWidgets();
                Notify("Виджет сохранён: " + item.title);
                break;
            }

            case "toggle":
            {
                string id = arg.TryGetProperty("id", out var iEl) ? iEl.GetString() ?? "" : "";
                var item = customWidgets.FirstOrDefault(w => w.id == id);
                if (item != null)
                {
                    item.enabled = !item.enabled;
                    SaveCustomWidgets();
                    PublishCustomWidgets();
                }
                break;
            }

            case "delete":
            {
                string id = arg.TryGetProperty("id", out var iEl) ? iEl.GetString() ?? "" : "";
                if (customWidgets.RemoveAll(w => w.id == id) > 0)
                {
                    SaveCustomWidgets();
                    PublishCustomWidgets();
                    Notify("Виджет удалён.");
                }
                break;
            }

            case "move":
            {
                string id = arg.TryGetProperty("id", out var iEl) ? iEl.GetString() ?? "" : "";
                int dir = arg.TryGetProperty("dir", out var dEl) && dEl.TryGetInt32(out int dv) ? dv : 0;
                int idx = customWidgets.FindIndex(w => w.id == id);
                int dst = idx + dir;
                if (idx >= 0 && dst >= 0 && dst < customWidgets.Count)
                {
                    (customWidgets[idx], customWidgets[dst]) = (customWidgets[dst], customWidgets[idx]);
                    SaveCustomWidgets();
                    PublishCustomWidgets();
                }
                break;
            }

            case "exportJson":
            {
                string json = JsonSerializer.Serialize(customWidgets, new JsonSerializerOptions { WriteIndented = true });
                try { Clipboard.SetText(json); Notify("JSON виджетов скопирован в буфер обмена."); }
                catch (Exception ex) { LogErr("widgets-export", ex); Notify("Не удалось скопировать."); }
                break;
            }
        }
    }

    void ShutdownTabAutoReload()
    {
        foreach (var kv in tabAutoReloadTimers)
        {
            try { kv.Value.Stop(); kv.Value.Dispose(); } catch { }
        }
        tabAutoReloadTimers.Clear();
    }

    void SetTabAutoReload(Tab t, int seconds)
    {
        if (tabAutoReloadTimers.TryGetValue(t.Id, out var existing))
        {
            existing.Stop();
            existing.Dispose();
            tabAutoReloadTimers.Remove(t.Id);
        }
        if (seconds <= 0)
        {
            Notify("Автообновление вкладки выключено.");
            return;
        }
        seconds = Math.Clamp(seconds, 5, 3600);
        int tabId = t.Id;
        var timer = new System.Windows.Forms.Timer { Interval = seconds * 1000 };
        timer.Tick += (_, _) =>
        {
            var cur = tabs.FirstOrDefault(x => x.Id == tabId);
            if (cur == null || exiting || IsDisposed)
            {
                timer.Stop();
                timer.Dispose();
                tabAutoReloadTimers.Remove(tabId);
                return;
            }
            if (cur.View?.CoreWebView2 is { } p && !cur.Busy && !cur.Asleep)
                p.Reload();
        };
        tabAutoReloadTimers[tabId] = timer;
        timer.Start();
        Notify($"Автообновление вкладки каждые {seconds} сек.");
    }

    async void HandlePowerAction(JsonElement arg)
    {
        try
        {
            string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
            var cur = selected;
            var page = cur?.View?.CoreWebView2;

            switch (action)
            {
                case "duplicateTab":
                    if (cur != null) NewTab(cur.Url, background: false);
                    break;

                case "closeRight":
                    if (cur != null)
                    {
                        int idx = tabs.IndexOf(cur);
                        if (idx >= 0)
                        {
                            var victims = tabs.Skip(idx + 1).Where(x => !x.Pinned).ToList();
                            foreach (var v in victims) CloseTab(v);
                            Notify($"Закрыто вкладок справа: {victims.Count}");
                        }
                    }
                    break;

                case "closeOthers":
                    if (cur != null)
                    {
                        var victims = tabs.Where(x => x != cur && !x.Pinned).ToList();
                        foreach (var v in victims) CloseTab(v);
                        Notify($"Закрыто других вкладок: {victims.Count}");
                    }
                    break;

                case "muteOthers":
                    if (cur != null)
                    {
                        int mutedCount = 0;
                        foreach (var t in tabs.Where(x => x != cur && x.View?.CoreWebView2 != null))
                        {
                            t.Muted = true;
                            t.View!.CoreWebView2!.IsMuted = true;
                            mutedCount++;
                        }
                        Sync();
                        Notify($"Заглушено других вкладок: {mutedCount}");
                    }
                    break;

                case "sleepAllBg":
                {
                    int slept = 0;
                    foreach (var t in tabs.Where(x => x != cur && !x.Asleep && !x.Audio && !x.Keep && x.View?.CoreWebView2 != null))
                    {
                        try
                        {
                            if (await t.View!.CoreWebView2!.TrySuspendAsync())
                            {
                                t.Asleep = true;
                                slept++;
                            }
                        }
                        catch (Exception ex) { LogErr("sleep-all-bg", ex); }
                    }
                    Sync();
                    Notify($"Усыплено фоновых вкладок: {slept}");
                    break;
                }

                case "copyMarkdown":
                    if (cur != null && Web(cur.Url))
                    {
                        string title = (string.IsNullOrWhiteSpace(cur.Title) ? cur.Url : cur.Title).Replace("[", "\\[").Replace("]", "\\]");
                        Clipboard.SetText($"[{title}]({cur.Url})");
                        Notify("Markdown-ссылка скопирована.");
                    }
                    break;

                case "openIncognito":
                    if (cur != null && Web(cur.Url))
                    {
                        string exe = Environment.ProcessPath ?? Application.ExecutablePath;
                        Process.Start(new ProcessStartInfo(exe, $"--incognito --url \"{cur.Url}\"") { UseShellExecute = true })?.Dispose();
                    }
                    break;

                case "autoReload":
                    if (cur != null)
                    {
                        int sec = arg.TryGetProperty("seconds", out var sEl) && sEl.TryGetInt32(out int sv) ? sv : 30;
                        SetTabAutoReload(cur, sec);
                    }
                    break;

                case "pip":
                    if (page != null)
                        await page.ExecuteScriptAsync("(()=>{const v=document.querySelector('video');if(!v)return false;if(document.pictureInPictureElement)document.exitPictureInPicture();else v.requestPictureInPicture().catch(()=>{});return true;})()");
                    break;

                case "wordCount":
                    if (page != null)
                    {
                        string raw = await page.ExecuteScriptAsync("(()=>{const t=(document.body?.innerText||'').trim();const words=t?t.split(/\\s+/).length:0;const min=Math.max(1,Math.round(words/200));return JSON.stringify({words,chars:t.length,readMin:min});})()");
                        string json = JsonSerializer.Deserialize<string>(raw) ?? "{}";
                        using var doc = JsonDocument.Parse(json);
                        int w = doc.RootElement.TryGetProperty("words", out var we) ? we.GetInt32() : 0;
                        int ch = doc.RootElement.TryGetProperty("chars", out var ce) ? ce.GetInt32() : 0;
                        int rm = doc.RootElement.TryGetProperty("readMin", out var re) ? re.GetInt32() : 1;
                        Notify($"Слов: {w} · Символов: {ch} · Чтение ~{rm} мин");
                    }
                    break;

                case "scrollTop":
                    if (page != null) await page.ExecuteScriptAsync("window.scrollTo({top:0,behavior:'smooth'})");
                    break;

                case "scrollBottom":
                    if (page != null) await page.ExecuteScriptAsync("window.scrollTo({top:document.documentElement.scrollHeight,behavior:'smooth'})");
                    break;

                case "unlockPaste":
                    if (page != null)
                    {
                        await page.ExecuteScriptAsync("(()=>{for(const ev of ['paste','copy','cut','contextmenu'])document.addEventListener(ev,e=>e.stopImmediatePropagation(),true);document.querySelectorAll('input,textarea').forEach(el=>{el.onpaste=null;el.oncopy=null;});})()");
                        Notify("Вставка и копирование разблокированы на этой странице.");
                    }
                    break;

                case "formatJson":
                    if (page != null)
                    {
                        await page.ExecuteScriptAsync("(()=>{try{const t=document.body.innerText.trim();const obj=JSON.parse(t);const pre=document.createElement('pre');pre.style.cssText='margin:0;padding:20px;background:#0d1117;color:#c9d1d9;font:13px/1.55 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word;min-height:100vh';pre.textContent=JSON.stringify(obj,null,2);document.body.innerHTML='';document.body.style.margin='0';document.body.appendChild(pre);}catch{alert('Страница не является валидным JSON');}})()");
                    }
                    break;

                case "fpsHud":
                    if (page != null)
                    {
                        await page.ExecuteScriptAsync("(()=>{const id='__klvFpsHud';const old=document.getElementById(id);if(old){old.remove();if(window.__klvFpsRaf)cancelAnimationFrame(window.__klvFpsRaf);return;}const d=document.createElement('div');d.id=id;d.style.cssText='position:fixed;top:12px;right:12px;z-index:2147483647;background:rgba(10,14,22,.86);color:#7ce2ff;border:1px solid rgba(124,226,255,.35);border-radius:10px;padding:6px 10px;font:700 12px/1.3 ui-monospace,Consolas,monospace;pointer-events:none;box-shadow:0 6px 20px rgba(0,0,0,.4)';document.body.appendChild(d);let frames=0,last=performance.now();function tick(now){if(!document.getElementById(id))return;frames++;if(now-last>=500){const fps=Math.round(frames*1000/(now-last));let vinfo='';const v=document.querySelector('video');if(v&&v.getVideoPlaybackQuality){const q=v.getVideoPlaybackQuality();vinfo=` | drop:${q.droppedVideoFrames}/${q.totalVideoFrames}`;}d.textContent=`${fps} FPS${vinfo}`;frames=0;last=now;}window.__klvFpsRaf=requestAnimationFrame(tick);}window.__klvFpsRaf=requestAnimationFrame(tick);})()");
                    }
                    break;

                case "printPdf":
                    if (page != null) page.ShowPrintUI(CoreWebView2PrintDialogKind.Browser);
                    break;

                case "exportCookies":
                    if (cur != null && Web(cur.Url) && Uri.TryCreate(cur.Url, UriKind.Absolute, out var cu))
                    {
                        var cookies = await shell.CoreWebView2.CookieManager.GetCookiesAsync(cu.GetLeftPart(UriPartial.Authority));
                        var dump = cookies.Select(c => new { c.Name, c.Domain, c.Path, c.IsHttpOnly, c.IsSecure, expires = c.Expires.ToString("O") }).ToList();
                        Clipboard.SetText(JsonSerializer.Serialize(dump, new JsonSerializerOptions { WriteIndented = true }));
                        Notify($"Метаданные cookies скопированы ({dump.Count}, без значений для безопасности).");
                    }
                    break;

                case "memoryStats":
                {
                    double wsMb = Math.Round(Process.GetCurrentProcess().WorkingSet64 / 1048576.0, 1);
                    int live = tabs.Count(t => t.View != null && !t.Asleep);
                    int asleep = tabs.Count(t => t.Asleep);
                    int parked = tabs.Count(t => t.Parked);
                    Notify($"RAM процесса: {wsMb} МБ · Вкладок: {tabs.Count} (активных {live}, спящих {asleep}, выгружено {parked})");
                    break;
                }

                case "openLogs":
                {
                    string logPath = Path.Combine(profile, "klever-errors.log");
                    if (!File.Exists(logPath)) { Notify("Лог ошибок пока пуст — всё чисто."); break; }
                    Process.Start(new ProcessStartInfo("notepad.exe", $"\"{logPath}\"") { UseShellExecute = true })?.Dispose();
                    break;
                }

                case "tabRename":
                    if (cur != null && arg.TryGetProperty("title", out var nt))
                    {
                        string newTitle = (nt.GetString() ?? "").Trim();
                        if (newTitle.Length > 0)
                        {
                            cur.Title = newTitle[..Math.Min(newTitle.Length, 120)];
                            Sync();
                        }
                    }
                    break;

                case "vpnClipboard":
                {
                    string clip = Clipboard.ContainsText() ? Clipboard.GetText().Trim() : "";
                    if (clip.Length == 0) { Notify("Буфер обмена пуст."); break; }
                    Ui("vpn");
                    await RefreshOrAddSubscription(clip, null);
                    break;
                }

                case "updateFilters":
                    _ = UpdateFilterListsAsync();
                    break;

                case "passkeyStatus":
                {
                    bool winHello = OperatingSystem.IsWindowsVersionAtLeast(10, 0, 18362);
                    Notify(winHello
                        ? "WebAuthn / Passkeys поддерживаются через системный Windows Hello / WebView2."
                        : "Требуется Windows 10 1903+ для платформенного Passkey-аутентификатора.");
                    break;
                }

                case "reopenClosed":
                    Reopen();
                    break;
            }
        }
        catch (Exception ex)
        {
            LogErr("power-action", ex);
            Notify("Ошибка выполнения команды: " + ex.Message);
        }
    }
}
