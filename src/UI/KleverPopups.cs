using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows.Forms;

namespace Klever;

// Native WinForms + DWM rounded popup layer that floats cleanly above both
// the UI WebView2 (`shell`) and the active site WebView2 (`host`) with zero
// airspace clipping, zero black screens, and zero focus stealing.
partial class Browser
{
    KleverTabPreviewForm? nativeTabPreview;
    KleverMediaPopupForm? nativeMediaPopup;
    KleverQuickMenuForm? nativeQuickMenu;

    void HandleTabPreviewMessage(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        if (action == "hide")
        {
            HideTabPreview();
            return;
        }
        if (action != "show") return;
        ShowTabPreview(arg);
    }

    void ShowTabPreview(JsonElement arg)
    {
        if (exiting || IsDisposed || WindowState == FormWindowState.Minimized) return;

        int tabId = arg.TryGetProperty("tabId", out var idEl) && idEl.TryGetInt32(out var idv) ? idv : 0;
        string title = arg.TryGetProperty("title", out var tEl) ? tEl.GetString() ?? "" : "";
        string host = arg.TryGetProperty("host", out var hEl) ? hEl.GetString() ?? "" : "";
        string badge = arg.TryGetProperty("badge", out var bEl) ? bEl.GetString() ?? "" : "";
        bool pinned = arg.TryGetProperty("pinned", out var pEl) && pEl.ValueKind == JsonValueKind.True;
        bool muted = arg.TryGetProperty("muted", out var mEl) && mEl.ValueKind == JsonValueKind.True;
        bool audio = arg.TryGetProperty("audio", out var auEl) && auEl.ValueKind == JsonValueKind.True;

        double vx = arg.TryGetProperty("x", out var xEl) && xEl.TryGetDouble(out var xv) ? xv : 16;
        double vy = arg.TryGetProperty("y", out var yEl) && yEl.TryGetDouble(out var yv) ? yv : 48;
        double vw = arg.TryGetProperty("w", out var wEl) && wEl.TryGetDouble(out var wv) ? wv : 160;
        double vh = arg.TryGetProperty("h", out var vhEl) && vhEl.TryGetDouble(out var vhv) ? vhv : 34;

        if (nativeTabPreview == null || nativeTabPreview.IsDisposed)
        {
            nativeTabPreview = new KleverTabPreviewForm(this, (cmd, id) =>
            {
                if (IsDisposed || exiting) return;
                BeginInvoke(() =>
                {
                    if (cmd == "mute")
                    {
                        var tb = tabs.FirstOrDefault(x => x.Id == id);
                        if (tb?.View?.CoreWebView2 is { } core)
                        {
                            tb.Muted = !tb.Muted;
                            core.IsMuted = tb.Muted;
                            Sync();
                        }
                    }
                    else if (cmd == "pin")
                    {
                        var tb = tabs.FirstOrDefault(x => x.Id == id);
                        if (tb != null)
                        {
                            tb.Pinned = !tb.Pinned;
                            Dirty();
                            Sync();
                        }
                    }
                    else if (cmd == "close")
                    {
                        var tb = tabs.FirstOrDefault(x => x.Id == id);
                        if (tb != null) CloseTab(tb);
                    }
                    HideTabPreview();
                });
            });
        }

        nativeTabPreview.UpdateContent(tabId, title, host, badge, pinned, muted, audio);

        Point anchor = shell.PointToScreen(new Point((int)Math.Round(vx), (int)Math.Round(vy + vh + 6)));
        int px = anchor.X;
        int py = anchor.Y;
        var screen = Screen.FromControl(this).WorkingArea;
        if (px + nativeTabPreview.Width > screen.Right - 8) px = screen.Right - nativeTabPreview.Width - 8;
        if (px < screen.Left + 8) px = screen.Left + 8;
        if (py + nativeTabPreview.Height > screen.Bottom - 8)
            py = shell.PointToScreen(new Point((int)Math.Round(vx), (int)Math.Round(vy))).Y - nativeTabPreview.Height - 6;

        nativeTabPreview.Location = new Point(px, py);
        if (!nativeTabPreview.Visible)
            nativeTabPreview.ShowNoActivate();
    }

    void HideTabPreview()
    {
        if (nativeTabPreview != null && !nativeTabPreview.IsDisposed && nativeTabPreview.Visible)
            nativeTabPreview.Hide();
    }

    void HandleMediaPopupMessage(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        if (action == "hide")
        {
            HideMediaPopup();
            return;
        }
        if (action == "eq")
        {
            int tid = arg.TryGetProperty("tabId", out var idEl) && idEl.TryGetInt32(out var idv) ? idv : 0;
            string preset = arg.TryGetProperty("preset", out var pEl) ? pEl.GetString() ?? "flat" : "flat";
            nativeMediaPopup?.SetEqPreset(tid, preset);
            return;
        }
        if (action != "show") return;
        ShowMediaPopup(arg);
    }

    void ShowMediaPopup(JsonElement arg)
    {
        if (exiting || IsDisposed || WindowState == FormWindowState.Minimized) return;

        int tabId = arg.TryGetProperty("tabId", out var idEl) && idEl.TryGetInt32(out var idv) ? idv : 0;
        string title = arg.TryGetProperty("title", out var tEl) ? tEl.GetString() ?? "" : "";
        bool playing = arg.TryGetProperty("playing", out var plEl) && plEl.ValueKind == JsonValueKind.True;
        bool muted = arg.TryGetProperty("muted", out var mEl) && mEl.ValueKind == JsonValueKind.True;
        string preset = arg.TryGetProperty("preset", out var pEl) ? pEl.GetString() ?? "flat" : "flat";

        if (nativeMediaPopup == null || nativeMediaPopup.IsDisposed)
        {
            nativeMediaPopup = new KleverMediaPopupForm(this, (cmd, id, value) =>
            {
                if (IsDisposed || exiting) return;
                BeginInvoke(() =>
                {
                    var tb = tabs.FirstOrDefault(x => x.Id == id);
                    switch (cmd)
                    {
                        case "close":
                            HideMediaPopup();
                            break;
                        case "mute":
                            if (tb?.View?.CoreWebView2 is { } mc)
                            {
                                tb.Muted = !tb.Muted;
                                mc.IsMuted = tb.Muted;
                                Sync();
                            }
                            break;
                        case "playpause":
                            if (tb?.View?.CoreWebView2 is { } pc)
                                _ = pc.ExecuteScriptAsync("(()=>{const m=document.querySelector('video,audio');if(m){if(m.paused)m.play().catch(()=>{});else m.pause();}})()");
                            break;
                        case "prev":
                            if (tb?.View?.CoreWebView2 is { } prc)
                                _ = prc.ExecuteScriptAsync("(()=>{const b=document.querySelector('.ytp-prev-button,[aria-label*=\"Previous\" i]');if(b)b.click();else{const m=document.querySelector('video,audio');if(m)m.currentTime=Math.max(0,m.currentTime-10);}})()");
                            break;
                        case "next":
                            if (tb?.View?.CoreWebView2 is { } nxc)
                                _ = nxc.ExecuteScriptAsync("(()=>{const b=document.querySelector('.ytp-next-button,[aria-label*=\"Next\" i]');if(b)b.click();else{const m=document.querySelector('video,audio');if(m)m.currentTime+=10;}})()");
                            break;
                        case "pip":
                            if (tb?.View?.CoreWebView2 is { } pipc)
                                _ = pipc.ExecuteScriptAsync("(()=>{const v=document.querySelector('video');if(!v)return;if(document.pictureInPictureElement)document.exitPictureInPicture().catch(()=>{});else v.requestPictureInPicture().catch(()=>{});})()");
                            break;
                        case "eq":
                            try
                            {
                                var payload = JsonSerializer.SerializeToElement(new { tabId = id, preset = value });
                                Send(new { nativeEq = new { tabId = id, preset = value } });
                                if (tb != null) ApplyEqPresetToTab(tb, value);
                            }
                            catch { }
                            break;
                    }
                });
            });
        }

        nativeMediaPopup.UpdateContent(tabId, title, playing, muted, preset);
        PositionMediaPopup();
        if (!nativeMediaPopup.Visible)
            nativeMediaPopup.ShowNoActivate();
    }

    void ApplyEqPresetToTab(Tab tab, string preset)
    {
        if (tab.View?.CoreWebView2 is not { } core) return;
        string js = $$"""
        (() => {
          try {
            const p = {{JsonSerializer.Serialize(preset)}};
            window.__klvEqPreset = p;
            const media = document.querySelectorAll('video,audio');
            if (!media.length) return;
            window.__klvEqCtx = window.__klvEqCtx || new (window.AudioContext || window.webkitAudioContext)();
            if (window.__klvEqCtx.state === 'suspended') window.__klvEqCtx.resume().catch(() => {});
            const presets = { flat:[0,0,0], voice:[-2,4,2], music:[2,0,3], bass:[6,0,-1], night:[-3,2,-2], game:[4,2,4] };
            const [lo, mid, hi] = presets[p] || [0,0,0];
            media.forEach(m => {
              if (!m.__klvEq) {
                const src = window.__klvEqCtx.createMediaElementSource(m);
                const bLo = window.__klvEqCtx.createBiquadFilter(); bLo.type='lowshelf'; bLo.frequency.value=200;
                const bMid = window.__klvEqCtx.createBiquadFilter(); bMid.type='peaking'; bMid.frequency.value=1200;
                const bHi = window.__klvEqCtx.createBiquadFilter(); bHi.type='highshelf'; bHi.frequency.value=4500;
                src.connect(bLo); bLo.connect(bMid); bMid.connect(bHi); bHi.connect(window.__klvEqCtx.destination);
                m.__klvEq = { bLo, bMid, bHi };
              }
              m.__klvEq.bLo.gain.value = lo;
              m.__klvEq.bMid.gain.value = mid;
              m.__klvEq.bHi.gain.value = hi;
            });
          } catch {}
        })()
        """;
        _ = core.ExecuteScriptAsync(js);
    }

    void PositionMediaPopup()
    {
        if (nativeMediaPopup == null || nativeMediaPopup.IsDisposed) return;
        Point bottomLeft = shell.PointToScreen(new Point(Px(64), Math.Max(Px(80), shell.ClientSize.Height - nativeMediaPopup.Height - Px(16))));
        nativeMediaPopup.Location = bottomLeft;
    }

    void DisposeNativePopups()
    {
        try { if (nativeTabPreview is { IsDisposed: false }) { nativeTabPreview.Hide(); nativeTabPreview.Dispose(); } }
        catch (Exception ex) { LogErr("popups-dispose", ex); }
        try { if (nativeMediaPopup is { IsDisposed: false }) { nativeMediaPopup.Hide(); nativeMediaPopup.Dispose(); } }
        catch (Exception ex) { LogErr("popups-dispose", ex); }
        try { if (nativeQuickMenu is { IsDisposed: false }) { nativeQuickMenu.Hide(); nativeQuickMenu.Dispose(); } }
        catch (Exception ex) { LogErr("popups-dispose", ex); }
        nativeTabPreview = null;
        nativeMediaPopup = null;
        nativeQuickMenu = null;
    }

    void HideMediaPopup()
    {
        if (nativeMediaPopup != null && !nativeMediaPopup.IsDisposed && nativeMediaPopup.Visible)
            nativeMediaPopup.Hide();
    }

    void HandleQuickMenuMessage(JsonElement arg)
    {
        string action = arg.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
        if (action == "hide")
        {
            HideQuickMenu();
            return;
        }
        if (action != "show") return;
        ShowQuickMenu(arg);
    }

    void ShowQuickMenu(JsonElement arg)
    {
        if (exiting || IsDisposed || WindowState == FormWindowState.Minimized) return;
        string kind = arg.TryGetProperty("kind", out var kEl) ? kEl.GetString() ?? "smartDrop" : "smartDrop";
        double vx = arg.TryGetProperty("x", out var xEl) && xEl.TryGetDouble(out var xv) ? xv : 80;
        double vy = arg.TryGetProperty("y", out var yEl) && yEl.TryGetDouble(out var yv) ? yv : 80;
        int vw = arg.TryGetProperty("w", out var wEl) && wEl.TryGetDouble(out var wv) ? (int)Math.Round(wv) : 320;

        var items = new List<(string title, string sub, int index)>();
        if (arg.TryGetProperty("items", out var arr) && arr.ValueKind == JsonValueKind.Array)
        {
            int idx = 0;
            foreach (var it in arr.EnumerateArray())
            {
                string title = it.TryGetProperty("title", out var tEl) ? tEl.GetString() ?? "" : "";
                string sub = it.TryGetProperty("sub", out var sEl) ? sEl.GetString() ?? "" : "";
                if (title.Length > 0) items.Add((title, sub, idx));
                idx++;
                if (items.Count >= 10) break;
            }
        }
        if (items.Count == 0)
        {
            HideQuickMenu();
            return;
        }

        if (nativeQuickMenu == null || nativeQuickMenu.IsDisposed)
        {
            nativeQuickMenu = new KleverQuickMenuForm(this, (menuKind, selectedIndex) =>
            {
                if (IsDisposed || exiting) return;
                BeginInvoke(() =>
                {
                    Send(new { nativeQuickMenuPick = new { kind = menuKind, index = selectedIndex } });
                    HideQuickMenu();
                });
            });
        }

        nativeQuickMenu.UpdateItems(kind, vw, items);
        Point anchor = shell.PointToScreen(new Point((int)Math.Round(vx), (int)Math.Round(vy)));
        var screen = Screen.FromControl(this).WorkingArea;
        int px = Math.Clamp(anchor.X, screen.Left + 8, Math.Max(screen.Left + 8, screen.Right - nativeQuickMenu.Width - 8));
        int py = Math.Clamp(anchor.Y, screen.Top + 8, Math.Max(screen.Top + 8, screen.Bottom - nativeQuickMenu.Height - 8));
        nativeQuickMenu.Location = new Point(px, py);
        if (!nativeQuickMenu.Visible)
            nativeQuickMenu.ShowNoActivate();
    }

    void HideQuickMenu()
    {
        if (nativeQuickMenu != null && !nativeQuickMenu.IsDisposed && nativeQuickMenu.Visible)
            nativeQuickMenu.Hide();
    }

    void HideAllNativePopups()
    {
        HideTabPreview();
        HideMediaPopup();
        HideQuickMenu();
    }
}

internal static class KleverPopupDwm
{
    const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    const int DWMWCP_ROUND = 2;
    public const int WS_EX_TOOLWINDOW = 0x00000080;
    public const int WS_EX_NOACTIVATE = 0x08000000;
    const int SW_SHOWNOACTIVATE = 4;

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    [DllImport("user32.dll")]
    static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    public static void ApplyRounded(IntPtr hwnd)
    {
        try
        {
            int pref = DWMWCP_ROUND;
            DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
        }
        catch { }
    }

    public static void ShowWithoutActivate(Form form)
    {
        try
        {
            if (!form.IsHandleCreated) _ = form.Handle;
            ShowWindow(form.Handle, SW_SHOWNOACTIVATE);
        }
        catch
        {
            form.Show();
        }
    }
}

internal sealed class KleverTabPreviewForm : Form
{
    readonly Label lblTitle;
    readonly Label lblHost;
    readonly Label lblBadge;
    readonly Button btnMute;
    readonly Button btnPin;
    readonly Button btnClose;
    readonly Action<string, int> onAction;
    int currentTabId;

    public KleverTabPreviewForm(Form owner, Action<string, int> onAction)
    {
        this.onAction = onAction;
        Owner = owner;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        Size = new Size(276, 108);
        BackColor = Color.FromArgb(20, 25, 37);
        ForeColor = Color.FromArgb(236, 242, 252);
        DoubleBuffered = true;

        lblTitle = new Label
        {
            Location = new Point(14, 12),
            Size = new Size(248, 22),
            Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
            ForeColor = Color.FromArgb(240, 245, 255),
            AutoEllipsis = true
        };
        lblHost = new Label
        {
            Location = new Point(14, 34),
            Size = new Size(190, 18),
            Font = new Font("Segoe UI", 8.2f),
            ForeColor = Color.FromArgb(148, 163, 188),
            AutoEllipsis = true
        };
        lblBadge = new Label
        {
            Location = new Point(14, 54),
            Size = new Size(160, 16),
            Font = new Font("Segoe UI", 7.8f),
            ForeColor = Color.FromArgb(138, 232, 255),
            AutoEllipsis = true
        };

        btnMute = MakeActionBtn("🔇", 14, 74, 78, () => onAction("mute", currentTabId));
        btnPin = MakeActionBtn("📌", 99, 74, 78, () => onAction("pin", currentTabId));
        btnClose = MakeActionBtn("✕", 184, 74, 78, () => onAction("close", currentTabId));

        Controls.AddRange([lblTitle, lblHost, lblBadge, btnMute, btnPin, btnClose]);
        Paint += (_, e) =>
        {
            using var pen = new Pen(Color.FromArgb(58, 74, 102), 1f);
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            e.Graphics.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
        };
    }

    Button MakeActionBtn(string text, int x, int y, int w, Action click)
    {
        var b = new Button
        {
            Text = text,
            Location = new Point(x, y),
            Size = new Size(w, 24),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(30, 38, 56),
            ForeColor = Color.FromArgb(224, 234, 250),
            Font = new Font("Segoe UI", 8.5f),
            Cursor = Cursors.Hand,
            TabStop = false
        };
        b.FlatAppearance.BorderColor = Color.FromArgb(56, 70, 96);
        b.FlatAppearance.BorderSize = 1;
        b.FlatAppearance.MouseOverBackColor = Color.FromArgb(44, 56, 82);
        b.Click += (_, _) => click();
        return b;
    }

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= KleverPopupDwm.WS_EX_TOOLWINDOW | KleverPopupDwm.WS_EX_NOACTIVATE;
            return cp;
        }
    }

    protected override bool ShowWithoutActivation => true;

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        KleverPopupDwm.ApplyRounded(Handle);
    }

    public void UpdateContent(int tabId, string title, string host, string badge, bool pinned, bool muted, bool audio)
    {
        currentTabId = tabId;
        lblTitle.Text = string.IsNullOrWhiteSpace(title) ? host : title;
        lblHost.Text = string.IsNullOrWhiteSpace(host) ? "Новая вкладка" : host;
        lblBadge.Text = badge;
        lblBadge.Visible = badge.Length > 0;
        btnMute.Text = muted ? "Вкл. звук" : (audio ? "Выкл. звук" : "Тишина");
        btnPin.Text = pinned ? "Открепить" : "Закрепить";
        btnClose.Text = "Закрыть";
    }

    public void ShowNoActivate() => KleverPopupDwm.ShowWithoutActivate(this);
}

internal sealed class KleverMediaPopupForm : Form
{
    readonly Label lblTitle;
    readonly Button btnPlay;
    readonly Button btnMute;
    readonly Dictionary<string, Button> eqButtons = new();
    readonly Action<string, int, string> onAction;
    int currentTabId;

    static readonly (string id, string label)[] Presets =
    [
        ("flat", "Обычный"),
        ("voice", "Голос"),
        ("music", "Музыка"),
        ("bass", "Бас"),
        ("night", "Ночь"),
        ("game", "Игры")
    ];

    public KleverMediaPopupForm(Form owner, Action<string, int, string> onAction)
    {
        this.onAction = onAction;
        Owner = owner;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        Size = new Size(288, 134);
        BackColor = Color.FromArgb(20, 25, 37);
        ForeColor = Color.FromArgb(236, 242, 252);
        DoubleBuffered = true;

        lblTitle = new Label
        {
            Location = new Point(14, 11),
            Size = new Size(232, 20),
            Font = new Font("Segoe UI", 8.8f, FontStyle.Bold),
            ForeColor = Color.FromArgb(236, 244, 255),
            AutoEllipsis = true
        };
        var btnClose = MakeCtrlBtn("✕", 252, 9, 26, 22, () => onAction("close", currentTabId, ""));

        var btnPrev = MakeCtrlBtn("⏮", 14, 38, 48, 28, () => onAction("prev", currentTabId, ""));
        btnPlay = MakeCtrlBtn("⏯", 68, 38, 48, 28, () => onAction("playpause", currentTabId, ""));
        var btnNext = MakeCtrlBtn("⏭", 122, 38, 48, 28, () => onAction("next", currentTabId, ""));
        btnMute = MakeCtrlBtn("🔊", 176, 38, 48, 28, () => onAction("mute", currentTabId, ""));
        var btnPip = MakeCtrlBtn("PiP", 230, 38, 44, 28, () => onAction("pip", currentTabId, ""));

        Controls.AddRange([lblTitle, btnClose, btnPrev, btnPlay, btnNext, btnMute, btnPip]);

        for (int i = 0; i < Presets.Length; i++)
        {
            var (pid, plabel) = Presets[i];
            int col = i % 3;
            int row = i / 3;
            var pb = MakeCtrlBtn(plabel, 14 + col * 89, 74 + row * 26, 84, 22, () =>
            {
                SetEqPreset(currentTabId, pid);
                onAction("eq", currentTabId, pid);
            });
            pb.Font = new Font("Segoe UI", 7.8f);
            eqButtons[pid] = pb;
            Controls.Add(pb);
        }

        Paint += (_, e) =>
        {
            using var pen = new Pen(Color.FromArgb(58, 74, 102), 1f);
            e.Graphics.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
        };
    }

    Button MakeCtrlBtn(string text, int x, int y, int w, int h, Action click)
    {
        var b = new Button
        {
            Text = text,
            Location = new Point(x, y),
            Size = new Size(w, h),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(30, 38, 56),
            ForeColor = Color.FromArgb(228, 236, 250),
            Font = new Font("Segoe UI", 8.5f),
            Cursor = Cursors.Hand,
            TabStop = false
        };
        b.FlatAppearance.BorderColor = Color.FromArgb(56, 70, 96);
        b.FlatAppearance.BorderSize = 1;
        b.FlatAppearance.MouseOverBackColor = Color.FromArgb(46, 60, 88);
        b.Click += (_, _) => click();
        return b;
    }

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= KleverPopupDwm.WS_EX_TOOLWINDOW | KleverPopupDwm.WS_EX_NOACTIVATE;
            return cp;
        }
    }

    protected override bool ShowWithoutActivation => true;

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        KleverPopupDwm.ApplyRounded(Handle);
    }

    public void UpdateContent(int tabId, string title, bool playing, bool muted, string preset)
    {
        currentTabId = tabId;
        lblTitle.Text = string.IsNullOrWhiteSpace(title) ? "Медиа" : title;
        btnPlay.Text = playing ? "⏸" : "▶";
        btnMute.Text = muted ? "🔇" : "🔊";
        SetEqPreset(tabId, preset);
    }

    public void SetEqPreset(int tabId, string preset)
    {
        if (tabId > 0 && currentTabId > 0 && tabId != currentTabId) return;
        foreach (var (id, btn) in eqButtons)
        {
            bool active = id == preset;
            btn.BackColor = active ? Color.FromArgb(40, 82, 84) : Color.FromArgb(30, 38, 56);
            btn.FlatAppearance.BorderColor = active ? Color.FromArgb(110, 224, 212) : Color.FromArgb(56, 70, 96);
        }
    }

    public void ShowNoActivate() => KleverPopupDwm.ShowWithoutActivate(this);
}

internal sealed class KleverQuickMenuForm : Form
{
    readonly FlowLayoutPanel list;
    readonly Action<string, int> onPick;
    string currentKind = "smartDrop";

    public KleverQuickMenuForm(Form owner, Action<string, int> onPick)
    {
        this.onPick = onPick;
        Owner = owner;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        Size = new Size(340, 120);
        BackColor = Color.FromArgb(20, 25, 37);
        ForeColor = Color.FromArgb(236, 242, 252);
        DoubleBuffered = true;

        list = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            Padding = new Padding(4),
            AutoScroll = false,
            BackColor = Color.FromArgb(20, 25, 37)
        };
        Controls.Add(list);
        Paint += (_, e) =>
        {
            using var pen = new Pen(Color.FromArgb(58, 74, 102), 1f);
            e.Graphics.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
        };
    }

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= KleverPopupDwm.WS_EX_TOOLWINDOW | KleverPopupDwm.WS_EX_NOACTIVATE;
            return cp;
        }
    }

    protected override bool ShowWithoutActivation => true;

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        KleverPopupDwm.ApplyRounded(Handle);
    }

    public void UpdateItems(string kind, int width, List<(string title, string sub, int index)> items)
    {
        currentKind = kind;
        int w = Math.Clamp(width, 220, 620);
        list.SuspendLayout();
        list.Controls.Clear();
        int rowH = 38;
        foreach (var (title, sub, idx) in items)
        {
            string label = sub.Length > 0 ? $"{title}  ·  {sub}" : title;
            var b = new Button
            {
                Text = label,
                Size = new Size(w - 10, rowH - 2),
                Margin = new Padding(1),
                TextAlign = ContentAlignment.MiddleLeft,
                AutoEllipsis = true,
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(26, 32, 48),
                ForeColor = Color.FromArgb(230, 238, 252),
                Font = new Font("Segoe UI", 8.8f),
                Cursor = Cursors.Hand,
                TabStop = false
            };
            b.FlatAppearance.BorderSize = 0;
            b.FlatAppearance.MouseOverBackColor = Color.FromArgb(42, 54, 78);
            int picked = idx;
            b.Click += (_, _) => onPick(currentKind, picked);
            list.Controls.Add(b);
        }
        list.ResumeLayout();
        Size = new Size(w, Math.Min(420, items.Count * rowH + 10));
    }

    public void ShowNoActivate() => KleverPopupDwm.ShowWithoutActivate(this);
}
