using System.Text.Json;

namespace Klever;

sealed class CustomThemePreset
{
    public string id { get; set; } = "tp-" + Guid.NewGuid().ToString("N")[..8];
    public string name { get; set; } = "Моя тема";
    public Dictionary<string, string> normalColors { get; set; } = new();
    public Dictionary<string, string> gameColors { get; set; } = new();
}

sealed class StudioConfig
{
    public Dictionary<string, string> normalColors { get; set; } = new();
    public Dictionary<string, string> gameColors { get; set; } = new();
    public List<CustomThemePreset> presets { get; set; } = [];

    // Animations & Glass
    public double animSpeed { get; set; } = 1.0; // 0, 0.5, 0.75, 1, 1.5, 2
    public string easing { get; set; } = "smooth"; // smooth | spring | sharp | linear
    public int glassBlur { get; set; } = 28; // 0..40
    public int panelOpacity { get; set; } = 82; // 35..100
    public int borderRadius { get; set; } = 16; // 0..24
    public bool tabTransitions { get; set; } = true;
    public bool ambientGlow { get; set; } = true;

    // Sounds
    public string soundPack { get; set; } = "minimal"; // off | minimal | mech | synth | scifi
    public int masterVolume { get; set; } = 60; // 0..100
    public Dictionary<string, bool> soundEvents { get; set; } = new()
    {
        ["click"] = true, ["tab"] = true, ["download"] = true, ["notify"] = true, ["game"] = true
    };
    public Dictionary<string, string> customSounds { get; set; } = new(); // event -> filename in Profile/sounds/

    // Text & Fonts
    public string fontFamily { get; set; } = "Manrope";
    public string customFontName { get; set; } = "";
    public string customFontDataUrl { get; set; } = "";
    public int uiScale { get; set; } = 100; // 85..125
    public string brandTitle { get; set; } = "";
    public string searchPlaceholder { get; set; } = "";
    public string greetingSubtitle { get; set; } = "";

    // Wallpaper filters & custom CSS
    public int wpBrightness { get; set; } = 100;
    public int wpContrast { get; set; } = 100;
    public int wpSaturate { get; set; } = 100;
    public int wpBlur { get; set; } = 0;
    public int wpVignette { get; set; } = 0;
    public string customCss { get; set; } = "";

    public static StudioConfig Load(string path)
    {
        try
        {
            if (File.Exists(path))
                return JsonSerializer.Deserialize<StudioConfig>(File.ReadAllText(path)) ?? new();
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
        string tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        File.Move(tmp, path, true);
    }
}

sealed partial class Browser
{
    StudioConfig studioCfg = new();
    string StudioFile => Path.Combine(profile, "customizer.json");
    string SoundsDir => Path.Combine(profile, "sounds");

    void InitStudio() => studioCfg = StudioConfig.Load(StudioFile);

    void PublishStudio()
    {
        var soundUrls = new Dictionary<string, string>();
        foreach (var kv in studioCfg.customSounds)
        {
            string full = Path.Combine(SoundsDir, Path.GetFileName(kv.Value));
            if (File.Exists(full))
            {
                try
                {
                    var fi = new FileInfo(full);
                    if (fi.Length <= 2 * 1024 * 1024)
                    {
                        string ext = Path.GetExtension(full).ToLowerInvariant();
                        string mime = ext switch { ".mp3" => "audio/mpeg", ".ogg" => "audio/ogg", _ => "audio/wav" };
                        soundUrls[kv.Key] = $"data:{mime};base64,{Convert.ToBase64String(File.ReadAllBytes(full))}";
                    }
                }
                catch { }
            }
        }
        Send(new { studio = studioCfg, studioSoundUrls = soundUrls });
    }

    void SaveStudio()
    {
        try { studioCfg.Save(StudioFile); } catch (IOException) { }
    }

    void HandleStudio(JsonElement arg)
    {
        if (!arg.TryGetProperty("action", out var aEl)) return;
        string action = aEl.GetString() ?? "";
        switch (action)
        {
            case "get":
                PublishStudio();
                break;
            case "patch":
                if (arg.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Object)
                {
                    try
                    {
                        var next = JsonSerializer.Deserialize<StudioConfig>(data.GetRawText());
                        if (next != null)
                        {
                            // Preserve customFontDataUrl unless explicitly cleared
                            if (string.IsNullOrEmpty(next.customFontDataUrl) && !arg.TryGetProperty("clearFont", out _))
                                next.customFontDataUrl = studioCfg.customFontDataUrl;
                            next.glassBlur = Math.Clamp(next.glassBlur, 0, 40);
                            next.panelOpacity = Math.Clamp(next.panelOpacity, 35, 100);
                            next.borderRadius = Math.Clamp(next.borderRadius, 0, 24);
                            next.masterVolume = Math.Clamp(next.masterVolume, 0, 100);
                            next.uiScale = Math.Clamp(next.uiScale, 85, 125);
                            next.wpBrightness = Math.Clamp(next.wpBrightness, 30, 180);
                            next.wpContrast = Math.Clamp(next.wpContrast, 50, 180);
                            next.wpSaturate = Math.Clamp(next.wpSaturate, 0, 220);
                            next.wpBlur = Math.Clamp(next.wpBlur, 0, 30);
                            next.wpVignette = Math.Clamp(next.wpVignette, 0, 90);
                            studioCfg = next;
                            SaveStudio();
                            PublishStudio();
                        }
                    }
                    catch (JsonException) { }
                }
                break;
            case "resetAll":
                studioCfg = new StudioConfig();
                SaveStudio();
                PublishStudio();
                Notify("Студия кастомизации сброшена по умолчанию.");
                break;
            case "presetSave":
            {
                string name = arg.TryGetProperty("name", out var nEl) ? (nEl.GetString() ?? "").Trim() : "Моя тема";
                if (name.Length == 0) name = "Моя тема";
                studioCfg.presets.Add(new CustomThemePreset
                {
                    name = name.Length > 32 ? name[..32] : name,
                    normalColors = new(studioCfg.normalColors),
                    gameColors = new(studioCfg.gameColors)
                });
                SaveStudio();
                PublishStudio();
                break;
            }
            case "presetDelete":
            {
                string id = arg.TryGetProperty("id", out var iEl) ? iEl.GetString() ?? "" : "";
                studioCfg.presets.RemoveAll(x => x.id == id);
                SaveStudio();
                PublishStudio();
                break;
            }
            case "presetExport":
                BeginInvoke(() => ExportThemePreset(arg.TryGetProperty("id", out var ei) ? ei.GetString() ?? "" : ""));
                break;
            case "presetImport":
                BeginInvoke(ImportThemePreset);
                break;
            case "uploadSound":
            {
                string evKey = arg.TryGetProperty("eventKey", out var ek) ? (ek.GetString() ?? "click") : "click";
                BeginInvoke(() => UploadCustomSound(evKey));
                break;
            }
            case "uploadFont":
                BeginInvoke(UploadCustomFont);
                break;
        }
    }

    void ExportThemePreset(string id)
    {
        var preset = studioCfg.presets.FirstOrDefault(x => x.id == id)
            ?? new CustomThemePreset { name = "Клевер тема", normalColors = new(studioCfg.normalColors), gameColors = new(studioCfg.gameColors) };
        using var dlg = new SaveFileDialog
        {
            Title = "Экспорт темы (.klvtheme.json)",
            Filter = "Тема Клевера|*.klvtheme.json|JSON|*.json",
            FileName = "klever-theme.klvtheme.json"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            File.WriteAllText(dlg.FileName, JsonSerializer.Serialize(preset, new JsonSerializerOptions { WriteIndented = true }));
            Notify("Тема экспортирована.");
        }
        catch (Exception ex) { Notify("Ошибка экспорта темы: " + ex.Message); }
    }

    void ImportThemePreset()
    {
        using var dlg = new OpenFileDialog
        {
            Title = "Импорт темы (.klvtheme.json)",
            Filter = "Тема Клевера|*.klvtheme.json;*.json|Все файлы|*.*"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var preset = JsonSerializer.Deserialize<CustomThemePreset>(File.ReadAllText(dlg.FileName));
            if (preset == null) return;
            preset.id = "tp-" + Guid.NewGuid().ToString("N")[..8];
            studioCfg.presets.Add(preset);
            studioCfg.normalColors = new(preset.normalColors);
            studioCfg.gameColors = new(preset.gameColors);
            SaveStudio();
            PublishStudio();
            Notify($"Тема «{preset.name}» импортирована.");
        }
        catch (Exception ex) { Notify("Ошибка импорта темы: " + ex.Message); }
    }

    void UploadCustomSound(string eventKey)
    {
        using var dlg = new OpenFileDialog
        {
            Title = "Загрузить свой звук (до 2 МБ)",
            Filter = "Аудио|*.wav;*.mp3;*.ogg"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var fi = new FileInfo(dlg.FileName);
            if (fi.Length > 2 * 1024 * 1024) { Notify("Файл звука должен быть не больше 2 МБ."); return; }
            Directory.CreateDirectory(SoundsDir);
            string ext = Path.GetExtension(dlg.FileName).ToLowerInvariant();
            if (ext is not (".wav" or ".mp3" or ".ogg")) { Notify("Поддерживаются только .wav, .mp3, .ogg"); return; }
            string fname = $"ev-{eventKey}{ext}";
            File.Copy(dlg.FileName, Path.Combine(SoundsDir, fname), overwrite: true);
            studioCfg.customSounds[eventKey] = fname;
            SaveStudio();
            PublishStudio();
            Notify("Свой звук загружен.");
        }
        catch (Exception ex) { Notify("Ошибка загрузки звука: " + ex.Message); }
    }

    void UploadCustomFont()
    {
        using var dlg = new OpenFileDialog
        {
            Title = "Загрузить шрифт (до 4 МБ)",
            Filter = "Шрифты|*.ttf;*.otf;*.woff2"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var fi = new FileInfo(dlg.FileName);
            if (fi.Length > 4 * 1024 * 1024) { Notify("Файл шрифта должен быть не больше 4 МБ."); return; }
            string ext = Path.GetExtension(dlg.FileName).ToLowerInvariant();
            string mime = ext switch { ".woff2" => "font/woff2", ".otf" => "font/otf", _ => "font/ttf" };
            string name = Path.GetFileNameWithoutExtension(dlg.FileName);
            string b64 = Convert.ToBase64String(File.ReadAllBytes(dlg.FileName));
            studioCfg.customFontName = name;
            studioCfg.customFontDataUrl = $"data:{mime};base64,{b64}";
            studioCfg.fontFamily = "CustomUserFont";
            SaveStudio();
            PublishStudio();
            Notify($"Шрифт «{name}» применён.");
        }
        catch (Exception ex) { Notify("Ошибка загрузки шрифта: " + ex.Message); }
    }
}
