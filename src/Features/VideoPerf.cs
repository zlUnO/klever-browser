using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Klever;

sealed partial class Browser
{
    string BuildVideoBrowserArgs()
    {
        // Always keep Widevine/PlayReady EME hardware DRM enabled via WebView2 Edge Runtime.
        if (prefs.videoSmoothMode == "off") return "";
        return " --enable-gpu-rasterization --enable-zero-copy --enable-hardware-overlays=single-fullscreen";
    }

    void HandleVideoPerf(JsonElement arg)
    {
        if (!arg.TryGetProperty("action", out var aEl)) return;
        string action = aEl.GetString() ?? "";
        switch (action)
        {
            case "get":
                SendVideoPerfState();
                break;
            case "set":
                if (arg.TryGetProperty("mode", out var mEl) && mEl.ValueKind == JsonValueKind.String)
                {
                    string m = mEl.GetString() ?? "auto";
                    prefs.videoSmoothMode = m is "auto" or "on" or "off" ? m : "auto";
                }
                if (arg.TryGetProperty("codec", out var cEl) && cEl.ValueKind == JsonValueKind.String)
                {
                    string c = cEl.GetString() ?? "auto";
                    prefs.videoCodecPref = c is "auto" or "h264" ? c : "auto";
                }
                if (arg.TryGetProperty("maxRes", out var rEl) && rEl.TryGetInt32(out int mr))
                    prefs.videoMaxRes = mr is 0 or 720 or 1080 or 1440 ? mr : 0;
                if (arg.TryGetProperty("autoStepDown", out var sEl) && (sEl.ValueKind is JsonValueKind.True or JsonValueKind.False))
                    prefs.videoAutoStepDown = sEl.GetBoolean();
                if (arg.TryGetProperty("gpuLayer", out var gEl) && (gEl.ValueKind is JsonValueKind.True or JsonValueKind.False))
                    prefs.videoGpuLayer = gEl.GetBoolean();
                Dirty();
                SendVideoPerfState();
                _ = ApplyVideoPerfToAllTabsAsync();
                break;
        }
    }

    void SendVideoPerfState()
    {
        Send(new
        {
            videoPerfState = new
            {
                mode = prefs.videoSmoothMode,
                codec = prefs.videoCodecPref,
                maxRes = prefs.videoMaxRes,
                autoStepDown = prefs.videoAutoStepDown,
                gpuLayer = prefs.videoGpuLayer
            }
        });
    }

    async Task ApplyVideoPerfToAllTabsAsync()
    {
        foreach (var t in tabs)
        {
            if (t.View?.CoreWebView2 is { } page && Web(t.Url))
                await InjectVideoPerfAsync(t, page, t.Url);
        }
    }

    async Task InjectVideoPerfAsync(Tab t, CoreWebView2 page, string url)
    {
        if (prefs.videoSmoothMode == "off")
        {
            const string offJs = "(()=>{document.getElementById('__kleverVideoPerf')?.remove();if(window.__klvVidTimer){clearInterval(window.__klvVidTimer);window.__klvVidTimer=0;}delete window.__klvVidCfg;})()";
            try { await page.ExecuteScriptAsync(offJs); } catch { }
            return;
        }

        string cfgJson = JsonSerializer.Serialize(new
        {
            h264 = prefs.videoCodecPref == "h264",
            maxRes = prefs.videoMaxRes,
            autoStepDown = prefs.videoAutoStepDown,
            gpuLayer = prefs.videoGpuLayer
        });

        string css = prefs.videoGpuLayer
            ? "video{transform:translateZ(0)!important;will-change:transform!important;backface-visibility:hidden!important}"
            : "";
        string cssJson = JsonSerializer.Serialize(css);

        string js =
            "(()=>{" +
            $"const cfg={cfgJson};" +
            "window.__klvVidCfg=cfg;" +
            "let st=document.getElementById('__kleverVideoPerf');" +
            $"const css={cssJson};" +
            "if(css){if(!st){st=document.createElement('style');st.id='__kleverVideoPerf';(document.head||document.documentElement).append(st);}st.textContent=css;}else if(st){st.remove();}" +
            "if(cfg.h264&&!window.__klvH264Hooked){" +
            "window.__klvH264Hooked=true;" +
            "const block=/\\b(av01|av1|vp09|vp9)\\b/i;" +
            "if(window.MediaSource&&MediaSource.isTypeSupported){" +
            "const orig=MediaSource.isTypeSupported.bind(MediaSource);" +
            "MediaSource.isTypeSupported=t=>block.test(String(t))?false:orig(t);" +
            "}" +
            "const origCan=HTMLMediaElement.prototype.canPlayType;" +
            "HTMLMediaElement.prototype.canPlayType=function(t){return block.test(String(t))?'':origCan.call(this,t);};" +
            "}" +
            "const applyYtRes=res=>{" +
            "try{const mp=document.getElementById('movie_player');" +
            "if(!mp||typeof mp.setPlaybackQualityRange!=='function')return false;" +
            "const map={720:'hd720',1080:'hd1080',1440:'hd1440',2160:'hd2160'};" +
            "const q=map[res];if(!q)return false;" +
            "mp.setPlaybackQualityRange(q,q);return true;}catch{return false;}" +
            "};" +
            "if(cfg.maxRes>0)applyYtRes(cfg.maxRes);" +
            "if(!window.__klvFsHooked){" +
            "window.__klvFsHooked=true;" +
            "document.addEventListener('fullscreenchange',()=>{" +
            "try{const heavy=!!(document.fullscreenElement&&document.querySelector('video'));" +
            "window.chrome?.webview?.postMessage({videoHeavy:heavy});}catch{}" +
            "});" +
            "}" +
            "if(window.__klvVidTimer){clearInterval(window.__klvVidTimer);window.__klvVidTimer=0;}" +
            "let prevDrop=0,prevTot=0,badStreak=0,warned=false;" +
            "const order=['hd2160','hd1440','hd1080','hd720','large'];" +
            "window.__klvVidTimer=setInterval(()=>{" +
            "try{const c=window.__klvVidCfg;if(!c)return;" +
            "const v=document.querySelector('video');" +
            "if(!v||v.paused||v.ended||typeof v.getVideoPlaybackQuality!=='function')return;" +
            "const q=v.getVideoPlaybackQuality();" +
            "const dDrop=q.droppedVideoFrames-prevDrop;const dTot=q.totalVideoFrames-prevTot;" +
            "prevDrop=q.droppedVideoFrames;prevTot=q.totalVideoFrames;" +
            "if(c.maxRes>0)applyYtRes(c.maxRes);" +
            "if(!c.autoStepDown||dTot<6)return;" +
            "const rate=dDrop/dTot;" +
            "if(rate>0.12){badStreak++;if(badStreak>=2){badStreak=0;" +
            "const mp=document.getElementById('movie_player');" +
            "if(mp&&typeof mp.getPlaybackQuality==='function'&&typeof mp.setPlaybackQualityRange==='function'){" +
            "const cur=mp.getPlaybackQuality();const idx=order.indexOf(cur);" +
            "if(idx>=0&&idx<order.length-1){const nxt=order[idx+1];mp.setPlaybackQualityRange(nxt,nxt);" +
            "if(!warned){warned=true;window.chrome?.webview?.postMessage({videoToast:'Снижено качество видео для плавности ('+nxt+')'});}}" +
            "}else if(!warned){warned=true;window.chrome?.webview?.postMessage({videoToast:'Замечены просадки кадров — попробуйте 1080p или кодек H.264'});}" +
            "}}else{badStreak=0;}" +
            "}catch{}" +
            "},3000);" +
            "})()";

        try { await page.ExecuteScriptAsync(js); } catch { }
    }

    const string EarlyH264Script =
        "(()=>{" +
        "if(window.__klvH264Hooked)return;window.__klvH264Hooked=true;" +
        "const block=/\\b(av01|av1|vp09|vp9)\\b/i;" +
        "if(window.MediaSource&&MediaSource.isTypeSupported){" +
        "const orig=MediaSource.isTypeSupported.bind(MediaSource);" +
        "MediaSource.isTypeSupported=t=>block.test(String(t))?false:orig(t);" +
        "}" +
        "const origCan=HTMLMediaElement.prototype.canPlayType;" +
        "HTMLMediaElement.prototype.canPlayType=function(t){return block.test(String(t))?'':origCan.call(this,t);};" +
        "})()";

    void OnVideoPageMessage(CoreWebView2WebMessageReceivedEventArgs ev)
    {
        try
        {
            string raw = ev.WebMessageAsJson;
            if (string.IsNullOrEmpty(raw) || raw.Length > 1024) return;
            if (!raw.Contains("videoHeavy") && !raw.Contains("videoToast")) return;
            using var doc = JsonDocument.Parse(raw);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return;
            if (root.TryGetProperty("videoHeavy", out var hv) && (hv.ValueKind is JsonValueKind.True or JsonValueKind.False))
                Send(new { videoHeavy = hv.GetBoolean() });
            if (root.TryGetProperty("videoToast", out var tv) && tv.ValueKind == JsonValueKind.String)
                Notify(tv.GetString() ?? "");
        }
        catch { }
    }
}
