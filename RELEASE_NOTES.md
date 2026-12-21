## Клевер v2.3.6

### Критический фикс запуска `icons.css`, DPAPI для Vault и CI smoke-тест
- **Исправлен краш при запуске (`src/Core/Browser.cs`):** `"icons"` перенесён из `styles[]` в `scripts[]` (устранён `FileNotFoundException: icons.css`, теперь `ui/icons.js` корректно загружается и отображает анимированные SVG-иконки).
- **Усилен `tools/verify_klever.py`:** добавлена автоматическая сверка массивов `styles[]` и `scripts[]` из `Browser.cs` с реальными файлами в `ui/` (ловит как отсутствующие ссылки вроде `icons.css`, так и забытые файлы). Проверка #8 переключена на `release.bat`.
- **CI и релизный smoke-тест (`.github/workflows/ci.yml`, `.github/workflows/release.yml`):** добавлен `ci.yml` на push/PR в `main`, а в `release.yml` перед публикацией релиза теперь обязательно запускается `Klever-win-x64.exe --startup-check` с проверкой `ExitCode == 0` и `PASS` в `startup.log`.
- **Windows DPAPI для Vault (`src/Security/Vault.cs`):** предсказуемый XOR-ключ в беспарольном режиме (`mode == 0`) заменён на нативный **Windows DPAPI** (`CryptProtectData` / `CryptUnprotectData` через `crypt32.dll` P/Invoke под `OperatingSystem.IsWindows()`, без новых NuGet-пакетов и с автоматической миграцией старых `vault.key`).
- **Укреплён `server/klever-sync-server.py`:** периодическая очистка просроченных записей `REGISTER_HITS`, безопасный разбор `Content-Length` с обработкой `ValueError` и ограничение размера `tokens.json` (`10 МБ`).
- **Укреплён `src/Core/AgentControl.cs`:** добавлен `CancellationTokenSource` таймаут (`10 с`) для асинхронного чтения HTTP-запросов.
- **Гигиена репозитория:** `realese.bat` переименован в `release.bat` (без `git tag -f` / `git push -f`, с `git status --porcelain`), добавлены `SECURITY.md`, правила `**/__pycache__/` / `*.pyc` / `*.log` в `.gitignore`, и документация по Caddy/Nginx TLS, SHA-256 и SmartScreen в `README.md`.
