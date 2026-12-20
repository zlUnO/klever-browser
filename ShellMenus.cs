using System.Text.Json;

namespace Klever;

sealed partial class Browser
{
    sealed class KleverMenuColorTable(bool light) : ProfessionalColorTable
    {
        public override Color MenuBorder => light ? Color.FromArgb(205, 212, 224) : Color.FromArgb(58, 64, 82);
        public override Color MenuItemBorder => light ? Color.FromArgb(196, 206, 228) : Color.FromArgb(88, 96, 124);
        public override Color MenuItemSelected => light ? Color.FromArgb(228, 234, 248) : Color.FromArgb(46, 52, 70);
        public override Color MenuItemSelectedGradientBegin => MenuItemSelected;
        public override Color MenuItemSelectedGradientEnd => MenuItemSelected;
        public override Color ToolStripDropDownBackground => light ? Color.FromArgb(248, 249, 252) : Color.FromArgb(24, 27, 36);
        public override Color ImageMarginGradientBegin => ToolStripDropDownBackground;
        public override Color ImageMarginGradientMiddle => ToolStripDropDownBackground;
        public override Color ImageMarginGradientEnd => ToolStripDropDownBackground;
        public override Color SeparatorDark => light ? Color.FromArgb(218, 223, 232) : Color.FromArgb(48, 53, 68);
        public override Color SeparatorLight => ToolStripDropDownBackground;
        public override Color CheckBackground => light ? Color.FromArgb(214, 220, 246) : Color.FromArgb(62, 54, 108);
        public override Color CheckSelectedBackground => CheckBackground;
    }

    sealed class KleverMenuRenderer(bool light) : ToolStripProfessionalRenderer(new KleverMenuColorTable(light))
    {
        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            e.TextColor = e.Item.Enabled
                ? (light ? Color.FromArgb(26, 30, 40) : Color.FromArgb(236, 240, 248))
                : (light ? Color.FromArgb(148, 156, 170) : Color.FromArgb(118, 126, 144));
            base.OnRenderItemText(e);
        }

        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            int y = e.Item.Height / 2;
            using var pen = new Pen(light ? Color.FromArgb(218, 223, 232) : Color.FromArgb(50, 56, 72));
            e.Graphics.DrawLine(pen, 10, y, e.Item.Width - 10, y);
        }
    }

    void HandleRailContextMenu(JsonElement arg)
    {
        bool light = arg.TryGetProperty("light", out var lt) && lt.ValueKind == JsonValueKind.True;
        var items = new List<(string action, string id, string label, bool sep, bool chk, string shortcut)>();
        if (arg.TryGetProperty("items", out var arr) && arr.ValueKind == JsonValueKind.Array)
        {
            foreach (var it in arr.EnumerateArray())
            {
                if (it.ValueKind != JsonValueKind.Object) continue;
                bool sep = it.TryGetProperty("sep", out var sp) && sp.ValueKind == JsonValueKind.True;
                if (sep) { items.Add(("", "", "", true, false, "")); continue; }
                string action = it.TryGetProperty("action", out var ac) ? ac.GetString() ?? "" : "";
                string id = it.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "" : "";
                string label = it.TryGetProperty("label", out var lb) ? lb.GetString() ?? "" : "";
                bool chk = it.TryGetProperty("checked", out var ch) && ch.ValueKind == JsonValueKind.True;
                string shortcut = it.TryGetProperty("shortcut", out var sc) ? sc.GetString() ?? "" : "";
                if (label.Length > 0) items.Add((action, id, label, false, chk, shortcut));
            }
        }
        if (items.Count == 0) return;

        void ShowMenu()
        {
            if (exiting || IsDisposed) return;
            try
            {
                var menu = new ContextMenuStrip
                {
                    Renderer = new KleverMenuRenderer(light),
                    ShowImageMargin = false,
                    Font = new Font("Segoe UI", 9.5f),
                    Padding = new Padding(4, 5, 4, 5),
                    BackColor = light ? Color.FromArgb(248, 249, 252) : Color.FromArgb(24, 27, 36),
                    ForeColor = light ? Color.FromArgb(26, 30, 40) : Color.FromArgb(236, 240, 248)
                };

                foreach (var entry in items)
                {
                    if (entry.sep)
                    {
                        menu.Items.Add(new ToolStripSeparator());
                        continue;
                    }
                    var mi = new ToolStripMenuItem(entry.label)
                    {
                        Checked = entry.chk,
                        ShortcutKeyDisplayString = entry.shortcut,
                        Padding = new Padding(10, 5, 14, 5)
                    };
                    string act = entry.action;
                    string targetId = entry.id;
                    mi.Click += (_, _) =>
                    {
                        Send(new { sbMenuAction = new { action = act, id = targetId } });
                    };
                    menu.Items.Add(mi);
                }

                menu.Closed += (_, _) =>
                {
                    try { BeginInvoke(() => menu.Dispose()); } catch { }
                };

                menu.Show(Cursor.Position);
            }
            catch (Exception ex)
            {
                StartupLog("[menu] rail context menu error: " + ex.GetType().Name);
            }
        }

        if (InvokeRequired) BeginInvoke((Action)ShowMenu);
        else ShowMenu();
    }
}
