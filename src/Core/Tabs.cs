using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Klever;

sealed partial class Browser
{
    static readonly Lazy<HashSet<string>> ExtraAdDomainSet = new(() => new HashSet<string>(ExtraAdDomains ?? [], StringComparer.OrdinalIgnoreCase));

    static bool IsExtraAdDomain(string host)
    {
        if (string.IsNullOrEmpty(host)) return false;
        var set = ExtraAdDomainSet.Value;
        ReadOnlySpan<char> span = host.AsSpan().TrimEnd('.');
        while (!span.IsEmpty)
        {
            if (set.Contains(span.ToString())) return true;
            int dot = span.IndexOf('.');
            if (dot < 0) break;
            span = span[(dot + 1)..];
        }
        return false;
    }

    static bool Web(string? value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var u) && (u.Scheme is "http" or "https")
        && u.Host.Length > 0 && u.UserInfo.Length == 0 && u.Host != "ui.klever.invalid";

    bool syncQueued, focusNew;
    void Sync()
    {
        if (exiting || !ready || syncQueued) return;
        syncQueued = true;
        BeginInvoke(FlushTabs);
    }

    // Merge related WebView events without querying background controllers over COM.
    void FlushTabs()
    {
        if (!syncQueued || exiting || IsDisposed) return;
        syncQueued = false;
        if (test) testSyncCount++;
        var prefix = incognitoMode ? "[Инкогнито] " : "";
        var title = prefix + (selected.Title.Length > 0 ? selected.Title + " — Клевер" : "Клевер");
        if (Text != title) Text = title;
        Send(new
        {
            tabs = tabs.Select(t => new
            {
                id = t.Id,
                title = t.Title,
                url = t.Url,
                busy = t.Busy,
                audio = t.Audio,
                muted = t.Muted,
                asleep = t.Asleep,
                parked = t.Parked,
                keep = t.Keep,
                pinned = t.Pinned,
                group = t.Group,
                stackId = t.StackId,
                wsId = string.IsNullOrEmpty(t.WsId) ? "default" : t.WsId,
                homographWarn = t.HomographWarn,
                homographReason = t.HomographReason,
                gain = t.Gain
            }),
            id = selected.Id,
            back = selected.Back,
            forward = selected.Forward,
            zoom = selected.Zoom,
            reopen = closed.Count > 0,
            focusNew,
            incognito = incognitoMode,
            splitTabId,
            measure = test && tabRendered != null
        });
        focusNew = false;
    }

    void NewTab(string url = "", bool background = false)
    {
        var t = new Tab(++next) { Url = url };
        tabs.Add(t);
        if (!background) SelectTab(t);
        else { Sync(); Dirty(); }
        if (url == "" && !background) focusNew = true;
    }

    void SelectTab(Tab t)
    {
        focusNew = false;
        if (selected != null && selected != t)
        {
            if (full) Fullscreen(false);
            if (selected.View != null && selected.Id != splitTabId) selected.View.Hide();
            selected.Inactive = DateTime.UtcNow;
        }
        ResetShellOverlays();
        selected = t;
        t.CanDrop = false;
        _ = ExtractAndSendAdaptivePaletteAsync(t);
        _ = ApplyWinterSiteThemeAsync(t);
        _ = ApplySiteAnimationsAsync(t);
        if (t.View != null)
        {
            Place();
            if (t.Asleep) { t.View.CoreWebView2?.Resume(); t.Asleep = false; }
            t.View.Show(); t.View.BringToFront(); cover?.BringToFront(); t.View.Focus();
        }
        else if (t.Url != "")
        {
            if (t.Parked) { t.RestoreUrl = t.Url; t.Parked = false; }
            Navigate(t, t.Url);
        }
        else if (!shell.ContainsFocus) shell.Focus();
        CheckStorePage(t, t.Url);
        Sync(); Dirty();
        if (ready) PublishPrivacyState();
    }

    // requires: t != null
    // ensures: tab removed cleanly and splitTabId reset if needed
    void CloseTab(Tab t)
    {
        int i = tabs.IndexOf(t);
        if (i < 0) return;
        if (t.Id == splitTabId) splitTabId = -1;
        if (!incognitoMode && t.Url != "")
        {
            if (closed.Count >= 30) { var keep = closed.Take(29).Reverse().ToArray(); closed.Clear(); foreach (var url in keep) closed.Push(url); }
            closed.Push(t.Url);
        }
        tabs.RemoveAt(i);
        if (tabs.Count == 0) NewTab();
        else if (selected == t) SelectTab(tabs[Math.Min(i, tabs.Count - 1)]);
        if (t.View != null)
        {
            if (HasActiveDownloads(t.View)) ParkDownloadHost(t.View);
            else t.View.Dispose();
            t.View = null;
        }
        Sync(); Dirty();
    }

    void Reopen() { if (closed.TryPop(out string? link)) NewTab(link); }

    async void Navigate(Tab t, string url)
    {
        if (!Web(url)) { Notify("Введите адрес сайта с http или https"); return; }
        if (prefs.stripTracking) url = StripTrackingParams(url);
        string upgraded = TryUpgradeHttps(url);
        t.Url = upgraded;
        t.Busy = true;
        Sync();
        if (t.View != null)
        {
            if (t.View.CoreWebView2 is { } core)
            {
                ApplyUserAgent(t, core, upgraded);
                core.Resume();
                core.Navigate(upgraded);
                t.View.Focus();
            }
            return;
        }
        var view = new WebView2 { DefaultBackgroundColor = BackColor, Visible = false };
        t.View = view;
        Controls.Add(view);
        Place();
        view.BringToFront();
        cover?.BringToFront();
        view.Visible = t == selected || t.Id == splitTabId;
        try
        {
            await startupFilter.Task;
            if (exiting || view.IsDisposed) return;
            if (incognitoMode)
            {
                var ctrlOpts = engine.CreateCoreWebView2ControllerOptions();
                ctrlOpts.IsInPrivateModeEnabled = true;
                await view.EnsureCoreWebView2Async(engine, ctrlOpts);
            }
            else
            {
                var targetEnv = await GetContainerEnvironmentAsync(t.ContainerId);
                await view.EnsureCoreWebView2Async(targetEnv);
            }
            if (exiting || view.IsDisposed) return;
            var page = view.CoreWebView2;
            TrackTabState(t, page);
            page.DownloadStarting += OnDownload;
            if (test) RegisterTestPage(page);
            page.Settings.AreHostObjectsAllowed = false;
            page.Settings.IsStatusBarEnabled = true;
            ApplyVaultAutofillSettingsToTab(page);
            page.WebMessageReceived += (_, ev) => { OnVaultWebMessage(page, ev); OnVideoPageMessage(ev); };
            if (vaultMeta.autofill)
                _ = page.AddScriptToExecuteOnDocumentCreatedAsync(BuildVaultContentScript())
                    .ContinueWith(t => { _ = t.Exception; }, TaskContinuationOptions.OnlyOnFaulted);
            view.AllowExternalDrop = false;
            BindKeys(view);
            AttachContextMenu(page);
            if (prefs.antiClipboardHijack)
                _ = page.AddScriptToExecuteOnDocumentCreatedAsync(ClipboardGuardScript);
            if (prefs.httpPasswordWarn)
                _ = page.AddScriptToExecuteOnDocumentCreatedAsync(HttpPasswordWarnScript);
            if (prefs.clickjackGuard)
                _ = page.AddScriptToExecuteOnDocumentCreatedAsync(ClickjackGuardScript);
            if (prefs.minerGuard)
                _ = page.AddScriptToExecuteOnDocumentCreatedAsync(MinerGuardScript);
            if (prefs.fingerprint is { enabled: true } fp)
                _ = page.AddScriptToExecuteOnDocumentCreatedAsync(BuildFingerprintScript(fp));
            if (prefs.videoSmoothMode != "off" && prefs.videoCodecPref == "h264")
                _ = page.AddScriptToExecuteOnDocumentCreatedAsync(EarlyH264Script);

            page.PermissionRequested += (_, e) => HandlePermissionRequested(t, e);
            page.WebResourceResponseReceived += (_, e) =>
            {
                try
                {
                    if (e.Response != null && e.Response.StatusCode == 0 && Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out var u))
                    {
                        if (IsExtraAdDomain(u.Host))
                            RecordBlockedAttempt(e.Request.Uri);
                    }
                }
                catch (Exception ex) { LogErr("web-response-adcheck", ex); }
            };
            page.NewWindowRequested += (_, e) =>
            {
                string destination = e.Uri;
                if (e.IsUserInitiated && Web(destination) && (e.WindowFeatures.HasSize || e.WindowFeatures.HasPosition))
                {
                    e.Handled = false;
                    return;
                }
                e.Handled = true;
                var now = DateTime.UtcNow;
                if ((now - t.LastPopupAt).TotalSeconds < 3) t.PopupBurst++;
                else t.PopupBurst = 1;
                t.LastPopupAt = now;
                if (t.PopupBurst > 2)
                {
                    if (selected == t) Notify("Заблокирована попытка открыть серию всплывающих окон.");
                    return;
                }
                if (e.IsUserInitiated && Web(destination)) BeginInvoke(() => NewTab(destination));
                else if (selected == t) Notify("Всплывающее окно заблокировано");
            };
            page.LaunchingExternalUriScheme += (_, e) =>
            {
                e.Cancel = true;
                if (selected != t) return;
                if (IsVpnDeepLinkScheme(e.Uri))
                {
                    BeginInvoke(async () =>
                    {
                        if (MessageBox.Show(this,
                                "Обнаружена ссылка импорта VPN-подписки.\n\nИмпортировать её прямо в Клевер VPN?",
                                "Клевер · Импорт VPN", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
                        {
                            Ui("vpn");
                            await RefreshOrAddSubscription(e.Uri, null);
                        }
                    });
                    return;
                }
                if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var extUri)) return;
                string scheme = extUri.Scheme.ToLowerInvariant();
                if (scheme is not ("mailto" or "tg" or "discord" or "magnet")) return;
                BeginInvoke(() =>
                {
                    if (MessageBox.Show(this, $"Открыть ссылку во внешнем приложении?\n\n{extUri.Scheme}:…", "Клевер",
                        MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
                    {
                        try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(extUri.AbsoluteUri) { UseShellExecute = true })?.Dispose(); }
                        catch (Exception ex) { Notify("Не удалось открыть приложение: " + ex.Message); }
                    }
                });
            };
            page.NavigationStarting += (_, e) =>
            {
                if (TryHandleKleverProtocol(e.Uri)) { e.Cancel = true; return; }
                if (!Web(e.Uri)) { e.Cancel = true; if (selected == t) Notify("Этот тип ссылки не поддерживается"); return; }
                if (ShouldFocusBlock(e.Uri))
                {
                    e.Cancel = true;
                    page.NavigateToString(BuildFocusBlockHtml(e.Uri));
                    return;
                }
                var hg = CheckHomograph(e.Uri); t.HomographWarn = hg.suspicious; t.HomographReason = hg.reason;
                if (hg.suspicious && selected == t) Notify(hg.reason);
                string target = e.Uri;
                if (prefs.stripTracking)
                {
                    string stripped = StripTrackingParams(target);
                    if (stripped != target) { e.Cancel = true; page.Navigate(stripped); return; }
                }
                string sec = TryUpgradeHttps(target);
                if (sec != target)
                {
                    if (Uri.TryCreate(sec, UriKind.Absolute, out var upUri))
                        autoUpgradedHttpsHosts.Add(upUri.Host);
                    e.Cancel = true;
                    page.Navigate(sec);
                    return;
                }
                ApplyUserAgent(t, page, target);
                InvalidateWinterTabCache(t.Id);
                t.CanDrop = false;
                t.Busy = true; Sync();
            };
            page.SourceChanged += (_, _) =>
            {
                var source = page.Source;
                if (Web(source)) { InvalidateWinterTabCache(t.Id); t.Url = source; Sync(); Dirty(); }
            };
            page.DocumentTitleChanged += (_, _) =>
            {
                string s = page.DocumentTitle;
                s = s[..Math.Min(s.Length, 200)];
                if (s == t.Title) return;
                t.Title = s;
                if (!titleTimer.Enabled) titleTimer.Start();
            };
            page.HistoryChanged += (_, _) =>
            {
                t.Back = page.CanGoBack; t.Forward = page.CanGoForward;
                if (selected == t) Sync();
            };
            page.NavigationCompleted += (_, e) =>
            {
                t.Busy = false;
                if (e.IsSuccess)
                {
                    InvalidateWinterTabCache(t.Id);
                    if (selected == t) { _ = ExtractAndSendAdaptivePaletteAsync(t, true); _ = ApplyWinterSiteThemeAsync(t); _ = ApplySiteAnimationsAsync(t); }
                }
                if (!e.IsSuccess && t.Url.StartsWith("https://", StringComparison.OrdinalIgnoreCase) &&
                    Uri.TryCreate(t.Url, UriKind.Absolute, out var fu))
                {
                    bool isCertError = e.WebErrorStatus is
                        CoreWebView2WebErrorStatus.CertificateCommonNameIsIncorrect or
                        CoreWebView2WebErrorStatus.CertificateExpired or
                        CoreWebView2WebErrorStatus.ClientCertificateContainsErrors or
                        CoreWebView2WebErrorStatus.CertificateRevoked or
                        CoreWebView2WebErrorStatus.CertificateIsInvalid;
                    bool isNetError = e.WebErrorStatus is
                        CoreWebView2WebErrorStatus.ConnectionReset or
                        CoreWebView2WebErrorStatus.CannotConnect;

                    // Only fall back to HTTP if Klever ITSELF auto-upgraded this host from HTTP and it is NOT a certificate error.
                    if (!isCertError && isNetError && autoUpgradedHttpsHosts.Contains(fu.Host) && !httpsFallbackHosts.Contains(fu.Host))
                    {
                        httpsFallbackHosts.Add(fu.Host);
                        var httpUrl = new UriBuilder(fu) { Scheme = "http", Port = fu.IsDefaultPort ? -1 : fu.Port }.Uri.AbsoluteUri;
                        page.Navigate(httpUrl);
                        if (selected == t) Notify($"Авто-HTTPS недоступен для {fu.Host} — открыт исходный HTTP.");
                        return;
                    }

                    if (isCertError)
                    {
                        string safeHost = System.Net.WebUtility.HtmlEncode(fu.Host);
                        string safeErr = System.Net.WebUtility.HtmlEncode(e.WebErrorStatus.ToString());
                        string tlsHtml = "<!doctype html><html lang='ru'><head><meta charset='utf-8'><title>Ошибка TLS</title>" +
                            "<style>body{margin:0;background:#0c0f16;color:#eef3fb;font-family:Segoe UI,sans-serif;display:grid;place-items:center;min-height:100vh}" +
                            ".card{max-width:460px;padding:28px;border-radius:16px;background:#141a26;border:1px solid rgba(255,255,255,.12);box-shadow:0 16px 48px rgba(0,0,0,.45)}" +
                            "h1{margin:0 0 10px;font-size:20px;color:#fca5a5}p{margin:0 0 16px;color:#9aa7bd;line-height:1.5;font-size:14px}" +
                            "code{color:#e2e8f0;background:rgba(255,255,255,.08);padding:2px 6px;border-radius:6px}" +
                            "button{padding:10px 16px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:#1f293b;color:#fff;cursor:pointer;font-size:14px}" +
                            "button:hover{background:#2c3a52}</style></head><body><div class='card'><h1>Небезопасное соединение (TLS)</h1>" +
                            $"<p>Клевер заблокировал автоматический откат на HTTP для <b>{safeHost}</b>, чтобы защитить трафик.</p>" +
                            $"<p>Код ошибки: <code>{safeErr}</code></p>" +
                            "<button onclick='location.reload()'>Повторить HTTPS</button></div></body></html>";
                        try { page.NavigateToString(tlsHtml); } catch (Exception ex) { LogErr("tls-page", ex); }
                        return;
                    }
                }
                if (e.IsSuccess)
                {
                    CheckStorePage(t, page.Source);
                    ApplySiteZoom(t, page.Source);
                    _ = InjectPageEnhancementsAsync(t, page, page.Source);
                }
                var previousUrl = t.RestoreUrl;
                t.RestoreUrl = "";
                if (e.IsSuccess && previousUrl == page.Source && t.ScrollY > 0)
                    _ = page.ExecuteScriptAsync("window.scrollTo(0," + t.ScrollY + ")");
                Sync();
                if (!incognitoMode && e.IsSuccess && previousUrl != t.Url && Web(t.Url) && prefs.On("remember", true))
                {
                    prefs.history.RemoveAll(v => v.url == t.Url);
                    prefs.history.Insert(0, new(t.Url, t.Title, DateTime.Now));
                    if (prefs.history.Count > 5000) prefs.history.RemoveAt(5000);
                    Dirty();
                    Send(new { visit = prefs.history[0] });
                }
            };
            page.IsDocumentPlayingAudioChanged += (_, _) => { t.Audio = page.IsDocumentPlayingAudio; Sync(); };
            page.FaviconChanged += async (_, _) =>
            {
                string source = page.Source;
                try
                {
                    using var stream = await page.GetFaviconAsync(CoreWebView2FaviconImageFormat.Png);
                    if (view.IsDisposed || exiting || source != page.Source) return;
                    string image = "";
                    if (stream != null && stream.Length is > 0 and <= 65536)
                    {
                        using var data = new MemoryStream();
                        stream.CopyTo(data);
                        image = Convert.ToBase64String(data.ToArray());
                    }
                    Send(new { favicon = t.Id, image, source });
                }
                catch (Exception ex) when (ex is InvalidOperationException or IOException or NotSupportedException or System.Runtime.InteropServices.COMException) { }
            };
            page.IsMutedChanged += (_, _) => { t.Muted = page.IsMuted; Sync(); };
            page.ContainsFullScreenElementChanged += (_, _) =>
            {
                if (selected == t)
                {
                    bool fs = page.ContainsFullScreenElement;
                    Fullscreen(fs);
                    if (fs) Notify("Сайт вошёл в полноэкранный режим (Esc / F11 — выход).");
                }
            };
            view.ZoomFactorChanged += (_, _) =>
            {
                t.Zoom = view.ZoomFactor;
                string? h = CurrentNormalizedHost(t.Url);
                if (h != null && !incognitoMode)
                {
                    if (Math.Abs(t.Zoom - 1.0) < 0.01) prefs.siteZoom.Remove(h);
                    else prefs.siteZoom[h] = Math.Round(t.Zoom, 2);
                    Dirty();
                }
                if (selected == t) Sync();
            };
            page.ProcessFailed += (_, e) =>
            {
                if (exiting || view.IsDisposed) return;
                if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive)
                {
                    ResetShellOverlays();
                    if (selected == t) Send(new { tabCrashed = new { tabId = t.Id, reason = e.ProcessFailedKind.ToString() } });
                    else Notify("Фоновая вкладка остановлена.");
                }
            };
            ApplyUserAgent(t, page, t.Url);
            if (t.Zoom != 1) view.ZoomFactor = t.Zoom;
            page.IsMuted = t.Muted;
            page.Navigate(t.Url);
            if (selected == t && !shell.ContainsFocus) view.Focus();
        }
        catch (Exception ex)
        {
            if (test) File.WriteAllText("navigation-error.log", ex.ToString());
            if (exiting || view.IsDisposed) return;
            view.Dispose(); t.View = null; t.Url = ""; t.Busy = false;
            Sync(); Notify(ex.Message);
        }
    }

    void BindKeys(WebView2 view)
    {
        view.PreviewKeyDown += (_, e) => { if (e.Control && e.KeyCode == Keys.Tab) e.IsInputKey = true; };
        view.KeyDown += (_, e) =>
        {
            cover?.Skip();
            var key = e.KeyData;
            var ctrl = Keys.Control;
            Action? work = key switch
            {
                Keys.Control | Keys.T => () => NewTab(),
                Keys.Control | Keys.N => () => OpenNewWindow(false),
                Keys.Control | Keys.Shift | Keys.N => () => OpenNewWindow(true),
                Keys.Control | Keys.W or Keys.F4 | Keys.Control => () => CloseTab(selected),
                Keys.Control | Keys.Shift | Keys.T => Reopen,
                Keys.Control | Keys.Tab or Keys.Control | Keys.PageDown => () => Cycle(1),
                Keys.Control | Keys.Shift | Keys.Tab or Keys.Control | Keys.PageUp => () => Cycle(-1),
                Keys.Control | Keys.L or Keys.Alt | Keys.D or Keys.F6 => () => Ui("address"),
                Keys.Control | Keys.F => () => Ui("find"),
                Keys.Control | Keys.P => () => selected.View?.CoreWebView2?.ShowPrintUI(),
                Keys.Control | Keys.U => () => _ = FetchPageSourceAsync(),
                Keys.F12 => () => selected.View?.CoreWebView2?.OpenDevToolsWindow(),
                Keys.Shift | Keys.Escape => () => Ui("tasks"),
                Keys.Control | Keys.H => () => Ui("history"),
                Keys.Control | Keys.Shift | Keys.O => () => Ui("bookmarks"),
                Keys.Control | Keys.D => () => Ui("bookmark"),
                Keys.Control | Keys.J => () => Ui("downloads"),
                Keys.Control | Keys.Oemcomma => () => Ui("settings"),
                Keys.Control | Keys.Shift | Keys.G => () => Ui("game"),
                Keys.F11 => () => Fullscreen(!full),
                Keys.Escape when full => () => Fullscreen(false),
                Keys.Alt | Keys.Home => () => NewTab(),
                _ => null
            };
            if (e.Modifiers == ctrl && e.KeyCode is >= Keys.D1 and <= Keys.D9)
            {
                int index = e.KeyCode == Keys.D9 ? tabs.Count - 1 : e.KeyCode - Keys.D1;
                if (index < tabs.Count) work = () => SelectTab(tabs[index]);
            }
            if (work == null) return;
            e.Handled = e.SuppressKeyPress = true;
            BeginInvoke(work);
        };
    }

    void Cycle(int step) => SelectTab(tabs[(tabs.IndexOf(selected) + step + tabs.Count) % tabs.Count]);
    async Task FindInPage(JsonElement arg)
    {
        var page = selected?.View?.CoreWebView2;
        if (page == null) return;
        string query = arg.TryGetProperty("query", out var q) ? q.GetString() ?? "" : "";
        bool backward = arg.TryGetProperty("back", out var b) && b.ValueKind == JsonValueKind.True;
        if (query.Length == 0)
        {
            try { await page.ExecuteScriptAsync("window.getSelection()?.removeAllRanges()"); }
            catch (Exception ex) { LogErr("find-clear", ex); }
            Send(new { findResult = new { found = false, cleared = true } });
            return;
        }
        string jsQuery = System.Text.Json.JsonSerializer.Serialize(query);
        string jsBack = backward ? "true" : "false";
        try
        {
            string raw = await page.ExecuteScriptAsync($"window.find({jsQuery}, false, {jsBack}, true, false, false, false)");
            bool found = raw.Trim() == "true";
            Send(new { findResult = new { found, cleared = false } });
        }
        catch (Exception ex) { LogErr("find-in-page", ex); Send(new { findResult = new { found = false, cleared = false } }); }
    }

    void Ui(string action)
    {
        if (full) Fullscreen(false);
        shell.Focus();
        if (syncQueued) FlushTabs();
        Send(new { action });
    }
}
