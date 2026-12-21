## Клевер v2.3.4

### Критический фикс сборки + аудит безопасности + Obsidian UI
- **Исправлен `src/UI/KleverPopups.cs(76,34)` (`CS1503`):** в нативном превью вкладки вместо `CloseTab(id)` (`int`) теперь передаётся `Tab` (`var tb = tabs.FirstOrDefault(x => x.Id == id); if (tb != null) CloseTab(tb);`).
- **Улучшен `tools/verify_klever.py`:** добавлена лёгкая таблица сигнатур и проверка количества/типов аргументов (`CS1501` / `CS1503`) для доменных методов Klever (гарантированно ловит передачу `int` вместо `Tab` и др.).
- **Безопасность TLS (`src/Core/Tabs.cs`):** убран тихий откат `https:// → http://` при ошибках сертификатов и сети. Откат разрешён только для хостов, которые сам Клевер ранее автоматически поднял с `http://`, и строго не при ошибках сертификата; для TLS-ошибок показывается чистая страница предупреждения.
- **Сервер синхронизации (`server/klever-sync-server.py`):** исправлен захват аккаунтов в `POST /v1/register` (`409` без валидного токена владельца, проверка формата имени, per-IP rate limiting `429`), добавлены `threading.Lock()` и атомарная запись `tokens.json` (`tmp + os.replace`).
- **Fail-closed SHA-256 (`src/Network/Updater.cs`):** если `SHA256SUMS.txt` или хэш отсутствуют (`expectedHash.Length != 64`), установка обновления блокируется.
- **Защита локального агента (`src/Core/AgentControl.cs`, `src/Network/AgentBridge.cs`):** строгая проверка заголовка `Host` (`127.0.0.1` / `localhost` / `[::1]` против DNS rebinding), удалена передача токена через `?token=` (только заголовки `Authorization: Bearer` / `X-Klever-Token`), устранён конфликт перезаписи `agent.json` (`agent-bridge.json`).
- **Логирование и DX (`src/Core/Browser.cs`, `src/Core/Program.cs`):** добавлен общий ротируемый лог `LogErr` (`klever-errors.log`, лимит `512 КБ`), флаг запуска `--dev-shell` для отладки shell-интерфейса, безопасная очистка CSS-комментариев в `BuildShellBundle()`, а также режим **«Спокойный режим»** (`window.kleverCalm`).
- **Хранилище паролей (`src/Security/Vault.cs`):** для беспарольного режима `mode == 0` добавлено явное предупреждение в лог — `ProtectedData` (DPAPI) намеренно не используется по ограничению проекта; для полной защиты рекомендуется мастер-пароль.
- **Сохранены весь редизайн `ui/obsidian.css`, иконки `ui/icons.js` и нативные DWM-попапы `KleverPopups.cs`.**
