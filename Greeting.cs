using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

namespace Klever;
sealed partial class Browser
{
    Greeting? cover;
    async Task WaitForPaint(Greeting greeting)
    {
        // Tight safety net: reveal the UI even if WebView suspends animation frames.
        await Task.Delay(600);
        if (!exiting && cover == greeting) greeting.Ready();
    }
    void ShowGreeting(bool preview)
    {
        if (cover != null || (!preview && !prefs.On("welcome", true))) return;
        cover = new Greeting(prefs, preview) { Bounds = ClientRectangle };
        if (!preview) cover.FirstFrame += () => StartupLog("greeting painted");
        cover.Finished += () => {
            var old = cover;
            cover = null;
            old?.Dispose();
            if (!exiting) StartupLog(preview ? "preview finished" : "interface revealed");
        };
        Controls.Add(cover);
        cover.BringToFront();
        if (preview) cover.Focus();
    }
}

// Lightweight splash surface shown before WebView2 paints. Reveals immediately once ready.
sealed class Greeting : Control
{
    static readonly string[] Art = ["dusk", "stag", "bay", "blossom", "coast", "midnight", "aurora"];
    static readonly string[] Accents = ["#ffb797", "#bae5ff", "#98ffcd", "#ffc4df", "#ffbb78", "#83bfff", "#70ffcc"];
    readonly System.Windows.Forms.Timer tick = new() { Interval = 16 };
    readonly Stopwatch age = new();
    readonly int scene;
    readonly bool motion, preview;
    readonly Color tint;
    Bitmap? landscape;
    bool complete, skipped;
    float size;
    PointF origin;
    public event Action? Finished;
    public event Action? FirstFrame;
    public Greeting(Prefs p, bool replay)
    {
        preview = replay; complete = preview;
        scene = Math.Clamp(p.Number("theme", 0), 0, Art.Length - 1);
        if (p.options is { } opts && opts.TryGetProperty("scene", out var bg) &&
           bg.ValueKind == System.Text.Json.JsonValueKind.String && Array.IndexOf(Art, bg.GetString()) is int index && index >= 0)
            scene = index;
        motion = p.On("motion", true) && !p.On("eco") && SystemInformation.IsMenuAnimationEnabled;
        tint = ColorTranslator.FromHtml(Accents[scene]);
        SetStyle(ControlStyles.Opaque | ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.ResizeRedraw, true);
        BackColor = Color.FromArgb(11, 21, 36);
        tick.Tick += (_, _) => Advance();
        MouseDown += (_, _) => Skip();
        KeyDown += (_, _) => Skip();
    }
    public void Ready() { complete = true; Advance(); }
    public void Skip() { skipped = true; Advance(); }
    void Advance()
    {
        if (IsDisposed || !age.IsRunning) return;
        // Zero artificial hold on startup: dismiss the instant the shell is ready.
        if (complete && (skipped || !preview || age.ElapsedMilliseconds >= 1100))
        {
            tick.Stop();
            Finished?.Invoke();
            return;
        }
        long ms = age.ElapsedMilliseconds;
        if (ms <= 450 && motion && !skipped)
        {
            int r = (int)Math.Ceiling(size * .82f);
            Invalidate(new Rectangle((int)origin.X - r, (int)origin.Y - r, r * 2, r * 2));
        }
        else tick.Interval = 50;
    }
    void BuildBackdrop()
    {
        landscape?.Dispose();
        landscape = new Bitmap(Width, Height, PixelFormat.Format32bppPArgb);
        using var g = Graphics.FromImage(landscape);
        g.InterpolationMode = InterpolationMode.Bilinear;
        using var source = Program.Resource(Art[scene] + "-sm.jpg");
        using var photo = Image.FromStream(source);
        float scale = Math.Max((float)Width / photo.Width, (float)Height / photo.Height);
        float w = photo.Width * scale, h = photo.Height * scale;
        g.DrawImage(photo, (Width - w) / 2, (Height - h) / 2, w, h);
        using var shade = new LinearGradientBrush(ClientRectangle, Color.FromArgb(133, 3, 10, 26), Color.FromArgb(180, 3, 9, 24), 90f);
        g.FillRectangle(shade, ClientRectangle);
        size = Math.Clamp(Height * .105f, 49, 116);
        origin = new PointF(Width * .5f, Height * .5f - size * .88f);
        using var name = new Font("Segoe UI", size * .72f, FontStyle.Bold, GraphicsUnit.Pixel);
        using var label = new Font("Segoe UI", size * .226f, FontStyle.Regular, GraphicsUnit.Pixel);
        using var center = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        g.DrawString("Клевер", name, Brushes.White, origin.X, origin.Y + size * 1.17f, center);
        string greeting = DateTime.Now.Hour switch { < 5 => "Доброй ночи", < 12 => "Доброе утро", < 18 => "Добрый день", < 23 => "Добрый вечер", _ => "Доброй ночи" };
        float line = origin.Y + size * 1.88f;
        g.DrawString(greeting, label, Brushes.White, origin.X, line, center);
        using var pen = new Pen(tint, 1.5f);
        foreach (int sign in new[] { -1, 1 }) g.DrawLine(pen, origin.X + sign * size * .99f, line, origin.X + sign * size * 1.45f, line);
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        if (Width < 1 || Height < 1) return;
        if (landscape == null || landscape.Size != Size) BuildBackdrop();
        if (!age.IsRunning) { age.Start(); tick.Start(); }
        var clip = Rectangle.Intersect(e.ClipRectangle, ClientRectangle);
        if (clip.IsEmpty) return;
        using var frame = BufferedGraphicsManager.Current.Allocate(e.Graphics, clip);
        var g = frame.Graphics;
        g.DrawImage(landscape!, clip, clip, GraphicsUnit.Pixel);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TranslateTransform(origin.X, origin.Y); g.ScaleTransform(size / 100, size / 100);
        using var leaf = new GraphicsPath();
        leaf.AddBezier(-3, -3, -26, -2, -48, -2, -48, -19);
        leaf.AddBezier(-48, -19, -48, -30, -41, -34, -34, -34);
        leaf.AddBezier(-34, -34, -34, -41, -30, -48, -19, -48);
        leaf.AddBezier(-19, -48, -2, -48, -2, -26, -3, -3);
        using var color = new LinearGradientBrush(new Point(-45, -48), new Point(-3, -3), Color.White, tint);
        for (int i = 0; i < 4; i++)
        {
            float t = motion && !skipped ? Math.Clamp((age.ElapsedMilliseconds - i * 35) / 280f, 0, 1) : 1;
            float k = 1 - (1 - t) * (1 - t) * (1 - t);
            var state = g.Save();
            g.RotateTransform(90 * i - 24 * (1 - k));
            g.ScaleTransform(.22f + .78f * k, .22f + .78f * k);
            g.FillPath(color, leaf);
            g.Restore(state);
        }
        frame.Render(e.Graphics);
        FirstFrame?.Invoke();
        FirstFrame = null;
    }
    protected override void Dispose(bool disposing)
    {
        if (disposing) { tick.Dispose(); landscape?.Dispose(); }
        base.Dispose(disposing);
    }
}
