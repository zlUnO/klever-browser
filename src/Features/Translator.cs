using System.Collections.Concurrent;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;

namespace Klever;

sealed partial class Browser
{
    static readonly HttpClient sharedTransHttp = CreateTranslatorHttp();
    static readonly ConcurrentDictionary<string, (string text, string detected)> transCache = new();
    bool pageTransEnabled;
    bool pageTransImages;
    string pageTransSrc = "auto";
    string pageTransDst = "ru";

    static HttpClient CreateTranslatorHttp()
    {
        var handler = new SocketsHttpHandler
        {
            AutomaticDecompression = DecompressionMethods.All,
            UseProxy = true,
            PooledConnectionLifetime = TimeSpan.FromMinutes(5)
        };
        var client = new HttpClient(handler)
        {
            Timeout = TimeSpan.FromSeconds(12)
        };
        client.DefaultRequestHeaders.TryAddWithoutValidation(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        );
        client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json, text/plain, */*");
        return client;
    }

    static string DetectScriptLang(string text)
    {
        int cyr = 0, lat = 0;
        foreach (char ch in text)
        {
            if ((ch >= '\u0400' && ch <= '\u04FF') || ch == 'ё' || ch == 'Ё') cyr++;
            else if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')) lat++;
        }
        if (cyr > 0 && cyr >= lat) return "ru";
        if (lat > 0 && lat > cyr) return "en";
        return "auto";
    }

    static string NormalizeBaseLang(string code)
    {
        if (string.IsNullOrWhiteSpace(code)) return "auto";
        code = code.Trim().ToLowerInvariant();
        int dash = code.IndexOf('-');
        if (dash > 0) code = code[..dash];
        return code;
    }

    static string ClassifyTransError(Exception ex)
    {
        if (ex is TaskCanceledException || ex is TimeoutException)
            return "Таймаут сервиса перевода";
        if (ex is HttpRequestException hre)
        {
            if (hre.StatusCode == HttpStatusCode.TooManyRequests)
                return "Лимит запросов к сервису перевода (429)";
            if (hre.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized)
                return "Сервис перевода временно отклонил запрос";
            return "Нет соединения с сервисом перевода";
        }
        return "Не удалось связаться с сервисом перевода";
    }

    static async Task<(string text, string detected, bool ok)> TryGoogleGtxAsync(string text, string sl, string tl, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(5));
        string url = $"https://translate.googleapis.com/translate_a/single?client=gtx&sl={Uri.EscapeDataString(sl)}&tl={Uri.EscapeDataString(tl)}&dt=t&q={Uri.EscapeDataString(text)}";
        using var resp = await sharedTransHttp.GetAsync(url, cts.Token);
        resp.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync(cts.Token));
        var root = doc.RootElement;
        var sb = new StringBuilder();
        if (root.ValueKind == JsonValueKind.Array && root.GetArrayLength() > 0 && root[0].ValueKind == JsonValueKind.Array)
        {
            foreach (var part in root[0].EnumerateArray())
            {
                if (part.ValueKind == JsonValueKind.Array && part.GetArrayLength() > 0 && part[0].ValueKind == JsonValueKind.String)
                    sb.Append(part[0].GetString());
            }
        }
        string detected = root.ValueKind == JsonValueKind.Array && root.GetArrayLength() > 2 && root[2].ValueKind == JsonValueKind.String
            ? (root[2].GetString() ?? sl)
            : sl;
        string result = sb.ToString();
        return (result, detected, !string.IsNullOrWhiteSpace(result));
    }

    static async Task<(string text, string detected, bool ok)> TryGoogleClients5Async(string text, string sl, string tl, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(5));
        string url = $"https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl={Uri.EscapeDataString(sl)}&tl={Uri.EscapeDataString(tl)}&q={Uri.EscapeDataString(text)}";
        using var resp = await sharedTransHttp.GetAsync(url, cts.Token);
        resp.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync(cts.Token));
        var root = doc.RootElement;
        string result = "";
        string detected = sl;
        if (root.ValueKind == JsonValueKind.Array && root.GetArrayLength() > 0)
        {
            var first = root[0];
            if (first.ValueKind == JsonValueKind.String)
                result = first.GetString() ?? "";
            else if (first.ValueKind == JsonValueKind.Array && first.GetArrayLength() > 0 && first[0].ValueKind == JsonValueKind.String)
            {
                result = first[0].GetString() ?? "";
                if (first.GetArrayLength() > 1 && first[1].ValueKind == JsonValueKind.String)
                    detected = first[1].GetString() ?? sl;
            }
        }
        return (result, detected, !string.IsNullOrWhiteSpace(result));
    }

    static async Task<(string text, string detected, bool ok)> TryMyMemoryAsync(string text, string sl, string tl, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(5));
        string effectiveSl = NormalizeBaseLang(sl);
        if (effectiveSl == "auto")
        {
            string guessed = DetectScriptLang(text);
            effectiveSl = guessed == "auto" ? (NormalizeBaseLang(tl) == "ru" ? "en" : "ru") : guessed;
        }
        string effectiveTl = NormalizeBaseLang(tl);
        if (effectiveSl == effectiveTl)
            return (text, effectiveSl, true);

        string url = $"https://api.mymemory.translated.net/get?q={Uri.EscapeDataString(text)}&langpair={Uri.EscapeDataString(effectiveSl)}|{Uri.EscapeDataString(effectiveTl)}";
        using var resp = await sharedTransHttp.GetAsync(url, cts.Token);
        resp.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync(cts.Token));
        var root = doc.RootElement;
        if (root.TryGetProperty("responseStatus", out var stEl) && stEl.ValueKind == JsonValueKind.Number && stEl.GetInt32() == 429)
            throw new HttpRequestException("Rate limit", null, HttpStatusCode.TooManyRequests);
        string result = "";
        if (root.TryGetProperty("responseData", out var rd) && rd.ValueKind == JsonValueKind.Object &&
            rd.TryGetProperty("translatedText", out var tt) && tt.ValueKind == JsonValueKind.String)
        {
            result = tt.GetString() ?? "";
        }
        if (result.StartsWith("PLEASE SELECT TWO DISTINCT", StringComparison.OrdinalIgnoreCase))
            return (text, effectiveSl, true);
        return (result, effectiveSl, !string.IsNullOrWhiteSpace(result));
    }

    static async Task<(string text, string detected, bool ok)> TryLingvaAsync(string text, string sl, string tl, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(5));
        string effectiveSl = NormalizeBaseLang(sl);
        string effectiveTl = NormalizeBaseLang(tl);
        string url = $"https://lingva.ml/api/v1/{Uri.EscapeDataString(effectiveSl)}/{Uri.EscapeDataString(effectiveTl)}/{Uri.EscapeDataString(text)}";
        using var resp = await sharedTransHttp.GetAsync(url, cts.Token);
        resp.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync(cts.Token));
        var root = doc.RootElement;
        string result = root.TryGetProperty("translation", out var tr) && tr.ValueKind == JsonValueKind.String
            ? (tr.GetString() ?? "")
            : "";
        string detected = effectiveSl;
        if (root.TryGetProperty("info", out var info) && info.ValueKind == JsonValueKind.Object &&
            info.TryGetProperty("detectedSource", out var ds) && ds.ValueKind == JsonValueKind.String)
            detected = ds.GetString() ?? effectiveSl;
        return (result, detected, !string.IsNullOrWhiteSpace(result));
    }

    static async Task<(string text, string detected)> TranslateSingleAsync(string text, string sl, string tl, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(text)) return (text, sl);
        if (text.Length > 4500) text = text[..4500];
        string key = $"{sl}|{tl}|{text}";
        if (transCache.TryGetValue(key, out var hit)) return hit;

        Exception? lastErr = null;
        Func<string, string, string, CancellationToken, Task<(string text, string detected, bool ok)>>[] providers =
        [
            TryGoogleGtxAsync,
            TryGoogleClients5Async,
            TryMyMemoryAsync,
            TryLingvaAsync
        ];

        foreach (var provider in providers)
        {
            try
            {
                var (res, det, ok) = await provider(text, sl, tl, ct);
                if (ok && !string.IsNullOrWhiteSpace(res))
                {
                    if (transCache.Count > 512) transCache.Clear();
                    transCache[key] = (res, det);
                    return (res, det);
                }
            }
            catch (Exception ex)
            {
                lastErr = ex;
            }
        }

        throw lastErr ?? new HttpRequestException("All translation providers failed");
    }

    void HandleTranslate(JsonElement arg)
    {
        if (!arg.TryGetProperty("action", out var aEl)) return;
        string action = aEl.GetString() ?? "";
        switch (action)
        {
            case "quick":
            {
                string q = arg.TryGetProperty("text", out var tEl) ? tEl.GetString() ?? "" : "";
                string sl = arg.TryGetProperty("sl", out var sEl) ? sEl.GetString() ?? "auto" : "auto";
                string tl = arg.TryGetProperty("tl", out var dEl) ? dEl.GetString() ?? "ru" : "ru";
                _ = Task.Run(async () =>
                {
                    string normSl = NormalizeBaseLang(sl);
                    string normTl = NormalizeBaseLang(tl);
                    string scriptLang = DetectScriptLang(q);
                    if ((normSl == "auto" && scriptLang == normTl && scriptLang != "auto") || (normSl != "auto" && normSl == normTl))
                    {
                        string suggest = normTl == "ru" ? "en" : "ru";
                        string label = suggest == "en" ? "English" : "Русский";
                        Send(new
                        {
                            translateQuick = new
                            {
                                ok = true,
                                text = q,
                                detected = scriptLang != "auto" ? scriptLang : normTl,
                                original = q,
                                sameLang = true,
                                suggestTl = suggest,
                                note = $"Текст уже на языке цели — переключить на {label}?"
                            }
                        });
                        return;
                    }

                    try
                    {
                        var (res, det) = await TranslateSingleAsync(q, sl, tl);
                        Send(new { translateQuick = new { ok = true, text = res, detected = det, original = q } });
                    }
                    catch (Exception ex)
                    {
                        Send(new { translateQuick = new { ok = false, error = ClassifyTransError(ex) + "." } });
                    }
                });
                break;
            }
            case "pageToggle":
                pageTransEnabled = arg.TryGetProperty("enabled", out var en) && en.GetBoolean();
                pageTransImages = arg.TryGetProperty("images", out var im) && im.GetBoolean();
                pageTransSrc = arg.TryGetProperty("sl", out var slEl) ? slEl.GetString() ?? "auto" : "auto";
                pageTransDst = arg.TryGetProperty("tl", out var tlEl) ? tlEl.GetString() ?? "ru" : "ru";
                _ = ApplyPageTranslationAsync(pageTransEnabled, pageTransImages, pageTransSrc, pageTransDst);
                break;
            case "status":
                Send(new
                {
                    translateStatus = new
                    {
                        enabled = pageTransEnabled,
                        images = pageTransImages,
                        sl = pageTransSrc,
                        tl = pageTransDst,
                        hasVisionAi = !string.IsNullOrEmpty(aiCfg.apiKey) || aiCfg.provider == "ollama"
                    }
                });
                break;
        }
    }

    async Task ApplyPageTranslationAsync(bool enable, bool translateImages, string sl, string tl)
    {
        if (selected.View?.CoreWebView2 is not { } page || !Web(selected.Url))
        {
            Send(new { translateStatus = new { enabled = false, note = "Откройте веб-страницу для перевода." } });
            return;
        }

        if (!enable)
        {
            const string restoreJs = """
            (()=>{
              const st=window.__klvTrans;
              if(!st)return;
              if(st.obs)st.obs.disconnect();
              if(st.origNodes){for(const [n,v] of st.origNodes){try{n.nodeValue=v}catch{}}st.origNodes.clear()}
              if(st.origAttrs){for(const [el,map] of st.origAttrs){for(const [k,v] of Object.entries(map)){try{el.setAttribute(k,v)}catch{}}}st.origAttrs.clear()}
              window.__klvTrans=null;
            })()
            """;
            try { await page.ExecuteScriptAsync(restoreJs); } catch { }
            Send(new { translateStatus = new { enabled = false, images = translateImages, sl, tl, note = "" } });
            return;
        }

        string collectJs = $$"""
        (()=>{
          const st=window.__klvTrans||(window.__klvTrans={origNodes:new Map(),origAttrs:new Map(),nodes:[],attrs:[]});
          st.nodes=[];st.attrs=[];
          const skip=new Set(['SCRIPT','STYLE','NOSCRIPT','CODE','PRE','TEXTAREA','INPUT']);
          const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
          let n;const texts=[];const map=new Map();
          const addText=s=>{if(!map.has(s)){map.set(s,texts.length);texts.push(s)}return map.get(s)};
          while((n=walker.nextNode())&&texts.length<280){
            const p=n.parentElement;if(!p||skip.has(p.tagName))continue;
            const raw=n.nodeValue||'';const tr=raw.trim();
            if(tr.length<2||tr.length>600||!/[A-Za-zА-Яа-яЁё]/.test(tr))continue;
            if(!st.origNodes.has(n))st.origNodes.set(n,raw);
            st.nodes.push([n,addText(tr)]);
          }
          const attrNames={{(translateImages ? "['placeholder','title','alt','aria-label']" : "['placeholder','title','aria-label']")}};
          for(const el of document.querySelectorAll('[placeholder],[title],[aria-label]'{{(translateImages ? ",[alt]" : "")}})){
            for(const k of attrNames){
              if(!el.hasAttribute(k))continue;
              const v=(el.getAttribute(k)||'').trim();
              if(v.length<2||v.length>400)continue;
              if(!st.origAttrs.has(el))st.origAttrs.set(el,{});
              const m=st.origAttrs.get(el);if(!(k in m))m[k]=v;
              if(texts.length<340)st.attrs.push([el,k,addText(v)]);
            }
          }
          return JSON.stringify(texts);
        })()
        """;

        try
        {
            string raw = await page.ExecuteScriptAsync(collectJs);
            string json = JsonSerializer.Deserialize<string>(raw) ?? "[]";
            var items = JsonSerializer.Deserialize<List<string>>(json) ?? [];
            if (items.Count == 0)
            {
                Send(new { translateStatus = new { enabled = true, images = translateImages, sl, tl, note = "Текст для перевода не найден." } });
                return;
            }

            var translated = new string[items.Count];
            int realCount = 0;
            Exception? lastErr = null;
            const int chunkSize = 25;
            for (int i = 0; i < items.Count; i += chunkSize)
            {
                var slice = items.Skip(i).Take(chunkSize).Select(s => s.Replace("\n", " ")).ToList();
                string joined = string.Join("\n", slice);
                try
                {
                    var (outText, _) = await TranslateSingleAsync(joined, sl, tl);
                    var lines = outText.Split('\n');
                    for (int j = 0; j < slice.Count; j++)
                    {
                        string tLine = j < lines.Length ? lines[j].Trim() : "";
                        if (!string.IsNullOrWhiteSpace(tLine))
                        {
                            translated[i + j] = tLine;
                            realCount++;
                        }
                        else
                        {
                            translated[i + j] = slice[j];
                        }
                    }
                }
                catch (Exception ex)
                {
                    lastErr = ex;
                    for (int j = 0; j < slice.Count; j++)
                        translated[i + j] = slice[j];
                }
            }

            if (realCount == 0)
            {
                pageTransEnabled = false;
                string errMsg = lastErr != null ? ClassifyTransError(lastErr) : "Не удалось получить перевод";
                Send(new { translateStatus = new { enabled = false, images = translateImages, sl, tl, note = errMsg + " (переведено 0)." } });
                return;
            }

            string arrJson = JsonSerializer.Serialize(translated);
            string applyJs = $$"""
            (()=>{
              const st=window.__klvTrans;if(!st)return;
              const arr={{arrJson}};
              for(const [n,idx] of st.nodes){if(arr[idx])try{n.nodeValue=arr[idx];}catch{} }
              for(const [el,k,idx] of st.attrs){if(arr[idx])try{el.setAttribute(k,arr[idx]);}catch{} }
            })()
            """;
            await page.ExecuteScriptAsync(applyJs);
            Send(new
            {
                translateStatus = new
                {
                    enabled = true,
                    images = translateImages,
                    sl,
                    tl,
                    note = translateImages
                        ? $"Переведено фрагментов: {realCount} из {items.Count} (подписи изображений включены; для OCR картинок требуется Vision AI)."
                        : $"Переведено фрагментов: {realCount} из {items.Count}."
                }
            });
        }
        catch (Exception ex)
        {
            pageTransEnabled = false;
            Send(new { translateStatus = new { enabled = false, images = translateImages, sl, tl, note = ClassifyTransError(ex) + "." } });
        }
    }
}
