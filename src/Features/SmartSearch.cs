using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Klever;

sealed partial class Browser
{
    static readonly HttpClient sharedSuggestHttp = new() { Timeout = TimeSpan.FromSeconds(4) };
    CancellationTokenSource? suggestCts;

    static readonly Regex SmartPctRx = new(@"^(-?\d+(?:[.,]\d+)?)\s*%\s*(?:от|of)\s*(-?\d+(?:[.,]\d+)?)$", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly Regex SmartHexColorRx = new(@"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$", RegexOptions.Compiled);
    static readonly Regex SmartRgbColorRx = new(@"^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly (string key, string title, string sub, string action)[] SmartCommands =
    [
        ("!yt ", "Поиск на YouTube", "Быстрая команда", "bang:https://www.youtube.com/results?search_query="),
        ("!gh ", "Поиск на GitHub", "Быстрая команда", "bang:https://github.com/search?q="),
        ("!vk ", "Поиск в VK", "Быстрая команда", "bang:https://vk.com/search?c%5Bq%5D="),
        ("!g ", "Поиск в Google", "Быстрая команда", "bang:https://www.google.com/search?q="),
        ("!ya ", "Поиск в Яндексе", "Быстрая команда", "bang:https://yandex.ru/search/?text="),
        ("!wiki ", "Поиск в Википедии", "Быстрая команда", "bang:https://ru.wikipedia.org/w/index.php?search="),
        (">пароли", "Открыть Пароли и сессии", "Команда Клевера", "panel:vault"),
        (">перевод", "Открыть Переводчик", "Команда Клевера", "v31:translator"),
        (">студия", "Открыть Студию кастомизации", "Команда Клевера", "panel:studio"),
        (">темы", "Открыть Темы и цвета", "Команда Клевера", "panel:theme"),
        (">сброс", "Сбросить визуальные эффекты на сайте", "Команда Клевера", "action:resetVisuals"),
        (">спокойный", "Переключить спокойный режим", "Команда Клевера", "action:toggleCalm"),
        (">фокус", "Открыть Режим фокуса", "Команда Клевера", "panel:focus"),
        (">контейнеры", "Открыть Контейнеры вкладок", "Команда Клевера", "panel:containers"),
        (">vpn", "Открыть VPN и прокси", "Команда Клевера", "panel:vpn"),
        (">синк", "Открыть Синхронизацию", "Команда Клевера", "panel:sync"),
        (">загрузки", "Открыть Загрузки", "Команда Клевера", "panel:downloads"),
        (">расширения", "Открыть Расширения", "Команда Клевера", "panel:extensions"),
        (">настройки", "Открыть Настройки", "Команда Клевера", "panel:settings"),
        (">виджеты", "Открыть Студию виджетов (HTML/CSS/JS)", "v3.0.1", "studio301:widgets"),
        (">шейдеры", "Открыть WebGL-шейдеры фона (8 шт.)", "v3.1.0", "studio301:shaders"),
        (">темы301", "Открыть 8 новых тем v3.0.1", "v3.0.1", "studio301:themes"),
        (">звук", "Настроить игровые звуки интерфейса", "v3.0.1", "studio301:sounds"),
        (">дефолт", "Сделать Клевер браузером по умолчанию", "v3.0.1", "defaultBrowser:setDefault"),
        (">дубликат", "Дублировать текущую вкладку", "v3.0.1", "power:duplicateTab"),
        (">закрыть справа", "Закрыть вкладки справа", "v3.0.1", "power:closeRight"),
        (">закрыть другие", "Закрыть остальные вкладки", "v3.0.1", "power:closeOthers"),
        (">заглушить остальные", "Заглушить все остальные вкладки", "v3.0.1", "power:muteOthers"),
        (">усыпить", "Усыпить фоновые вкладки (освободить RAM)", "v3.0.1", "power:sleepAllBg"),
        (">память", "Показать использование RAM и вкладок", "v3.0.1", "power:memoryStats"),
        (">задачи", "Открыть диспетчер задач вкладок", "v3.0.3", "studio301:tasks"),
        (">md", "Копировать ссылку как Markdown", "v3.0.1", "power:copyMarkdown"),
        (">инкогнито", "Открыть текущую вкладку в Инкогнито", "v3.0.1", "power:openIncognito"),
        (">автообновление", "Автообновление вкладки каждые 30 сек", "v3.0.1", "power:autoReload"),
        (">pip", "Картинка-в-картинке (PiP)", "v3.0.1", "power:pip"),
        (">слова", "Подсчитать слова и время чтения", "v3.0.1", "power:wordCount"),
        (">вверх", "Прокрутить страницу вверх", "v3.0.1", "power:scrollTop"),
        (">вниз", "Прокрутить страницу вниз", "v3.0.1", "power:scrollBottom"),
        (">вставка", "Разблокировать вставку/копирование на сайте", "v3.0.1", "power:unlockPaste"),
        (">json", "Отформатировать JSON на странице", "v3.0.1", "power:formatJson"),
        (">fps", "Показать/скрыть оверлей FPS и video drops", "v3.0.1", "power:fpsHud"),
        (">pdf", "Печать / Сохранить страницу в PDF", "v3.0.1", "power:printPdf"),
        (">куки", "Скопировать метаданные cookies сайта", "v3.0.1", "power:exportCookies"),
        (">логи", "Открыть лог ошибок klever-errors.log", "v3.0.1", "power:openLogs"),
        (">впн-буфер", "Импортировать VPN-ссылку из буфера обмена", "v3.0.1", "power:vpnClipboard"),
        (">фильтры", "Обновить списки Shield прямо сейчас", "v3.0.1", "power:updateFilters"),
        (">passkeys", "Проверить статус WebAuthn / Passkeys", "v3.0.1", "power:passkeyStatus"),
        (">вернуть", "Вернуть последнюю закрытую вкладку", "v3.0.1", "power:reopenClosed")
    ];

    void HandleSmartSearch(JsonElement arg)
    {
        string q = arg.TryGetProperty("query", out var qEl) ? (qEl.GetString() ?? "").Trim() : "";
        string target = arg.TryGetProperty("target", out var tEl) ? (tEl.GetString() ?? "address") : "address";
        if (q.Length == 0)
        {
            Send(new { smartResults = new { query = q, target, items = Array.Empty<object>() } });
            return;
        }

        var local = new List<object>();

        // 1. Instant inline math calculator (safe recursive-descent parser, NO eval!)
        if (TryEvalSafeMath(q, out double mathVal))
        {
            string formatted = mathVal % 1 == 0 && Math.Abs(mathVal) < 1e15
                ? ((long)mathVal).ToString(CultureInfo.InvariantCulture)
                : mathVal.ToString("G10", CultureInfo.InvariantCulture);
            local.Add(new { kind = "math", title = "= " + formatted, sub = "Калькулятор · Enter копирует", value = formatted });
        }

        // 2. Quick percentage ("15% от 480" / "15% of 480")
        var pctM = SmartPctRx.Match(q);
        if (pctM.Success &&
            double.TryParse(pctM.Groups[1].Value.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out double pct) &&
            double.TryParse(pctM.Groups[2].Value.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out double whole))
        {
            double val = Math.Round(whole * pct / 100.0, 6);
            string formatted = val.ToString("G10", CultureInfo.InvariantCulture);
            local.Add(new { kind = "math", title = "= " + formatted, sub = $"{pct}% от {whole} · Enter копирует", value = formatted });
        }

        // 3. Color preview swatch (#hex or rgb(...))
        if (SmartHexColorRx.IsMatch(q) || SmartRgbColorRx.IsMatch(q))
        {
            local.Add(new { kind = "color", title = q, sub = "Цвет · Enter копирует код", value = q, color = q });
        }

        // 4. Quick bangs & commands
        if (q.StartsWith('>') || q.StartsWith('!'))
        {
            foreach (var c in SmartCommands)
            {
                if (c.key.StartsWith('!') && q.StartsWith(c.key, StringComparison.OrdinalIgnoreCase))
                {
                    string term = q[c.key.Length..].Trim();
                    local.Add(new { kind = "url", title = $"{c.title}: {term}", sub = c.sub, value = c.action[5..] + Uri.EscapeDataString(term) });
                }
                else if (c.key.StartsWith('>') && c.key.StartsWith(q, StringComparison.OrdinalIgnoreCase))
                {
                    local.Add(new { kind = "cmd", title = c.title, sub = c.sub, value = c.action });
                }
            }
        }

        // 5. Open Tabs jump matches
        string ql = q.ToLowerInvariant();
        foreach (var t in tabs.Where(t => !string.IsNullOrEmpty(t.Url) &&
            (t.Title.Contains(ql, StringComparison.OrdinalIgnoreCase) || t.Url.Contains(ql, StringComparison.OrdinalIgnoreCase))).Take(3))
        {
            local.Add(new { kind = "tab", title = t.Title.Length > 0 ? t.Title : t.Url, sub = "Перейти во вкладку", tabId = t.Id, value = t.Url });
        }

        // 6. Fuzzy History matches
        foreach (var h in prefs.history.Where(h =>
            h.title.Contains(ql, StringComparison.OrdinalIgnoreCase) || h.url.Contains(ql, StringComparison.OrdinalIgnoreCase)).Take(4))
        {
            local.Add(new { kind = "history", title = h.title.Length > 0 ? h.title : h.url, sub = h.url, value = h.url });
        }

        // Emit immediate local results right away
        Send(new { smartResults = new { query = q, target, items = local } });

        // Fetch live web suggestions (cancel previous stale call)
        try { suggestCts?.Cancel(); suggestCts?.Dispose(); } catch { }
        suggestCts = new CancellationTokenSource();
        var ct = suggestCts.Token;
        if (q.StartsWith('>') || q.StartsWith('!') || q.StartsWith('#') || q.Length < 2) return;

        _ = Task.Run(async () =>
        {
            try
            {
                await Task.Delay(110, ct);
                string suggestUrl = $"https://suggestqueries.google.com/complete/search?client=firefox&hl=ru&q={Uri.EscapeDataString(q)}";
                using var resp = await sharedSuggestHttp.GetAsync(suggestUrl, ct);
                if (!resp.IsSuccessStatusCode) return;
                using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync(ct));
                if (doc.RootElement.ValueKind != JsonValueKind.Array || doc.RootElement.GetArrayLength() < 2) return;
                var webItems = new List<object>(local);
                foreach (var s in doc.RootElement[1].EnumerateArray().Take(5))
                {
                    if (s.ValueKind == JsonValueKind.String && s.GetString() is { Length: > 0 } text)
                        webItems.Add(new { kind = "search", title = text, sub = "Поиск", value = text });
                }
                if (!ct.IsCancellationRequested)
                    Send(new { smartResults = new { query = q, target, items = webItems } });
            }
            catch (OperationCanceledException) { }
            catch (Exception ex) { LogErr("smart-search", ex); }
        }, ct);
    }

    // Safe recursive-descent math parser (+ - * / % ^ parentheses, sqrt, abs). Zero eval().
    static bool TryEvalSafeMath(string expr, out double result)
    {
        result = 0;
        string s = expr.Replace(',', '.').Replace(" ", "");
        if (s.Length < 3 || !Regex.IsMatch(s, @"^[\d.+\-*/%^()sqrtab]+$", RegexOptions.IgnoreCase)) return false;
        if (!Regex.IsMatch(s, @"[+\-*/%^]|sqrt|abs", RegexOptions.IgnoreCase)) return false;

        int pos = 0;
        double ParseExpr()
        {
            double v = ParseTerm();
            while (pos < s.Length && (s[pos] == '+' || s[pos] == '-'))
            {
                char op = s[pos++];
                double r = ParseTerm();
                v = op == '+' ? v + r : v - r;
            }
            return v;
        }
        double ParseTerm()
        {
            double v = ParsePow();
            while (pos < s.Length && (s[pos] == '*' || s[pos] == '/' || s[pos] == '%'))
            {
                char op = s[pos++];
                double r = ParsePow();
                v = op == '*' ? v * r : op == '/' ? v / r : v % r;
            }
            return v;
        }
        double ParsePow()
        {
            double v = ParsePrimary();
            if (pos < s.Length && s[pos] == '^') { pos++; v = Math.Pow(v, ParsePow()); }
            return v;
        }
        double ParsePrimary()
        {
            if (pos < s.Length && s[pos] == '-') { pos++; return -ParsePrimary(); }
            if (pos < s.Length && s[pos] == '+') { pos++; return ParsePrimary(); }
            if (pos < s.Length && s[pos] == '(')
            {
                pos++;
                double v = ParseExpr();
                if (pos >= s.Length || s[pos] != ')') throw new FormatException();
                pos++;
                return v;
            }
            if (s.AsSpan(pos).StartsWith("sqrt(", StringComparison.OrdinalIgnoreCase))
            {
                pos += 5;
                double v = ParseExpr();
                if (pos >= s.Length || s[pos] != ')') throw new FormatException();
                pos++;
                return Math.Sqrt(v);
            }
            if (s.AsSpan(pos).StartsWith("abs(", StringComparison.OrdinalIgnoreCase))
            {
                pos += 4;
                double v = ParseExpr();
                if (pos >= s.Length || s[pos] != ')') throw new FormatException();
                pos++;
                return Math.Abs(v);
            }
            int start = pos;
            while (pos < s.Length && (char.IsDigit(s[pos]) || s[pos] == '.')) pos++;
            if (pos == start) throw new FormatException();
            return double.Parse(s[start..pos], NumberStyles.Float, CultureInfo.InvariantCulture);
        }

        try
        {
            double val = ParseExpr();
            if (pos != s.Length || double.IsNaN(val) || double.IsInfinity(val)) return false;
            result = val;
            return true;
        }
        catch { return false; }
    }
}
