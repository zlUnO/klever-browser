using Microsoft.Web.WebView2.Core;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Klever;

sealed partial class Browser
{
    TcpListener? agentListener;
    CancellationTokenSource? agentCts;
    int activeAgentPort;
    string activeAgentToken = "";

    string AgentStateFile => Path.Combine(profile, "agent.json");

    void InitAgentControl()
    {
        int port = Program.StartupAgentPort > 0 ? Program.StartupAgentPort : prefs.agentPort;
        if (port <= 0) return;
        string token = Program.StartupAgentToken.Length > 0 ? Program.StartupAgentToken : prefs.agentToken;
        if (token.Length < 16)
        {
            token = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
            prefs.agentToken = token;
            Dirty();
        }
        StartAgentServer(port, token);
    }

    void StartAgentServer(int port, string token)
    {
        StopAgentServer();
        try
        {
            activeAgentPort = port;
            activeAgentToken = token;
            agentCts = new CancellationTokenSource();
            agentListener = new TcpListener(IPAddress.Loopback, port);
            agentListener.Start();
            string agentTmp = AgentStateFile + ".tmp";
            File.WriteAllText(agentTmp, JsonSerializer.Serialize(new { port, token }));
            File.Move(agentTmp, AgentStateFile, true);
            _ = AcceptAgentLoopAsync(agentListener, agentCts.Token);
        }
        catch (Exception ex)
        {
            Notify("Не удалось запустить AI-агент API: " + ex.Message);
            agentListener = null;
        }
    }

    void StopAgentServer()
    {
        try { agentCts?.Cancel(); } catch { }
        try { agentListener?.Stop(); } catch { }
        agentListener = null;
        agentCts?.Dispose();
        agentCts = null;
        activeAgentPort = 0;
        try { if (File.Exists(AgentStateFile)) File.Delete(AgentStateFile); } catch { }
    }

    async Task AcceptAgentLoopAsync(TcpListener listener, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            TcpClient client;
            try { client = await listener.AcceptTcpClientAsync(ct); }
            catch { break; }
            _ = Task.Run(() => HandleAgentClientAsync(client, ct), ct);
        }
    }

    async Task HandleAgentClientAsync(TcpClient client, CancellationToken ct)
    {
        using (client)
        {
            client.ReceiveTimeout = 10000;
            client.SendTimeout = 10000;
            using var stream = client.GetStream();
            var buf = new byte[64 * 1024];
            using var raw = new MemoryStream();
            int headerEnd = -1;
            while (raw.Length < 128 * 1024)
            {
                int n = await stream.ReadAsync(buf, ct);
                if (n <= 0) return;
                raw.Write(buf, 0, n);
                headerEnd = FindHeaderEnd(raw.GetBuffer(), (int)raw.Length);
                if (headerEnd >= 0) break;
            }
            if (headerEnd < 0) return;

            string headerText = Encoding.ASCII.GetString(raw.GetBuffer(), 0, headerEnd);
            var lines = headerText.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
            if (lines.Length == 0) return;
            var reqLine = lines[0].Split(' ');
            if (reqLine.Length < 2) return;
            string method = reqLine[0].ToUpperInvariant();
            string path = reqLine[1].Split('?')[0];

            var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 1; i < lines.Length; i++)
            {
                int col = lines[i].IndexOf(':');
                if (col > 0) headers[lines[i][..col].Trim()] = lines[i][(col + 1)..].Trim();
            }

            // Strict Host header validation to block DNS rebinding
            if (headers.TryGetValue("Host", out var hostHdr))
            {
                string hOnly = hostHdr.Split(':')[0].Trim().ToLowerInvariant();
                if (hOnly != "127.0.0.1" && hOnly != "localhost" && hOnly != "[::1]")
                {
                    await WriteHttpJsonAsync(stream, 403, "Forbidden", new { ok = false, error = "invalid_host" });
                    return;
                }
            }

            // Constant-time bearer token check
            string supplied = headers.TryGetValue("X-Klever-Token", out var xt) ? xt : "";
            if (supplied.Length == 0 && headers.TryGetValue("Authorization", out var auth) && auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                supplied = auth[7..].Trim();

            byte[] a = Encoding.UTF8.GetBytes(supplied);
            byte[] b = Encoding.UTF8.GetBytes(activeAgentToken);
            if (a.Length != b.Length || !CryptographicOperations.FixedTimeEquals(a, b))
            {
                await WriteHttpJsonAsync(stream, 401, "Unauthorized", new { ok = false, error = "invalid_token" });
                return;
            }

            int contentLen = headers.TryGetValue("Content-Length", out var cl) && int.TryParse(cl, out int clv) ? Math.Clamp(clv, 0, 2 * 1024 * 1024) : 0;
            int already = (int)raw.Length - (headerEnd + 4);
            using var bodyStream = new MemoryStream();
            if (already > 0) bodyStream.Write(raw.GetBuffer(), headerEnd + 4, Math.Min(already, contentLen));
            using var readCts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            using var linkedRead = CancellationTokenSource.CreateLinkedTokenSource(ct, readCts.Token);
            while (bodyStream.Length < contentLen)
            {
                int n;
                try
                {
                    n = await stream.ReadAsync(buf.AsMemory(0, Math.Min(buf.Length, contentLen - (int)bodyStream.Length)), linkedRead.Token);
                }
                catch (OperationCanceledException) when (readCts.IsCancellationRequested && !ct.IsCancellationRequested)
                {
                    await WriteHttpJsonAsync(stream, 408, "Request Timeout", new { ok = false, error = "body_timeout" });
                    return;
                }
                if (n <= 0) break;
                bodyStream.Write(buf, 0, n);
            }
            string body = Encoding.UTF8.GetString(bodyStream.ToArray());

            object result = await DispatchAgentRequestAsync(method, path, body);
            await WriteHttpJsonAsync(stream, 200, "OK", result);
        }
    }

    static int FindHeaderEnd(byte[] buf, int len)
    {
        for (int i = 0; i <= len - 4; i++)
            if (buf[i] == '\r' && buf[i + 1] == '\n' && buf[i + 2] == '\r' && buf[i + 3] == '\n') return i;
        return -1;
    }

    static async Task WriteHttpJsonAsync(NetworkStream stream, int code, string reason, object payload)
    {
        byte[] json = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload));
        string head = $"HTTP/1.1 {code} {reason}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {json.Length}\r\nConnection: close\r\n\r\n";
        byte[] hb = Encoding.ASCII.GetBytes(head);
        await stream.WriteAsync(hb);
        await stream.WriteAsync(json);
    }

    Task<T> OnUiAsync<T>(Func<T> fn)
    {
        var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        if (IsDisposed || exiting || !IsHandleCreated) { tcs.SetCanceled(); return tcs.Task; }
        try
        {
            BeginInvoke(() =>
            {
                try { tcs.SetResult(fn()); }
                catch (Exception ex) { tcs.SetException(ex); }
            });
        }
        catch (Exception ex) when (ex is ObjectDisposedException or InvalidOperationException) { tcs.TrySetCanceled(); }
        return tcs.Task;
    }

    Task<T> OnUiAsync<T>(Func<Task<T>> fn)
    {
        var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        if (IsDisposed || exiting) { tcs.SetCanceled(); return tcs.Task; }
        BeginInvoke(async () =>
        {
            try { tcs.SetResult(await fn()); }
            catch (Exception ex) { tcs.SetException(ex); }
        });
        return tcs.Task;
    }

    async Task<object> DispatchAgentRequestAsync(string method, string path, string body)
    {
        JsonElement json = default;
        if (body.Length > 0)
        {
            try { json = JsonSerializer.Deserialize<JsonElement>(body); }
            catch { return new { ok = false, error = "invalid_json" }; }
        }

        if (method == "GET" && path == "/status")
            return await OnUiAsync<object>(() => new { ok = true, tabs = tabs.Count, activeTabId = selected?.Id ?? -1, vpnEnabled = vpn.enabled, incognito = incognitoMode, version = typeof(Program).Assembly.GetName().Version?.ToString(3) });

        if (method == "GET" && path == "/tabs")
            return await OnUiAsync<object>(() => new { ok = true, tabs = tabs.Select(t => new { id = t.Id, title = t.Title, url = t.Url, busy = t.Busy, active = t == selected }).ToList() });

        if (method == "GET" && path == "/tabs/stats")
        {
            double wsMb = Math.Round(System.Diagnostics.Process.GetCurrentProcess().WorkingSet64 / 1048576.0, 1);
            return await OnUiAsync<object>(() => new
            {
                ok = true,
                workingSetMb = wsMb,
                total = tabs.Count,
                live = tabs.Count(t => t.View != null && !t.Asleep),
                asleep = tabs.Count(t => t.Asleep),
                parked = tabs.Count(t => t.Parked),
                audio = tabs.Count(t => t.Audio),
                pinned = tabs.Count(t => t.Pinned),
                tabs = tabs.Select(t => new
                {
                    id = t.Id,
                    title = t.Title,
                    url = t.Url,
                    active = t == selected,
                    live = t.View != null,
                    asleep = t.Asleep,
                    parked = t.Parked,
                    audio = t.Audio,
                    pinned = t.Pinned,
                    idleMinutes = Math.Round((DateTime.UtcNow - t.Inactive).TotalMinutes, 1)
                }).ToList()
            });
        }

        if (method == "GET" && path == "/downloads")
            return await OnUiAsync<object>(() => new { ok = true, downloads = prefs.transfers.Select(d => new { d.id, name = Path.GetFileName(d.path), d.status, d.bytes, d.total }).ToList() });

        if (method == "POST" && path == "/tabs/new")
        {
            string url = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("url", out var u) ? u.GetString() ?? "" : "";
            bool bg = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("background", out var b) && b.ValueKind == JsonValueKind.True;
            int id = await OnUiAsync(() => { NewTab(url, bg); return tabs.Last().Id; });
            return new { ok = true, id };
        }

        if (method == "POST" && path == "/vpn/toggle")
        {
            bool enable = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("enabled", out var en) ? en.ValueKind == JsonValueKind.True : !vpn.enabled;
            await OnUiAsync(() => { vpn.enabled = enable; vpn.Save(VpnFile); ApplyVpnRuntimeState(); PublishVpn(); return true; });
            return new { ok = true, enabled = enable };
        }

        var parts = path.Trim('/').Split('/');
        if (parts.Length >= 3 && parts[0] == "tabs" && int.TryParse(parts[1], out int tabId))
        {
            string sub = parts[2];
            if (method == "POST" && sub == "close")
            {
                bool ok = await OnUiAsync(() => { var t = tabs.Find(x => x.Id == tabId); if (t == null) return false; CloseTab(t); return true; });
                return new { ok };
            }
            if (method == "POST" && sub == "reload")
            {
                bool ok = await OnUiAsync(() =>
                {
                    var t = tabs.Find(x => x.Id == tabId);
                    if (t?.View?.CoreWebView2 is not { } p) return false;
                    p.Reload();
                    return true;
                });
                return new { ok };
            }
            if (method == "POST" && sub == "sleep")
            {
                bool ok = await OnUiAsync(async () =>
                {
                    var t = tabs.Find(x => x.Id == tabId);
                    if (t == null || t == selected || t.Asleep || t.View?.CoreWebView2 is not { } p) return false;
                    t.Asleep = await p.TrySuspendAsync();
                    if (t.Asleep) Sync();
                    return t.Asleep;
                });
                return new { ok };
            }
            if (method == "POST" && sub == "reset-visuals")
            {
                bool ok = await OnUiAsync(() => ResetTabVisualsAsync(tabs.Find(x => x.Id == tabId)));
                return new { ok };
            }
            if (method == "POST" && sub == "navigate")
            {
                string url = json.TryGetProperty("url", out var u) ? u.GetString() ?? "" : "";
                bool ok = await OnUiAsync(() => { var t = tabs.Find(x => x.Id == tabId); if (t == null || !Web(url)) return false; Navigate(t, url); return true; });
                return new { ok };
            }
            if (method == "GET" && sub == "text")
            {
                string text = await OnUiAsync(async () =>
                {
                    var p = tabs.Find(x => x.Id == tabId)?.View?.CoreWebView2;
                    if (p == null) return "";
                    string raw = await p.ExecuteScriptAsync("document.body ? document.body.innerText : ''");
                    return JsonSerializer.Deserialize<string>(raw) ?? "";
                });
                return new { ok = true, text };
            }
            if (method == "GET" && sub == "html")
            {
                string html = await OnUiAsync(async () =>
                {
                    var p = tabs.Find(x => x.Id == tabId)?.View?.CoreWebView2;
                    if (p == null) return "";
                    string raw = await p.ExecuteScriptAsync("document.documentElement.outerHTML");
                    return JsonSerializer.Deserialize<string>(raw) ?? "";
                });
                return new { ok = true, html };
            }
            if (method == "GET" && sub == "screenshot")
            {
                string png = await OnUiAsync(async () =>
                {
                    var p = tabs.Find(x => x.Id == tabId)?.View?.CoreWebView2;
                    if (p == null) return "";
                    using var ms = new MemoryStream();
                    await p.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, ms);
                    return Convert.ToBase64String(ms.ToArray());
                });
                return new { ok = png.Length > 0, pngBase64 = png };
            }
            if (method == "POST" && sub == "click")
            {
                string sel = json.TryGetProperty("selector", out var s) ? s.GetString() ?? "" : "";
                bool ok = await OnUiAsync(async () =>
                {
                    var p = tabs.Find(x => x.Id == tabId)?.View?.CoreWebView2;
                    if (p == null) return false;
                    string js = $"(()=>{{const el=document.querySelector({JsonSerializer.Serialize(sel)});if(!el)return false;el.click();return true;}})()";
                    return (await p.ExecuteScriptAsync(js)).Trim() == "true";
                });
                return new { ok };
            }
            if (method == "POST" && sub == "type")
            {
                string sel = json.TryGetProperty("selector", out var s) ? s.GetString() ?? "" : "";
                string txt = json.TryGetProperty("text", out var tx) ? tx.GetString() ?? "" : "";
                bool ok = await OnUiAsync(async () =>
                {
                    var p = tabs.Find(x => x.Id == tabId)?.View?.CoreWebView2;
                    if (p == null) return false;
                    string js = $"(()=>{{const el={ (sel.Length > 0 ? $"document.querySelector({JsonSerializer.Serialize(sel)})" : "document.activeElement") };if(!el)return false;el.focus();el.value={JsonSerializer.Serialize(txt)};el.dispatchEvent(new Event('input',{{bubbles:true}}));el.dispatchEvent(new Event('change',{{bubbles:true}}));return true;}})()";
                    return (await p.ExecuteScriptAsync(js)).Trim() == "true";
                });
                return new { ok };
            }
            if (method == "POST" && sub == "press")
            {
                string key = json.TryGetProperty("key", out var k) ? k.GetString() ?? "Enter" : "Enter";
                bool ok = await OnUiAsync(async () =>
                {
                    var p = tabs.Find(x => x.Id == tabId)?.View?.CoreWebView2;
                    if (p == null) return false;
                    string js = $"(()=>{{const el=document.activeElement||document.body;el.dispatchEvent(new KeyboardEvent('keydown',{{key:{JsonSerializer.Serialize(key)},bubbles:true}}));el.dispatchEvent(new KeyboardEvent('keyup',{{key:{JsonSerializer.Serialize(key)},bubbles:true}}));return true;}})()";
                    return (await p.ExecuteScriptAsync(js)).Trim() == "true";
                });
                return new { ok };
            }
            if (method == "POST" && sub == "eval")
            {
                string script = json.TryGetProperty("script", out var sc) ? sc.GetString() ?? "" : "";
                string res = await OnUiAsync(async () =>
                {
                    var p = tabs.Find(x => x.Id == tabId)?.View?.CoreWebView2;
                    if (p == null) return "null";
                    return await p.ExecuteScriptAsync(script);
                });
                return new { ok = true, result = res };
            }
        }
        return new { ok = false, error = "not_found" };
    }

    internal static int RunCli(string[] args, string profileDir)
    {
        int cliIdx = Array.FindIndex(args, a => a.Equals("--cli", StringComparison.OrdinalIgnoreCase));
        if (cliIdx < 0 || cliIdx + 1 >= args.Length)
        {
            Console.WriteLine("Использование: Клевер.exe --cli <status|tabs|stats|open|close|reload|sleep|reset-visuals|click|type|text|html|screenshot|downloads|vpn> [args]");
            return 1;
        }
        string agentFile = Path.Combine(profileDir, "agent.json");
        int port = Program.StartupAgentPort;
        string token = Program.StartupAgentToken;
        if ((port <= 0 || token.Length == 0) && File.Exists(agentFile))
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(agentFile));
            if (port <= 0 && doc.RootElement.TryGetProperty("port", out var p)) port = p.GetInt32();
            if (token.Length == 0 && doc.RootElement.TryGetProperty("token", out var t)) token = t.GetString() ?? "";
        }
        if (port <= 0 || token.Length == 0)
        {
            Console.Error.WriteLine("AI-агент API не запущен. Запустите Клевер с --agent-port <port>.");
            return 2;
        }
        string cmd = args[cliIdx + 1].ToLowerInvariant();
        string baseUrl = $"http://127.0.0.1:{port}";
        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
        http.DefaultRequestHeaders.Add("X-Klever-Token", token);

        try
        {
            HttpResponseMessage resp = cmd switch
            {
                "status" => http.GetAsync(baseUrl + "/status").GetAwaiter().GetResult(),
                "tabs" => http.GetAsync(baseUrl + "/tabs").GetAwaiter().GetResult(),
                "stats" => http.GetAsync(baseUrl + "/tabs/stats").GetAwaiter().GetResult(),
                "downloads" => http.GetAsync(baseUrl + "/downloads").GetAwaiter().GetResult(),
                "open" when cliIdx + 2 < args.Length => PostJson(http, baseUrl + "/tabs/new", new { url = args[cliIdx + 2] }),
                "close" when cliIdx + 2 < args.Length => PostJson(http, baseUrl + $"/tabs/{args[cliIdx + 2]}/close", new { }),
                "reload" when cliIdx + 2 < args.Length => PostJson(http, baseUrl + $"/tabs/{args[cliIdx + 2]}/reload", new { }),
                "sleep" when cliIdx + 2 < args.Length => PostJson(http, baseUrl + $"/tabs/{args[cliIdx + 2]}/sleep", new { }),
                "reset-visuals" when cliIdx + 2 < args.Length => PostJson(http, baseUrl + $"/tabs/{args[cliIdx + 2]}/reset-visuals", new { }),
                "text" when cliIdx + 2 < args.Length => http.GetAsync(baseUrl + $"/tabs/{args[cliIdx + 2]}/text").GetAwaiter().GetResult(),
                "html" when cliIdx + 2 < args.Length => http.GetAsync(baseUrl + $"/tabs/{args[cliIdx + 2]}/html").GetAwaiter().GetResult(),
                "screenshot" when cliIdx + 2 < args.Length => http.GetAsync(baseUrl + $"/tabs/{args[cliIdx + 2]}/screenshot").GetAwaiter().GetResult(),
                "click" when cliIdx + 3 < args.Length => PostJson(http, baseUrl + $"/tabs/{args[cliIdx + 2]}/click", new { selector = args[cliIdx + 3] }),
                "type" when cliIdx + 4 < args.Length => PostJson(http, baseUrl + $"/tabs/{args[cliIdx + 2]}/type", new { selector = args[cliIdx + 3], text = args[cliIdx + 4] }),
                "vpn" when cliIdx + 2 < args.Length => PostJson(http, baseUrl + "/vpn/toggle", new { enabled = args[cliIdx + 2].Equals("on", StringComparison.OrdinalIgnoreCase) }),
                _ => throw new ArgumentException("Неизвестная команда CLI: " + cmd)
            };
            string output = resp.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            Console.WriteLine(output);
            return resp.IsSuccessStatusCode ? 0 : 3;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine(ex.Message);
            return 4;
        }
    }

    static HttpResponseMessage PostJson(HttpClient http, string url, object body)
    {
        var content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
        return http.PostAsync(url, content).GetAwaiter().GetResult();
    }
}
