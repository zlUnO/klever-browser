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
    bool vpnLoading;
    bool? vpnProxyReachable;

    static readonly string[] SubUserAgents =
    [
        "Happ/3.4.0 (Windows NT 10.0; Win64; x64)",
        "v2rayN/6.59",
        "clash-verge/2.0.3",
        "mihomo/1.19.0",
        "KleverBrowser/1.0.33"
    ];

    static readonly HttpClient sharedVpnHttp = BuildVpnHttp();
    static HttpClient BuildVpnHttp()
    {
        var handler = new HttpClientHandler
        {
            AllowAutoRedirect = true,
            MaxAutomaticRedirections = 10,
            AutomaticDecompression = DecompressionMethods.All
        };
        var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(20) };
        client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "*/*");
        client.DefaultRequestHeaders.TryAddWithoutValidation("Accept-Language", "ru-RU,ru;q=0.9,en;q=0.8");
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
                loading = vpnLoading,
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
            case "readClipboard":
            {
                string clip = "";
                try { if (Clipboard.ContainsText()) clip = Clipboard.GetText().Trim(); } catch { }
                Send(new { vpnClipboard = clip });
                break;
            }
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
            case "downloadCore":
                await DownloadVpnCoreAsync(arg.TryGetProperty("core", out var coreEl) ? coreEl.GetString() ?? "xray" : "xray");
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

    static readonly string[] VpnDeepLinkPrefixes =
    [
        "happ://", "v2raytun://", "v2rayng://", "v2rayn://", "shadowrocket://",
        "sing-box://", "clash://", "clashmeta://", "nekobox://", "hiddify://",
        "streisand://", "sub://", "klever://vpn/import",
        "vless://", "vmess://", "trojan://", "ss://", "ssr://", "hysteria2://", "hy2://", "tuic://"
    ];

    internal static bool IsVpnDeepLinkScheme(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return false;
        string s = raw.Trim();
        foreach (string p in VpnDeepLinkPrefixes)
            if (s.StartsWith(p, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    static string? ExtractQueryParam(string raw, params string[] keys)
    {
        int qIdx = raw.IndexOf('?');
        if (qIdx < 0) return null;
        string query = raw[(qIdx + 1)..].Split('#', 2)[0];
        foreach (string part in query.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            int eq = part.IndexOf('=');
            if (eq <= 0) continue;
            string k = Uri.UnescapeDataString(part[..eq]);
            if (keys.Any(x => string.Equals(x, k, StringComparison.OrdinalIgnoreCase)))
                return Uri.UnescapeDataString(part[(eq + 1)..].Replace('+', ' ')).Trim();
        }
        return null;
    }

    static string UnwrapSubscriptionLink(string raw)
    {
        string s = raw.Trim().Trim('\uFEFF', '"', '\'');
        if (s.StartsWith("happ://add/", StringComparison.OrdinalIgnoreCase))
            return Uri.UnescapeDataString(s[11..].Trim());
        if (s.StartsWith("v2raytun://import/", StringComparison.OrdinalIgnoreCase))
            return Uri.UnescapeDataString(s[18..].Trim());
        if (s.StartsWith("hiddify://import/", StringComparison.OrdinalIgnoreCase))
            return Uri.UnescapeDataString(s[17..].Split('#', 2)[0].Trim());
        if (s.StartsWith("streisand://import/", StringComparison.OrdinalIgnoreCase))
            return Uri.UnescapeDataString(s[19..].Split('#', 2)[0].Trim());
        if (s.StartsWith("shadowrocket://add/", StringComparison.OrdinalIgnoreCase))
        {
            string rest = Uri.UnescapeDataString(s[19..].Split('#', 2)[0].Trim());
            if (rest.StartsWith("sub://", StringComparison.OrdinalIgnoreCase)) return UnwrapSubscriptionLink(rest);
            return rest;
        }
        if (s.StartsWith("sing-box://", StringComparison.OrdinalIgnoreCase) ||
            s.StartsWith("clash://", StringComparison.OrdinalIgnoreCase) ||
            s.StartsWith("clashmeta://", StringComparison.OrdinalIgnoreCase) ||
            s.StartsWith("v2rayng://", StringComparison.OrdinalIgnoreCase) ||
            s.StartsWith("v2rayn://", StringComparison.OrdinalIgnoreCase) ||
            s.StartsWith("nekobox://", StringComparison.OrdinalIgnoreCase) ||
            s.StartsWith("klever://vpn/import", StringComparison.OrdinalIgnoreCase))
        {
            string? urlParam = ExtractQueryParam(s, "url", "sub", "link", "config");
            if (!string.IsNullOrWhiteSpace(urlParam))
                return UnwrapSubscriptionLink(urlParam);
        }
        if (s.StartsWith("happ://crypt", StringComparison.OrdinalIgnoreCase) || s.StartsWith("happ://", StringComparison.OrdinalIgnoreCase))
            return s;
        if (s.StartsWith("sub://", StringComparison.OrdinalIgnoreCase))
        {
            string b64 = s[6..].Split('#', 2)[0].Trim();
            try
            {
                string decoded = Encoding.UTF8.GetString(DecodeBase64Flexible(b64)).Trim();
                if (decoded.Length > 0) return decoded;
            }
            catch (FormatException) { }
        }
        return s;
    }

    async Task DownloadVpnCoreAsync(string core)
    {
        bool isXray = string.Equals(core, "xray", StringComparison.OrdinalIgnoreCase);
        string exeName = isXray ? "xray.exe" : "sing-box.exe";
        string zipName = isXray ? "xray-win-x64.zip" : "sing-box-win-x64.zip";
        string[] candidateUrls = isXray
            ? [
                $"https://github.com/zlUnO/klever-browser/releases/latest/download/{zipName}",
                "https://github.com/XTLS/Xray-core/releases/latest/download/Xray-windows-64.zip"
              ]
            : [
                $"https://github.com/zlUnO/klever-browser/releases/latest/download/{zipName}"
              ];

        string coresDir = Path.Combine(AppContext.BaseDirectory, "cores");
        string targetExe = Path.Combine(coresDir, exeName);
        string tmpZip = Path.Combine(Path.GetTempPath(), $"klever-core-{Guid.NewGuid():N}.zip");
        vpnLoading = true;
        vpnError = "";
        vpnStatusText = $"Скачивание {exeName}…";
        PublishVpn();
        try
        {
            Directory.CreateDirectory(coresDir);
            bool downloaded = false;
            using var dlHttp = new HttpClient { Timeout = TimeSpan.FromMinutes(3) };
            dlHttp.DefaultRequestHeaders.UserAgent.ParseAdd($"KleverBrowser/{CurrentAppVersion}");
            foreach (string u in candidateUrls)
            {
                try
                {
                    using var resp = await dlHttp.GetAsync(u, HttpCompletionOption.ResponseHeadersRead);
                    if (!resp.IsSuccessStatusCode) continue;
                    await using var net = await resp.Content.ReadAsStreamAsync();
                    await using var fs = File.Create(tmpZip);
                    await net.CopyToAsync(fs);
                    downloaded = true;
                    break;
                }
                catch (Exception ex) { LogErr("vpn-core-dl", ex); }
            }
            if (!downloaded)
            {
                vpnError = $"Не удалось скачать {zipName}. Поместите {exeName} в папку cores\\ вручную.";
                Notify(vpnError);
                return;
            }
            using (var archive = System.IO.Compression.ZipFile.OpenRead(tmpZip))
            {
                var entry = archive.Entries.FirstOrDefault(e =>
                    Path.GetFileName(e.FullName).Equals(exeName, StringComparison.OrdinalIgnoreCase)
                    && e.Length > 0 && e.Length < 150 * 1024 * 1024);
                if (entry == null)
                {
                    vpnError = $"В архиве {zipName} не найден {exeName}.";
                    return;
                }
                string fullDst = Path.GetFullPath(targetExe);
                string dirPrefix = Path.GetFullPath(coresDir) + Path.DirectorySeparatorChar;
                if (!fullDst.StartsWith(dirPrefix, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("Invalid extraction path.");
                using var es = entry.Open();
                using var outFs = File.Create(fullDst + ".tmp");
                await es.CopyToAsync(outFs);
                outFs.Close();
                File.Move(fullDst + ".tmp", fullDst, true);
            }
            vpnStatusText = $"{exeName} установлен";
            Notify($"Ядро {exeName} успешно скачано в cores\\.");
        }
        catch (Exception ex)
        {
            LogErr("vpn-core-install", ex);
            vpnError = "Ошибка установки ядра: " + ex.Message;
            Notify(vpnError);
        }
        finally
        {
            try { if (File.Exists(tmpZip)) File.Delete(tmpZip); } catch { }
            vpnLoading = false;
            PublishVpn();
        }
    }

    static string DetectSafeFormatHint(string body)
    {
        string t = body.TrimStart('\uFEFF', ' ', '\t', '\n', '\n');
        if (t.Length == 0) return "пустой ответ";
        if (t.StartsWith("<!DOCTYPE", StringComparison.OrdinalIgnoreCase) || t.StartsWith("<html", StringComparison.OrdinalIgnoreCase))
            return "HTML-страница (возможно, защита или неверная ссылка)";
        if (t.StartsWith('{') || t.StartsWith('['))
            return "JSON";
        if (Regex.IsMatch(t, @"^proxies\s*:", RegexOptions.Multiline))
            return "YAML (Clash)";
        if (t.StartsWith("happ://", StringComparison.OrdinalIgnoreCase))
            return "ссылка happ:// (закрытый формат клиента Happ)";
        if (!t.Contains("://") && Regex.IsMatch(t[..Math.Min(t.Length, 128)], @"^[A-Za-z0-9+/=_\-\s]+$"))
            return "Base64";
        return "неизвестный текстовый формат";
    }

    static string FormatVpnHttpError(Exception ex)
    {
        if (ex is TaskCanceledException)
            return "Превышено время ожидания ответа от сервера (таймаут 20 сек).";
        if (ex.InnerException is System.Security.Authentication.AuthenticationException || ex is System.Security.Authentication.AuthenticationException)
            return "Ошибка TLS/SSL-сертификата сервера подписки.";
        if (ex.InnerException is SocketException se)
            return se.SocketErrorCode switch
            {
                SocketError.HostNotFound => "Домен сервера подписки не найден (ошибка DNS).",
                SocketError.ConnectionRefused => "Сервер подписки отклонил соединение.",
                SocketError.TimedOut => "Сервер подписки не отвечает (таймаут сети).",
                _ => $"Сетевая ошибка ({se.SocketErrorCode})."
            };
        if (ex is HttpRequestException hre)
        {
            if (hre.StatusCode is HttpStatusCode code)
            {
                return code switch
                {
                    HttpStatusCode.Unauthorized => "Ошибка HTTP 401: требуется авторизация или неверный ключ подписки.",
                    HttpStatusCode.Forbidden => "Ошибка HTTP 403: доступ отклонён (защита WAF или ограничение User-Agent).",
                    HttpStatusCode.NotFound => "Ошибка HTTP 404: подписка не найдена (ссылка устарела или удалена).",
                    (HttpStatusCode)429 => "Ошибка HTTP 429: слишком много запросов, попробуйте позже.",
                    _ when (int)code >= 500 => $"Ошибка сервера подписки (HTTP {(int)code}).",
                    _ => $"Ошибка HTTP {(int)code}."
                };
            }
            return "Не удалось подключиться к серверу подписки (проверьте интернет или VPN).";
        }
        return ex.Message;
    }

    async Task RefreshOrAddSubscription(string url, string? existingId)
    {
        if (vpnLoading) return;
        vpn.subscriptions ??= [];
        var sub = existingId != null ? vpn.subscriptions.FirstOrDefault(s => s != null && s.id == existingId) : null;
        string rawInput = sub?.url ?? url;
        string unwrapped = UnwrapSubscriptionLink(rawInput);

        // Allow pasting a direct node URI or multi-line base64/text payload without HTTP fetch
        if (sub == null && !Web(unwrapped))
        {
            var (directNodes, directSkipped) = ParseSubscriptionPayloadWithStats(unwrapped);
            if (directNodes.Count > 0)
            {
                sub = new VpnSubscription
                {
                    title = directNodes.Count == 1 ? directNodes[0].name : $"Импорт ({directNodes.Count})",
                    url = unwrapped.StartsWith("http", StringComparison.OrdinalIgnoreCase) ? unwrapped : "",
                    nodes = directNodes,
                    updatedAt = DateTime.Now.ToString("dd.MM.yyyy HH:mm"),
                    error = directSkipped > 0 ? $"Пропущено неподдерживаемых строк: {directSkipped}." : ""
                };
                vpn.subscriptions.Insert(0, sub);
                if (string.IsNullOrEmpty(vpn.selectedNodeId))
                {
                    vpn.selectedSubId = sub.id;
                    vpn.selectedNodeId = directNodes[0].id;
                }
                vpnError = "";
                vpnStatusText = vpn.enabled ? "Подключён (только браузер)" : "Отключён";
                ApplyVpnRuntimeState();
                vpn.Save(VpnFile);
                PublishVpn();
                Notify($"Импортировано серверов: {directNodes.Count}" + (directSkipped > 0 ? $" (пропущено: {directSkipped})" : ""));
                return;
            }
            if (unwrapped.StartsWith("happ://crypt", StringComparison.OrdinalIgnoreCase))
            {
                vpnError = "Зашифрованная ссылка happ://crypt поддерживается только в самом приложении Happ. Скопируйте обычную https:// ссылку подписки.";
                PublishVpn();
                return;
            }
            vpnError = "Укажите корректную ссылку на подписку (https://, http://, sub://) или URI сервера (vless://, vmess://, trojan://, ss://, hy2://).";
            PublishVpn();
            return;
        }

        string targetUrl = Web(unwrapped) ? unwrapped : (sub?.url ?? "");
        if (!Web(targetUrl))
        {
            vpnError = "Укажите корректную ссылку на подписку (http/https).";
            PublishVpn();
            return;
        }

        vpnLoading = true;
        vpnError = "";
        vpnStatusText = "Загрузка подписки…";
        PublishVpn();

        try
        {
            List<VpnNode> parsed = [];
            int skipped = 0;
            HttpResponseMessage? bestResp = null;
            string lastBody = "";
            Exception? lastEx = null;
            HttpStatusCode? lastStatus = null;

            foreach (string ua in SubUserAgents)
            {
                HttpResponseMessage? resp = null;
                try
                {
                    using var req = new HttpRequestMessage(HttpMethod.Get, targetUrl);
                    req.Headers.TryAddWithoutValidation("User-Agent", ua);
                    req.Headers.TryAddWithoutValidation("Accept", "*/*");
                    resp = await vpnHttp.SendAsync(req);
                    if (!resp.IsSuccessStatusCode)
                    {
                        lastStatus = resp.StatusCode;
                        lastEx = new HttpRequestException($"HTTP {(int)resp.StatusCode}", null, resp.StatusCode);
                        resp.Dispose();
                        // Retry with another User-Agent for 400/403/404/406/415/422
                        if (lastStatus is HttpStatusCode.Forbidden or HttpStatusCode.NotFound or HttpStatusCode.NotAcceptable or HttpStatusCode.BadRequest)
                            continue;
                        break;
                    }
                    string body = resp.Content != null ? (await resp.Content.ReadAsStringAsync() ?? "") : "";
                    lastBody = body;
                    var (nodes, sk) = ParseSubscriptionPayloadWithStats(body);
                    if (nodes.Count > 0)
                    {
                        bestResp?.Dispose();
                        bestResp = resp;
                        parsed = nodes;
                        skipped = sk;
                        break;
                    }
                    // Keep first 2xx response for headers if all UAs yield 0 nodes
                    if (bestResp == null)
                    {
                        bestResp = resp;
                        skipped = sk;
                    }
                    else
                    {
                        resp.Dispose();
                    }
                }
                catch (Exception ex)
                {
                    resp?.Dispose();
                    lastEx = ex;
                    // Network/DNS/TLS/timeout errors won't be solved by changing UA
                    if (ex is TaskCanceledException || ex.InnerException is SocketException || ex.InnerException is System.Security.Authentication.AuthenticationException)
                        break;
                }
            }

            using (bestResp)
            {
                if (bestResp == null && lastEx != null)
                    throw lastEx;

                if (parsed.Count == 0)
                {
                    string hint = DetectSafeFormatHint(lastBody);
                    string msg = lastBody.Trim().Length == 0
                        ? "Сервер вернул пустой ответ (попробуйте обновить подписку в панели)."
                        : $"Серверы не распознаны (формат ответа: {hint}" + (skipped > 0 ? $", пропущено строк: {skipped}" : "") + ").";
                    if (sub != null) sub.error = msg;
                    vpnError = msg;
                    vpnStatusText = vpn.enabled ? "Подключён (только браузер)" : "Отключён";
                    return;
                }

                if (sub == null)
                {
                    sub = new VpnSubscription { url = targetUrl };
                    vpn.subscriptions.Insert(0, sub);
                }

                if (bestResp != null) ApplySubscriptionHeaders(sub, bestResp);
                sub.nodes = parsed;
                sub.updatedAt = DateTime.Now.ToString("dd.MM.yyyy HH:mm");
                sub.error = skipped > 0 ? $"Часть записей пропущена ({skipped}): неподдерживаемый формат." : "";

                if (string.IsNullOrEmpty(vpn.selectedNodeId) && parsed.Count > 0)
                {
                    vpn.selectedSubId = sub.id;
                    vpn.selectedNodeId = parsed[0].id;
                }

                vpnStatusText = vpn.enabled ? "Подключён (только браузер)" : "Отключён";
                ApplyVpnRuntimeState();
                vpn.Save(VpnFile);
                Notify($"Подписка обновлена · серверов: {parsed.Count}" + (skipped > 0 ? $" (пропущено: {skipped})" : ""));
            }
        }
        catch (Exception ex)
        {
            string friendly = ex is NullReferenceException
                ? "внутренняя ошибка разбора ответа панели (NullReferenceException). Проверьте, что ссылка ведёт на подписку, а не на HTML-страницу."
                : FormatVpnHttpError(ex);
            if (sub != null) sub.error = friendly;
            vpnError = "Не удалось добавить подписку: " + friendly;
            vpnStatusText = vpn.enabled ? "Подключён (только браузер)" : "Отключён";
        }
        finally
        {
            vpnLoading = false;
            PublishVpn();
        }
    }

    static void ApplySubscriptionHeaders(VpnSubscription sub, HttpResponseMessage? resp)
    {
        if (sub == null || resp?.Headers == null) return;
        try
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
        catch { }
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

    internal static List<VpnNode> ParseSubscriptionPayload(string body) =>
        ParseSubscriptionPayloadWithStats(body).nodes;

    internal static (List<VpnNode> nodes, int skipped) ParseSubscriptionPayloadWithStats(string body)
    {
        string text = body.Trim().TrimStart('\uFEFF').Trim();
        if (text.Length == 0) return ([], 0);

        // Decode Base64 if payload doesn't already look like URIs, JSON, YAML, or HTML
        if (!text.Contains("://") && !text.StartsWith('{') && !text.StartsWith('[') &&
            !text.StartsWith('<') && !Regex.IsMatch(text, @"^proxies\s*:", RegexOptions.Multiline))
        {
            try
            {
                string decoded = Encoding.UTF8.GetString(DecodeBase64Flexible(text)).TrimStart('\uFEFF').Trim();
                if (decoded.Length > 0) text = decoded;
            }
            catch (FormatException) { }
        }

        var nodes = new List<VpnNode>();
        int skipped = 0;

        // JSON (sing-box / Xray outbounds)
        if (text.StartsWith('{') || text.StartsWith('['))
        {
            nodes.AddRange(ParseJsonNodes(text));
            if (nodes.Count > 0) return (nodes, 0);
        }

        // Clash / Mihomo YAML (lightweight proxies: section parser)
        if (Regex.IsMatch(text, @"^proxies\s*:", RegexOptions.Multiline))
        {
            var yamlNodes = ParseClashYamlNodes(text);
            if (yamlNodes.Count > 0) return (yamlNodes, 0);
        }

        // Plain URI lines (supports vless/vmess/trojan/ss/hy2/hysteria2/tuic/socks/socks5/http/https)
        foreach (string rawLine in text.Split(['\n', '\n'], StringSplitOptions.RemoveEmptyEntries))
        {
            string line = rawLine.Trim().TrimStart('\uFEFF');
            if (line.Length == 0 || line.StartsWith('#') || line.StartsWith("//")) continue;
            if (line.StartsWith("sub://", StringComparison.OrdinalIgnoreCase))
            {
                string unwrapped = UnwrapSubscriptionLink(line);
                if (unwrapped != line)
                {
                    var subRes = ParseSubscriptionPayloadWithStats(unwrapped);
                    nodes.AddRange(subRes.nodes);
                    skipped += subRes.skipped;
                    continue;
                }
            }
            var node = ParseNodeUri(line);
            if (node != null) nodes.Add(node);
            else if (line.Contains("://")) skipped++;
        }
        return (nodes, skipped);
    }

    static List<VpnNode> ParseClashYamlNodes(string yaml)
    {
        var list = new List<VpnNode>();
        bool inProxies = false;
        Dictionary<string, string>? cur = null;

        void Flush()
        {
            if (cur == null) return;
            string type = cur.GetValueOrDefault("type", "").ToLowerInvariant();
            string server = cur.GetValueOrDefault("server", "");
            int.TryParse(cur.GetValueOrDefault("port", "443"), NumberStyles.Integer, CultureInfo.InvariantCulture, out int port);
            string name = cur.GetValueOrDefault("name", server);
            if (type.Length > 0 && server.Length > 0 && port is > 0 and <= 65535)
            {
                string net = cur.GetValueOrDefault("network", "tcp").ToLowerInvariant();
                string sec = cur.GetValueOrDefault("tls", "") == "true" ? "tls" : "none";
                string tags = $"{type.ToUpperInvariant()} / {net.ToUpperInvariant()}" + (sec != "none" ? $" / {sec.ToUpperInvariant()}" : "") + " / YAML";
                list.Add(new VpnNode
                {
                    name = name,
                    rawUri = $"{type}://{server}:{port}#{Uri.EscapeDataString(name)}",
                    protocol = type,
                    host = server,
                    port = port,
                    transport = net,
                    security = sec,
                    tags = tags
                });
            }
            cur = null;
        }

        foreach (string rawLine in yaml.Split(['\n', '\n']))
        {
            string line = rawLine.TrimEnd();
            string trim = line.TrimStart();
            if (trim.Length == 0 || trim.StartsWith('#')) continue;
            if (!char.IsWhiteSpace(line[0]))
            {
                if (inProxies) { Flush(); inProxies = false; }
                if (trim.StartsWith("proxies:", StringComparison.OrdinalIgnoreCase)) inProxies = true;
                continue;
            }
            if (!inProxies) continue;
            if (trim.StartsWith("- "))
            {
                Flush();
                cur = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                string rest = trim[2..].Trim();
                if (rest.StartsWith('{') && rest.EndsWith('}'))
                {
                    foreach (var pair in rest[1..^1].Split(','))
                    {
                        var kv = pair.Split(':', 2);
                        if (kv.Length == 2) cur[kv[0].Trim()] = kv[1].Trim().Trim('"', '\'');
                    }
                    Flush();
                }
                else
                {
                    var kv = rest.Split(':', 2);
                    if (kv.Length == 2) cur[kv[0].Trim()] = kv[1].Trim().Trim('"', '\'');
                }
            }
            else if (cur != null)
            {
                var kv = trim.Split(':', 2);
                if (kv.Length == 2) cur[kv[0].Trim()] = kv[1].Trim().Trim('"', '\'');
            }
        }
        Flush();
        return list;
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
                    port = vn[0].TryGetProperty("port", out var pt) && pt.ValueKind == JsonValueKind.Number && pt.TryGetInt32(out int pNum) ? pNum : 443;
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
                    if (pEl.ValueKind == JsonValueKind.Number && pEl.TryGetInt32(out int vpNum)) port = vpNum;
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
        if (scheme == "socks") scheme = "socks5";
        if (scheme == "hysteria2") scheme = "hy2";
        if (scheme is not ("vless" or "trojan" or "ss" or "hy2" or "tuic" or "http" or "https" or "socks5")) return null;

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
            port = u.Port > 0 ? u.Port : (scheme is "https" or "vless" or "trojan" or "hy2" or "tuic" ? 443 : 80),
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
