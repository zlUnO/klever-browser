using Microsoft.Win32;
using System.Diagnostics;
using System.Text.Json;

namespace Klever;

sealed partial class Browser
{
    const string DefaultBrowserProgId = "KleverURL";
    const string DefaultBrowserAppName = "KleverBrowser";

    static bool IsDefaultBrowser()
    {
        if (!OperatingSystem.IsWindows()) return false;
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice");
            string? progId = key?.GetValue("ProgId") as string;
            return string.Equals(progId, DefaultBrowserProgId, StringComparison.OrdinalIgnoreCase);
        }
        catch { return false; }
    }

    static bool RegisterAsDefaultBrowser(out string error)
    {
        error = "";
        if (!OperatingSystem.IsWindows())
        {
            error = "Доступно только в Windows.";
            return false;
        }
        try
        {
            string exePath = Environment.ProcessPath ?? Application.ExecutablePath;
            string openCmd = $"\"{exePath}\" --url \"%1\"";

            // 1. ProgId for URLs and HTML/PDF files
            using (var progKey = Registry.CurrentUser.CreateSubKey($@"Software\Classes\{DefaultBrowserProgId}"))
            {
                progKey.SetValue("", "Клевер — веб-документ");
                progKey.SetValue("URL Protocol", "");
                using (var iconKey = progKey.CreateSubKey("DefaultIcon"))
                    iconKey.SetValue("", $"\"{exePath}\",0");
                using (var cmdKey = progKey.CreateSubKey(@"shell\open\command"))
                    cmdKey.SetValue("", openCmd);
            }

            // 2. Application Capabilities
            string capPath = $@"Software\Clients\StartMenuInternet\{DefaultBrowserAppName}\Capabilities";
            using (var capKey = Registry.CurrentUser.CreateSubKey(capPath))
            {
                capKey.SetValue("ApplicationName", "Клевер");
                capKey.SetValue("ApplicationDescription", "Быстрый, приватный и кастомизируемый браузер Клевер для Windows");
                capKey.SetValue("ApplicationIcon", $"\"{exePath}\",0");

                using (var urlAssoc = capKey.CreateSubKey("URLAssociations"))
                {
                    urlAssoc.SetValue("http", DefaultBrowserProgId);
                    urlAssoc.SetValue("https", DefaultBrowserProgId);
                }
                using (var fileAssoc = capKey.CreateSubKey("FileAssociations"))
                {
                    fileAssoc.SetValue(".htm", DefaultBrowserProgId);
                    fileAssoc.SetValue(".html", DefaultBrowserProgId);
                    fileAssoc.SetValue(".shtml", DefaultBrowserProgId);
                    fileAssoc.SetValue(".xhtml", DefaultBrowserProgId);
                    fileAssoc.SetValue(".pdf", DefaultBrowserProgId);
                }
            }

            using (var appKey = Registry.CurrentUser.CreateSubKey($@"Software\Clients\StartMenuInternet\{DefaultBrowserAppName}"))
            {
                appKey.SetValue("", "Клевер");
                using (var iconKey = appKey.CreateSubKey("DefaultIcon"))
                    iconKey.SetValue("", $"\"{exePath}\",0");
                using (var cmdKey = appKey.CreateSubKey(@"shell\open\command"))
                    cmdKey.SetValue("", $"\"{exePath}\"");
            }

            using (var regApps = Registry.CurrentUser.CreateSubKey(@"Software\RegisteredApplications"))
                regApps.SetValue(DefaultBrowserAppName, capPath);

            return true;
        }
        catch (Exception ex)
        {
            error = ex.Message;
            return false;
        }
    }

    static bool OpenWindowsDefaultAppsSettings()
    {
        if (!OperatingSystem.IsWindows()) return false;
        try
        {
            Process.Start(new ProcessStartInfo("ms-settings:defaultapps?registeredAppUser=" + DefaultBrowserAppName) { UseShellExecute = true })?.Dispose();
            return true;
        }
        catch
        {
            try
            {
                Process.Start(new ProcessStartInfo("ms-settings:defaultapps") { UseShellExecute = true })?.Dispose();
                return true;
            }
            catch { return false; }
        }
    }

    void PublishDefaultBrowserState()
    {
        bool isDef = IsDefaultBrowser();
        Send(new
        {
            defaultBrowser = new
            {
                isDefault = isDef,
                prompted = prefs.defaultBrowserPrompted
            }
        });
    }

    void HandleDefaultBrowser(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        switch (action)
        {
            case "status":
                PublishDefaultBrowserState();
                break;

            case "setDefault":
                if (RegisterAsDefaultBrowser(out string err))
                {
                    prefs.defaultBrowserPrompted = true;
                    Dirty();
                    OpenWindowsDefaultAppsSettings();
                    Notify("Клевер зарегистрирован в Windows. Выберите его в открывшихся параметрах «Приложения по умолчанию».");
                }
                else
                {
                    LogErr("default-browser", new InvalidOperationException(err));
                    Notify("Не удалось зарегистрировать браузер: " + err);
                }
                PublishDefaultBrowserState();
                break;

            case "dismiss":
                prefs.defaultBrowserPrompted = true;
                Dirty();
                PublishDefaultBrowserState();
                break;
        }
    }
}
