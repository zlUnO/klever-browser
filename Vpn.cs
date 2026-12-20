using System.Buffers;
using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Klever;

sealed class VpnNode
{
    public string id { get; set; } = Guid.NewGuid().ToString("N")[..10];
    public string name { get; set; } = "";
    public string rawUri { get; set; } = "";
    public string protocol { get; set; } = "";
    public string host { get; set; } = "";
    public int port { get; set; }
    public string transport { get; set; } = "tcp";
    public string security { get; set; } = "none";
    public string tags { get; set; } = "";
    public int? pingMs { get; set; }
}

sealed class VpnSubscription
{
    public string id { get; set; } = Guid.NewGuid().ToString("N")[..10];
    public string title { get; set; } = "Подписка";
    public string url { get; set; } = "";
    public string updatedAt { get; set; } = "";
    public int updateIntervalHours { get; set; }
    public long upload { get; set; }
    public long download { get; set; }
    public long total { get; set; }
    public long expire { get; set; }
    public string error { get; set; } = "";
    public List<VpnNode> nodes { get; set; } = [];
}

sealed class VpnConfig
{
    public bool enabled { get; set; }
    public string mode { get; set; } = "all"; // all | bypass | only
    public string transport { get; set; } = "proxy"; // proxy | xray | singbox
    public string localProxy { get; set; } = "http://127.0.0.1:10808";
    public bool localDns { get; set; } = true;
    public string selectedSubId { get; set; } = "";
    public string selectedNodeId { get; set; } = "";
    public List<string> alwaysDomains { get; set; } = [];
    public List<string> bypassDomains { get; set; } = ["localhost", "127.0.0.1", "192.168.*", "*.local"];
    public bool restoreOnce { get; set; }
    public List<VpnSubscription> subscriptions { get; set; } = [];

    public static VpnConfig Load(string file)
    {
        if (!File.Exists(file)) return new();
        try { return JsonSerializer.Deserialize<VpnConfig>(File.ReadAllText(file)) ?? new(); }
        catch (JsonException) { try { File.Move(file, file + ".broken-" + DateTime.UtcNow.Ticks); } catch (IOException) { } return new(); }
        catch (IOException) { return new(); }
    }

    public void Save(string file)
    {
        var tmp = file + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        File.Move(tmp, file, true);
    }
}

sealed record VpnRuntimeState(
    bool Enabled,
    string Mode,
    string[] AlwaysRules,
    string[] BypassRules,
    string UpstreamScheme,
    string UpstreamHost,
    int UpstreamPort,
    string UpstreamAuthHeader,
    long Generation)
{
    public bool HasUpstream => !string.IsNullOrEmpty(UpstreamHost) && UpstreamPort > 0;

    public bool ShouldUseVpn(string rawHost)
    {
        if (!Enabled || !HasUpstream) return false;
        string host = rawHost.Trim().Trim('[', ']').ToLowerInvariant();
        if (host.Length == 0 || host is "localhost" or "127.0.0.1" or "::1" or "ui.klever.invalid" || host.EndsWith(".klever.invalid", StringComparison.Ordinal))
            return false;

        foreach (string rule in AlwaysRules)
            if (MatchHostRule(host, rule)) return true;

        if (Mode == "only") return false;

        foreach (string rule in BypassRules)
            if (MatchHostRule(host, rule)) return false;

        return true;
    }

    internal static bool MatchHostRule(string host, string rawRule)
    {
        string rule = rawRule.Trim().ToLowerInvariant();
        if (rule.Length == 0) return false;
        if (rule.Contains('*') || rule.Contains('?'))
        {
            string pattern = "^" + Regex.Escape(rule).Replace(@"\*", ".*").Replace(@"\?", ".") + "$";
            return Regex.IsMatch(host, pattern, RegexOptions.CultureInvariant);
        }
        if (rule.StartsWith('.'))
        {
            string bare = rule[1..];
            return host == bare || host.EndsWith(rule, StringComparison.Ordinal);
        }
        return host == rule || host.EndsWith("." + rule, StringComparison.Ordinal);
    }
}

sealed class LocalProxyRouter : IDisposable
{
    readonly TcpListener listener;
    readonly CancellationTokenSource shutdownCts = new();
    CancellationTokenSource genCts = new();
    VpnRuntimeState state = new(false, "all", [], [], "http", "", 0, "", 0);
    long generation;
    int disposed;

    public int Port { get; }

    public LocalProxyRouter()
    {
        listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start(64);
        Port = ((IPEndPoint)listener.LocalEndpoint).Port;
        _ = Task.Run(() => AcceptLoopAsync(shutdownCts.Token));
    }

    public void UpdateState(
        bool enabled,
        string mode,
        IEnumerable<string> alwaysRules,
        IEnumerable<string> bypassRules,
        string upstreamScheme,
        string upstreamHost,
        int upstreamPort,
        string upstreamAuthHeader)
    {
        long gen = Interlocked.Increment(ref generation);
        var next = new VpnRuntimeState(
            enabled,
            mode is "bypass" or "only" ? mode : "all",
            alwaysRules.Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s.Trim().ToLowerInvariant()).ToArray(),
            bypassRules.Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s.Trim().ToLowerInvariant()).ToArray(),
            upstreamScheme,
            upstreamHost,
            upstreamPort,
            upstreamAuthHeader,
            gen);

        Volatile.Write(ref state, next);
        var oldCts = Interlocked.Exchange(ref genCts, new CancellationTokenSource());
        try { oldCts.Cancel(); } catch (ObjectDisposedException) { }
        try { oldCts.Dispose(); } catch (ObjectDisposedException) { }
    }

    async Task AcceptLoopAsync(CancellationToken ct)
    {
        try
        {
            while (!ct.IsCancellationRequested)
            {
                TcpClient client = await listener.AcceptTcpClientAsync(ct).ConfigureAwait(false);
                var snap = Volatile.Read(ref state);
                var curGenCts = Volatile.Read(ref genCts);
                _ = Task.Run(() => HandleClientAsync(client, snap, curGenCts.Token, ct));
            }
        }
        catch (Exception ex) when (ex is OperationCanceledException or ObjectDisposedException or SocketException) { }
    }

    static async Task HandleClientAsync(TcpClient client, VpnRuntimeState snap, CancellationToken genCt, CancellationToken shutdownCt)
    {
        using var _ = client;
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(genCt, shutdownCt);
        var ct = linked.Token;
        client.NoDelay = true;

        try
        {
            using var clientStream = client.GetStream();
            var headerData = await ReadHttpHeaderAsync(clientStream, ct).ConfigureAwait(false);
            if (headerData == null) return;

            var (headerText, leftover) = headerData.Value;
            string[] lines = headerText.Split(["\r\n"], StringSplitOptions.None);
            if (lines.Length == 0) return;

            string[] reqParts = lines[0].Split(' ', 3, StringSplitOptions.RemoveEmptyEntries);
            if (reqParts.Length < 3) return;

            string method = reqParts[0].ToUpperInvariant();
            string target = reqParts[1];
            string version = reqParts[2];

            if (method == "CONNECT")
            {
                if (!TryParseHostPort(target, 443, out string host, out int port))
                {
                    await SendErrorAsync(clientStream, "400 Bad Request", "Invalid CONNECT target", ct).ConfigureAwait(false);
                    return;
                }

                bool useVpn = snap.ShouldUseVpn(host);
                using var remote = await OpenRemoteTunnelAsync(host, port, useVpn, isConnect: true, snap, ct).ConfigureAwait(false);
                if (remote == null)
                {
                    await SendErrorAsync(clientStream, "502 Bad Gateway", useVpn ? "VPN upstream unavailable" : "Direct connection failed", ct).ConfigureAwait(false);
                    return;
                }

                using var remoteStream = remote.GetStream();
                byte[] ok = Encoding.ASCII.GetBytes("HTTP/1.1 200 Connection Established\r\n\r\n");
                await clientStream.WriteAsync(ok, ct).ConfigureAwait(false);
                if (leftover.Length > 0)
                    await remoteStream.WriteAsync(leftover, ct).ConfigureAwait(false);

                await PipeBidirectionalAsync(clientStream, remoteStream, ct).ConfigureAwait(false);
            }
            else
            {
                if (!Uri.TryCreate(target, UriKind.Absolute, out var uri) || uri.Scheme != "http" || string.IsNullOrEmpty(uri.Host))
                {
                    await SendErrorAsync(clientStream, "400 Bad Request", "Unsupported proxy request", ct).ConfigureAwait(false);
                    return;
                }

                string host = uri.Host;
                int port = uri.Port > 0 ? uri.Port : 80;
                bool useVpn = snap.ShouldUseVpn(host);
                bool forwardAsHttpProxy = useVpn && snap.UpstreamScheme == "http";

                using var remote = await OpenRemoteTunnelAsync(host, port, useVpn, isConnect: false, snap, ct).ConfigureAwait(false);
                if (remote == null)
                {
                    await SendErrorAsync(clientStream, "502 Bad Gateway", useVpn ? "VPN upstream unavailable" : "Direct connection failed", ct).ConfigureAwait(false);
                    return;
                }

                using var remoteStream = remote.GetStream();
                var sb = new StringBuilder();
                sb.Append(method).Append(' ').Append(forwardAsHttpProxy ? target : uri.PathAndQuery).Append(' ').Append(version).Append("\r\n");
                for (int i = 1; i < lines.Length; i++)
                {
                    string h = lines[i];
                    if (h.Length == 0) continue;
                    if (!forwardAsHttpProxy && (h.StartsWith("Proxy-Connection:", StringComparison.OrdinalIgnoreCase) || h.StartsWith("Proxy-Authorization:", StringComparison.OrdinalIgnoreCase))) continue;
                    if (forwardAsHttpProxy && h.StartsWith("Proxy-Authorization:", StringComparison.OrdinalIgnoreCase)) continue;
                    sb.Append(h).Append("\r\n");
                }
                if (forwardAsHttpProxy && !string.IsNullOrEmpty(snap.UpstreamAuthHeader))
                    sb.Append("Proxy-Authorization: ").Append(snap.UpstreamAuthHeader).Append("\r\n");
                sb.Append("\r\n");

                byte[] reqBytes = Encoding.UTF8.GetBytes(sb.ToString());
                await remoteStream.WriteAsync(reqBytes, ct).ConfigureAwait(false);
                if (leftover.Length > 0)
                    await remoteStream.WriteAsync(leftover, ct).ConfigureAwait(false);

                await PipeBidirectionalAsync(clientStream, remoteStream, ct).ConfigureAwait(false);
            }
        }
        catch (Exception ex) when (ex is OperationCanceledException or IOException or SocketException or ObjectDisposedException) { }
    }

    static async Task<TcpClient?> OpenRemoteTunnelAsync(string host, int port, bool useVpn, bool isConnect, VpnRuntimeState snap, CancellationToken ct)
    {
        var tcp = new TcpClient { NoDelay = true };
        try
        {
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(10));
            var tct = timeoutCts.Token;

            if (!useVpn)
            {
                await tcp.ConnectAsync(host, port, tct).ConfigureAwait(false);
                return tcp;
            }

            await tcp.ConnectAsync(snap.UpstreamHost, snap.UpstreamPort, tct).ConfigureAwait(false);
            var stream = tcp.GetStream();

            if (snap.UpstreamScheme == "socks5")
            {
                bool ok = await Socks5HandshakeAsync(stream, host, port, tct).ConfigureAwait(false);
                if (!ok) { tcp.Dispose(); return null; }
                return tcp;
            }

            if (isConnect)
            {
                var sb = new StringBuilder();
                sb.Append("CONNECT ").Append(host).Append(':').Append(port).Append(" HTTP/1.1\r\n");
                sb.Append("Host: ").Append(host).Append(':').Append(port).Append("\r\n");
                if (!string.IsNullOrEmpty(snap.UpstreamAuthHeader))
                    sb.Append("Proxy-Authorization: ").Append(snap.UpstreamAuthHeader).Append("\r\n");
                sb.Append("\r\n");
                await stream.WriteAsync(Encoding.ASCII.GetBytes(sb.ToString()), tct).ConfigureAwait(false);
                var resp = await ReadHttpHeaderAsync(stream, tct).ConfigureAwait(false);
                if (resp == null || !resp.Value.headerText.Contains(" 200", StringComparison.Ordinal))
                {
                    tcp.Dispose();
                    return null;
                }
            }
            return tcp;
        }
        catch (Exception ex) when (ex is OperationCanceledException or IOException or SocketException or ObjectDisposedException)
        {
            tcp.Dispose();
            return null;
        }
    }

    static async Task<bool> Socks5HandshakeAsync(NetworkStream stream, string host, int port, CancellationToken ct)
    {
        // Greeting: VER=5, NMETHODS=1, METHOD=0 (no auth)
        await stream.WriteAsync(new byte[] { 0x05, 0x01, 0x00 }, ct).ConfigureAwait(false);
        byte[] reply = new byte[2];
        await ReadExactAsync(stream, reply, ct).ConfigureAwait(false);
        if (reply[0] != 0x05 || reply[1] != 0x00) return false;

        // CONNECT with domain name (ATYP=3)
        byte[] hostBytes = Encoding.ASCII.GetBytes(host);
        if (hostBytes.Length is 0 or > 255) return false;
        byte[] req = new byte[7 + hostBytes.Length];
        req[0] = 0x05; req[1] = 0x01; req[2] = 0x00; req[3] = 0x03;
        req[4] = (byte)hostBytes.Length;
        Buffer.BlockCopy(hostBytes, 0, req, 5, hostBytes.Length);
        req[5 + hostBytes.Length] = (byte)(port >> 8);
        req[6 + hostBytes.Length] = (byte)(port & 0xFF);
        await stream.WriteAsync(req, ct).ConfigureAwait(false);

        byte[] head = new byte[4];
        await ReadExactAsync(stream, head, ct).ConfigureAwait(false);
        if (head[0] != 0x05 || head[1] != 0x00) return false;

        int skip = head[3] switch
        {
            0x01 => 4 + 2, // IPv4 + port
            0x04 => 16 + 2, // IPv6 + port
            0x03 => await ReadByteAsync(stream, ct).ConfigureAwait(false) + 2, // domain len + port
            _ => -1
        };
        if (skip < 0) return false;
        byte[] drain = new byte[skip];
        await ReadExactAsync(stream, drain, ct).ConfigureAwait(false);
        return true;
    }

    static async Task<int> ReadByteAsync(NetworkStream stream, CancellationToken ct)
    {
        byte[] one = new byte[1];
        await ReadExactAsync(stream, one, ct).ConfigureAwait(false);
        return one[0];
    }

    static async Task ReadExactAsync(NetworkStream stream, byte[] buffer, CancellationToken ct)
    {
        int offset = 0;
        while (offset < buffer.Length)
        {
            int n = await stream.ReadAsync(buffer.AsMemory(offset, buffer.Length - offset), ct).ConfigureAwait(false);
            if (n <= 0) throw new EndOfStreamException();
            offset += n;
        }
    }

    static async Task<(string headerText, byte[] leftover)?> ReadHttpHeaderAsync(NetworkStream stream, CancellationToken ct)
    {
        const int maxHeader = 65536;
        using var ms = new MemoryStream(1024);
        byte[] buf = ArrayPool<byte>.Shared.Rent(4096);
        try
        {
            while (ms.Length < maxHeader)
            {
                int n = await stream.ReadAsync(buf.AsMemory(0, buf.Length), ct).ConfigureAwait(false);
                if (n <= 0) return null;
                ms.Write(buf, 0, n);

                var span = new ReadOnlySpan<byte>(ms.GetBuffer(), 0, (int)ms.Length);
                int endIdx = FindHeaderEnd(span);
                if (endIdx >= 0)
                {
                    string header = Encoding.ASCII.GetString(span[..endIdx]);
                    int leftoverStart = endIdx + 4;
                    byte[] leftover = leftoverStart < span.Length ? span[leftoverStart..].ToArray() : [];
                    return (header, leftover);
                }
            }
            return null;
        }
        finally { ArrayPool<byte>.Shared.Return(buf); }
    }

    static int FindHeaderEnd(ReadOnlySpan<byte> data)
    {
        for (int i = 0; i <= data.Length - 4; i++)
            if (data[i] == '\r' && data[i + 1] == '\n' && data[i + 2] == '\r' && data[i + 3] == '\n')
                return i;
        return -1;
    }

    static bool TryParseHostPort(string target, int defaultPort, out string host, out int port)
    {
        host = "";
        port = defaultPort;
        if (string.IsNullOrWhiteSpace(target)) return false;

        if (target.StartsWith('['))
        {
            int end = target.IndexOf(']');
            if (end < 0) return false;
            host = target[1..end];
            if (end + 1 < target.Length && target[end + 1] == ':')
                return int.TryParse(target[(end + 2)..], out port) && port is > 0 and <= 65535;
            return true;
        }

        int colon = target.LastIndexOf(':');
        if (colon > 0)
        {
            host = target[..colon];
            return int.TryParse(target[(colon + 1)..], out port) && port is > 0 and <= 65535;
        }

        host = target;
        return host.Length > 0;
    }

    static async Task SendErrorAsync(NetworkStream stream, string status, string message, CancellationToken ct)
    {
        byte[] body = Encoding.UTF8.GetBytes(message);
        string head = $"HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n";
        await stream.WriteAsync(Encoding.ASCII.GetBytes(head), ct).ConfigureAwait(false);
        await stream.WriteAsync(body, ct).ConfigureAwait(false);
    }

    static async Task PipeBidirectionalAsync(NetworkStream a, NetworkStream b, CancellationToken ct)
    {
        Task t1 = RelayAsync(a, b, ct);
        Task t2 = RelayAsync(b, a, ct);
        await Task.WhenAny(t1, t2).ConfigureAwait(false);
    }

    static async Task RelayAsync(Stream from, Stream to, CancellationToken ct)
    {
        byte[] buf = ArrayPool<byte>.Shared.Rent(16384);
        try
        {
            while (!ct.IsCancellationRequested)
            {
                int n = await from.ReadAsync(buf.AsMemory(0, buf.Length), ct).ConfigureAwait(false);
                if (n <= 0) break;
                await to.WriteAsync(buf.AsMemory(0, n), ct).ConfigureAwait(false);
            }
        }
        catch (Exception ex) when (ex is OperationCanceledException or IOException or SocketException or ObjectDisposedException) { }
        finally { ArrayPool<byte>.Shared.Return(buf); }
    }

    public void Dispose()
    {
        if (Interlocked.Exchange(ref disposed, 1) != 0) return;
        try { shutdownCts.Cancel(); } catch (ObjectDisposedException) { }
        try { genCts.Cancel(); } catch (ObjectDisposedException) { }
        try { listener.Stop(); } catch (SocketException) { }
        shutdownCts.Dispose();
        genCts.Dispose();
    }
}

sealed partial class Browser
{
    static readonly HttpClient vpnHttp = CreateVpnHttp();
    LocalProxyRouter? vpnRouter;
    VpnConfig vpn = new();
    string VpnFile => Path.Combine(profile, "vpn.json");
    Process? vpnProcess;
    int vpnActivePort;
    string vpnStatusText = "Отключён";
    string vpnError = "";
    bool vpnPinging;
    bool? vpnProxyReachable;

    static readonly HttpClient sharedVpnHttp = BuildVpnHttp();
    static HttpClient BuildVpnHttp()
    {
        var handler = new HttpClientHandler { AllowAutoRedirect = true, MaxAutomaticRedirections = 5 };
        var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(25) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("Happ/4.3.0 (Windows NT 10.0; Win64; x64)");
        return client;
    }
    static HttpClient CreateVpnHttp() => sharedVpnHttp;

    void InitVpn()
    {
        vpn = VpnConfig.Load(VpnFile);
        vpnRouter = new LocalProxyRouter();
        if (vpn.enabled)
            vpnStatusText = StartVpnTransportIfNeeded() ? "Подключён (только браузер)" : "Ошибка запуска";
        ApplyVpnRuntimeState();
    }

    void StopVpnProcess()
    {
        try
        {
            if (vpnProcess is { HasExited: false })
            {
                vpnProcess.Kill(entireProcessTree: true);
                vpnProcess.WaitForExit(1500);
            }
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        finally
        {
            vpnProcess?.Dispose();
            vpnProcess = null;
            vpnActivePort = 0;
        }
    }

    void ShutdownVpn()
    {
        StopVpnProcess();
        vpnRouter?.Dispose();
        vpnRouter = null;
    }

    string? BuildVpnBrowserArgs()
    {
        if (vpnRouter == null) return null;
        return $"--proxy-server=http://127.0.0.1:{vpnRouter.Port} --proxy-bypass-list=localhost;127.0.0.1;*.klever.invalid;ui.klever.invalid";
    }

    void ApplyVpnRuntimeState()
    {
        if (vpnRouter == null) return;
        var (scheme, host, port, auth) = ResolveActiveUpstream();
        vpnRouter.UpdateState(
            vpn.enabled,
            vpn.mode,
            vpn.alwaysDomains,
            vpn.bypassDomains,
            scheme,
            host,
            port,
            auth);
    }

    (string scheme, string host, int port, string authHeader) ResolveActiveUpstream()
    {
        if (vpn.transport is "xray" or "singbox" && vpnActivePort > 0)
            return ("socks5", "127.0.0.1", vpnActivePort, "");

        var node = FindSelectedNode();
        if (vpn.transport == "proxy" && node != null && node.protocol is "http" or "https" or "socks5")
            return (node.protocol == "socks5" ? "socks5" : "http", node.host, node.port, "");

        if (Uri.TryCreate(vpn.localProxy.Trim(), UriKind.Absolute, out var uri) && uri.Host.Length > 0 && uri.Port > 0)
        {
            string scheme = uri.Scheme.StartsWith("socks", StringComparison.OrdinalIgnoreCase) ? "socks5" : "http";
            string auth = "";
            if (!string.IsNullOrEmpty(uri.UserInfo))
                auth = "Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes(Uri.UnescapeDataString(uri.UserInfo)));
            return (scheme, uri.Host, uri.Port, auth);
        }

        return ("http", "", 0, "");
    }

    bool StartVpnTransportIfNeeded()
    {
        vpnError = "";
        if (vpn.transport == "proxy")
        {
            StopVpnProcess();
            return true;
        }

        var node = FindSelectedNode();
        if (node == null)
        {
            vpnError = "Выберите сервер из подписки для запуска ядра.";
            return false;
        }

        string exeName = vpn.transport == "xray" ? "xray.exe" : "sing-box.exe";
        string? exePath = LocateCoreBinary(exeName);
        if (exePath == null)
        {
            vpnError = $"Файл {exeName} не найден. Поместите его в папку cores\\ рядом с Klever.exe или в PATH, либо выберите режим «Прокси (Happ / локальный)».";
            return false;
        }

        try
        {
            StopVpnProcess();
            int port = GetFreeLoopbackPort();
            string workDir = Path.Combine(profile, "Vpn");
            Directory.CreateDirectory(workDir);
            string cfgPath = Path.Combine(workDir, vpn.transport == "xray" ? "xray-config.json" : "singbox-config.json");
            string cfgJson = vpn.transport == "xray"
                ? BuildXrayConfigJson(node, port, vpn.localDns)
                : BuildSingboxConfigJson(node, port, vpn.localDns);
            File.WriteAllText(cfgPath, cfgJson, Encoding.UTF8);

            var psi = new ProcessStartInfo(exePath)
            {
                Arguments = vpn.transport == "xray" ? $"run -config \"{cfgPath}\"" : $"run -c \"{cfgPath}\"",
                WorkingDirectory = workDir,
                CreateNoWindow = true,
                UseShellExecute = false,
                RedirectStandardOutput = false,
                RedirectStandardError = false
            };
            vpnProcess = Process.Start(psi);
            if (vpnProcess == null)
            {
                vpnError = $"Не удалось запустить {exeName}.";
                return false;
            }
            vpnActivePort = port;
            return true;
        }
        catch (Exception ex)
        {
            vpnError = $"Ошибка запуска {exeName}: {ex.Message}";
            StopVpnProcess();
            return false;
        }
    }

    static string? LocateCoreBinary(string exeName)
    {
        string baseDir = AppContext.BaseDirectory;
        string[] candidates =
        [
            Path.Combine(baseDir, "cores", exeName),
            Path.Combine(baseDir, exeName)
        ];
        foreach (var path in candidates)
            if (File.Exists(path)) return path;

        string envPath = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (var dir in envPath.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
        {
            try
            {
                string full = Path.Combine(dir.Trim(), exeName);
                if (File.Exists(full)) return full;
            }
            catch (ArgumentException) { }
        }
        return null;
    }

    static int GetFreeLoopbackPort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    VpnNode? FindSelectedNode()
    {
        var sub = vpn.subscriptions.FirstOrDefault(s => s.id == vpn.selectedSubId);
        return sub?.nodes.FirstOrDefault(n => n.id == vpn.selectedNodeId)
            ?? vpn.subscriptions.SelectMany(s => s.nodes).FirstOrDefault(n => n.id == vpn.selectedNodeId);
    }

    void PublishVpn()
    {
        Send(new
        {
            vpn = new
            {
                vpn.enabled,
                vpn.mode,
                vpn.transport,
                vpn.localProxy,
                vpn.localDns,
                vpn.selectedSubId,
                vpn.selectedNodeId,
                vpn.alwaysDomains,
                vpn.bypassDomains,
                vpn.subscriptions,
                activePort = vpnActivePort,
                routerPort = vpnRouter?.Port ?? 0,
                status = vpnStatusText,
                error = vpnError,
                pinging = vpnPinging,
                proxyReachable = vpnProxyReachable
            }
        });
    }

    async Task HandleVpn(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "get":
                _ = CheckLocalProxyAsync();
                PublishVpn();
                break;
            case "toggle":
                vpn.enabled = arg.TryGetProperty("enabled", out var en) ? en.ValueKind == JsonValueKind.True : !vpn.enabled;
                if (vpn.enabled)
                    vpnStatusText = StartVpnTransportIfNeeded() ? "Подключён (только браузер)" : "Ошибка запуска";
                else
                {
                    StopVpnProcess();
                    vpnError = "";
                    vpnStatusText = "Отключён";
                }
                ApplyVpnRuntimeState();
                vpn.Save(VpnFile);
                PublishVpn();
                Notify(vpn.enabled
                    ? "VPN включён — обновите страницу (F5)"
                    : "VPN выключен — обновите страницу (F5)");
                break;
            case "settings":
                if (arg.TryGetProperty("mode", out var m) && m.GetString() is string modeVal && modeVal is "all" or "bypass" or "only")
                    vpn.mode = modeVal;
                if (arg.TryGetProperty("transport", out var tr) && tr.GetString() is string trVal && trVal is "proxy" or "xray" or "singbox")
                    vpn.transport = trVal;
                if (arg.TryGetProperty("localProxy", out var lp) && lp.GetString() is string lpVal)
                    vpn.localProxy = lpVal.Trim();
                if (arg.TryGetProperty("localDns", out var ld))
                    vpn.localDns = ld.ValueKind == JsonValueKind.True;
                if (arg.TryGetProperty("alwaysDomains", out var ad) && ad.ValueKind == JsonValueKind.Array)
                    vpn.alwaysDomains = ReadDomainList(ad);
                if (arg.TryGetProperty("bypassDomains", out var bd) && bd.ValueKind == JsonValueKind.Array)
                    vpn.bypassDomains = ReadDomainList(bd);
                if (vpn.enabled)
                    vpnStatusText = StartVpnTransportIfNeeded() ? "Подключён (только браузер)" : "Ошибка запуска";
                ApplyVpnRuntimeState();
                vpn.Save(VpnFile);
                PublishVpn();
                Notify("Правила применены без перезапуска — обновите страницу (F5)");
                break;
            case "selectNode":
                vpn.selectedSubId = arg.TryGetProperty("subId", out var sid) ? sid.GetString() ?? "" : "";
                vpn.selectedNodeId = arg.TryGetProperty("nodeId", out var nid) ? nid.GetString() ?? "" : "";
                if (vpn.enabled)
                    vpnStatusText = StartVpnTransportIfNeeded() ? "Подключён (только браузер)" : "Ошибка запуска";
                ApplyVpnRuntimeState();
                vpn.Save(VpnFile);
                PublishVpn();
                if (vpn.enabled) Notify("Сервер переключён — обновите страницу (F5)");
                break;
            case "addSub":
                await RefreshOrAddSubscription(arg.TryGetProperty("url", out var urlEl) ? urlEl.GetString()?.Trim() ?? "" : "", null);
                break;
            case "refreshSub":
                await RefreshOrAddSubscription("", arg.TryGetProperty("id", out var rsid) ? rsid.GetString() : null);
                break;
            case "removeSub":
                string? remId = arg.TryGetProperty("id", out var delId) ? delId.GetString() : null;
                vpn.subscriptions.RemoveAll(s => s.id == remId);
                if (vpn.selectedSubId == remId) { vpn.selectedSubId = ""; vpn.selectedNodeId = ""; }
                ApplyVpnRuntimeState();
                vpn.Save(VpnFile);
                PublishVpn();
                break;
            case "pingAll":
                await TestVpnPings(arg.TryGetProperty("subId", out var psid) ? psid.GetString() : null);
                break;
            case "checkProxy":
                await CheckLocalProxyAsync();
                break;
            case "selectBest":
                SelectBestVpnNode();
                break;
            case "openCores":
                OpenCoresFolder();
                break;
        }
    }

    async Task CheckLocalProxyAsync()
    {
        try
        {
            string endpoint = vpn.localProxy.Trim();
            if (!Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) || uri.Host.Length == 0 || uri.Port <= 0)
            {
                vpnProxyReachable = false;
                PublishVpn();
                return;
            }
            int ms = await TcpPingAsync(uri.Host, uri.Port, 1200);
            vpnProxyReachable = ms > 0;
        }
        catch (Exception) { vpnProxyReachable = false; }
        PublishVpn();
    }

    void SelectBestVpnNode()
    {
        var best = vpn.subscriptions
            .SelectMany(s => s.nodes.Select(n => (sub: s, node: n)))
            .Where(x => x.node.pingMs is > 0)
            .OrderBy(x => x.node.pingMs)
            .FirstOrDefault();
        if (best.node == null) { Notify("Сначала выполните тест пинга."); return; }
        vpn.selectedSubId = best.sub.id;
        vpn.selectedNodeId = best.node.id;
        if (vpn.enabled) StartVpnTransportIfNeeded();
        ApplyVpnRuntimeState();
        vpn.Save(VpnFile);
        PublishVpn();
        Notify($"Лучший сервер: {best.node.name} ({best.node.pingMs} ms)");
    }

    void OpenCoresFolder()
    {
        try
        {
            string dir = Path.Combine(AppContext.BaseDirectory, "cores");
            Directory.CreateDirectory(dir);
            Process.Start(new ProcessStartInfo("explorer.exe", $"\"{dir}\"") { UseShellExecute = true })?.Dispose();
        }
        catch (Exception ex) { Notify("Не удалось открыть папку cores: " + ex.Message); }
    }

    static List<string> ReadDomainList(JsonElement arr) =>
        arr.EnumerateArray()
            .Where(x => x.ValueKind == JsonValueKind.String)
            .Select(x => x.GetString()!.Trim().ToLowerInvariant())
            .Where(s => s.Length > 0)
            .Distinct()
            .Take(200)
            .ToList();

    async Task RefreshOrAddSubscription(string url, string? existingId)
    {
        var sub = existingId != null ? vpn.subscriptions.FirstOrDefault(s => s.id == existingId) : null;
        string targetUrl = sub?.url ?? url;
        if (!Web(targetUrl))
        {
            vpnError = "Укажите корректную ссылку на подписку (http/https).";
            PublishVpn();
            return;
        }

        vpnError = "";
        vpnStatusText = "Обновление подписки…";
        PublishVpn();

        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, targetUrl);
            using var resp = await vpnHttp.SendAsync(req);
            resp.EnsureSuccessStatusCode();
            string body = await resp.Content.ReadAsStringAsync();

            var parsed = ParseSubscriptionPayload(body);
            if (sub == null)
            {
                sub = new VpnSubscription { url = targetUrl };
                vpn.subscriptions.Insert(0, sub);
            }

            ApplySubscriptionHeaders(sub, resp);
            sub.nodes = parsed;
            sub.updatedAt = DateTime.Now.ToString("dd.MM.yyyy HH:mm");
            sub.error = parsed.Count == 0 ? "Подписка не содержит поддерживаемых серверов." : "";

            if (string.IsNullOrEmpty(vpn.selectedNodeId) && parsed.Count > 0)
            {
                vpn.selectedSubId = sub.id;
                vpn.selectedNodeId = parsed[0].id;
            }

            vpnStatusText = vpn.enabled ? "Подключён (только браузер)" : "Отключён";
            ApplyVpnRuntimeState();
            vpn.Save(VpnFile);
            PublishVpn();
            Notify($"Профиль обновлён · серверов: {parsed.Count}");
        }
        catch (Exception ex)
        {
            if (sub != null) sub.error = ex.Message;
            vpnError = "Не удалось обновить подписку: " + ex.Message;
            vpnStatusText = vpn.enabled ? "Подключён (только браузер)" : "Отключён";
            PublishVpn();
        }
    }

    static void ApplySubscriptionHeaders(VpnSubscription sub, HttpResponseMessage resp)
    {
        if (resp.Headers.TryGetValues("profile-title", out var titles))
        {
            string raw = titles.FirstOrDefault() ?? "";
            if (raw.StartsWith("base64:", StringComparison.OrdinalIgnoreCase))
            {
                try { raw = Encoding.UTF8.GetString(DecodeBase64Flexible(raw[7..])); }
                catch (FormatException) { }
            }
            if (raw.Trim().Length > 0) sub.title = raw.Trim();
        }
        if (sub.title == "Подписка" && Uri.TryCreate(sub.url, UriKind.Absolute, out var u))
            sub.title = u.Host;

        if (resp.Headers.TryGetValues("profile-update-interval", out var ivs) &&
            int.TryParse(ivs.FirstOrDefault(), out int hours) && hours > 0)
            sub.updateIntervalHours = hours;

        if (resp.Headers.TryGetValues("subscription-userinfo", out var infos))
        {
            var info = ParseUserInfoHeader(infos.FirstOrDefault() ?? "");
            sub.upload = info.upload;
            sub.download = info.download;
            sub.total = info.total;
            sub.expire = info.expire;
        }
    }

    internal static (long upload, long download, long total, long expire) ParseUserInfoHeader(string header)
    {
        long up = 0, down = 0, total = 0, exp = 0;
        foreach (var part in header.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var kv = part.Split('=', 2, StringSplitOptions.TrimEntries);
            if (kv.Length != 2 || !long.TryParse(kv[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out long val))
                continue;
            switch (kv[0].ToLowerInvariant())
            {
                case "upload": up = val; break;
                case "download": down = val; break;
                case "total": total = val; break;
                case "expire": exp = val; break;
            }
        }
        return (up, down, total, exp);
    }

    internal static List<VpnNode> ParseSubscriptionPayload(string body)
    {
        string text = body.Trim();
        if (text.Length == 0) return [];

        if (!text.Contains("://") && !text.StartsWith('{') && !text.StartsWith('['))
        {
            try { text = Encoding.UTF8.GetString(DecodeBase64Flexible(text)); }
            catch (FormatException) { }
        }

        var nodes = new List<VpnNode>();
        if (text.TrimStart().StartsWith('{') || text.TrimStart().StartsWith('['))
        {
            nodes.AddRange(ParseJsonNodes(text));
            if (nodes.Count > 0) return nodes;
        }

        foreach (string rawLine in text.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries))
        {
            string line = rawLine.Trim();
            if (line.Length == 0) continue;
            var node = ParseNodeUri(line);
            if (node != null) nodes.Add(node);
        }
        return nodes;
    }

    static List<VpnNode> ParseJsonNodes(string json)
    {
        var list = new List<VpnNode>();
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in root.EnumerateArray())
                    if (item.ValueKind == JsonValueKind.Object && item.TryGetProperty("outbounds", out _))
                        list.Add(CreateJsonNode(item));
            }
            else if (root.ValueKind == JsonValueKind.Object && root.TryGetProperty("outbounds", out _))
            {
                list.Add(CreateJsonNode(root));
            }
        }
        catch (JsonException) { }
        return list;
    }

    static VpnNode CreateJsonNode(JsonElement obj)
    {
        string name = obj.TryGetProperty("remarks", out var r) ? r.GetString() ?? "JSON Config" : "JSON Config";
        string proto = "json", host = "", transport = "tcp", security = "none";
        int port = 443;

        if (obj.TryGetProperty("outbounds", out var outs) && outs.ValueKind == JsonValueKind.Array)
        {
            foreach (var ob in outs.EnumerateArray())
            {
                string p = ob.TryGetProperty("protocol", out var pp) ? pp.GetString() ?? "" : "";
                if (p is "freedom" or "blackhole" or "dns") continue;
                proto = p;
                if (ob.TryGetProperty("settings", out var st) && st.TryGetProperty("vnext", out var vn) && vn.GetArrayLength() > 0)
                {
                    host = vn[0].TryGetProperty("address", out var a) ? a.GetString() ?? "" : "";
                    port = vn[0].TryGetProperty("port", out var pt) ? pt.GetInt32() : 443;
                }
                if (ob.TryGetProperty("streamSettings", out var ss))
                {
                    if (ss.TryGetProperty("network", out var nw)) transport = nw.GetString() ?? "tcp";
                    if (ss.TryGetProperty("security", out var sec)) security = sec.GetString() ?? "none";
                }
                break;
            }
        }

        string tags = $"{proto.ToUpperInvariant()} / {transport.ToUpperInvariant()}" +
            (security != "none" ? $" / {security.ToUpperInvariant()}" : "") + " / JSON";
        return new VpnNode { name = name, rawUri = obj.GetRawText(), protocol = proto, host = host, port = port, transport = transport, security = security, tags = tags };
    }

    internal static VpnNode? ParseNodeUri(string uri)
    {
        if (uri.StartsWith("vmess://", StringComparison.OrdinalIgnoreCase))
        {
            try
            {
                string json = Encoding.UTF8.GetString(DecodeBase64Flexible(uri[8..]));
                using var doc = JsonDocument.Parse(json);
                var r = doc.RootElement;
                string name = r.TryGetProperty("ps", out var ps) ? ps.GetString() ?? "VMess" : "VMess";
                string host = r.TryGetProperty("add", out var add) ? add.GetString() ?? "" : "";
                int port = 443;
                if (r.TryGetProperty("port", out var pEl))
                {
                    if (pEl.ValueKind == JsonValueKind.Number) port = pEl.GetInt32();
                    else if (pEl.ValueKind == JsonValueKind.String) int.TryParse(pEl.GetString(), out port);
                }
                string net = r.TryGetProperty("net", out var nEl) ? nEl.GetString() ?? "tcp" : "tcp";
                string tls = r.TryGetProperty("tls", out var tEl) ? tEl.GetString() ?? "none" : "none";
                string tags = $"VMESS / {net.ToUpperInvariant()}" + (tls.Length > 0 && tls != "none" ? $" / {tls.ToUpperInvariant()}" : "");
                return new VpnNode { name = name, rawUri = uri, protocol = "vmess", host = host, port = port, transport = net, security = tls, tags = tags };
            }
            catch (Exception ex) when (ex is FormatException or JsonException) { return null; }
        }

        if (!Uri.TryCreate(uri, UriKind.Absolute, out var u)) return null;
        string scheme = u.Scheme.ToLowerInvariant();
        if (scheme is not ("vless" or "trojan" or "ss" or "http" or "https" or "socks5")) return null;

        var query = ParseQuery(u.Query);
        string fragment = u.Fragment.Length > 1 ? Uri.UnescapeDataString(u.Fragment[1..]) : "";
        string nameFinal = fragment.Length > 0 ? fragment : $"{u.Host}:{u.Port}";
        string transportType = query.GetValueOrDefault("type", query.GetValueOrDefault("net", "tcp"));
        string secType = query.GetValueOrDefault("security", scheme == "https" ? "tls" : "none");
        string tagStr = scheme.ToUpperInvariant() + " / " + transportType.ToUpperInvariant() +
            (secType is not ("" or "none") ? " / " + secType.ToUpperInvariant() : "");

        return new VpnNode
        {
            name = nameFinal,
            rawUri = uri,
            protocol = scheme,
            host = u.Host,
            port = u.Port > 0 ? u.Port : (scheme is "https" or "vless" or "trojan" ? 443 : 80),
            transport = transportType.ToLowerInvariant(),
            security = secType.ToLowerInvariant(),
            tags = tagStr
        };
    }

    async Task TestVpnPings(string? subId)
    {
        if (vpnPinging) return;
        vpnPinging = true;
        PublishVpn();
        try
        {
            var targets = (subId != null
                ? vpn.subscriptions.Where(s => s.id == subId)
                : vpn.subscriptions)
                .SelectMany(s => s.nodes)
                .Where(n => n.host.Length > 0 && n.port > 0)
                .ToList();

            using var gate = new SemaphoreSlim(6);
            var tasks = targets.Select(async node =>
            {
                await gate.WaitAsync();
                try { node.pingMs = await TcpPingAsync(node.host, node.port, 3000); }
                finally { gate.Release(); }
            });
            await Task.WhenAll(tasks);
            vpn.Save(VpnFile);
        }
        finally
        {
            vpnPinging = false;
            PublishVpn();
        }
    }

    static async Task<int> TcpPingAsync(string host, int port, int timeoutMs)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            using var client = new TcpClient();
            using var cts = new CancellationTokenSource(timeoutMs);
            await client.ConnectAsync(host, port, cts.Token);
            sw.Stop();
            return (int)Math.Max(1, sw.ElapsedMilliseconds);
        }
        catch (Exception) { return -1; }
    }

    internal static string BuildXrayConfigJson(VpnNode node, int localPort, bool localDns)
    {
        if (node.rawUri.TrimStart().StartsWith('{'))
            return node.rawUri;

        object outbound;
        var uri = new Uri(node.rawUri);
        var q = ParseQuery(uri.Query);
        string userInfo = Uri.UnescapeDataString(uri.UserInfo);
        string net = node.transport is "grpc" or "ws" or "httpupgrade" or "xhttp" ? node.transport : "tcp";

        object stream = new
        {
            network = net,
            security = node.security is "reality" or "tls" ? node.security : "none",
            tlsSettings = node.security == "tls" ? new { serverName = q.GetValueOrDefault("sni", node.host) } : null,
            realitySettings = node.security == "reality" ? new
            {
                serverName = q.GetValueOrDefault("sni", node.host),
                fingerprint = q.GetValueOrDefault("fp", "chrome"),
                publicKey = q.GetValueOrDefault("pbk", ""),
                shortId = q.GetValueOrDefault("sid", "")
            } : null,
            grpcSettings = net == "grpc" ? new { serviceName = q.GetValueOrDefault("serviceName", "") } : null,
            wsSettings = net == "ws" ? new { path = q.GetValueOrDefault("path", "/"), headers = new { Host = q.GetValueOrDefault("host", node.host) } } : null
        };

        outbound = node.protocol switch
        {
            "vless" => new
            {
                tag = "proxy",
                protocol = "vless",
                settings = new { vnext = new[] { new { address = node.host, port = node.port, users = new[] { new { id = userInfo, encryption = q.GetValueOrDefault("encryption", "none"), flow = q.GetValueOrDefault("flow", "") } } } } },
                streamSettings = stream
            },
            "trojan" => new
            {
                tag = "proxy",
                protocol = "trojan",
                settings = new { servers = new[] { new { address = node.host, port = node.port, password = userInfo } } },
                streamSettings = stream
            },
            _ => new { tag = "proxy", protocol = "freedom" }
        };

        var cfg = new Dictionary<string, object>
        {
            ["log"] = new { loglevel = "warning" },
            ["inbounds"] = new[]
            {
                new { tag = "socks-in", listen = "127.0.0.1", port = localPort, protocol = "socks", settings = new { udp = true } }
            },
            ["outbounds"] = new object[]
            {
                outbound,
                new { tag = "direct", protocol = "freedom" }
            }
        };
        if (localDns) cfg["dns"] = new { servers = new[] { "localhost", "1.1.1.1" } };

        return JsonSerializer.Serialize(cfg, new JsonSerializerOptions
        {
            WriteIndented = true,
            DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
        });
    }

    internal static string BuildSingboxConfigJson(VpnNode node, int localPort, bool localDns)
    {
        var cfg = new Dictionary<string, object>
        {
            ["log"] = new { level = "warn" },
            ["inbounds"] = new[] { new { type = "mixed", tag = "mixed-in", listen = "127.0.0.1", listen_port = localPort } },
            ["outbounds"] = new object[]
            {
                new { type = "direct", tag = "direct" },
                new { type = node.protocol is "vless" or "trojan" or "vmess" ? node.protocol : "direct", tag = "proxy", server = node.host, server_port = node.port }
            }
        };
        if (localDns) cfg["dns"] = new { servers = new[] { new { tag = "local", address = "local" } } };
        return JsonSerializer.Serialize(cfg, new JsonSerializerOptions { WriteIndented = true });
    }

    static Dictionary<string, string> ParseQuery(string query)
    {
        var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (query.Length <= 1) return dict;
        foreach (var pair in query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var kv = pair.Split('=', 2);
            string k = Uri.UnescapeDataString(kv[0]);
            string v = kv.Length == 2 ? Uri.UnescapeDataString(kv[1].Replace('+', ' ')) : "";
            dict[k] = v;
        }
        return dict;
    }

    static byte[] DecodeBase64Flexible(string s)
    {
        string clean = Regex.Replace(s, @"\s+", "").Replace('-', '+').Replace('_', '/');
        int pad = clean.Length % 4;
        if (pad > 0) clean += new string('=', 4 - pad);
        return Convert.FromBase64String(clean);
    }
}
