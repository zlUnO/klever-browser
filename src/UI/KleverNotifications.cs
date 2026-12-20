using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace Klever;

sealed partial class Browser
{
    readonly List<KleverToastForm> activeToasts = [];

    sealed class KleverToastForm : Form
    {
        readonly System.Windows.Forms.Timer closeTimer;
        readonly bool autoDismiss;
        bool hovered;
        bool completed;
        readonly Action? onTimeout;

        protected override bool ShowWithoutActivation => true;

        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                cp.ExStyle |= 0x00000080; // WS_EX_TOOLWINDOW
                cp.ExStyle |= 0x08000000; // WS_EX_NOACTIVATE
                return cp;
            }
        }

        public KleverToastForm(
            string title,
            string message,
            string themeId,
            (string label, Action action, bool primary)[] buttons,
            int timeoutMs = 8000,
            Action? onTimeoutCallback = null)
        {
            onTimeout = onTimeoutCallback;
            autoDismiss = timeoutMs > 0;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            ShowInTaskbar = false;
            DoubleBuffered = true;
            Width = 368;

            Color bg, fg, muted, border, accent;
            switch (themeId)
            {
                case "winter":
                    bg = Color.FromArgb(14, 26, 46);
                    fg = Color.FromArgb(240, 248, 255);
                    muted = Color.FromArgb(169, 195, 224);
                    border = Color.FromArgb(138, 232, 255);
                    accent = Color.FromArgb(56, 189, 248);
                    break;
                case "tgweb-light":
                    bg = Color.FromArgb(248, 250, 253);
                    fg = Color.FromArgb(24, 26, 32);
                    muted = Color.FromArgb(94, 102, 118);
                    border = Color.FromArgb(203, 213, 225);
                    accent = Color.FromArgb(123, 97, 255);
                    break;
                default:
                    bg = Color.FromArgb(20, 22, 30);
                    fg = Color.FromArgb(238, 240, 246);
                    muted = Color.FromArgb(162, 168, 184);
                    border = Color.FromArgb(62, 66, 86);
                    accent = Color.FromArgb(135, 116, 225);
                    break;
            }

            BackColor = bg;
            ForeColor = fg;
            Font = new Font("Segoe UI", 9.5f);
            Padding = new Padding(14, 12, 14, 12);

            var lblTitle = new Label
            {
                Text = title,
                ForeColor = fg,
                Font = new Font("Segoe UI", 10f, FontStyle.Bold),
                AutoSize = false,
                Location = new Point(14, 11),
                Size = new Size(310, 22),
                TextAlign = ContentAlignment.MiddleLeft
            };
            var btnClose = new Button
            {
                Text = "×",
                FlatStyle = FlatStyle.Flat,
                ForeColor = muted,
                BackColor = bg,
                Size = new Size(26, 26),
                Location = new Point(332, 9),
                Cursor = Cursors.Hand,
                TabStop = false
            };
            btnClose.FlatAppearance.BorderSize = 0;
            btnClose.Click += (_, _) => Finish(onTimeout);

            var lblMsg = new Label
            {
                Text = message,
                ForeColor = muted,
                Font = new Font("Segoe UI", 9f),
                AutoSize = false,
                Location = new Point(14, 36),
                Size = new Size(340, 44)
            };

            Controls.Add(lblTitle);
            Controls.Add(btnClose);
            Controls.Add(lblMsg);

            int height = 88;
            if (buttons.Length > 0)
            {
                var bar = new FlowLayoutPanel
                {
                    FlowDirection = FlowDirection.RightToLeft,
                    WrapContents = false,
                    AutoSize = false,
                    Location = new Point(12, 84),
                    Size = new Size(344, 34),
                    BackColor = Color.Transparent
                };
                foreach (var (label, action, primary) in buttons)
                {
                    var b = new Button
                    {
                        Text = label,
                        AutoSize = true,
                        FlatStyle = FlatStyle.Flat,
                        BackColor = primary ? accent : Color.FromArgb(bg.R + 12, Math.Min(255, bg.G + 12), Math.Min(255, bg.B + 16)),
                        ForeColor = primary ? Color.White : fg,
                        Font = new Font("Segoe UI", 8.8f, primary ? FontStyle.Bold : FontStyle.Regular),
                        Margin = new Padding(6, 0, 0, 0),
                        Padding = new Padding(8, 3, 8, 3),
                        Cursor = Cursors.Hand,
                        TabStop = false
                    };
                    if (themeId == "tgweb-light" && !primary)
                        b.BackColor = Color.FromArgb(232, 236, 244);
                    b.FlatAppearance.BorderColor = primary ? accent : border;
                    b.FlatAppearance.BorderSize = 1;
                    b.Click += (_, _) => Finish(action);
                    bar.Controls.Add(b);
                }
                Controls.Add(bar);
                height = 128;
            }
            Height = height;

            Paint += (_, e) =>
            {
                using var pen = new Pen(border, 1.2f);
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                e.Graphics.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
            };
            MouseEnter += (_, _) => hovered = true;
            MouseLeave += (_, _) => hovered = false;

            closeTimer = new System.Windows.Forms.Timer { Interval = Math.Max(1500, timeoutMs > 0 ? timeoutMs : 45000) };
            closeTimer.Tick += (_, _) =>
            {
                if (hovered && autoDismiss) return;
                Finish(onTimeout);
            };
            if (timeoutMs > 0 || onTimeout != null) closeTimer.Start();

            Shown += (_, _) =>
            {
                try
                {
                    int corner = 2; // DWMWCP_ROUND
                    if (OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000))
                        _ = DwmSetWindowAttribute(Handle, 33, ref corner, sizeof(int));
                }
                catch { }
            };
            FormClosed += (_, _) => closeTimer.Dispose();
        }

        void Finish(Action? cb)
        {
            if (completed) return;
            completed = true;
            try { closeTimer.Stop(); } catch { }
            try { cb?.Invoke(); } catch { }
            try { if (!IsDisposed) Close(); } catch { }
        }
    }

    string CurrentThemeIdForToast()
    {
        int ti = prefs.Number("theme", 0);
        return ti switch
        {
            8 => "tgweb-light",
            10 => "winter",
            _ => "tgweb"
        };
    }

    void RestackToasts()
    {
        if (IsDisposed || exiting) return;
        var wa = Screen.FromControl(this).WorkingArea;
        int y = wa.Bottom - 16;
        for (int i = activeToasts.Count - 1; i >= 0; i--)
        {
            var tf = activeToasts[i];
            if (tf.IsDisposed) { activeToasts.RemoveAt(i); continue; }
            y -= tf.Height;
            tf.Location = new Point(wa.Right - tf.Width - 16, Math.Max(wa.Top + 16, y));
            y -= 10;
        }
    }

    void ShowThemedToast(
        string title,
        string message,
        (string label, Action action, bool primary)[]? buttons = null,
        int timeoutMs = 6500,
        Action? onTimeout = null)
    {
        if (IsDisposed || exiting) { onTimeout?.Invoke(); return; }
        void Open()
        {
            if (IsDisposed || exiting) { onTimeout?.Invoke(); return; }
            try
            {
                var toast = new KleverToastForm(
                    title,
                    message,
                    CurrentThemeIdForToast(),
                    buttons ?? [],
                    timeoutMs,
                    onTimeout);
                activeToasts.Add(toast);
                toast.FormClosed += (_, _) =>
                {
                    activeToasts.Remove(toast);
                    RestackToasts();
                };
                RestackToasts();
                toast.Show(this);
            }
            catch
            {
                try { onTimeout?.Invoke(); } catch { }
            }
        }
        if (InvokeRequired) BeginInvoke(Open);
        else Open();
    }

    void ShowPermissionToast(string host, string key, string label, CoreWebView2PermissionRequestedEventArgs e)
    {
        CoreWebView2Deferral? deferral = null;
        bool resolved = false;
        try { deferral = e.GetDeferral(); } catch { }

        void Resolve(CoreWebView2PermissionState state, string? persist)
        {
            if (resolved) return;
            resolved = true;
            try
            {
                e.State = state;
                if (persist != null) SetSitePermission(host, key, persist);
            }
            catch { }
            finally
            {
                try { deferral?.Complete(); } catch { }
            }
        }

        ShowThemedToast(
            $"Разрешение · {host}",
            $"Сайт запрашивает доступ: «{label}»",
            [
                ("Разрешить", () => Resolve(CoreWebView2PermissionState.Allow, null), true),
                ("Всегда", () => Resolve(CoreWebView2PermissionState.Allow, "allow"), false),
                ("Запретить", () => Resolve(CoreWebView2PermissionState.Deny, "block"), false)
            ],
            timeoutMs: 45000,
            onTimeout: () => Resolve(CoreWebView2PermissionState.Default, null));
    }

    void ShowUpdateToast(string version, bool isDelta, Action onUpdate)
    {
        string badge = isDelta ? "дельта-патч" : "полное обновление";
        ShowThemedToast(
            $"Клевер {version}",
            $"Доступна новая версия ({badge}). Обновить сейчас?",
            [
                ("Обновить", onUpdate, true),
                ("Позже", () => { }, false)
            ],
            timeoutMs: 18000);
    }
}
