using System.Text.Json;

namespace Klever;

sealed class FingerprintProfile
{
    public string country { get; set; } = "FI";
    public string timezone { get; set; } = "Europe/Helsinki";
    public int tzOffsetMinutes { get; set; } = -120;
    public string language { get; set; } = "en-US";
    public string[] languages { get; set; } = ["en-US", "fi-FI", "en"];
    public string locale { get; set; } = "fi-FI";
    public string platform { get; set; } = "Win32";
    public string userAgent { get; set; } = "";
    public int screenWidth { get; set; } = 1920;
    public int screenHeight { get; set; } = 1080;
    public double devicePixelRatio { get; set; } = 1.0;
    public int hardwareConcurrency { get; set; } = 8;
    public int deviceMemory { get; set; } = 8;
    public string webglVendor { get; set; } = "Google Inc. (NVIDIA)";
    public string webglRenderer { get; set; } = "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)";
    public int audioSampleRate { get; set; } = 48000;
    public bool canvasProtection { get; set; } = true;
    public bool enabled { get; set; } = false;
}

sealed partial class Browser
{
    sealed record GeoPreset(string Code, string Name, string Timezone, int TzOffset, string Language, string[] Languages, string Locale);

    static readonly GeoPreset[] FingerprintPresets =
    [
        new("FI", "Финляндия", "Europe/Helsinki", -120, "fi-FI", ["fi-FI", "en-US", "en"], "fi-FI"),
        new("DE", "Германия", "Europe/Berlin", -60, "de-DE", ["de-DE", "en-US", "en"], "de-DE"),
        new("NL", "Нидерланды", "Europe/Amsterdam", -60, "nl-NL", ["nl-NL", "en-US", "en"], "nl-NL"),
        new("GB", "Великобритания", "Europe/London", 0, "en-GB", ["en-GB", "en-US", "en"], "en-GB"),
        new("US", "США", "America/New_York", 300, "en-US", ["en-US", "en"], "en-US"),
        new("SE", "Швеция", "Europe/Stockholm", -60, "sv-SE", ["sv-SE", "en-US", "en"], "sv-SE"),
        new("PL", "Польша", "Europe/Warsaw", -60, "pl-PL", ["pl-PL", "en-US", "en"], "pl-PL"),
        new("FR", "Франция", "Europe/Paris", -60, "fr-FR", ["fr-FR", "en-US", "en"], "fr-FR"),
        new("CH", "Швейцария", "Europe/Zurich", -60, "de-CH", ["de-CH", "fr-CH", "en"], "de-CH"),
        new("CA", "Канада", "America/Toronto", 300, "en-CA", ["en-CA", "en-US", "fr-CA"], "en-CA"),
        new("JP", "Япония", "Asia/Tokyo", -540, "ja-JP", ["ja-JP", "en-US", "en"], "ja-JP"),
        new("SG", "Сингапур", "Asia/Singapore", -480, "en-SG", ["en-SG", "en-US", "en"], "en-SG"),
        new("RU", "Россия", "Europe/Moscow", -180, "ru-RU", ["ru-RU", "ru", "en-US"], "ru-RU")
    ];

    static readonly (int w, int h, double dpr)[] ScreenPresets =
    [
        (1920, 1080, 1.0),
        (1920, 1080, 1.25),
        (2560, 1440, 1.0),
        (1536, 864, 1.25),
        (1680, 1050, 1.0)
    ];

    static readonly (string vendor, string renderer)[] GpuPresets =
    [
        ("Google Inc. (NVIDIA)", "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)"),
        ("Google Inc. (NVIDIA)", "ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 SUPER Direct3D11 vs_5_0 ps_5_0, D3D11)"),
        ("Google Inc. (AMD)", "ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)"),
        ("Google Inc. (Intel)", "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)")
    ];

    static GeoPreset FindGeoPreset(string raw)
    {
        string q = raw.Trim();
        if (q.Length > 0)
        {
            var byCode = FingerprintPresets.FirstOrDefault(p => p.Code.Equals(q, StringComparison.OrdinalIgnoreCase));
            if (byCode != null) return byCode;
            var byName = FingerprintPresets.FirstOrDefault(p =>
                p.Name.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                q.Contains("finland", StringComparison.OrdinalIgnoreCase) && p.Code == "FI" ||
                q.Contains("germany", StringComparison.OrdinalIgnoreCase) && p.Code == "DE" ||
                q.Contains("nether", StringComparison.OrdinalIgnoreCase) && p.Code == "NL" ||
                q.Contains("united kingdom", StringComparison.OrdinalIgnoreCase) && p.Code == "GB" ||
                q.Contains("united states", StringComparison.OrdinalIgnoreCase) && p.Code == "US" ||
                q.Contains("sweden", StringComparison.OrdinalIgnoreCase) && p.Code == "SE" ||
                q.Contains("poland", StringComparison.OrdinalIgnoreCase) && p.Code == "PL" ||
                q.Contains("france", StringComparison.OrdinalIgnoreCase) && p.Code == "FR" ||
                q.Contains("switzer", StringComparison.OrdinalIgnoreCase) && p.Code == "CH" ||
                q.Contains("canada", StringComparison.OrdinalIgnoreCase) && p.Code == "CA" ||
                q.Contains("japan", StringComparison.OrdinalIgnoreCase) && p.Code == "JP" ||
                q.Contains("singapore", StringComparison.OrdinalIgnoreCase) && p.Code == "SG" ||
                q.Contains("russia", StringComparison.OrdinalIgnoreCase) && p.Code == "RU");
            if (byName != null) return byName;
        }
        return FingerprintPresets[0];
    }

    FingerprintProfile GenerateFingerprint(string countryCode, bool keepEnabled)
    {
        var preset = FindGeoPreset(countryCode);
        var rng = Random.Shared;
        var scr = ScreenPresets[rng.Next(ScreenPresets.Length)];
        var gpu = GpuPresets[rng.Next(GpuPresets.Length)];
        int[] cores = [4, 6, 8, 12, 16];
        int[] mem = [4, 8, 16];
        string ua = $"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{engine?.BrowserVersionString?.Split('.')[0] ?? "131"}.0.0.0 Safari/537.36";

        return new FingerprintProfile
        {
            country = preset.Code,
            timezone = preset.Timezone,
            tzOffsetMinutes = preset.TzOffset,
            language = preset.Language,
            languages = [.. preset.Languages],
            locale = preset.Locale,
            platform = "Win32",
            userAgent = ua,
            screenWidth = scr.w,
            screenHeight = scr.h,
            devicePixelRatio = scr.dpr,
            hardwareConcurrency = cores[rng.Next(cores.Length)],
            deviceMemory = mem[rng.Next(mem.Length)],
            webglVendor = gpu.vendor,
            webglRenderer = gpu.renderer,
            audioSampleRate = 48000,
            canvasProtection = true,
            enabled = keepEnabled
        };
    }

    static string BuildFingerprintScript(FingerprintProfile fp)
    {
        string tzJson = JsonSerializer.Serialize(fp.timezone);
        string langJson = JsonSerializer.Serialize(fp.language);
        string langsJson = JsonSerializer.Serialize(fp.languages);
        string localeJson = JsonSerializer.Serialize(fp.locale);
        string vendorJson = JsonSerializer.Serialize(fp.webglVendor);
        string rendererJson = JsonSerializer.Serialize(fp.webglRenderer);
        int offset = fp.tzOffsetMinutes;
        bool canvasProtect = fp.canvasProtection;

        return $$"""
(() => {
  if (window.__kleverFpApplied) return;
  try { Object.defineProperty(window, "__kleverFpApplied", { value: true }); } catch {}

  const TARGET_TZ = {{tzJson}};
  const TARGET_OFFSET = {{offset}};
  const TARGET_LANG = {{langJson}};
  const TARGET_LANGS = Object.freeze({{langsJson}});
  const TARGET_LOCALE = {{localeJson}};
  const TARGET_VENDOR = {{vendorJson}};
  const TARGET_RENDERER = {{rendererJson}};
  const CANVAS_PROTECT = {{(canvasProtect ? "true" : "false")}};

  try {
    Object.defineProperty(navigator, "language", { get: () => TARGET_LANG, configurable: true });
    Object.defineProperty(navigator, "languages", { get: () => TARGET_LANGS, configurable: true });
  } catch {}

  try {
    const origResolved = Intl.DateTimeFormat.prototype.resolvedOptions;
    if (typeof origResolved === "function") {
      Intl.DateTimeFormat.prototype.resolvedOptions = function () {
        const res = origResolved.call(this);
        if (res && typeof res === "object") {
          res.timeZone = TARGET_TZ;
          if (!this.__kleverExplicitLocale) res.locale = TARGET_LOCALE;
        }
        return res;
      };
    }
  } catch {}

  try {
    Date.prototype.getTimezoneOffset = function () {
      return TARGET_OFFSET;
    };
  } catch {}

  try {
    const patchWebGL = (proto) => {
      if (!proto || typeof proto.getParameter !== "function") return;
      const orig = proto.getParameter;
      proto.getParameter = function (param) {
        if (param === 37445) return TARGET_VENDOR;
        if (param === 37446) return TARGET_RENDERER;
        return orig.call(this, param);
      };
    };
    if (window.WebGLRenderingContext) patchWebGL(WebGLRenderingContext.prototype);
    if (window.WebGL2RenderingContext) patchWebGL(WebGL2RenderingContext.prototype);
  } catch {}

  if (CANVAS_PROTECT) {
    try {
      const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
      if (typeof origToDataURL === "function") {
        HTMLCanvasElement.prototype.toDataURL = function (...args) {
          try {
            const ctx = this.getContext("2d");
            if (ctx && this.width > 0 && this.height > 0 && this.width <= 600 && this.height <= 300) {
              const px = ctx.getImageData(0, 0, 1, 1);
              px.data[3] = Math.max(0, px.data[3] ^ 1);
              ctx.putImageData(px, 0, 0);
            }
          } catch {}
          return origToDataURL.apply(this, args);
        };
      }
    } catch {}
  }
})();
""";
    }

    void PublishFingerprintState()
    {
        prefs.fingerprint ??= GenerateFingerprint("FI", false);
        Send(new
        {
            fingerprint = new
            {
                profile = prefs.fingerprint,
                presets = FingerprintPresets.Select(p => new { code = p.Code, name = p.Name, timezone = p.Timezone, locale = p.Locale }).ToArray(),
                vpnCountry = vpnExitCache.country
            }
        });
    }

    async void HandleFingerprint(JsonElement arg)
    {
        try
        {
            string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
            prefs.fingerprint ??= GenerateFingerprint("FI", false);

            switch (action)
            {
                case "get":
                    PublishFingerprintState();
                    return;

                case "generate":
                {
                    string country = arg.TryGetProperty("country", out var c) ? c.GetString() ?? prefs.fingerprint.country : prefs.fingerprint.country;
                    prefs.fingerprint = GenerateFingerprint(country, prefs.fingerprint.enabled);
                    Dirty();
                    PublishFingerprintState();
                    Notify($"Профиль сгенерирован: {prefs.fingerprint.country} ({prefs.fingerprint.timezone}).");
                    return;
                }

                case "matchVpn":
                {
                    if (string.IsNullOrWhiteSpace(vpnExitCache.country))
                        await FetchVpnExitIpAsync(true);
                    string detected = vpnExitCache.country;
                    if (string.IsNullOrWhiteSpace(detected))
                    {
                        Notify("Не удалось определить страну выхода VPN — выберите вручную.");
                        PublishFingerprintState();
                        return;
                    }
                    prefs.fingerprint = GenerateFingerprint(detected, prefs.fingerprint.enabled);
                    Dirty();
                    PublishFingerprintState();
                    Notify($"Профиль подобран под IP VPN: {prefs.fingerprint.country} · {prefs.fingerprint.timezone}.");
                    return;
                }

                case "toggle":
                {
                    bool on = arg.TryGetProperty("enabled", out var e) ? e.GetBoolean() : !prefs.fingerprint.enabled;
                    prefs.fingerprint.enabled = on;
                    Dirty();
                    PublishFingerprintState();
                    if (selected?.View?.CoreWebView2 is { } page && Web(selected.Url))
                        page.Reload();
                    Notify(on ? "Профиль отпечатка включён (перезагрузите вкладки)." : "Профиль отпечатка отключён.");
                    return;
                }

                case "copyJson":
                {
                    string json = JsonSerializer.Serialize(prefs.fingerprint, new JsonSerializerOptions { WriteIndented = true });
                    Clipboard.SetText(json);
                    Notify("JSON профиля скопирован в буфер обмена.");
                    return;
                }

                case "exportJson":
                {
                    using var dlg = new SaveFileDialog
                    {
                        Title = "Сохранить профиль отпечатка",
                        Filter = "JSON|*.json",
                        FileName = $"klever-fingerprint-{prefs.fingerprint.country.ToLowerInvariant()}.json"
                    };
                    if (dlg.ShowDialog(this) != DialogResult.OK) return;
                    string json = JsonSerializer.Serialize(prefs.fingerprint, new JsonSerializerOptions { WriteIndented = true });
                    File.WriteAllText(dlg.FileName, json);
                    Notify("JSON профиля сохранён.");
                    return;
                }
            }
        }
        catch (Exception ex)
        {
            LogErr("fingerprint", ex);
            Notify("Ошибка операции с профилем отпечатка: " + ex.Message);
        }
    }
}
