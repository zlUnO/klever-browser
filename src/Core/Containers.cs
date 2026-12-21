using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Klever;

sealed class TabContainer
{
    public string id { get; set; } = "";
    public string name { get; set; } = "";
    public string color { get; set; } = "#8774e1";
    public bool builtIn { get; set; } = false;
    public bool ephemeral { get; set; } = false;
}

sealed partial class Browser
{
    List<TabContainer> containers = [];
    readonly Dictionary<string, CoreWebView2Environment> containerEnvs = new(StringComparer.OrdinalIgnoreCase);
    readonly List<string> ephemeralContainerDirs = [];
    string ContainersFile => Path.Combine(profile, "containers.json");

    static List<TabContainer> DefaultContainers() =>
    [
        new() { id = "default", name = "Личный", color = "#8774e1", builtIn = true },
        new() { id = "work", name = "Работа", color = "#3b82f6", builtIn = true },
        new() { id = "games", name = "Игры", color = "#a855f7", builtIn = true },
        new() { id = "alt1", name = "Твинк 1", color = "#f59e0b", builtIn = true },
        new() { id = "alt2", name = "Твинк 2", color = "#10b981", builtIn = true },
        new() { id = "private", name = "Приватный", color = "#64748b", builtIn = true, ephemeral = true }
    ];

    void InitContainers()
    {
        try
        {
            if (File.Exists(ContainersFile))
            {
                var loaded = JsonSerializer.Deserialize<List<TabContainer>>(File.ReadAllText(ContainersFile));
                if (loaded is { Count: > 0 })
                    containers = loaded;
            }
        }
        catch (Exception ex) { LogErr("containers-load", ex); }

        if (containers.Count == 0)
            containers = DefaultContainers();
        else if (!containers.Any(c => c.id == "default"))
            containers.Insert(0, DefaultContainers()[0]);
    }

    void SaveContainers()
    {
        try
        {
            Directory.CreateDirectory(profile);
            string tmp = ContainersFile + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(containers, new JsonSerializerOptions { WriteIndented = true }));
            File.Move(tmp, ContainersFile, true);
        }
        catch (Exception ex) { LogErr("containers-save", ex); }
    }

    TabContainer GetContainer(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return containers[0];
        return containers.FirstOrDefault(c => c.id.Equals(id, StringComparison.OrdinalIgnoreCase)) ?? containers[0];
    }

    async Task<CoreWebView2Environment> GetContainerEnvironmentAsync(string? containerId)
    {
        var c = GetContainer(containerId);
        if (c.id == "default" || engine == null) return engine!;
        if (containerEnvs.TryGetValue(c.id, out var existing)) return existing;

        string folder;
        if (c.ephemeral)
        {
            folder = Path.Combine(Path.GetTempPath(), "KleverPrivate-" + c.id + "-" + Guid.NewGuid().ToString("N")[..8]);
            ephemeralContainerDirs.Add(folder);
        }
        else
        {
            folder = Path.Combine(profile, "Containers", c.id);
        }

        Directory.CreateDirectory(folder);
        var opts = new CoreWebView2EnvironmentOptions
        {
            AreBrowserExtensionsEnabled = !c.ephemeral,
            AdditionalBrowserArguments = BuildBrowserEnvironmentArgs()
        };
        var env = await CoreWebView2Environment.CreateAsync(null, folder, opts);
        containerEnvs[c.id] = env;
        return env;
    }

    void CleanupEphemeralContainers()
    {
        foreach (var dir in ephemeralContainerDirs)
        {
            try { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
            catch (Exception ex) { LogErr("containers-cleanup", ex); }
        }
        ephemeralContainerDirs.Clear();
    }

    void PublishContainersState()
    {
        Send(new
        {
            containers = containers.Select(c => new
            {
                id = c.id,
                name = c.name,
                color = c.color,
                builtIn = c.builtIn,
                ephemeral = c.ephemeral
            }).ToList()
        });
    }

    void HandleContainers(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "get":
                PublishContainersState();
                break;

            case "openTab":
            {
                string cid = arg.TryGetProperty("containerId", out var cEl) ? cEl.GetString() ?? "default" : "default";
                string url = arg.TryGetProperty("url", out var uEl) ? uEl.GetString() ?? "" : "";
                NewTabInContainer(url, cid);
                break;
            }

            case "save":
            {
                string id = arg.TryGetProperty("id", out var idEl) ? (idEl.GetString() ?? "").Trim() : "";
                string name = arg.TryGetProperty("name", out var nEl) ? (nEl.GetString() ?? "").Trim() : "";
                string color = arg.TryGetProperty("color", out var colEl) ? (colEl.GetString() ?? "#8774e1").Trim() : "#8774e1";
                if (name.Length == 0) return;
                var existing = id.Length > 0 ? containers.FirstOrDefault(x => x.id == id) : null;
                if (existing != null)
                {
                    existing.name = name;
                    existing.color = color;
                }
                else
                {
                    containers.Add(new TabContainer
                    {
                        id = "c-" + Guid.NewGuid().ToString("N")[..8],
                        name = name,
                        color = color,
                        builtIn = false
                    });
                }
                SaveContainers();
                PublishContainersState();
                break;
            }

            case "delete":
            {
                string id = arg.TryGetProperty("id", out var idEl) ? (idEl.GetString() ?? "").Trim() : "";
                var item = containers.FirstOrDefault(x => x.id == id && !x.builtIn);
                if (item == null) return;
                containers.Remove(item);
                SaveContainers();
                PublishContainersState();
                break;
            }
        }
    }

    void NewTabInContainer(string url, string containerId)
    {
        var c = GetContainer(containerId);
        NewTab(url);
        if (selected != null)
        {
            selected.ContainerId = c.id;
            selected.ContainerColor = c.color;
            selected.ContainerName = c.name;
            Sync();
        }
    }
}
