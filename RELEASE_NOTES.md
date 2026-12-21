## Клевер v3.0.0

### Крупный апдейт производительности, безопасности и архитектуры
- **Ускорение холодного старта (-36%):** фоновый прогрев `shellBundle` параллельно с `CoreWebView2Environment.CreateAsync`, объединение бандла в 2 буфера (`prefix`/`suffix`) и безопасное сжатие пробелов CSS (`src/Core/Browser.cs`). Реальный замер `--startup-check`: `greeting painted` 1757 → **530 мс**, `interface revealed` 9312 → **4643 мс**, `PASS` 13701 → **8726 мс**.
- **Оптимизация UI и FPS:** убран холостой `setInterval(250)` в `ui/winter.js` (переведён на `MutationObserver` + `rAF`), ослаблены тяжёлые `backdrop-filter: blur(11–26px) saturate(...)` в `polish2026.css`, `style.css`, `v27.css`, `tgweb.css`, `v30.css`, `v31.css`, `winter.css`, исправлены `obsidian.css` (селектор `.selected` + снятие вечного `will-change`), `icons.js` (`button[data-go='...']`) и `rAF`-дебаунс `resize` в `animations.js`.
- **Безопасность DPAPI и защита от утечек:**
  - `ProfileSyncConfig.token` (`profile-sync.json`) и `AiConfig.apiKey` (`ai.json`) теперь шифруются на Windows через **DPAPI** (`dpapi:<base64>`) с `ZeroMemory` и автомиграцией.
  - В `Containers.cs` прокинуты `VPN / DoH / Video / WebRTC`-флаги во **все** non-default контейнеры (включая `Приватный`), подключена очистка `%TEMP%\KleverPrivate-*` при выходе.
  - Добавлена валидация HTTPS URL для пользовательского DoH (`Privacy.cs`), защита `async void HandleFingerprint` от необработанных сбоев (`Fingerprint.cs`).
- **Новые команды и инструменты:**
  - **CLI (`Program.cs`, `AgentControl.cs`):** добавлен `AttachConsole(-1)` (корректный вывод в терминал), новые эндпоинты `GET /tabs/stats` (`--cli stats`), `POST /tabs/{id}/sleep` (`--cli sleep <id>`), `POST /tabs/{id}/reload` (`--cli reload <id>`) и `POST /tabs/{id}/reset-visuals` (`--cli reset-visuals <id>`).
  - **Палитра команд (`SmartSearch.cs`, `v31.js`):** добавлены `>сброс` (снять инжектнутые `__klv*`-стили с сайта), `>спокойный`, `>фокус`, `>контейнеры`, `>vpn`, `>синк`, `>загрузки`, `>расширения`, `>настройки`.
  - **Резервное копирование (`BookmarksBackup.cs`):** в ZIP-бэкап профиля добавлены `containers.json` и `focus.json`.
- **Чистка техдолга и стабильность:** удалён мёртвый дубликат `AgentBridge.cs` (`-276` строк), `ExtraAdDomains` и `AbpDomainRx` переведены на `Lazy<HashSet<string>>` и `static readonly Regex`, добавлено логирование `LogErr` в критичных `catch`, `verify_klever.py` теперь проверяет и `server/*.py`, исправлен путь `startup.log` в `ci.yml`, добавлено освобождение нативных попапов и DPI-масштабирование `Px(...)` в `KleverPopups.cs`.
