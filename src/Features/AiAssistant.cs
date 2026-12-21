using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace Klever;

sealed class AiConfig
{
    public string provider { get; set; } = "ollama"; // ollama | openai
    public string baseUrl { get; set; } = "http://localhost:11434";
    public string model { get; set; } = "llama3.2";
    public string apiKey { get; set; } = ""; // user-provided only, never hardcoded

    public static AiConfig Load(string path)
    {
        try
        {
            if (!File.Exists(path)) return new();
            var cfg = JsonSerializer.Deserialize<AiConfig>(File.ReadAllText(path)) ?? new();
            if (!string.IsNullOrEmpty(cfg.apiKey) && cfg.apiKey.StartsWith("dpapi:", StringComparison.Ordinal))
            {
                try
                {
                    byte[] enc = Convert.FromBase64String(cfg.apiKey["dpapi:".Length..]);
                    byte[]? dec = Browser.TryDpapiUnprotect(enc);
                    if (dec != null)
                    {
                        cfg.apiKey = Encoding.UTF8.GetString(dec);
                        System.Security.Cryptography.CryptographicOperations.ZeroMemory(dec);
                    }
                    else
                    {
                        cfg.apiKey = "";
                    }
                }
                catch { cfg.apiKey = ""; }
            }
            return cfg;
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
        string storedKey = apiKey;
        if (!string.IsNullOrEmpty(apiKey) && !apiKey.StartsWith("dpapi:", StringComparison.Ordinal))
        {
            byte[] raw = Encoding.UTF8.GetBytes(apiKey);
            try
            {
                byte[]? enc = Browser.TryDpapiProtect(raw);
                if (enc != null)
                    storedKey = "dpapi:" + Convert.ToBase64String(enc);
            }
            finally
            {
                System.Security.Cryptography.CryptographicOperations.ZeroMemory(raw);
            }
        }
        var diskCopy = new AiConfig
        {
            provider = provider,
            baseUrl = baseUrl,
            model = model,
            apiKey = storedKey
        };
        string tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(diskCopy, new JsonSerializerOptions { WriteIndented = true }));
        File.Move(tmp, path, true);
    }
}

sealed partial class Browser
{
    AiConfig aiCfg = new();
    bool aiBusy;
    string AiFile => Path.Combine(profile, "ai.json");

    static readonly HttpClient sharedAiHttp = new() { Timeout = TimeSpan.FromSeconds(90) };

    void InitAi() => aiCfg = AiConfig.Load(AiFile);

    void PublishAiState(string? reply = null, string? error = null, string? promptLabel = null)
    {
        Send(new
        {
            ai = new
            {
                provider = aiCfg.provider,
                baseUrl = aiCfg.baseUrl,
                model = aiCfg.model,
                hasKey = !string.IsNullOrEmpty(aiCfg.apiKey),
                busy = aiBusy,
                reply,
                error,
                promptLabel
            }
        });
    }

    void HandleAi(JsonElement arg)
    {
        if (!arg.TryGetProperty("action", out var aEl)) return;
        string action = aEl.GetString() ?? "";
        switch (action)
        {
            case "get":
                PublishAiState();
                break;
            case "save":
                string prov = arg.TryGetProperty("provider", out var pr) ? (pr.GetString() ?? "ollama") : aiCfg.provider;
                aiCfg.provider = prov == "openai" ? "openai" : "ollama";
                if (arg.TryGetProperty("baseUrl", out var bu))
                {
                    string u = (bu.GetString() ?? "").Trim().TrimEnd('/');
                    if (u.Length > 0 && Uri.TryCreate(u, UriKind.Absolute, out var parsed) && parsed.Scheme is "http" or "https")
                        aiCfg.baseUrl = u;
                }
                if (arg.TryGetProperty("model", out var md))
                {
                    string m = (md.GetString() ?? "").Trim();
                    if (m.Length > 0) aiCfg.model = m;
                }
                if (arg.TryGetProperty("apiKey", out var ak))
                {
                    string k = (ak.GetString() ?? "").Trim();
                    if (k != "__KEEP__") aiCfg.apiKey = k;
                }
                try { aiCfg.Save(AiFile); } catch (IOException) { }
                PublishAiState();
                break;
            case "ask":
                if (aiBusy) return;
                string mode = arg.TryGetProperty("mode", out var mo) ? (mo.GetString() ?? "chat") : "chat";
                string question = arg.TryGetProperty("question", out var qEl) ? (qEl.GetString() ?? "").Trim() : "";
                _ = RunAiQueryAsync(mode, question);
                break;
        }
    }

    async Task RunAiQueryAsync(string mode, string question)
    {
        aiBusy = true;
        string label = mode switch
        {
            "summary" => "Резюме страницы",
            "translate" => "Перевод выделенного",
            "explain" => "Объяснить проще",
            _ => question.Length > 0 ? question : "Запрос"
        };
        PublishAiState(promptLabel: label);

        try
        {
            string pageText = "";
            string selectionText = "";
            if (selected.View?.CoreWebView2 is { } page && Web(selected.Url))
            {
                try
                {
                    string selRaw = await page.ExecuteScriptAsync("(window.getSelection()?.toString()||'').slice(0,6000)");
                    selectionText = JsonSerializer.Deserialize<string>(selRaw) ?? "";
                }
                catch { }
                if (mode is "summary" or "explain" or "chat")
                {
                    try
                    {
                        string txtRaw = await page.ExecuteScriptAsync("((document.body?.innerText||'').replace(/\\s+/g,' ').trim()).slice(0,12000)");
                        pageText = JsonSerializer.Deserialize<string>(txtRaw) ?? "";
                    }
                    catch { }
                }
            }

            string userPrompt = mode switch
            {
                "summary" => $"Сделай краткое и понятное резюме этой веб-страницы (5-7 пунктов на русском языке):\n\n{pageText}",
                "translate" => string.IsNullOrWhiteSpace(selectionText)
                    ? "Пользователь не выделил текст. Попроси выделить фрагмент на странице."
                    : $"Переведи этот фрагмент на русский язык, сохраняя смысл:\n\n{selectionText}",
                "explain" => $"Объясни простым и понятным языком (на русском) основную суть:\n\n{(string.IsNullOrWhiteSpace(selectionText) ? pageText : selectionText)}",
                _ => string.IsNullOrWhiteSpace(pageText)
                    ? question
                    : $"Контекст текущей страницы ({selected.Url}):\n{pageText[..Math.Min(pageText.Length, 8000)]}\n\nВопрос пользователя: {question}"
            };

            string answer;
            if (aiCfg.provider == "openai")
                answer = await CallOpenAiCompatAsync(userPrompt);
            else
                answer = await CallOllamaAsync(userPrompt);

            PublishAiState(reply: answer, promptLabel: label);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            string hint = aiCfg.provider == "ollama"
                ? $"Не удалось подключиться к Ollama ({aiCfg.baseUrl}). Убедитесь, что Ollama запущена."
                : $"Ошибка соединения с API ({aiCfg.baseUrl}). Проверьте URL, ключ и интернет.";
            PublishAiState(error: hint, promptLabel: label);
        }
        catch (Exception ex)
        {
            PublishAiState(error: "Ошибка AI: " + ex.Message, promptLabel: label);
        }
        finally
        {
            aiBusy = false;
            if (!exiting && !IsDisposed) PublishAiState();
        }
    }

    async Task<string> CallOllamaAsync(string prompt)
    {
        string url = aiCfg.baseUrl.TrimEnd('/') + "/api/chat";
        var payload = new
        {
            model = aiCfg.model,
            stream = false,
            messages = new[]
            {
                new { role = "system", content = "Ты встроенный помощник браузера Клевер. Отвечай кратко, точно и по делу на русском языке." },
                new { role = "user", content = prompt }
            }
        };
        using var req = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json")
        };
        using var resp = await sharedAiHttp.SendAsync(req);
        if (!resp.IsSuccessStatusCode)
            throw new InvalidOperationException($"Ollama вернула HTTP {(int)resp.StatusCode}. Проверьте имя модели «{aiCfg.model}».");
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        if (doc.RootElement.TryGetProperty("message", out var msg) && msg.TryGetProperty("content", out var cnt))
            return cnt.GetString() ?? "";
        return "Пустой ответ от Ollama.";
    }

    async Task<string> CallOpenAiCompatAsync(string prompt)
    {
        string root = aiCfg.baseUrl.TrimEnd('/');
        string url = root.EndsWith("/v1", StringComparison.OrdinalIgnoreCase)
            ? root + "/chat/completions"
            : root + "/v1/chat/completions";
        var payload = new
        {
            model = aiCfg.model,
            messages = new[]
            {
                new { role = "system", content = "Ты встроенный помощник браузера Клевер. Отвечай кратко, точно и по делу на русском языке." },
                new { role = "user", content = prompt }
            }
        };
        using var req = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json")
        };
        if (!string.IsNullOrEmpty(aiCfg.apiKey))
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", aiCfg.apiKey);
        using var resp = await sharedAiHttp.SendAsync(req);
        if (!resp.IsSuccessStatusCode)
            throw new InvalidOperationException($"API вернул HTTP {(int)resp.StatusCode}.");
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        if (doc.RootElement.TryGetProperty("choices", out var ch) && ch.ValueKind == JsonValueKind.Array && ch.GetArrayLength() > 0)
        {
            var first = ch[0];
            if (first.TryGetProperty("message", out var msg) && msg.TryGetProperty("content", out var cnt))
                return cnt.GetString() ?? "";
        }
        return "Пустой ответ от API.";
    }
}
