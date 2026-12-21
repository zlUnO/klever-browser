using Microsoft.Web.WebView2.Core;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Timer = System.Windows.Forms.Timer;

namespace Klever;

sealed class VaultLogin
{
    public string id { get; set; } = Guid.NewGuid().ToString("N");
    public string title { get; set; } = "";
    public string url { get; set; } = "";
    public string domain { get; set; } = "";
    public string username { get; set; } = "";
    public string password { get; set; } = "";
    public string totpSecret { get; set; } = "";
    public string notes { get; set; } = "";
    public bool pinned { get; set; }
    public long createdAt { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    public long updatedAt { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    public long lastUsedAt { get; set; }
}

sealed class VaultCard
{
    public string id { get; set; } = Guid.NewGuid().ToString("N");
    public string nickname { get; set; } = "";
    public string bank { get; set; } = "custom";
    public string holder { get; set; } = "";
    public string number { get; set; } = "";
    public string expiry { get; set; } = "";
    public string cvv { get; set; } = "";
    public string note { get; set; } = "";
    public bool pinned { get; set; }
    public long createdAt { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    public long updatedAt { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
}

sealed class VaultAddress
{
    public string id { get; set; } = Guid.NewGuid().ToString("N");
    public string label { get; set; } = "";
    public string fullName { get; set; } = "";
    public string email { get; set; } = "";
    public string phone { get; set; } = "";
    public string country { get; set; } = "Россия";
    public string city { get; set; } = "";
    public string street { get; set; } = "";
    public string postalCode { get; set; } = "";
    public string company { get; set; } = "";
    public bool pinned { get; set; }
    public long createdAt { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    public long updatedAt { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
}

sealed class VaultNote
{
    public string id { get; set; } = Guid.NewGuid().ToString("N");
    public string title { get; set; } = "";
    public string text { get; set; } = "";
    public string tags { get; set; } = "";
    public bool pinned { get; set; }
    public long createdAt { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    public long updatedAt { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
}

sealed class VaultSettings
{
    public int lockMinutes { get; set; } = 15; // 0 = never, -1 = on exit, >0 = minutes
    public bool autofill { get; set; } = true;
    public bool savePrompts { get; set; } = true;
    public int clearClipboardSec { get; set; } = 30;
    public bool chromiumAutofill { get; set; } = false;
    public List<string> neverSaveDomains { get; set; } = [];
}

sealed class VaultData
{
    public int version { get; set; } = 1;
    public List<VaultLogin> logins { get; set; } = [];
    public List<VaultCard> cards { get; set; } = [];
    public List<VaultAddress> addresses { get; set; } = [];
    public List<VaultNote> notes { get; set; } = [];
    public List<VaultSession> sessions { get; set; } = [];
    public VaultSettings settings { get; set; } = new();
}

sealed class VaultMeta
{
    public bool hasMasterPassword { get; set; }
    public int lockMinutes { get; set; } = 15;
    public bool autofill { get; set; } = true;
    public bool savePrompts { get; set; } = true;
    public int clearClipboardSec { get; set; } = 30;
    public bool chromiumAutofill { get; set; } = false;
}

sealed partial class Browser
{
    const int VaultIterations = 310_000;
    const int VaultSaltLen = 32;
    const int VaultNonceLen = 12;
    const int VaultTagLen = 16;
    static readonly byte[] VaultMagic = "KLV1"u8.ToArray();
    static readonly JsonSerializerOptions VaultJsonOpts = new() { WriteIndented = false };

    string VaultBinFile => Path.Combine(profile, "vault.bin");
    string VaultQuickKeyFile => Path.Combine(profile, "vault.key");
    string VaultMetaFile => Path.Combine(profile, "vault-meta.json");

    readonly Timer vaultLockTimer = new() { Interval = 15_000 };
    readonly Timer vaultClipTimer = new() { Interval = 30_000 };
    readonly string vaultBridgeToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));

    VaultMeta vaultMeta = new();
    VaultData? vaultData;
    byte[]? vaultKey;
    byte[]? vaultSalt;
    bool vaultLocked;
    DateTime vaultLastActivity = DateTime.UtcNow;
    string? vaultClipHash;
    (string url, string domain, string username, string password, string? existingId)? vaultPendingPrompt;

    void InitVault()
    {
        LoadVaultMeta();
        if (File.Exists(VaultBinFile))
        {
            byte mode = PeekVaultMode();
            vaultMeta.hasMasterPassword = mode == 1;
            if (mode == 0)
            {
                // Security notice: passwordless local storage without DPAPI cannot match a master password.
                if (!TryUnlockVaultWithQuickKey())
                {
                    vaultLocked = true;
                }
                else
                {
                    StartupLog("[vault] weak local mode (no master password set)");
                }
            }
            else
            {
                vaultLocked = true;
            }
        }
        else
        {
            vaultData = new VaultData { settings = new VaultSettings
            {
                lockMinutes = vaultMeta.lockMinutes,
                autofill = vaultMeta.autofill,
                savePrompts = vaultMeta.savePrompts,
                clearClipboardSec = vaultMeta.clearClipboardSec,
                chromiumAutofill = vaultMeta.chromiumAutofill
            }};
            vaultMeta.hasMasterPassword = false;
            vaultLocked = false;
            if (!incognitoMode && !test)
            {
                vaultKey = LoadOrCreateQuickKey();
                vaultSalt = RandomNumberGenerator.GetBytes(VaultSaltLen);
                SaveVaultEncrypted();
                SaveVaultMeta();
            }
        }

        vaultLockTimer.Tick += (_, _) => CheckVaultAutoLock();
        vaultLockTimer.Start();

        vaultClipTimer.Tick += (_, _) =>
        {
            vaultClipTimer.Stop();
            TryClearVaultClipboard();
        };
    }

    void ShutdownVault()
    {
        vaultLockTimer.Stop();
        vaultLockTimer.Dispose();
        vaultClipTimer.Stop();
        vaultClipTimer.Dispose();
        if (vaultKey != null) CryptographicOperations.ZeroMemory(vaultKey);
        vaultKey = null;
        vaultData = null;
    }

    void CheckVaultAutoLock()
    {
        if (vaultLocked || !vaultMeta.hasMasterPassword) return;
        int mins = vaultData?.settings.lockMinutes ?? vaultMeta.lockMinutes;
        if (mins <= 0) return;
        if ((DateTime.UtcNow - vaultLastActivity).TotalMinutes >= mins)
        {
            LockVault();
        }
    }

    void TouchVaultActivity() => vaultLastActivity = DateTime.UtcNow;

    void LoadVaultMeta()
    {
        try
        {
            if (File.Exists(VaultMetaFile))
                vaultMeta = JsonSerializer.Deserialize<VaultMeta>(File.ReadAllText(VaultMetaFile)) ?? new VaultMeta();
        }
        catch { vaultMeta = new VaultMeta(); }
    }

    void SaveVaultMeta()
    {
        if (incognitoMode || test) return;
        try
        {
            string tmp = VaultMetaFile + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(vaultMeta, VaultJsonOpts));
            File.Move(tmp, VaultMetaFile, true);
        }
        catch (Exception ex) { LogErr("vault-meta-save", ex); }
    }

    byte PeekVaultMode()
    {
        try
        {
            using var fs = File.OpenRead(VaultBinFile);
            Span<byte> hdr = stackalloc byte[6];
            if (fs.Read(hdr) < 6) return 0;
            if (!hdr[..4].SequenceEqual(VaultMagic) || hdr[4] != 1) return 0;
            return hdr[5];
        }
        catch { return 0; }
    }

    static readonly byte[] DpapiMagic = "KLVDPA1"u8.ToArray();

    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
    struct DATA_BLOB
    {
        public int cbData;
        public IntPtr pbData;
    }

    [System.Runtime.InteropServices.DllImport("crypt32.dll", SetLastError = true, CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
    static extern bool CryptProtectData(
        ref DATA_BLOB pDataIn,
        string? szDataDescr,
        IntPtr pOptionalEntropy,
        IntPtr pvReserved,
        IntPtr pPromptStruct,
        int dwFlags,
        out DATA_BLOB pDataOut);

    [System.Runtime.InteropServices.DllImport("crypt32.dll", SetLastError = true, CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
    static extern bool CryptUnprotectData(
        ref DATA_BLOB pDataIn,
        IntPtr ppszDataDescr,
        IntPtr pOptionalEntropy,
        IntPtr pvReserved,
        IntPtr pPromptStruct,
        int dwFlags,
        out DATA_BLOB pDataOut);

    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern IntPtr LocalFree(IntPtr hMem);

    internal static byte[]? TryDpapiProtect(byte[] plain)
    {
        if (!OperatingSystem.IsWindows()) return null;
        var inHandle = System.Runtime.InteropServices.GCHandle.Alloc(plain, System.Runtime.InteropServices.GCHandleType.Pinned);
        DATA_BLOB outBlob = default;
        try
        {
            var inBlob = new DATA_BLOB { cbData = plain.Length, pbData = inHandle.AddrOfPinnedObject() };
            if (!CryptProtectData(ref inBlob, "KleverVaultQuickKey", IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 1, out outBlob))
                return null;
            byte[] res = new byte[outBlob.cbData];
            System.Runtime.InteropServices.Marshal.Copy(outBlob.pbData, res, 0, outBlob.cbData);
            return res;
        }
        finally
        {
            if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
            if (inHandle.IsAllocated) inHandle.Free();
        }
    }

    internal static byte[]? TryDpapiUnprotect(byte[] protectedBytes)
    {
        if (!OperatingSystem.IsWindows()) return null;
        var inHandle = System.Runtime.InteropServices.GCHandle.Alloc(protectedBytes, System.Runtime.InteropServices.GCHandleType.Pinned);
        DATA_BLOB outBlob = default;
        try
        {
            var inBlob = new DATA_BLOB { cbData = protectedBytes.Length, pbData = inHandle.AddrOfPinnedObject() };
            if (!CryptUnprotectData(ref inBlob, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 1, out outBlob))
                return null;
            byte[] res = new byte[outBlob.cbData];
            System.Runtime.InteropServices.Marshal.Copy(outBlob.pbData, res, 0, outBlob.cbData);
            return res;
        }
        finally
        {
            if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
            if (inHandle.IsAllocated) inHandle.Free();
        }
    }

    byte[] GetLegacyXorMask()
    {
        string seed = $"KleverVault|{Environment.MachineName}|{Environment.UserName}|{profile}";
        return SHA256.HashData(Encoding.UTF8.GetBytes(seed));
    }

    void SaveQuickKeyProtected(byte[] rawKey)
    {
        byte[] payload;
        byte[]? dpapi = TryDpapiProtect(rawKey);
        if (dpapi != null)
        {
            payload = new byte[DpapiMagic.Length + dpapi.Length];
            Buffer.BlockCopy(DpapiMagic, 0, payload, 0, DpapiMagic.Length);
            Buffer.BlockCopy(dpapi, 0, payload, DpapiMagic.Length, dpapi.Length);
        }
        else
        {
            if (OperatingSystem.IsWindows())
                LogErr("vault-dpapi-protect", new InvalidOperationException("DPAPI protect failed, falling back to legacy mask"));
            byte[] mask = GetLegacyXorMask();
            payload = new byte[32];
            for (int i = 0; i < 32; i++) payload[i] = (byte)(rawKey[i] ^ mask[i]);
        }
        string tmp = VaultQuickKeyFile + ".tmp";
        File.WriteAllBytes(tmp, payload);
        File.Move(tmp, VaultQuickKeyFile, true);
    }

    byte[] LoadOrCreateQuickKey()
    {
        try
        {
            if (File.Exists(VaultQuickKeyFile))
            {
                byte[] stored = File.ReadAllBytes(VaultQuickKeyFile);
                if (stored.Length > DpapiMagic.Length && stored.AsSpan(0, DpapiMagic.Length).SequenceEqual(DpapiMagic))
                {
                    byte[]? unprot = TryDpapiUnprotect(stored.AsSpan(DpapiMagic.Length).ToArray());
                    if (unprot != null && unprot.Length == 32)
                        return unprot;
                    throw new InvalidOperationException("DPAPI vault.key cannot be decrypted on this machine/account.");
                }
                else if (stored.Length == 32)
                {
                    // One-time migration from legacy XOR mask to Windows DPAPI
                    byte[] mask = GetLegacyXorMask();
                    byte[] raw = new byte[32];
                    try
                    {
                        for (int i = 0; i < 32; i++) raw[i] = (byte)(stored[i] ^ mask[i]);
                        try { SaveQuickKeyProtected(raw); } catch (Exception ex) { LogErr("vault-dpapi-migrate", ex); }
                        return raw;
                    }
                    finally
                    {
                        CryptographicOperations.ZeroMemory(mask);
                    }
                }
            }
        }
        catch (InvalidOperationException ex)
        {
            LogErr("vault-quickkey-dpapi", ex);
            throw;
        }
        catch (Exception ex) { LogErr("vault-quickkey-load", ex); }

        byte[] fresh = RandomNumberGenerator.GetBytes(32);
        try { SaveQuickKeyProtected(fresh); } catch (Exception ex) { LogErr("vault-quickkey-save", ex); }
        return fresh;
    }

    static byte[] DeriveKey(string masterPassword, byte[] salt)
    {
        byte[] pwBytes = Encoding.UTF8.GetBytes(masterPassword);
        try { return Rfc2898DeriveBytes.Pbkdf2(pwBytes, salt, VaultIterations, HashAlgorithmName.SHA256, 32); }
        finally { CryptographicOperations.ZeroMemory(pwBytes); }
    }

    bool TryUnlockVaultWithQuickKey()
    {
        try
        {
            byte[] key = LoadOrCreateQuickKey();
            var (data, salt, mode) = DecryptVaultFile(key);
            if (mode != 0 || data == null) return false;
            vaultKey = key;
            vaultSalt = salt;
            vaultData = data;
            vaultLocked = false;
            TouchVaultActivity();
            return true;
        }
        catch { return false; }
    }

    bool TryUnlockVaultWithMaster(string masterPassword)
    {
        if (string.IsNullOrEmpty(masterPassword)) return false;
        try
        {
            byte[] blob = File.ReadAllBytes(VaultBinFile);
            if (blob.Length < 4 + 1 + 1 + VaultSaltLen + VaultNonceLen + VaultTagLen) return false;
            if (!blob.AsSpan(0, 4).SequenceEqual(VaultMagic) || blob[4] != 1) return false;
            byte[] salt = blob.AsSpan(6, VaultSaltLen).ToArray();
            byte[] key = DeriveKey(masterPassword, salt);
            var (data, _, _) = DecryptVaultBlob(blob, key);
            if (data == null)
            {
                CryptographicOperations.ZeroMemory(key);
                return false;
            }
            if (vaultKey != null) CryptographicOperations.ZeroMemory(vaultKey);
            vaultKey = key;
            vaultSalt = salt;
            vaultData = data;
            vaultLocked = false;
            vaultMeta.hasMasterPassword = true;
            SyncVaultMetaFromData();
            TouchVaultActivity();
            return true;
        }
        catch { return false; }
    }

    (VaultData? data, byte[] salt, byte mode) DecryptVaultFile(byte[] key) =>
        DecryptVaultBlob(File.ReadAllBytes(VaultBinFile), key);

    static (VaultData? data, byte[] salt, byte mode) DecryptVaultBlob(byte[] blob, byte[] key)
    {
        int headerLen = 4 + 1 + 1 + VaultSaltLen;
        if (blob.Length < headerLen + VaultNonceLen + VaultTagLen)
            throw new InvalidDataException("Invalid vault file.");
        if (!blob.AsSpan(0, 4).SequenceEqual(VaultMagic) || blob[4] != 1)
            throw new InvalidDataException("Unsupported vault version.");
        byte mode = blob[5];
        byte[] salt = blob.AsSpan(6, VaultSaltLen).ToArray();
        byte[] nonce = blob.AsSpan(headerLen, VaultNonceLen).ToArray();
        byte[] tag = blob.AsSpan(headerLen + VaultNonceLen, VaultTagLen).ToArray();
        byte[] cipher = blob.AsSpan(headerLen + VaultNonceLen + VaultTagLen).ToArray();
        byte[] plain = new byte[cipher.Length];

        using var aes = new AesGcm(key, VaultTagLen);
        aes.Decrypt(nonce, cipher, tag, plain, blob.AsSpan(0, headerLen));
        var data = JsonSerializer.Deserialize<VaultData>(plain);
        CryptographicOperations.ZeroMemory(plain);
        return (data, salt, mode);
    }

    void SaveVaultEncrypted()
    {
        if (incognitoMode || test || vaultData == null || vaultKey == null) return;
        byte[] salt = vaultSalt ?? RandomNumberGenerator.GetBytes(VaultSaltLen);
        vaultSalt = salt;
        byte mode = vaultMeta.hasMasterPassword ? (byte)1 : (byte)0;
        byte[] header = new byte[4 + 1 + 1 + VaultSaltLen];
        VaultMagic.CopyTo(header, 0);
        header[4] = 1;
        header[5] = mode;
        salt.CopyTo(header, 6);

        byte[] plain = JsonSerializer.SerializeToUtf8Bytes(vaultData, VaultJsonOpts);
        byte[] nonce = RandomNumberGenerator.GetBytes(VaultNonceLen);
        byte[] tag = new byte[VaultTagLen];
        byte[] cipher = new byte[plain.Length];

        using (var aes = new AesGcm(vaultKey, VaultTagLen))
            aes.Encrypt(nonce, plain, cipher, tag, header);
        CryptographicOperations.ZeroMemory(plain);

        byte[] blob = new byte[header.Length + nonce.Length + tag.Length + cipher.Length];
        header.CopyTo(blob, 0);
        nonce.CopyTo(blob, header.Length);
        tag.CopyTo(blob, header.Length + nonce.Length);
        cipher.CopyTo(blob, header.Length + nonce.Length + tag.Length);

        Directory.CreateDirectory(profile);
        string tmp = VaultBinFile + ".tmp";
        File.WriteAllBytes(tmp, blob);
        File.Move(tmp, VaultBinFile, true);
    }

    void SyncVaultMetaFromData()
    {
        if (vaultData == null) return;
        vaultMeta.lockMinutes = vaultData.settings.lockMinutes;
        vaultMeta.autofill = vaultData.settings.autofill;
        vaultMeta.savePrompts = vaultData.settings.savePrompts;
        vaultMeta.clearClipboardSec = vaultData.settings.clearClipboardSec;
        vaultMeta.chromiumAutofill = vaultData.settings.chromiumAutofill;
        SaveVaultMeta();
    }

    void LockVault()
    {
        if (!vaultMeta.hasMasterPassword) return;
        if (vaultKey != null) CryptographicOperations.ZeroMemory(vaultKey);
        vaultKey = null;
        vaultData = null;
        vaultLocked = true;
        vaultPendingPrompt = null;
        PublishVaultState();
    }

    static string VaultNormalizeDomain(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return "";
        string trimmed = url.Trim();
        if (!trimmed.Contains("://")) trimmed = "https://" + trimmed;
        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)) return "";
        string host = uri.Host.ToLowerInvariant();
        if (host.StartsWith("www.")) host = host[4..];
        return host;
    }

    static bool VaultIsSecureOrigin(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return false;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
        return uri.Scheme.Equals("https", StringComparison.OrdinalIgnoreCase)
            || (uri.Scheme.Equals("http", StringComparison.OrdinalIgnoreCase) && uri.IsLoopback);
    }

    static bool VaultDomainMatches(string entryDomain, string pageDomain)
    {
        if (string.IsNullOrEmpty(entryDomain) || string.IsNullOrEmpty(pageDomain)) return false;
        string a = entryDomain.StartsWith("www.", StringComparison.OrdinalIgnoreCase) ? entryDomain[4..] : entryDomain;
        string b = pageDomain.StartsWith("www.", StringComparison.OrdinalIgnoreCase) ? pageDomain[4..] : pageDomain;
        return a.Equals(b, StringComparison.OrdinalIgnoreCase)
            || b.EndsWith("." + a, StringComparison.OrdinalIgnoreCase)
            || a.EndsWith("." + b, StringComparison.OrdinalIgnoreCase);
    }

    static bool IsValidLuhn(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return false;
        string digits = new(raw.Where(char.IsDigit).ToArray());
        if (digits.Length < 12 || digits.Length > 19) return false;
        int sum = 0;
        bool alt = false;
        for (int i = digits.Length - 1; i >= 0; i--)
        {
            int n = digits[i] - '0';
            if (alt)
            {
                n *= 2;
                if (n > 9) n -= 9;
            }
            sum += n;
            alt = !alt;
        }
        return sum % 10 == 0;
    }

    static string DetectBankPreset(string? number, string? nickname)
    {
        string nick = (nickname ?? "").ToLowerInvariant();
        if (nick.Contains("сбер") || nick.Contains("sber")) return "sber";
        if (nick.Contains("тинь") || nick.Contains("т-банк") || nick.Contains("t-bank") || nick.Contains("tbank") || nick.Contains("tink")) return "tbank";
        if (nick.Contains("альф") || nick.Contains("alfa")) return "alfa";
        if (nick.Contains("втб") || nick.Contains("vtb")) return "vtb";
        if (nick.Contains("озон") || nick.Contains("ozon")) return "ozon";
        if (nick.Contains("яндекс") || nick.Contains("yandex") || nick.Contains("пэй")) return "yandex";
        string digits = new((number ?? "").Where(char.IsDigit).ToArray());
        if (digits.StartsWith("220")) return "mir";
        if (digits.StartsWith('4')) return "visa";
        if (digits.Length >= 2)
        {
            int p2 = int.Parse(digits[..2]);
            if (p2 is >= 51 and <= 55) return "mastercard";
        }
        return "custom";
    }

    static string MaskCardNumber(string? number)
    {
        string digits = new((number ?? "").Where(char.IsDigit).ToArray());
        if (digits.Length <= 4) return digits;
        return "•••• " + digits[^4..];
    }

    static bool IsCardExpired(string? expiry)
    {
        if (string.IsNullOrWhiteSpace(expiry)) return false;
        var parts = expiry.Trim().Split('/', '-');
        if (parts.Length != 2) return false;
        if (!int.TryParse(parts[0], out int mm) || !int.TryParse(parts[1], out int yy)) return false;
        if (mm is < 1 or > 12) return false;
        if (yy < 100) yy += 2000;
        var end = new DateTime(yy, mm, DateTime.DaysInMonth(yy, mm), 23, 59, 59, DateTimeKind.Utc);
        return end < DateTime.UtcNow;
    }

    static byte[]? DecodeBase32(string input)
    {
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        string clean = new(input.ToUpperInvariant().Where(c => alphabet.Contains(c)).ToArray());
        if (clean.Length == 0) return null;
        var bytes = new List<byte>();
        int buffer = 0, bitsLeft = 0;
        foreach (char c in clean)
        {
            int val = alphabet.IndexOf(c);
            buffer = (buffer << 5) | val;
            bitsLeft += 5;
            if (bitsLeft >= 8)
            {
                bitsLeft -= 8;
                bytes.Add((byte)((buffer >> bitsLeft) & 0xFF));
            }
        }
        return bytes.ToArray();
    }

    static (string code, int remaining) GenerateTotp(string? secret)
    {
        if (string.IsNullOrWhiteSpace(secret)) return ("", 0);
        string rawSecret = secret.Trim();
        int digits = 6;
        int period = 30;
        string algo = "SHA1";

        if (rawSecret.StartsWith("otpauth://", StringComparison.OrdinalIgnoreCase) &&
            Uri.TryCreate(rawSecret, UriKind.Absolute, out var otpUri))
        {
            string q = otpUri.Query.TrimStart('?');
            foreach (string part in q.Split('&', StringSplitOptions.RemoveEmptyEntries))
            {
                int eq = part.IndexOf('=');
                if (eq <= 0) continue;
                string k = Uri.UnescapeDataString(part[..eq]).ToLowerInvariant();
                string v = Uri.UnescapeDataString(part[(eq + 1)..]);
                if (k == "secret") rawSecret = v;
                else if (k == "digits" && int.TryParse(v, out int d) && d is 6 or 7 or 8) digits = d;
                else if (k == "period" && int.TryParse(v, out int p) && p is >= 10 and <= 120) period = p;
                else if (k == "algorithm") algo = v.ToUpperInvariant();
            }
        }

        byte[]? key = DecodeBase32(rawSecret);
        if (key == null || key.Length == 0) return ("", 0);
        try
        {
            long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            long step = now / period;
            int remaining = period - (int)(now % period);
            Span<byte> counter = stackalloc byte[8];
            for (int i = 7; i >= 0; i--)
            {
                counter[i] = (byte)(step & 0xFF);
                step >>= 8;
            }
            byte[] hash = algo switch
            {
                "SHA256" => HMACSHA256.HashData(key, counter),
                "SHA512" => HMACSHA512.HashData(key, counter),
                _ => HMACSHA1.HashData(key, counter)
            };
            int offset = hash[^1] & 0x0F;
            int bin = ((hash[offset] & 0x7F) << 24)
                | ((hash[offset + 1] & 0xFF) << 16)
                | ((hash[offset + 2] & 0xFF) << 8)
                | (hash[offset + 3] & 0xFF);
            int mod = (int)Math.Pow(10, digits);
            int otp = bin % mod;
            return (otp.ToString("D" + digits), remaining);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(key);
        }
    }

    static double EstimateEntropy(string? password)
    {
        if (string.IsNullOrEmpty(password)) return 0;
        int pool = 0;
        if (password.Any(char.IsLower)) pool += 26;
        if (password.Any(char.IsUpper)) pool += 26;
        if (password.Any(char.IsDigit)) pool += 10;
        if (password.Any(c => !char.IsLetterOrDigit(c))) pool += 33;
        if (pool == 0) return 0;
        return Math.Round(password.Length * Math.Log2(pool), 1);
    }

    static string VaultGeneratePassword(int length, bool upper, bool lower, bool digits, bool symbols, bool passphrase)
    {
        if (passphrase)
        {
            string[] words = [
                "amber","apple","birch","brave","breeze","cedar","clear","cloud","cobalt","coral",
                "crisp","crown","delta","drift","ember","falcon","fable","flint","forest","frost",
                "garden","glance","globe","grain","grove","harbor","hazel","honey","ivory","jade",
                "jasper","knight","lemon","linen","lotus","lunar","maple","marsh","meadow","melon",
                "mint","mist","moss","nectar","noble","north","oasis","ocean","olive","orbit",
                "orchid","otter","pearl","pebble","pine","planet","plume","polar","prism","quartz",
                "quiet","rain","raven","ridge","river","robin","sage","shadow","shell","shore",
                "silver","slate","spark","spruce","stone","storm","sugar","sunny","swift","timber",
                "topaz","trail","tulip","umber","valley","velvet","vista","walnut","willow","winter"
            ];
            int count = Math.Clamp(length, 3, 8);
            var parts = new string[count];
            for (int i = 0; i < count; i++)
                parts[i] = words[RandomNumberGenerator.GetInt32(words.Length)];
            return string.Join("-", parts) + "-" + RandomNumberGenerator.GetInt32(10, 99);
        }

        length = Math.Clamp(length, 8, 64);
        var sbPool = new StringBuilder();
        var required = new List<char>();
        const string U = "ABCDEFGHJKLMNPQRSTUVWXYZ";
        const string L = "abcdefghijkmnopqrstuvwxyz";
        const string D = "23456789";
        const string S = "!@#$%^&*-_=+?.";
        if (upper) { sbPool.Append(U); required.Add(U[RandomNumberGenerator.GetInt32(U.Length)]); }
        if (lower) { sbPool.Append(L); required.Add(L[RandomNumberGenerator.GetInt32(L.Length)]); }
        if (digits) { sbPool.Append(D); required.Add(D[RandomNumberGenerator.GetInt32(D.Length)]); }
        if (symbols) { sbPool.Append(S); required.Add(S[RandomNumberGenerator.GetInt32(S.Length)]); }
        if (sbPool.Length == 0) { sbPool.Append(L).Append(D); }

        string pool = sbPool.ToString();
        var chars = new char[length];
        for (int i = 0; i < length; i++)
            chars[i] = i < required.Count ? required[i] : pool[RandomNumberGenerator.GetInt32(pool.Length)];
        // Fisher-Yates shuffle
        for (int i = length - 1; i > 0; i--)
        {
            int j = RandomNumberGenerator.GetInt32(i + 1);
            (chars[i], chars[j]) = (chars[j], chars[i]);
        }
        return new string(chars);
    }

    object BuildVaultAudit()
    {
        if (vaultData == null) return new { weak = Array.Empty<object>(), reused = Array.Empty<object>(), insecure = Array.Empty<object>(), expiredCards = Array.Empty<object>() };
        var weak = vaultData.logins
            .Where(l => l.password.Length < 10 || EstimateEntropy(l.password) < 50)
            .Select(l => new { l.id, l.title, l.domain, l.username, entropy = EstimateEntropy(l.password), length = l.password.Length })
            .ToList();

        var reusedGroups = vaultData.logins
            .Where(l => !string.IsNullOrEmpty(l.password))
            .GroupBy(l => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(l.password))))
            .Where(g => g.Count() > 1)
            .Select(g => new { count = g.Count(), items = g.Select(l => new { l.id, l.title, l.domain, l.username }).ToList() })
            .ToList();

        var insecure = vaultData.logins
            .Where(l => l.url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) && !VaultIsSecureOrigin(l.url))
            .Select(l => new { l.id, l.title, l.domain, l.username })
            .ToList();

        var expiredCards = vaultData.cards
            .Where(c => IsCardExpired(c.expiry))
            .Select(c => new { c.id, c.nickname, masked = MaskCardNumber(c.number), c.expiry, c.bank })
            .ToList();

        return new { weak, reused = reusedGroups, insecure, expiredCards };
    }

    void CopyVaultSecret(string value, string label)
    {
        if (string.IsNullOrEmpty(value)) return;
        try
        {
            Clipboard.SetText(value);
            vaultClipHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
            int sec = vaultData?.settings.clearClipboardSec ?? vaultMeta.clearClipboardSec;
            vaultClipTimer.Stop();
            if (sec > 0)
            {
                vaultClipTimer.Interval = Math.Clamp(sec, 5, 300) * 1000;
                vaultClipTimer.Start();
            }
            Notify(label + " скопирован" + (sec > 0 ? $" (очистится через {sec}с)" : ""));
        }
        catch (Exception ex) { Notify("Не удалось скопировать: " + ex.Message); }
    }

    void TryClearVaultClipboard()
    {
        if (string.IsNullOrEmpty(vaultClipHash)) return;
        try
        {
            if (Clipboard.ContainsText())
            {
                string current = Clipboard.GetText();
                string hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(current)));
                if (hash == vaultClipHash) Clipboard.Clear();
            }
        }
        catch { }
        finally { vaultClipHash = null; }
    }

    void PublishVaultState(string? error = null, string? status = null)
    {
        if (vaultLocked || vaultData == null)
        {
            Send(new
            {
                vault = new
                {
                    locked = true,
                    hasMasterPassword = vaultMeta.hasMasterPassword,
                    meta = vaultMeta,
                    error = error ?? "",
                    status = status ?? "",
                    logins = Array.Empty<object>(),
                    cards = Array.Empty<object>(),
                    addresses = Array.Empty<object>(),
                    notes = Array.Empty<object>(),
                    sessions = Array.Empty<object>(),
                    settings = vaultMeta,
                    audit = new { weak = Array.Empty<object>(), reused = Array.Empty<object>(), insecure = Array.Empty<object>(), expiredCards = Array.Empty<object>() }
                }
            });
            return;
        }

        var loginsOut = vaultData.logins
            .OrderByDescending(l => l.pinned)
            .ThenByDescending(l => l.updatedAt)
            .Select(l =>
            {
                var (totp, rem) = GenerateTotp(l.totpSecret);
                return new
                {
                    l.id, l.title, l.url, l.domain, l.username,
                    hasPassword = !string.IsNullOrEmpty(l.password),
                    hasTotp = !string.IsNullOrEmpty(l.totpSecret),
                    totpCode = totp,
                    totpRemaining = rem,
                    l.notes, l.pinned, l.createdAt, l.updatedAt, l.lastUsedAt,
                    entropy = EstimateEntropy(l.password)
                };
            });

        var cardsOut = vaultData.cards
            .OrderByDescending(c => c.pinned)
            .ThenByDescending(c => c.updatedAt)
            .Select(c => new
            {
                c.id, c.nickname, c.bank, c.holder,
                masked = MaskCardNumber(c.number),
                hasCvv = !string.IsNullOrEmpty(c.cvv),
                luhnValid = IsValidLuhn(c.number),
                expired = IsCardExpired(c.expiry),
                c.expiry, c.note, c.pinned, c.createdAt, c.updatedAt
            });

        var addressesOut = vaultData.addresses
            .OrderByDescending(a => a.pinned)
            .ThenByDescending(a => a.updatedAt);

        var notesOut = vaultData.notes
            .OrderByDescending(n => n.pinned)
            .ThenByDescending(n => n.updatedAt);
        var sessionsOut = vaultData.sessions
            .OrderByDescending(s => s.pinned)
            .ThenByDescending(s => s.lastUsedAt > 0 ? s.lastUsedAt : s.updatedAt)
            .Select(s => new
            {
                s.id, s.title, s.origin, s.domain, s.note,
                s.tokenMode, s.tokenKey, s.tokenPreview,
                cookieCount = s.cookies.Count,
                storageCount = s.localStorage.Count + s.sessionStorage.Count,
                s.pinned, s.createdAt, s.updatedAt, s.lastUsedAt
            });

        Send(new
        {
            vault = new
            {
                locked = false,
                hasMasterPassword = vaultMeta.hasMasterPassword,
                error = error ?? "",
                status = status ?? "",
                logins = loginsOut,
                cards = cardsOut,
                addresses = addressesOut,
                notes = notesOut,
                sessions = sessionsOut,
                settings = vaultData.settings,
                audit = BuildVaultAudit()
            }
        });
    }

    void ApplyVaultAutofillSettingsToTab(CoreWebView2 page)
    {
        bool useKlever = vaultMeta.autofill;
        bool useChromium = vaultMeta.chromiumAutofill;
        page.Settings.IsPasswordAutosaveEnabled = useChromium;
        page.Settings.IsGeneralAutofillEnabled = useChromium;
        page.Settings.IsWebMessageEnabled = useKlever;
    }

    void HandleVault(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        string GetStr(string name) => arg.TryGetProperty(name, out var p) ? p.GetString() ?? "" : "";
        bool GetBool(string name) => arg.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.True;
        int GetInt(string name, int def) => arg.TryGetProperty(name, out var p) && p.TryGetInt32(out int v) ? v : def;

        if (action == "get")
        {
            PublishVaultState();
            return;
        }
        if (action == "unlock")
        {
            string pw = GetStr("password");
            if (TryUnlockVaultWithMaster(pw)) PublishVaultState(status: "Хранилище разблокировано");
            else PublishVaultState(error: "Неверный мастер-пароль");
            return;
        }
        if (action == "lock")
        {
            LockVault();
            return;
        }
        if (action == "generate")
        {
            int len = GetInt("length", 20);
            bool up = !arg.TryGetProperty("upper", out _) || GetBool("upper");
            bool lo = !arg.TryGetProperty("lower", out _) || GetBool("lower");
            bool dg = !arg.TryGetProperty("digits", out _) || GetBool("digits");
            bool sy = !arg.TryGetProperty("symbols", out _) || GetBool("symbols");
            bool pp = GetBool("passphrase");
            string pw = VaultGeneratePassword(len, up, lo, dg, sy, pp);
            Send(new { vaultGenerated = new { password = pw, entropy = EstimateEntropy(pw) } });
            return;
        }
        if (action == "promptSave")
        {
            if (vaultPendingPrompt is { } pr && vaultData != null)
            {
                TouchVaultActivity();
                if (!string.IsNullOrEmpty(pr.existingId))
                {
                    var ex = vaultData.logins.Find(x => x.id == pr.existingId);
                    if (ex != null)
                    {
                        ex.password = pr.password;
                        ex.updatedAt = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                        SaveVaultEncrypted();
                        Notify("Пароль обновлён: " + pr.domain);
                    }
                }
                else
                {
                    vaultData.logins.Insert(0, new VaultLogin
                    {
                        title = pr.domain,
                        url = pr.url,
                        domain = pr.domain,
                        username = pr.username,
                        password = pr.password
                    });
                    SaveVaultEncrypted();
                    Notify("Пароль сохранён: " + pr.domain);
                }
                vaultPendingPrompt = null;
                Send(new { vaultPrompt = (object?)null });
                PublishVaultState();
            }
            return;
        }
        if (action == "promptNever")
        {
            if (vaultPendingPrompt is { } pr && vaultData != null)
            {
                if (!vaultData.settings.neverSaveDomains.Contains(pr.domain, StringComparer.OrdinalIgnoreCase))
                {
                    vaultData.settings.neverSaveDomains.Add(pr.domain);
                    SaveVaultEncrypted();
                }
                vaultPendingPrompt = null;
                Send(new { vaultPrompt = (object?)null });
                PublishVaultState(status: $"Добавлено в исключения: {pr.domain}");
            }
            return;
        }
        if (action == "promptDismiss")
        {
            vaultPendingPrompt = null;
            Send(new { vaultPrompt = (object?)null });
            return;
        }

        if (vaultLocked || vaultData == null)
        {
            PublishVaultState(error: "Сначала разблокируйте хранилище");
            return;
        }

        TouchVaultActivity();
        long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();

        switch (action)
        {
            case "setMaster":
            {
                string np = GetStr("password");
                if (np.Length < 6) { PublishVaultState(error: "Мастер-пароль должен быть не короче 6 символов"); return; }
                byte[] newSalt = RandomNumberGenerator.GetBytes(VaultSaltLen);
                byte[] newKey = DeriveKey(np, newSalt);
                if (vaultKey != null) CryptographicOperations.ZeroMemory(vaultKey);
                vaultKey = newKey;
                vaultSalt = newSalt;
                vaultMeta.hasMasterPassword = true;
                try { if (File.Exists(VaultQuickKeyFile)) File.Delete(VaultQuickKeyFile); } catch (Exception ex) { LogErr("vault-quickkey-delete", ex); }
                SaveVaultEncrypted();
                SyncVaultMetaFromData();
                PublishVaultState(status: "Мастер-пароль установлен (PBKDF2-SHA256 + AES-256-GCM)");
                break;
            }
            case "removeMaster":
            {
                string cur = GetStr("currentPassword");
                if (!TryUnlockVaultWithMaster(cur))
                {
                    PublishVaultState(error: "Неверный текущий мастер-пароль");
                    return;
                }
                vaultMeta.hasMasterPassword = false;
                vaultKey = LoadOrCreateQuickKey();
                vaultSalt = RandomNumberGenerator.GetBytes(VaultSaltLen);
                SaveVaultEncrypted();
                SyncVaultMetaFromData();
                PublishVaultState(status: "Мастер-пароль отключён (режим быстрого доступа)");
                break;
            }
            case "settings":
            {
                vaultData.settings.lockMinutes = GetInt("lockMinutes", vaultData.settings.lockMinutes);
                vaultData.settings.autofill = arg.TryGetProperty("autofill", out _) ? GetBool("autofill") : vaultData.settings.autofill;
                vaultData.settings.savePrompts = arg.TryGetProperty("savePrompts", out _) ? GetBool("savePrompts") : vaultData.settings.savePrompts;
                vaultData.settings.clearClipboardSec = GetInt("clearClipboardSec", vaultData.settings.clearClipboardSec);
                vaultData.settings.chromiumAutofill = arg.TryGetProperty("chromiumAutofill", out _) ? GetBool("chromiumAutofill") : vaultData.settings.chromiumAutofill;
                SaveVaultEncrypted();
                SyncVaultMetaFromData();
                foreach (var t in tabs)
                    if (t.View?.CoreWebView2 is { } core) ApplyVaultAutofillSettingsToTab(core);
                PublishVaultState(status: "Настройки хранилища сохранены");
                break;
            }
            case "removeNeverDomain":
            {
                string dom = GetStr("domain");
                vaultData.settings.neverSaveDomains.RemoveAll(d => d.Equals(dom, StringComparison.OrdinalIgnoreCase));
                SaveVaultEncrypted();
                PublishVaultState();
                break;
            }
            case "saveLogin":
            {
                string id = GetStr("id");
                string url = GetStr("url");
                string domain = VaultNormalizeDomain(url);
                string title = GetStr("title");
                if (string.IsNullOrWhiteSpace(title)) title = domain.Length > 0 ? domain : "Без названия";
                var existing = string.IsNullOrEmpty(id) ? null : vaultData.logins.Find(x => x.id == id);
                if (existing != null)
                {
                    existing.title = title;
                    existing.url = url;
                    existing.domain = domain;
                    existing.username = GetStr("username");
                    string pw = GetStr("password");
                    if (!string.IsNullOrEmpty(pw) || GetBool("replaceEmpty")) existing.password = pw;
                    if (arg.TryGetProperty("totpSecret", out _)) existing.totpSecret = GetStr("totpSecret").Trim();
                    existing.notes = GetStr("notes");
                    existing.updatedAt = now;
                }
                else
                {
                    vaultData.logins.Insert(0, new VaultLogin
                    {
                        title = title,
                        url = url,
                        domain = domain,
                        username = GetStr("username"),
                        password = GetStr("password"),
                        totpSecret = GetStr("totpSecret").Trim(),
                        notes = GetStr("notes"),
                        createdAt = now,
                        updatedAt = now
                    });
                }
                SaveVaultEncrypted();
                PublishVaultState(status: "Логин сохранён");
                break;
            }
            case "deleteLogin":
                vaultData.logins.RemoveAll(x => x.id == GetStr("id"));
                SaveVaultEncrypted();
                PublishVaultState(status: "Логин удалён");
                break;
            case "pinLogin":
            {
                var item = vaultData.logins.Find(x => x.id == GetStr("id"));
                if (item != null) { item.pinned = !item.pinned; SaveVaultEncrypted(); PublishVaultState(); }
                break;
            }
            case "revealLogin":
            {
                var item = vaultData.logins.Find(x => x.id == GetStr("id"));
                if (item != null)
                {
                    var (totp, rem) = GenerateTotp(item.totpSecret);
                    Send(new { vaultReveal = new { kind = "login", item.id, item.password, item.totpSecret, totpCode = totp, totpRemaining = rem } });
                }
                break;
            }
            case "copyLogin":
            {
                var item = vaultData.logins.Find(x => x.id == GetStr("id"));
                string field = GetStr("field");
                if (item != null)
                {
                    if (field == "username") CopyVaultSecret(item.username, "Логин");
                    else if (field == "totp")
                    {
                        var (code, _) = GenerateTotp(item.totpSecret);
                        CopyVaultSecret(code, "Код 2FA");
                    }
                    else CopyVaultSecret(item.password, "Пароль");
                }
                break;
            }
            case "saveCard":
            {
                string id = GetStr("id");
                string rawNum = new(GetStr("number").Where(char.IsDigit).ToArray());
                string nickname = GetStr("nickname");
                string bank = GetStr("bank");
                if (string.IsNullOrWhiteSpace(bank) || bank == "auto") bank = DetectBankPreset(rawNum, nickname);
                var existing = string.IsNullOrEmpty(id) ? null : vaultData.cards.Find(x => x.id == id);
                if (existing != null)
                {
                    existing.nickname = nickname;
                    existing.bank = bank;
                    existing.holder = GetStr("holder");
                    if (rawNum.Length >= 12) existing.number = rawNum;
                    existing.expiry = GetStr("expiry");
                    string cvv = GetStr("cvv");
                    if (!string.IsNullOrEmpty(cvv)) existing.cvv = cvv;
                    existing.note = GetStr("note");
                    existing.updatedAt = now;
                }
                else
                {
                    vaultData.cards.Insert(0, new VaultCard
                    {
                        nickname = string.IsNullOrWhiteSpace(nickname) ? "Карта" : nickname,
                        bank = bank,
                        holder = GetStr("holder"),
                        number = rawNum,
                        expiry = GetStr("expiry"),
                        cvv = GetStr("cvv"),
                        note = GetStr("note"),
                        createdAt = now,
                        updatedAt = now
                    });
                }
                SaveVaultEncrypted();
                PublishVaultState(status: "Карта сохранена");
                break;
            }
            case "deleteCard":
                vaultData.cards.RemoveAll(x => x.id == GetStr("id"));
                SaveVaultEncrypted();
                PublishVaultState(status: "Карта удалена");
                break;
            case "pinCard":
            {
                var item = vaultData.cards.Find(x => x.id == GetStr("id"));
                if (item != null) { item.pinned = !item.pinned; SaveVaultEncrypted(); PublishVaultState(); }
                break;
            }
            case "revealCard":
            {
                var item = vaultData.cards.Find(x => x.id == GetStr("id"));
                if (item != null)
                    Send(new { vaultReveal = new { kind = "card", item.id, item.number, item.cvv, item.expiry } });
                break;
            }
            case "copyCard":
            {
                var item = vaultData.cards.Find(x => x.id == GetStr("id"));
                string field = GetStr("field");
                if (item != null)
                {
                    if (field == "cvv") CopyVaultSecret(item.cvv, "CVV");
                    else if (field == "expiry") CopyVaultSecret(item.expiry, "Срок действия");
                    else CopyVaultSecret(item.number, "Номер карты");
                }
                break;
            }
            case "saveAddress":
            {
                string id = GetStr("id");
                var existing = string.IsNullOrEmpty(id) ? null : vaultData.addresses.Find(x => x.id == id);
                if (existing != null)
                {
                    existing.label = GetStr("label");
                    existing.fullName = GetStr("fullName");
                    existing.email = GetStr("email");
                    existing.phone = GetStr("phone");
                    existing.country = GetStr("country");
                    existing.city = GetStr("city");
                    existing.street = GetStr("street");
                    existing.postalCode = GetStr("postalCode");
                    existing.company = GetStr("company");
                    existing.updatedAt = now;
                }
                else
                {
                    vaultData.addresses.Insert(0, new VaultAddress
                    {
                        label = string.IsNullOrWhiteSpace(GetStr("label")) ? "Основной адрес" : GetStr("label"),
                        fullName = GetStr("fullName"),
                        email = GetStr("email"),
                        phone = GetStr("phone"),
                        country = string.IsNullOrWhiteSpace(GetStr("country")) ? "Россия" : GetStr("country"),
                        city = GetStr("city"),
                        street = GetStr("street"),
                        postalCode = GetStr("postalCode"),
                        company = GetStr("company"),
                        createdAt = now,
                        updatedAt = now
                    });
                }
                SaveVaultEncrypted();
                PublishVaultState(status: "Адрес сохранён");
                break;
            }
            case "deleteAddress":
                vaultData.addresses.RemoveAll(x => x.id == GetStr("id"));
                SaveVaultEncrypted();
                PublishVaultState(status: "Адрес удалён");
                break;
            case "saveNote":
            {
                string id = GetStr("id");
                var existing = string.IsNullOrEmpty(id) ? null : vaultData.notes.Find(x => x.id == id);
                if (existing != null)
                {
                    existing.title = GetStr("title");
                    existing.text = GetStr("text");
                    existing.tags = GetStr("tags");
                    existing.updatedAt = now;
                }
                else
                {
                    vaultData.notes.Insert(0, new VaultNote
                    {
                        title = string.IsNullOrWhiteSpace(GetStr("title")) ? "Заметка" : GetStr("title"),
                        text = GetStr("text"),
                        tags = GetStr("tags"),
                        createdAt = now,
                        updatedAt = now
                    });
                }
                SaveVaultEncrypted();
                PublishVaultState(status: "Заметка сохранена");
                break;
            }
            case "deleteNote":
                vaultData.notes.RemoveAll(x => x.id == GetStr("id"));
                SaveVaultEncrypted();
                PublishVaultState(status: "Заметка удалена");
                break;
            case "import":
                BeginInvoke(PromptVaultImport);
                break;
            case "export":
                BeginInvoke(() => PromptVaultExport(GetStr("format"), GetStr("exportPassword")));
                break;
            default:
                if (action.StartsWith("session", StringComparison.Ordinal))
                    _ = HandleVaultSessionActionAsync(arg, action);
                break;
        }
    }

    void PromptVaultImport()
    {
        if (vaultLocked || vaultData == null) return;
        using var dlg = new OpenFileDialog
        {
            Title = "Импорт паролей (вручную)",
            Filter = "CSV или Klever JSON|*.csv;*.json|Все файлы|*.*"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            string ext = Path.GetExtension(dlg.FileName).ToLowerInvariant();
            int added = 0;
            if (ext == ".json")
            {
                var imported = JsonSerializer.Deserialize<VaultData>(File.ReadAllText(dlg.FileName));
                if (imported != null)
                {
                    foreach (var l in imported.logins)
                    {
                        if (string.IsNullOrWhiteSpace(l.url) && string.IsNullOrWhiteSpace(l.username)) continue;
                        l.id = Guid.NewGuid().ToString("N");
                        if (string.IsNullOrEmpty(l.domain)) l.domain = VaultNormalizeDomain(l.url);
                        vaultData.logins.Add(l);
                        added++;
                    }
                    foreach (var c in imported.cards) { c.id = Guid.NewGuid().ToString("N"); vaultData.cards.Add(c); added++; }
                    foreach (var a in imported.addresses) { a.id = Guid.NewGuid().ToString("N"); vaultData.addresses.Add(a); added++; }
                    foreach (var n in imported.notes) { n.id = Guid.NewGuid().ToString("N"); vaultData.notes.Add(n); added++; }
                }
            }
            else
            {
                var lines = ParseCsvRows(File.ReadAllText(dlg.FileName));
                if (lines.Count > 1)
                {
                    var hdr = lines[0].Select(h => h.Trim().ToLowerInvariant()).ToList();
                    int iName = hdr.IndexOf("name");
                    int iUrl = hdr.IndexOf("url");
                    int iUser = hdr.IndexOf("username");
                    int iPass = hdr.IndexOf("password");
                    int iNote = hdr.IndexOf("note");
                    if (iUrl < 0) iUrl = hdr.IndexOf("origin");
                    if (iUser < 0) iUser = hdr.IndexOf("login");
                    foreach (var row in lines.Skip(1))
                    {
                        string Get(int idx) => idx >= 0 && idx < row.Count ? row[idx] : "";
                        string url = Get(iUrl);
                        string user = Get(iUser);
                        string pass = Get(iPass);
                        if (string.IsNullOrEmpty(url) && string.IsNullOrEmpty(user)) continue;
                        string dom = VaultNormalizeDomain(url);
                        vaultData.logins.Add(new VaultLogin
                        {
                            title = string.IsNullOrWhiteSpace(Get(iName)) ? dom : Get(iName),
                            url = url,
                            domain = dom,
                            username = user,
                            password = pass,
                            notes = Get(iNote)
                        });
                        added++;
                    }
                }
            }
            SaveVaultEncrypted();
            PublishVaultState(status: $"Импортировано записей: {added}");
        }
        catch (Exception ex) { PublishVaultState(error: "Ошибка импорта: " + ex.Message); }
    }

    static List<List<string>> ParseCsvRows(string text)
    {
        var rows = new List<List<string>>();
        var row = new List<string>();
        var cell = new StringBuilder();
        bool inQuotes = false;
        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            if (inQuotes)
            {
                if (c == '"')
                {
                    if (i + 1 < text.Length && text[i + 1] == '"') { cell.Append('"'); i++; }
                    else inQuotes = false;
                }
                else cell.Append(c);
            }
            else if (c == '"') inQuotes = true;
            else if (c == ',') { row.Add(cell.ToString()); cell.Clear(); }
            else if (c is '\n' or '\r')
            {
                if (c == '\r' && i + 1 < text.Length && text[i + 1] == '\n') i++;
                row.Add(cell.ToString()); cell.Clear();
                if (row.Any(s => s.Length > 0)) rows.Add(row);
                row = [];
            }
            else cell.Append(c);
        }
        if (cell.Length > 0 || row.Count > 0) { row.Add(cell.ToString()); rows.Add(row); }
        return rows;
    }

    void PromptVaultExport(string format, string exportPassword)
    {
        if (vaultLocked || vaultData == null) return;
        bool isCsv = format == "csv";
        bool isEnc = format == "enc";
        if (!isEnc)
        {
            var res = MessageBox.Show(this,
                "Файл будет сохранён в ОТКРЫТОМ (незашифрованном) виде.\n\nЛюбая программа сможет прочитать ваши пароли из этого файла. Продолжить?",
                "Клевер · Экспорт паролей", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
            if (res != DialogResult.Yes) return;
        }
        using var dlg = new SaveFileDialog
        {
            Title = "Экспорт хранилища",
            FileName = isCsv ? "klever-passwords.csv" : isEnc ? "klever-vault-encrypted.klv" : "klever-vault.json",
            Filter = isCsv ? "CSV|*.csv" : isEnc ? "Зашифрованный бэкап|*.klv" : "JSON|*.json"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            if (isCsv)
            {
                static string Q(string s) => "\"" + (s ?? "").Replace("\"", "\"\"") + "\"";
                var sb = new StringBuilder("name,url,username,password,note\n");
                foreach (var l in vaultData.logins)
                    sb.AppendLine($"{Q(l.title)},{Q(l.url)},{Q(l.username)},{Q(l.password)},{Q(l.notes)}");
                File.WriteAllText(dlg.FileName, sb.ToString(), Encoding.UTF8);
            }
            else if (isEnc)
            {
                if (string.IsNullOrEmpty(exportPassword) || exportPassword.Length < 6)
                {
                    PublishVaultState(error: "Укажите пароль шифрования (минимум 6 символов)");
                    return;
                }
                byte[] salt = RandomNumberGenerator.GetBytes(VaultSaltLen);
                byte[] key = DeriveKey(exportPassword, salt);
                byte[] plain = JsonSerializer.SerializeToUtf8Bytes(vaultData, VaultJsonOpts);
                byte[] nonce = RandomNumberGenerator.GetBytes(VaultNonceLen);
                byte[] tag = new byte[VaultTagLen];
                byte[] cipher = new byte[plain.Length];
                byte[] header = new byte[4 + 1 + 1 + VaultSaltLen];
                VaultMagic.CopyTo(header, 0); header[4] = 1; header[5] = 1; salt.CopyTo(header, 6);
                using (var aes = new AesGcm(key, VaultTagLen)) aes.Encrypt(nonce, plain, cipher, tag, header);
                CryptographicOperations.ZeroMemory(plain);
                CryptographicOperations.ZeroMemory(key);
                byte[] blob = new byte[header.Length + nonce.Length + tag.Length + cipher.Length];
                header.CopyTo(blob, 0); nonce.CopyTo(blob, header.Length);
                tag.CopyTo(blob, header.Length + nonce.Length); cipher.CopyTo(blob, header.Length + nonce.Length + tag.Length);
                File.WriteAllBytes(dlg.FileName, blob);
            }
            else
            {
                File.WriteAllText(dlg.FileName, JsonSerializer.Serialize(vaultData, new JsonSerializerOptions { WriteIndented = true }), Encoding.UTF8);
            }
            PublishVaultState(status: "Экспорт выполнен: " + Path.GetFileName(dlg.FileName));
        }
        catch (Exception ex) { PublishVaultState(error: "Ошибка экспорта: " + ex.Message); }
    }

    void OnVaultWebMessage(CoreWebView2 page, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!vaultMeta.autofill || exiting) return;
        if (!VaultIsSecureOrigin(e.Source)) return;
        try
        {
            var msg = JsonSerializer.Deserialize<JsonElement>(e.WebMessageAsJson);
            if (!msg.TryGetProperty("kleverVault", out var marker) || marker.GetInt32() != 1) return;
            if (!msg.TryGetProperty("token", out var tok) || tok.GetString() != vaultBridgeToken) return;
            string action = msg.TryGetProperty("action", out var act) ? act.GetString() ?? "" : "";
            string url = msg.TryGetProperty("url", out var u) ? u.GetString() ?? e.Source : e.Source;
            if (!VaultIsSecureOrigin(url)) return;
            string domain = VaultNormalizeDomain(url);
            if (string.IsNullOrEmpty(domain)) return;

            if (action == "query")
            {
                if (vaultLocked || vaultData == null)
                {
                    page.PostWebMessageAsJson(JsonSerializer.Serialize(new { kleverVaultReply = 1, kind = "query", locked = true, items = Array.Empty<object>() }));
                    return;
                }
                string kind = msg.TryGetProperty("kind", out var k) ? k.GetString() ?? "login" : "login";
                var items = new List<object>();
                if (kind == "login")
                {
                    foreach (var l in vaultData.logins.Where(x => VaultDomainMatches(x.domain, domain)).Take(8))
                        items.Add(new { id = l.id, type = "login", title = l.title, sub = l.username, hasTotp = !string.IsNullOrEmpty(l.totpSecret) });
                }
                else if (kind == "card")
                {
                    foreach (var c in vaultData.cards.Take(8))
                        items.Add(new { id = c.id, type = "card", title = c.nickname, sub = MaskCardNumber(c.number), bank = c.bank });
                }
                else if (kind == "address")
                {
                    foreach (var a in vaultData.addresses.Take(6))
                        items.Add(new { id = a.id, type = "address", title = a.label, sub = a.email.Length > 0 ? a.email : a.fullName });
                }
                page.PostWebMessageAsJson(JsonSerializer.Serialize(new { kleverVaultReply = 1, kind = "query", locked = false, items }));
            }
            else if (action == "fill")
            {
                if (vaultLocked || vaultData == null) return;
                string id = msg.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "" : "";
                string type = msg.TryGetProperty("type", out var tp) ? tp.GetString() ?? "" : "";
                TouchVaultActivity();
                if (type == "login")
                {
                    var l = vaultData.logins.Find(x => x.id == id && VaultDomainMatches(x.domain, domain));
                    if (l != null)
                    {
                        l.lastUsedAt = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                        SaveVaultEncrypted();
                        page.PostWebMessageAsJson(JsonSerializer.Serialize(new { kleverVaultReply = 1, kind = "fill", type = "login", username = l.username, password = l.password }));
                    }
                }
                else if (type == "card")
                {
                    var c = vaultData.cards.Find(x => x.id == id);
                    if (c != null)
                        page.PostWebMessageAsJson(JsonSerializer.Serialize(new { kleverVaultReply = 1, kind = "fill", type = "card", holder = c.holder, number = c.number, expiry = c.expiry }));
                }
                else if (type == "address")
                {
                    var a = vaultData.addresses.Find(x => x.id == id);
                    if (a != null)
                        page.PostWebMessageAsJson(JsonSerializer.Serialize(new { kleverVaultReply = 1, kind = "fill", type = "address", fullName = a.fullName, email = a.email, phone = a.phone, city = a.city, street = a.street, postalCode = a.postalCode, country = a.country }));
                }
            }
            else if (action == "generate")
            {
                string pw = VaultGeneratePassword(20, true, true, true, true, false);
                page.PostWebMessageAsJson(JsonSerializer.Serialize(new { kleverVaultReply = 1, kind = "generate", password = pw }));
            }
            else if (action == "openVault")
            {
                Send(new { openPanel = "vault" });
            }
            else if (action == "captured")
            {
                if (vaultLocked || vaultData == null || !vaultData.settings.savePrompts) return;
                if (vaultData.settings.neverSaveDomains.Contains(domain, StringComparer.OrdinalIgnoreCase)) return;
                string user = msg.TryGetProperty("username", out var ue) ? ue.GetString() ?? "" : "";
                string pass = msg.TryGetProperty("password", out var pe) ? pe.GetString() ?? "" : "";
                if (string.IsNullOrEmpty(pass)) return;

                var match = vaultData.logins.Find(x => VaultDomainMatches(x.domain, domain) && x.username.Equals(user, StringComparison.OrdinalIgnoreCase));
                if (match != null && match.password == pass) return;

                vaultPendingPrompt = (url, domain, user, pass, match?.id);
                Send(new { vaultPrompt = new { domain, username = user, isUpdate = match != null } });
                ShowNativeVaultSavePrompt(domain, user, match != null);
            }
        }
        catch { }
    }

    string BuildVaultContentScript()
    {
        string tokJson = JsonSerializer.Serialize(vaultBridgeToken);
        return $$"""
(() => {
  if (window !== window.top) return;
  const proto = location.protocol;
  const host = location.hostname;
  const secure = proto === "https:" || (proto === "http:" && (host === "localhost" || host === "127.0.0.1"));
  if (!secure) return;
  if (!window.chrome || !window.chrome.webview) return;

  const TOKEN = {{tokJson}};
  const PENDING_USER_KEY = "__klever_pending_user__";
  const rememberUser = (val) => {
    try {
      const v = String(val || "").trim();
      if (v.length >= 2 && v.length <= 160) sessionStorage.setItem(PENDING_USER_KEY, v);
    } catch {}
  };
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el || el.tagName !== "INPUT") return;
    const t = (el.type || "").toLowerCase();
    const ac = (el.autocomplete || "").toLowerCase();
    const hint = ((el.name || "") + " " + (el.id || "") + " " + (el.placeholder || "")).toLowerCase();
    if (t === "email" || t === "tel" || ac === "username" || ac === "email" || ac === "tel" ||
        (t === "text" && /(user|login|mail|phone|tel|логин|почт|телефон|identifier|account)/.test(hint))) {
      rememberUser(el.value);
    }
  }, true);
  let activeInput = null;
  let activeKind = null;
  let shadowHost = null;
  let shadowRoot = null;

  const post = (payload) => {
    try { window.chrome.webview.postMessage(Object.assign({ kleverVault: 1, token: TOKEN, url: location.href }, payload)); } catch {}
  };

  function setNativeValue(el, val) {
    if (!el || val == null) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (setter) setter.call(el, val);
    else el.value = val;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function detectKind(el) {
    if (!el || el.tagName !== "INPUT") return null;
    const type = (el.type || "").toLowerCase();
    const ac = (el.autocomplete || "").toLowerCase();
    const name = ((el.name || "") + " " + (el.id || "") + " " + (el.placeholder || "")).toLowerCase();
    if (ac === "new-password") return "new-password";
    if (type === "password") return "login";
    if (ac.includes("cc-") || /card[-_\s]?num|ccnum|pan/.test(name)) return "card";
    if (ac === "username" || ac === "email" || type === "email") {
      const form = el.form || document;
      if (form.querySelector('input[type="password"]')) return "login";
      return "address";
    }
    if (type === "tel" || ac === "tel" || ac.includes("street") || ac.includes("postal") || ac.includes("address") || ac === "name") return "address";
    return null;
  }

  function findUsernameInput(pwEl) {
    const form = pwEl.form || document;
    const inputs = [...form.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="checkbox"])')];
    const idx = inputs.indexOf(pwEl);
    for (let i = idx - 1; i >= 0; i--) {
      const c = inputs[i];
      const t = (c.type || "text").toLowerCase();
      if (t === "text" || t === "email" || t === "tel") return c;
    }
    return null;
  }

  function ensurePill() {
    if (shadowHost) return shadowRoot;
    shadowHost = document.createElement("div");
    shadowHost.style.cssText = "all:initial;position:fixed;z-index:2147483647;display:none;";
    shadowRoot = shadowHost.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      .box{min-width:220px;max-width:300px;background:rgba(16,22,34,.94);backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:6px;box-shadow:0 12px 32px rgba(0,0,0,.45);font:12.5px/1.35 system-ui,-apple-system,sans-serif;color:#eef3ff}
      .hdr{display:flex;align-items:center;justify-content:space-between;padding:4px 8px 6px;font-size:11px;color:#98a7bf;border-bottom:1px solid rgba(255,255,255,.08);margin-bottom:4px}
      .item{display:flex;flex-direction:column;width:100%;box-sizing:border-box;text-align:left;background:transparent;border:0;border-radius:8px;padding:7px 9px;color:#f5f8ff;cursor:pointer}
      .item:hover{background:rgba(255,255,255,.1)}
      .item b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .item small{font-size:11px;color:#9db0cc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .btn{width:100%;border:0;border-radius:8px;padding:7px 9px;background:rgba(154,106,255,.22);color:#e9dfff;cursor:pointer;font-weight:600}
      .btn:hover{background:rgba(154,106,255,.35)}
    `;
    shadowRoot.append(style);
    const wrap = document.createElement("div");
    wrap.className = "box";
    wrap.id = "kvBox";
    shadowRoot.append(wrap);
    document.documentElement.append(shadowHost);
    return shadowRoot;
  }

  function hidePill() {
    if (shadowHost) shadowHost.style.display = "none";
  }

  function positionPill(el) {
    if (!shadowHost || !el) return;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) { hidePill(); return; }
    shadowHost.style.left = Math.max(8, Math.min(window.innerWidth - 260, r.left)) + "px";
    shadowHost.style.top = Math.min(window.innerHeight - 180, r.bottom + 6) + "px";
    shadowHost.style.display = "block";
  }

  function renderPill(html, bind) {
    const sr = ensurePill();
    const box = sr.getElementById("kvBox");
    box.innerHTML = html;
    if (bind) bind(box);
    positionPill(activeInput);
  }

  window.chrome.webview.addEventListener("message", (ev) => {
    const m = ev.data;
    if (!m || m.kleverVaultReply !== 1) return;
    if (m.kind === "query" && activeInput) {
      if (m.locked) {
        renderPill('<div class="hdr"><span>Клевер · Пароли</span></div><button class="btn" id="kvUnlock">Разблокировать хранилище</button>', (box) => {
          box.querySelector("#kvUnlock").onclick = () => { post({ action: "openVault" }); hidePill(); };
        });
        return;
      }
      if (!m.items || !m.items.length) { hidePill(); return; }
      const esc = (s) => String(s || "").replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
      const rows = m.items.map(it => `<button class="item" data-id="${esc(it.id)}" data-type="${esc(it.type)}"><b>${esc(it.title)}</b><small>${esc(it.sub)}</small></button>`).join("");
      renderPill(`<div class="hdr"><span>Клевер · Автозаполнение</span></div>${rows}`, (box) => {
        box.querySelectorAll(".item").forEach(btn => {
          btn.onmousedown = (e) => e.preventDefault();
          btn.onclick = () => {
            post({ action: "fill", id: btn.dataset.id, type: btn.dataset.type });
            hidePill();
          };
        });
      });
    } else if (m.kind === "fill" && activeInput) {
      if (m.type === "login") {
        const form = activeInput.form || document;
        const pwEl = activeInput.type === "password" ? activeInput : form.querySelector('input[type="password"]');
        const userEl = activeInput.type !== "password" ? activeInput : (pwEl ? findUsernameInput(pwEl) : null);
        if (userEl && m.username) setNativeValue(userEl, m.username);
        if (pwEl && m.password) setNativeValue(pwEl, m.password);
      } else if (m.type === "card") {
        const form = activeInput.form || document;
        const num = form.querySelector('input[autocomplete="cc-number"], input[name*="card" i]') || activeInput;
        const exp = form.querySelector('input[autocomplete="cc-exp"], input[name*="exp" i]');
        const holder = form.querySelector('input[autocomplete="cc-name"], input[name*="holder" i]');
        if (num) setNativeValue(num, m.number);
        if (exp && m.expiry) setNativeValue(exp, m.expiry);
        if (holder && m.holder) setNativeValue(holder, m.holder);
      } else if (m.type === "address") {
        const form = activeInput.form || document;
        const em = form.querySelector('input[type="email"], input[autocomplete="email"]');
        const tel = form.querySelector('input[type="tel"], input[autocomplete="tel"]');
        const nm = form.querySelector('input[autocomplete="name"]');
        const city = form.querySelector('input[autocomplete="address-level2"]');
        const st = form.querySelector('input[autocomplete="street-address"]');
        const zip = form.querySelector('input[autocomplete="postal-code"]');
        if (em && m.email) setNativeValue(em, m.email);
        if (tel && m.phone) setNativeValue(tel, m.phone);
        if (nm && m.fullName) setNativeValue(nm, m.fullName);
        if (city && m.city) setNativeValue(city, m.city);
        if (st && m.street) setNativeValue(st, m.street);
        if (zip && m.postalCode) setNativeValue(zip, m.postalCode);
        if (!em && !tel && !nm) setNativeValue(activeInput, m.email || m.fullName || m.phone);
      }
    } else if (m.kind === "generate" && activeInput) {
      setNativeValue(activeInput, m.password);
      hidePill();
    }
  });

  document.addEventListener("focusin", (e) => {
    const kind = detectKind(e.target);
    if (!kind) { hidePill(); return; }
    activeInput = e.target;
    activeKind = kind;
    if (kind === "new-password") {
      renderPill('<div class="hdr"><span>Клевер · Пароль</span></div><button class="btn" id="kvGen">Сгенерировать надёжный пароль</button>', (box) => {
        box.querySelector("#kvGen").onmousedown = (ev) => ev.preventDefault();
        box.querySelector("#kvGen").onclick = () => post({ action: "generate" });
      });
      return;
    }
    post({ action: "query", kind });
  }, true);

  document.addEventListener("focusout", () => {
    setTimeout(hidePill, 180);
  }, true);

  const USER_KEY = "__klvLastUser";
  const USER_TTL_MS = 120000;
  let lastCredSig = "";
  let lastCredAt = 0;
  let trackedPw = null;
  let trackedPwVal = "";
  let trackedUserVal = "";

  function rememberUser(val) {
    const v = String(val || "").trim();
    if (!v || v.length > 200) return;
    try { sessionStorage.setItem(USER_KEY, JSON.stringify({ u: v, t: Date.now() })); } catch {}
    trackedUserVal = v;
  }

  function recallUser() {
    if (trackedUserVal) return trackedUserVal;
    try {
      const raw = sessionStorage.getItem(USER_KEY);
      if (!raw) return "";
      const obj = JSON.parse(raw);
      if (obj && obj.u && Date.now() - (obj.t || 0) < USER_TTL_MS) return String(obj.u);
    } catch {}
    return "";
  }

  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const st = getComputedStyle(el);
    return st.display !== "none" && st.visibility !== "hidden" && st.opacity !== "0";
  }

  function pickFilledPassword(scope) {
    const root = scope && scope.querySelectorAll ? scope : document;
    const list = [...root.querySelectorAll('input[type="password"]')].filter(el => el.value && el.value.length > 0);
    if (!list.length) return null;
    return list.find(isVisible) || list[0];
  }

  function emitCaptured(user, pass) {
    if (!pass || pass.length === 0) return;
    const u = String(user || recallUser() || "").trim();
    const sig = u + "\0" + pass;
    const now = Date.now();
    if (sig === lastCredSig && now - lastCredAt < 2500) return;
    lastCredSig = sig;
    lastCredAt = now;
    post({ action: "captured", username: u, password: pass });
  }

  function captureFromScope(scope) {
    const pw = pickFilledPassword(scope);
    if (!pw) return;
    const userEl = findUsernameInput(pw);
    const u = userEl && userEl.value ? userEl.value : recallUser();
    if (userEl && userEl.value) rememberUser(userEl.value);
    emitCaptured(u, pw.value);
  }

  // Track username/email typing for 2-step logins (Google/Yandex/Microsoft/GitHub)
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el || el.tagName !== "INPUT") return;
    const t = (el.type || "text").toLowerCase();
    const ac = (el.autocomplete || "").toLowerCase();
    if (t === "password") {
      if (el.value) {
        trackedPw = el;
        trackedPwVal = el.value;
        const ue = findUsernameInput(el);
        if (ue && ue.value) rememberUser(ue.value);
      }
      return;
    }
    if (t === "email" || ac === "username" || ac === "email" ||
        (t === "text" && /user|login|mail|phone|id/i.test((el.name || "") + " " + (el.id || "") + " " + (el.placeholder || "")))) {
      if (el.value) rememberUser(el.value);
    }
  }, true);

  // 1) Native form submit
  document.addEventListener("submit", (e) => {
    captureFromScope(e.target || document);
  }, true);

  // 2) Enter key on password field
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const el = e.target;
    if (el && el.tagName === "INPUT" && (el.type || "").toLowerCase() === "password" && el.value) {
      captureFromScope(el.form || document);
    }
  }, true);

  // 3) Click on SPA submit / login buttons (even type="button" or role="button")
  const LOGIN_BTN_RE = /\b(войти|вход|далее|готово|подтвердить|продолжить|login|log\s*in|sign\s*in|submit|next|continue|enter)\b/i;
  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('button, input[type="submit"], input[type="button"], [role="button"], a[role="button"]') : null;
    if (!btn) return;
    const type = (btn.type || "").toLowerCase();
    const label = ((btn.innerText || btn.value || btn.getAttribute("aria-label") || "") + "").trim();
    if (type === "submit" || LOGIN_BTN_RE.test(label)) {
      const scope = btn.form || btn.closest("form, [role='dialog'], main, section") || document;
      captureFromScope(scope);
    }
  }, true);

  // 4) Password change/blur & page navigation away
  document.addEventListener("change", (e) => {
    const el = e.target;
    if (el && el.tagName === "INPUT" && (el.type || "").toLowerCase() === "password" && el.value) {
      trackedPw = el;
      trackedPwVal = el.value;
      const ue = findUsernameInput(el);
      if (ue && ue.value) rememberUser(ue.value);
    }
  }, true);

  window.addEventListener("pagehide", () => {
    if (trackedPwVal) emitCaptured(trackedUserVal, trackedPwVal);
    else captureFromScope(document);
  });

  // 5) Classic React/Vue/SPA login success: filled password input disappears from DOM
  try {
    let pwObsTimer = 0;
    const pwObs = new MutationObserver(() => {
      if (document.hidden || !trackedPw || !trackedPwVal || pwObsTimer) return;
      pwObsTimer = setTimeout(() => {
        pwObsTimer = 0;
        if (trackedPw && trackedPwVal && !document.contains(trackedPw)) {
          const u = trackedUserVal;
          const p = trackedPwVal;
          trackedPw = null;
          trackedPwVal = "";
          emitCaptured(u, p);
        }
      }, 400);
    });
    pwObs.observe(document.documentElement, { childList: true, subtree: true });
  } catch {}
})();
""";
    }
}


// Passkeys / WebAuthn metadata entries (synced via Google Drive E2E Sync; OS-bound TPM keys stay local).
sealed class VaultPasskey
{
    public string id { get; set; } = "pk-" + Guid.NewGuid().ToString("N")[..12];
    public string title { get; set; } = "";
    public string rpId { get; set; } = "";
    public string origin { get; set; } = "";
    public string userName { get; set; } = "";
    public string userHandle { get; set; } = "";
    public string credentialId { get; set; } = "";
    public string publicKeyPem { get; set; } = "";
    public string note { get; set; } = "";
    public string createdAt { get; set; } = DateTime.UtcNow.ToString("O");
    public string lastUsedAt { get; set; } = "";
}


sealed partial class Browser
{
    Form? activeVaultSaveToast;

    void ShowNativeVaultSavePrompt(string domain, string username, bool isUpdate)
    {
        void ShowUi()
        {
            if (exiting || IsDisposed) return;
            try
            {
                activeVaultSaveToast?.Close();
                activeVaultSaveToast?.Dispose();
            }
            catch { }

            bool light = prefs.Number("theme", 0) == 1;
            var bg = light ? Color.FromArgb(248, 250, 254) : Color.FromArgb(22, 26, 36);
            var fg = light ? Color.FromArgb(24, 29, 39) : Color.FromArgb(238, 242, 250);
            var sub = light ? Color.FromArgb(88, 96, 114) : Color.FromArgb(164, 174, 194);

            var f = new Form
            {
                FormBorderStyle = FormBorderStyle.None,
                ShowInTaskbar = false,
                TopMost = true,
                StartPosition = FormStartPosition.Manual,
                Size = new Size(340, 122),
                BackColor = bg,
                ForeColor = fg
            };
            var wa = Bounds;
            f.Location = new Point(Math.Max(0, wa.Right - f.Width - 20), Math.Max(0, wa.Top + 100));

            var title = new Label
            {
                Text = isUpdate ? "Обновить пароль?" : "Сохранить пароль?",
                Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
                ForeColor = fg,
                Location = new Point(14, 12),
                AutoSize = true
            };
            string displayUser = string.IsNullOrWhiteSpace(username) ? "(без логина)" : username;
            var info = new Label
            {
                Text = $"{domain}\n{displayUser}",
                Font = new Font("Segoe UI", 9f),
                ForeColor = sub,
                Location = new Point(14, 36),
                Size = new Size(312, 34)
            };
            var saveBtn = new Button
            {
                Text = isUpdate ? "Обновить" : "Сохранить",
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(135, 116, 225),
                ForeColor = Color.White,
                Location = new Point(14, 78),
                Size = new Size(104, 30)
            };
            saveBtn.FlatAppearance.BorderSize = 0;
            var skipBtn = new Button
            {
                Text = "Не сейчас",
                FlatStyle = FlatStyle.Flat,
                BackColor = light ? Color.FromArgb(228, 232, 240) : Color.FromArgb(40, 46, 62),
                ForeColor = fg,
                Location = new Point(126, 78),
                Size = new Size(96, 30)
            };
            skipBtn.FlatAppearance.BorderSize = 0;
            var neverBtn = new Button
            {
                Text = "Никогда",
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.Transparent,
                ForeColor = sub,
                Location = new Point(230, 78),
                Size = new Size(96, 30)
            };
            neverBtn.FlatAppearance.BorderSize = 0;

            saveBtn.Click += (_, _) =>
            {
                try
                {
                    var p = vaultPendingPrompt;
                    if (p.HasValue && vaultData != null && !vaultLocked)
                    {
                        var val = p.Value;
                        var ex = !string.IsNullOrEmpty(val.existingId) ? vaultData.logins.Find(x => x.id == val.existingId) : null;
                        if (ex != null)
                        {
                            ex.password = val.password;
                            ex.lastUsedAt = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                        }
                        else
                        {
                            vaultData.logins.Insert(0, new VaultLogin
                            {
                                title = val.domain,
                                domain = val.domain,
                                username = val.username,
                                password = val.password
                            });
                        }
                        SaveVaultEncrypted();
                        PublishVaultState();
                        vaultPendingPrompt = null;
                    }
                }
                catch { }
                f.Close();
            };
            skipBtn.Click += (_, _) => { vaultPendingPrompt = null; f.Close(); };
            neverBtn.Click += (_, _) =>
            {
                try
                {
                    if (vaultData != null && !vaultLocked && !vaultData.settings.neverSaveDomains.Contains(domain, StringComparer.OrdinalIgnoreCase))
                    {
                        vaultData.settings.neverSaveDomains.Add(domain);
                        SaveVaultEncrypted();
                    }
                    vaultPendingPrompt = null;
                }
                catch { }
                f.Close();
            };

            f.Controls.AddRange([title, info, saveBtn, skipBtn, neverBtn]);
            activeVaultSaveToast = f;
            f.Show(this);
        }

        if (InvokeRequired) BeginInvoke((Action)ShowUi);
        else ShowUi();
    }
}
