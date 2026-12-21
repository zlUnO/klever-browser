using Microsoft.Web.WebView2.Core;
using System.Diagnostics;
namespace Klever;
sealed partial class Browser
{
    readonly bool checkingStartup = Environment.GetCommandLineArgs().Contains("--startup-check");
    readonly Stopwatch startup = Stopwatch.StartNew();
    readonly TaskCompletionSource startupFilter = new(TaskCreationOptions.RunContinuationsAsynchronously);
    int shellAttempt;
    ulong shellNavigation;
    bool shellLoaded, filterStarted, retrying;
    long phaseStartMs;
    void StartupLog(string stage)
    {
        long now = startup.ElapsedMilliseconds;
        long delta = now - phaseStartMs;
        phaseStartMs = now;
        try { File.AppendAllText(Path.Combine(profile, "startup.log"), $"{now}ms (+{delta}ms) {stage}\n"); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
    void InitStartupCheck()
    {
        phaseStartMs = 0;
        try { File.WriteAllText(Path.Combine(profile, "startup.log"), "Starting\n"); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }
    void WatchStartup(CoreWebView2 ui)
    {
        StartupLog("shell WebView initialized");
        ui.NavigationStarting += (_, e) => {
            if (e.Uri != Home || filterStarted) return;
            shellNavigation = e.NavigationId;
            StartupLog("navigation home");
            if (checkingStartup && shellAttempt == 1 && Environment.GetCommandLineArgs().Contains("--cancel-first"))
                e.Cancel = true;
        };
        ui.NavigationCompleted += (_, e) => {
            if (exiting || filterStarted || e.NavigationId != shellNavigation) return;
            StartupLog($"shell completed {e.IsSuccess} {e.WebErrorStatus}");
            if (!e.IsSuccess) { _ = RetryShell(); return; }
            shellLoaded = true;
            // Reveal UI immediately once shell finishes loading.
            cover?.Ready();
            StartFilterWhenReady();
        };
        ui.ProcessFailed += (_, e) => StartupLog($"shell process failed {e.ProcessFailedKind}");
    }
    // Removing a WebView2 extension can abort pending navigations in the same profile.
    // Run Shield attach in background right after the shell renders so startup never blocks.
    async void StartFilterWhenReady()
    {
        if (exiting || filterStarted || !ready || !shellLoaded) return;
        filterStarted = true;
        try
        {
            StartupLog("shield start");
            await ApplyShield();
            StartupLog("shield done");
        }
        catch (Exception ex)
        {
            shieldError = ex.Message;
            StartupLog("shield error: " + ex.GetType().Name);
        }
        finally
        {
            startupFilter.TrySetResult();
            if (!exiting && !IsDisposed) { ShieldState(); ScheduleStartupUpdateCheck(); ScheduleAutoFilterUpdate(); }
        }
    }
    void LoadShell()
    {
        shellLoaded = false;
        shellNavigation = 0;
        shell.CoreWebView2.Navigate(Home);
        _ = WatchAttempt(++shellAttempt);
    }
    async Task WatchAttempt(int attempt)
    {
        await Task.Delay(12000);
        if (!exiting && !filterStarted && attempt == shellAttempt) await RetryShell();
    }
    async Task RetryShell()
    {
        if (retrying || exiting || filterStarted) return;
        retrying = true;
        try { await Task.Delay(350); }
        finally { retrying = false; }
        if (exiting || IsDisposed || filterStarted) return;
        if (shellAttempt >= 3)
        {
            StartupLog("shell failed to initialize");
            if (test || MessageBox.Show(this, "Главная страница Клевера не загрузилась. Попробовать ещё раз?",
                "Клевер", MessageBoxButtons.RetryCancel, MessageBoxIcon.Warning) != DialogResult.Retry)
            {
                if (test) Environment.ExitCode = 1;
                Close(); return;
            }
            shellAttempt = 0;
        }
        StartupLog("retry shell");
        LoadShell();
    }
    async Task CheckStartup()
    {
        for (int i = 0; i < 20 && !exiting; i++)
        {
            await Task.Delay(1000);
            if (exiting) return;
            if (shell.CoreWebView2 is not { } ui) continue;
            try
            {
                var result = await ui.ExecuteScriptAsync("[document.readyState,document.scripts.length,document.querySelectorAll('#tabs .selected').length,!!document.querySelector('#wall img'),!!document.querySelector('#welcome')]").WaitAsync(TimeSpan.FromSeconds(2));
                StartupLog(result);
                bool retried = !Environment.GetCommandLineArgs().Contains("--cancel-first") || shellAttempt > 1;
                if (retried && ready && cover == null && result.StartsWith("[\"complete\",1,1,") && startupFilter.Task.IsCompleted && shieldError.Length == 0 && result.EndsWith("false]"))
                {
                    StartupLog("PASS"); Close(); return;
                }
            }
            catch (Exception e) { StartupLog(e.GetType().Name); }
        }
        if (!exiting) { Environment.ExitCode = 1; StartupLog("FAIL"); Close(); }
    }
}
