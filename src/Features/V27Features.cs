using System.Text.Json;

namespace Klever;

sealed class WorkspaceItem
{
    public string id { get; set; } = "default";
    public string name { get; set; } = "Основное";
    public string color { get; set; } = "#8774e1";
    public string icon { get; set; } = "home";
}

sealed class WorkspacesConfig
{
    public string activeId { get; set; } = "default";
    public List<WorkspaceItem> items { get; set; } = DefaultItems();

    public static List<WorkspaceItem> DefaultItems() =>
    [
        new() { id = "default", name = "Основное", color = "#8774e1", icon = "home" },
        new() { id = "study", name = "Учёба", color = "#3b82f6", icon = "bookOpen" },
        new() { id = "code", name = "Код", color = "#10b981", icon = "code" },
        new() { id = "games", name = "Игры", color = "#f43f5e", icon = "game" },
        new() { id = "personal", name = "Личное", color = "#f59e0b", icon = "briefcase" }
    ];

    public static WorkspacesConfig Load(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                var cfg = JsonSerializer.Deserialize<WorkspacesConfig>(File.ReadAllText(path));
                if (cfg != null && cfg.items.Count > 0)
                {
                    if (!cfg.items.Any(w => w.id == "default"))
                        cfg.items.Insert(0, new() { id = "default", name = "Основное", color = "#8774e1", icon = "home" });
                    if (!cfg.items.Any(w => w.id == cfg.activeId))
                        cfg.activeId = "default";
                    return cfg;
                }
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
        Directory.CreateDirectory(Path.GetDirectoryName(path) ?? ".");
        string tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        File.Move(tmp, path, true);
    }
}

sealed partial class Browser
{
    WorkspacesConfig wsCfg = new();
    string WorkspacesFile => Path.Combine(profile, "workspaces.json");

    void InitV27()
    {
        wsCfg = WorkspacesConfig.Load(WorkspacesFile);
        InitAi();
    }

    void PublishWorkspaces()
    {
        Send(new
        {
            workspaces = new
            {
                activeId = wsCfg.activeId,
                items = wsCfg.items
            }
        });
    }

    void HandleV27(JsonElement arg)
    {
        if (!arg.TryGetProperty("action", out var aEl)) return;
        string action = aEl.GetString() ?? "";
        switch (action)
        {
            case "wsGet":
                PublishWorkspaces();
                break;
            case "wsSwitch":
            {
                string id = arg.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "default" : "default";
                if (!wsCfg.items.Any(w => w.id == id)) id = "default";
                wsCfg.activeId = id;
                try { wsCfg.Save(WorkspacesFile); } catch (IOException) { }
                // If current tab isn't in this workspace, switch to first matching tab or leave visible
                var match = tabs.FirstOrDefault(t => (string.IsNullOrEmpty(t.WsId) ? "default" : t.WsId) == id);
                if (match != null && match != selected) SelectTab(match);
                PublishWorkspaces();
                Sync();
                break;
            }
            case "wsAdd":
            {
                string name = arg.TryGetProperty("name", out var nEl) ? (nEl.GetString() ?? "").Trim() : "";
                if (name.Length == 0) return;
                string color = arg.TryGetProperty("color", out var cEl) ? (cEl.GetString() ?? "#8774e1") : "#8774e1";
                string icon = arg.TryGetProperty("icon", out var iEl) ? (iEl.GetString() ?? "layers") : "layers";
                var item = new WorkspaceItem
                {
                    id = "ws-" + Guid.NewGuid().ToString("N")[..8],
                    name = name.Length > 28 ? name[..28] : name,
                    color = color,
                    icon = icon
                };
                wsCfg.items.Add(item);
                try { wsCfg.Save(WorkspacesFile); } catch (IOException) { }
                PublishWorkspaces();
                break;
            }
            case "wsUpdate":
            {
                string id = arg.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "" : "";
                var item = wsCfg.items.FirstOrDefault(w => w.id == id);
                if (item == null) return;
                if (arg.TryGetProperty("name", out var nEl) && (nEl.GetString() ?? "").Trim() is { Length: > 0 } nm)
                    item.name = nm.Length > 28 ? nm[..28] : nm;
                if (arg.TryGetProperty("color", out var cEl) && (cEl.GetString() ?? "").Trim() is { Length: > 0 } cl)
                    item.color = cl;
                if (arg.TryGetProperty("icon", out var iEl) && (iEl.GetString() ?? "").Trim() is { Length: > 0 } ic)
                    item.icon = ic;
                try { wsCfg.Save(WorkspacesFile); } catch (IOException) { }
                PublishWorkspaces();
                break;
            }
            case "wsDelete":
            {
                string id = arg.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "" : "";
                if (id == "default" || id.Length == 0) return;
                wsCfg.items.RemoveAll(w => w.id == id);
                foreach (var t in tabs)
                    if (t.WsId == id) t.WsId = "default";
                if (wsCfg.activeId == id) wsCfg.activeId = "default";
                try { wsCfg.Save(WorkspacesFile); } catch (IOException) { }
                PublishWorkspaces();
                Sync();
                Dirty();
                break;
            }
            case "wsMoveTab":
            {
                if (!arg.TryGetProperty("tabId", out var tidEl)) return;
                var tab = tabs.Find(t => t.Id == tidEl.GetInt32());
                if (tab == null) return;
                string wsId = arg.TryGetProperty("wsId", out var wEl) ? wEl.GetString() ?? "default" : "default";
                if (!wsCfg.items.Any(w => w.id == wsId)) wsId = "default";
                tab.WsId = wsId;
                Sync();
                Dirty();
                break;
            }
            case "media":
                _ = HandleMediaControlAsync(arg.Clone());
                break;
            case "readerExtract":
                _ = ExtractReaderArticleAsync();
                break;
            case "crashReload":
                if (arg.TryGetProperty("tabId", out var cid) && tabs.Find(t => t.Id == cid.GetInt32()) is Tab ct)
                {
                    if (ct.View?.CoreWebView2 is { } pg) pg.Reload();
                    else if (Web(ct.Url)) Navigate(ct, ct.Url);
                }
                break;
            case "crashRestore":
                Reopen();
                break;
        }
    }

    async Task HandleMediaControlAsync(JsonElement arg)
    {
        string op = arg.TryGetProperty("op", out var oEl) ? oEl.GetString() ?? "" : "";
        Tab? target = selected;
        if (arg.TryGetProperty("tabId", out var tidEl))
            target = tabs.Find(t => t.Id == tidEl.GetInt32()) ?? selected;
        if (target?.View?.CoreWebView2 is not { } page) return;

        if (op == "mute")
        {
            target.Muted = !target.Muted;
            page.IsMuted = target.Muted;
            Sync();
            return;
        }

        string js = op switch
        {
            "playPause" => "(()=>{const m=document.querySelector('video,audio');if(!m)return 'none';if(m.paused)m.play().catch(()=>{});else m.pause();return m.paused?'paused':'playing'})()",
            "seekBack" => "(()=>{const m=document.querySelector('video,audio');if(!m)return 'none';m.currentTime=Math.max(0,(m.currentTime||0)-10);return 'ok'})()",
            "seekFwd" => "(()=>{const m=document.querySelector('video,audio');if(!m)return 'none';m.currentTime=Math.min(m.duration||1e9,(m.currentTime||0)+10);return 'ok'})()",
            "pip" => "(async()=>{const v=Array.from(document.querySelectorAll('video')).sort((a,b)=>(b.clientWidth*b.clientHeight)-(a.clientWidth*a.clientHeight))[0];if(!v)return 'no-video';if(document.pictureInPictureElement===v){await document.exitPictureInPicture();return 'exit'}if(v.disablePictureInPicture)v.disablePictureInPicture=false;await v.requestPictureInPicture();return 'ok'})()",
            _ => "null"
        };
        try
        {
            string res = await page.ExecuteScriptAsync(js);
            if (op == "pip" && res.Contains("no-video")) Notify("Видео для режима «Картинка в картинке» не найдено.");
            else if (op == "pip" && res.Contains("ok")) Notify("Режим «Картинка в картинке» включён.");
        }
        catch { Notify("Не удалось управлять медиа на этой странице."); }
    }

    async Task ExtractReaderArticleAsync()
    {
        if (selected.View?.CoreWebView2 is not { } page || !Web(selected.Url))
        {
            Send(new { reader = new { error = "Откройте веб-страницу со статьёй." } });
            return;
        }

        const string script = """
        (()=>{
          const root = document.querySelector('article, main, [role="main"]') || document.body;
          if (!root) return JSON.stringify({ error: 'Контент не найден' });
          const title = (document.querySelector('h1')?.innerText || document.title || '').trim().slice(0, 200);
          const blocks = [];
          const nodes = root.querySelectorAll('h1,h2,h3,p,blockquote,li,pre,img');
          let count = 0;
          for (const el of nodes) {
            if (count > 220) break;
            if (el.closest('nav,footer,header,aside,.sidebar,.comments,.ad')) continue;
            const tag = el.tagName.toLowerCase();
            if (tag === 'img') {
              const src = el.currentSrc || el.src || '';
              if (/^https?:\/\//i.test(src) && (el.naturalWidth === 0 || el.naturalWidth >= 220)) {
                blocks.push({ t: 'img', src, alt: (el.alt || '').slice(0, 140) });
                count++;
              }
              continue;
            }
            const txt = (el.innerText || '').replace(/\s+/g, ' ').trim();
            if (txt.length < (tag === 'p' ? 20 : 3)) continue;
            if (tag === 'h1' && txt === title) continue;
            blocks.push({ t: tag, text: txt.slice(0, 3000) });
            count++;
          }
          return JSON.stringify({
            title,
            url: location.href,
            host: location.hostname,
            blocks
          });
        })()
        """;

        try
        {
            string raw = await page.ExecuteScriptAsync(script);
            string inner = JsonSerializer.Deserialize<string>(raw) ?? "{}";
            using var doc = JsonDocument.Parse(inner);
            Send(new { reader = doc.RootElement.Clone() });
        }
        catch
        {
            Send(new { reader = new { error = "Не удалось извлечь текст статьи." } });
        }
    }
}
