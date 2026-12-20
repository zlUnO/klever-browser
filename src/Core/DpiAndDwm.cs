using System.Runtime.InteropServices;

namespace Klever;

sealed partial class Browser
{
    const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    const int DWMWCP_ROUND = 2;

    [DllImport("dwmapi.dll", PreserveSig = true)]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    void ApplyWin11DwmAttributes(bool darkMode)
    {
        if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000)) return;
        if (IsDisposed || !IsHandleCreated) return;
        try
        {
            int dark = darkMode ? 1 : 0;
            _ = DwmSetWindowAttribute(Handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref dark, sizeof(int));
            int corner = DWMWCP_ROUND;
            _ = DwmSetWindowAttribute(Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref corner, sizeof(int));
        }
        catch
        {
            // Gracefully no-op on older Windows builds or unsupported DWM environments.
        }
    }

    void ClampWindowToWorkingArea()
    {
        if (IsDisposed || WindowState != FormWindowState.Normal) return;
        var wa = Screen.FromControl(this).WorkingArea;
        if (wa.Width < 400 || wa.Height < 300) return;

        int w = Math.Clamp(Width, Math.Min(900, wa.Width), wa.Width);
        int h = Math.Clamp(Height, Math.Min(560, wa.Height), wa.Height);
        int x = Math.Clamp(Left, wa.Left, Math.Max(wa.Left, wa.Right - w));
        int y = Math.Clamp(Top, wa.Top, Math.Max(wa.Top, wa.Bottom - h));

        if (Bounds.X != x || Bounds.Y != y || Bounds.Width != w || Bounds.Height != h)
            Bounds = new Rectangle(x, y, w, h);
    }

    void HookDpiAdaptation()
    {
        DpiChanged += (_, _) =>
        {
            try
            {
                ClampWindowToWorkingArea();
                Place();
            }
            catch { }
        };
        ResizeEnd += (_, _) =>
        {
            try { ClampWindowToWorkingArea(); } catch { }
        };
        ApplyWin11DwmAttributes(prefs.Number("theme", 0) != 1);
    }
}
