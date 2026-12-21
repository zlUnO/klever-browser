using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Klever;

// Local loopback-only JSON/MCP bridge for AI coding agents (Codex, Claude Code, Antigravity)
sealed partial class Browser
{
    HttpListener? agentBridge;
    string agentBridgeToken = "";
    int agentBridgePort;
    CancellationTokenSource? agentBridgeCts;

    string AgentInfoFile => Path.Combine(profile, "agent-bridge.json");

    internal void StartAgentBridge(int preferredPort = 0)
    {
        if (agentBridge != null) return;
        try
        {
            agentBridgeToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
            int port = preferredPort > 0 ? preferredPort : FindFreeLoopbackPort();
            var listener = new HttpListener();
            listener.Prefixes.Add($"http://127.0.0.1:{port}/");
            listener.Start();
            agentBridge = listener;
            agentBridgePort = port;
            agentBridgeCts = new CancellationTokenSource();

            Directory.CreateDirectory(profile);
            File.WriteAllText(AgentInfoFile, JsonSerializer.Serialize(new
            {
                host = "127.0.0.1",
                port,
                token = agentBridgeToken,
                version = CurrentAppVersion,
                pid = Environment.ProcessId
            }, new JsonSerializerOptions { WriteIndented = true }));

            _ = Task.Run(() => RunAgentBridgeLoopAsync(listener, agentBridgeCts.Token));
        }
        catch (Exception ex) when (ex is HttpListenerException or IOException or UnauthorizedAccessException)
        {
            StartupLog("[agent-bridge] start failed: " + ex.Message);
        }
    }

    internal void StopAgentBridge()
    {
        try
        {
            agentBridgeCts?.Cancel();
            agentBridge?.Stop();
            agentBridge?.Close();
            agentBridge = null;
            if (File.Exists(AgentInfoFile)) File.Delete(AgentInfoFile);
        }
        catch (Exception ex) { LogErr("agent-bridge", ex); }
    }

    static int FindFreeLoopbackPort()
    {
        using var sock = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0);
        sock.Start();
        int p = ((IPEndPoint)sock.LocalEndpoint).Port;
        sock.Stop();
        return p;
    }

    async Task RunAgentBridgeLoopAsync(HttpListener listener, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested && listener.IsListening)
        {
            HttpListenerContext ctx;
            try { ctx = await listener.GetContextAsync(); }
            catch { break; }
            _ = HandleAgentHttpAsync(ctx);
        }
    }

    async Task HandleAgentHttpAsync(HttpListenerContext ctx)
    {
        var req = ctx.Request;
        var res = ctx.Response;
        res.ContentType = "application/json; charset=utf-8";

        try
        {
            // Strict 127.0.0.1 + bearer token guard
            if (req.RemoteEndPoint?.Address == null || !IPAddress.IsLoopback(req.RemoteEndPoint.Address))
            {
                await WriteJsonAsync(res, 403, new { ok = false, error = "loopback_only" });
                return;
            }
            string reqHost = (req.Url?.Host ?? "").ToLowerInvariant();
            if (reqHost != "127.0.0.1" && reqHost != "localhost" && reqHost != "::1")
            {
                await WriteJsonAsync(res, 403, new { ok = false, error = "invalid_host" });
                return;
            }
            string auth = req.Headers["Authorization"] ?? "";
            string tok = req.Headers["X-Klever-Token"] ?? "";
            if (tok.Length == 0 && auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                tok = auth[7..].Trim();
            if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(tok), Encoding.UTF8.GetBytes(agentBridgeToken)))
            {
                await WriteJsonAsync(res, 401, new { ok = false, error = "invalid_token" });
                return;
            }

            string path = (req.Url?.AbsolutePath ?? "/").TrimEnd('/').ToLowerInvariant();
            string body = "";
            if (req.HasEntityBody)
            {
                using var sr = new StreamReader(req.InputStream, Encoding.UTF8);
                body = await sr.ReadToEndAsync();
            }
            JsonElement json = default;
            if (!string.IsNullOrWhiteSpace(body))
            {
                using var doc = JsonDocument.Parse(body);
                json = doc.RootElement.Clone();
            }

            object payload = path switch
            {
                "" or "/status" => new { ok = true, version = CurrentAppVersion, port = agentBridgePort, tabCount = tabs.Count, activeUrl = selected?.Url ?? "" },
                "/tabs" => await DispatchOnUiAsync(() => new
                {
                    ok = true,
                    tabs = tabs.Select((t, i) => new { index = i, id = t.Id, title = t.Title, url = t.Url, active = t == selected }).ToArray()
                }),
                "/open" => await DispatchOnUiAsync(() =>
                {
                    string url = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("url", out var u) ? u.GetString() ?? "about:blank" : "about:blank";
                    NewTab(url);
                    return (object)new { ok = true, opened = url };
                }),
                "/dom-read" => await ReadDomSnapshotAsync(),
                "/click" => await ExecuteAgentClickAsync(json),
                "/type" => await ExecuteAgentTypeAsync(json),
                "/screenshot" => await CaptureAgentScreenshotAsync(),
                _ => new { ok = false, error = "unknown_endpoint", path }
            };

            await WriteJsonAsync(res, 200, payload);
        }
        catch (Exception ex)
        {
            await WriteJsonAsync(res, 500, new { ok = false, error = ex.Message });
        }
    }

    Task<object> DispatchOnUiAsync(Func<object> fn)
    {
        var tcs = new TaskCompletionSource<object>();
        try
        {
            BeginInvoke(() =>
            {
                try { tcs.SetResult(fn()); }
                catch (Exception ex) { tcs.SetException(ex); }
            });
        }
        catch (Exception ex) { tcs.SetException(ex); }
        return tcs.Task;
    }

    async Task<object> ReadDomSnapshotAsync()
    {
        var tcs = new TaskCompletionSource<object>();
        BeginInvoke(async () =>
        {
            try
            {
                if (selected?.View?.CoreWebView2 == null)
                {
                    tcs.SetResult(new { ok = false, error = "no_active_webview" });
                    return;
                }
                const string script = "(() => ({ title: document.title, url: location.href, text: (document.body?.innerText || '').slice(0, 6000) }))()";
                string raw = await selected.View.CoreWebView2.ExecuteScriptAsync(script);
                tcs.SetResult(new { ok = true, snapshot = JsonSerializer.Deserialize<JsonElement>(raw) });
            }
            catch (Exception ex) { tcs.SetResult(new { ok = false, error = ex.Message }); }
        });
        return await tcs.Task;
    }

    async Task<object> ExecuteAgentClickAsync(JsonElement json)
    {
        string sel = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("selector", out var s) ? s.GetString() ?? "" : "";
        if (sel.Length == 0) return new { ok = false, error = "missing_selector" };
        string selJson = JsonSerializer.Serialize(sel);
        var tcs = new TaskCompletionSource<object>();
        BeginInvoke(async () =>
        {
            try
            {
                if (selected?.View?.CoreWebView2 == null) { tcs.SetResult(new { ok = false, error = "no_active_webview" }); return; }
                string raw = await selected.View.CoreWebView2.ExecuteScriptAsync($"(() => {{ const el = document.querySelector({selJson}); if (!el) return false; el.click(); return true; }})()");
                tcs.SetResult(new { ok = raw == "true", selector = sel });
            }
            catch (Exception ex) { tcs.SetResult(new { ok = false, error = ex.Message }); }
        });
        return await tcs.Task;
    }

    async Task<object> ExecuteAgentTypeAsync(JsonElement json)
    {
        string sel = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("selector", out var s) ? s.GetString() ?? "" : "";
        string text = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("text", out var t) ? t.GetString() ?? "" : "";
        if (sel.Length == 0) return new { ok = false, error = "missing_selector" };
        string selJson = JsonSerializer.Serialize(sel);
        string txtJson = JsonSerializer.Serialize(text);
        var tcs = new TaskCompletionSource<object>();
        BeginInvoke(async () =>
        {
            try
            {
                if (selected?.View?.CoreWebView2 == null) { tcs.SetResult(new { ok = false, error = "no_active_webview" }); return; }
                string raw = await selected.View.CoreWebView2.ExecuteScriptAsync($"(() => {{ const el = document.querySelector({selJson}); if (!el) return false; el.focus(); el.value = {txtJson}; el.dispatchEvent(new Event('input', {{ bubbles: true }})); return true; }})()");
                tcs.SetResult(new { ok = raw == "true", selector = sel });
            }
            catch (Exception ex) { tcs.SetResult(new { ok = false, error = ex.Message }); }
        });
        return await tcs.Task;
    }

    async Task<object> CaptureAgentScreenshotAsync()
    {
        var tcs = new TaskCompletionSource<object>();
        BeginInvoke(async () =>
        {
            try
            {
                if (selected?.View?.CoreWebView2 == null) { tcs.SetResult(new { ok = false, error = "no_active_webview" }); return; }
                using var ms = new MemoryStream();
                await selected.View.CoreWebView2.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png, ms);
                tcs.SetResult(new { ok = true, format = "png", base64 = Convert.ToBase64String(ms.ToArray()) });
            }
            catch (Exception ex) { tcs.SetResult(new { ok = false, error = ex.Message }); }
        });
        return await tcs.Task;
    }

    static async Task WriteJsonAsync(HttpListenerResponse res, int status, object data)
    {
        res.StatusCode = status;
        byte[] bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(data));
        res.ContentLength64 = bytes.Length;
        await res.OutputStream.WriteAsync(bytes);
        res.OutputStream.Close();
    }
}
