using System.Net;
using System.Text.Json;

namespace Klever;

sealed class FocusConfig
{
    public bool enabled { get; set; } = false;
    public int workMinutes { get; set; } = 25;
    public int breakMinutes { get; set; } = 5;
    public bool soundEnabled { get; set; } = true;
    public List<string> blockedDomains { get; set; } =
    [
        "youtube.com", "vk.com", "t.me", "discord.com", "twitch.tv", "reddit.com"
    ];

    public static FocusConfig Load(string path)
    {
        try
        {
            if (!File.Exists(path)) return new();
            var cfg = JsonSerializer.Deserialize<FocusConfig>(File.ReadAllText(path));
            if (cfg == null) return new();
            cfg.blockedDomains ??= [];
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
    FocusConfig focusCfg = new();
    bool focusActive = false;
    bool focusIsBreak = false;
    DateTime focusEndsUtc = DateTime.MinValue;
    DateTime focusPausedUntilUtc = DateTime.MinValue;
    string FocusFile => Path.Combine(profile, "focus.json");

    void InitFocusMode()
    {
        focusCfg = FocusConfig.Load(FocusFile);
    }

    void PublishFocusState()
    {
        int remainSec = 0;
        if (focusActive && focusEndsUtc > DateTime.UtcNow)
            remainSec = (int)Math.Ceiling((focusEndsUtc - DateTime.UtcNow).TotalSeconds);
        Send(new
        {
            focus = new
            {
                active = focusActive,
                isBreak = focusIsBreak,
                remainSec,
                workMinutes = focusCfg.workMinutes,
                breakMinutes = focusCfg.breakMinutes,
                soundEnabled = focusCfg.soundEnabled,
                blockedDomains = focusCfg.blockedDomains
            }
        });
    }

    bool ShouldFocusBlock(string url)
    {
        if (!focusActive || focusIsBreak) return false;
        if (DateTime.UtcNow < focusPausedUntilUtc) return false;
        if (focusEndsUtc <= DateTime.UtcNow) { focusActive = false; return false; }
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
        string host = uri.Host.ToLowerInvariant();
        if (host.StartsWith("www.")) host = host[4..];
        foreach (var raw in focusCfg.blockedDomains)
        {
            string d = raw.Trim().ToLowerInvariant();
            if (d.StartsWith("www.")) d = d[4..];
            if (d.Length == 0) continue;
            if (host == d || host.EndsWith("." + d, StringComparison.Ordinal))
                return true;
        }
        return false;
    }

    string BuildFocusBlockHtml(string blockedUrl)
    {
        int remain = Math.Max(0, (int)Math.Ceiling((focusEndsUtc - DateTime.UtcNow).TotalSeconds));
        string mm = (remain / 60).ToString("D2");
        string ss = (remain % 60).ToString("D2");
        string safeUrl = WebUtility.HtmlEncode(blockedUrl);
        return $$"""
        <!doctype html><html lang="ru"><meta charset="utf-8">
        <title>Режим фокуса — Клевер</title>
        <style>
        body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;
        font-family:"Segoe UI",system-ui,sans-serif;color:#eef2f9;
        background:radial-gradient(circle at 25% 20%,rgba(135,116,225,.28),transparent 45%),#0b0f18;}
        .card{max-width:460px;padding:34px 32px;border-radius:20px;text-align:center;
        background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);
        backdrop-filter:blur(16px);box-shadow:0 24px 64px rgba(0,0,0,.45);}
        .timer{font-size:54px;font-weight:800;letter-spacing:.04em;margin:10px 0 8px;color:#c4b5fd;}
        p{color:#a8b3c7;font-size:14.5px;line-height:1.5;margin:0 0 22px;}
        .btns{display:flex;gap:10px;justify-content:center;}
        button{padding:10px 18px;border-radius:11px;border:1px solid rgba(255,255,255,.15);
        background:rgba(255,255,255,.08);color:#fff;font-weight:600;cursor:pointer;}
        button.primary{background:#8774e1;border-color:transparent;}
        small{display:block;margin-top:14px;opacity:.55;font-size:11.5px;word-break:break-all;}
        </style>
        <div class="card">
          <div style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#93c5fd">Режим фокуса</div>
          <div class="timer">{{mm}}:{{ss}}</div>
          <p>Этот сайт временно приостановлен, чтобы вы не потеряли концентрацию. Осталось совсем немного!</p>
          <div class="btns">
            <button class="primary" onclick="history.back()">Вернуться к работе</button>
          </div>
          <small>{{safeUrl}}</small>
        </div></html>
        """;
    }

    void HandleFocus(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "get":
                PublishFocusState();
                break;

            case "start":
            {
                int w = arg.TryGetProperty("workMinutes", out var wm) && wm.TryGetInt32(out var wi) ? Math.Clamp(wi, 1, 180) : focusCfg.workMinutes;
                int b = arg.TryGetProperty("breakMinutes", out var bm) && bm.TryGetInt32(out var bi) ? Math.Clamp(bi, 1, 60) : focusCfg.breakMinutes;
                focusCfg.workMinutes = w;
                focusCfg.breakMinutes = b;
                focusCfg.Save(FocusFile);
                focusActive = true;
                focusIsBreak = false;
                focusPausedUntilUtc = DateTime.MinValue;
                focusEndsUtc = DateTime.UtcNow.AddMinutes(w);
                PublishFocusState();
                break;
            }

            case "pause5":
                focusPausedUntilUtc = DateTime.UtcNow.AddMinutes(5);
                PublishFocusState();
                break;

            case "stop":
                focusActive = false;
                focusIsBreak = false;
                focusEndsUtc = DateTime.MinValue;
                PublishFocusState();
                break;

            case "skip":
                if (!focusActive) return;
                focusIsBreak = !focusIsBreak;
                focusEndsUtc = DateTime.UtcNow.AddMinutes(focusIsBreak ? focusCfg.breakMinutes : focusCfg.workMinutes);
                PublishFocusState();
                break;

            case "addDomain":
            {
                string d = arg.TryGetProperty("domain", out var dEl) ? (dEl.GetString() ?? "").Trim().ToLowerInvariant() : "";
                if (d.StartsWith("http://") || d.StartsWith("https://"))
                {
                    if (Uri.TryCreate(d, UriKind.Absolute, out var u)) d = u.Host.ToLowerInvariant();
                }
                if (d.StartsWith("www.")) d = d[4..];
                if (d.Length > 2 && !focusCfg.blockedDomains.Contains(d))
                {
                    focusCfg.blockedDomains.Add(d);
                    focusCfg.Save(FocusFile);
                }
                PublishFocusState();
                break;
            }

            case "removeDomain":
            {
                string d = arg.TryGetProperty("domain", out var dEl) ? (dEl.GetString() ?? "").Trim().ToLowerInvariant() : "";
                focusCfg.blockedDomains.RemoveAll(x => x.Equals(d, StringComparison.OrdinalIgnoreCase));
                focusCfg.Save(FocusFile);
                PublishFocusState();
                break;
            }

            case "toggleSound":
                focusCfg.soundEnabled = !focusCfg.soundEnabled;
                focusCfg.Save(FocusFile);
                PublishFocusState();
                break;
        }
    }
}
