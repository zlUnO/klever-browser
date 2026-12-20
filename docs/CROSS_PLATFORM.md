# Кроссплатформенная дорожная карта (Windows → macOS / Linux)

## Почему текущая версия работает только на Windows
- Оболочка использует **WinForms** (`System.Windows.Forms`) и нативный HWND-контрол **Microsoft Edge WebView2** (`Microsoft.Web.WebView2.WinForms`).
- Обе технологии привязаны к Win32 API и не запускаются нативно на macOS или Linux.

## Целевая архитектура для v2 (macOS / Linux / Windows)
1. **UI-слой (переиспользуется на ~90%)**:
   - Текущие `ui/*.html`, `ui/*.css`, `ui/*.js` (`i18n.js`, `marketplace.js`, `sync.js`, `v30.js`, `studio`) не зависят от WinForms и могут работать внутри любого WebView.
2. **Общий формат данных (100% совместимость)**:
   - `Profile/*.json` (вкладки, закладки, настройки, сайдбар, хоткеи)
   - `vault.bin` и `klever-sync-v1.bin` (`KSV1` + PBKDF2-SHA256 310 000 + AES-256-GCM)
   - `marketplace/catalog.json` и ссылки `klever-theme://`
3. **Варианты нативного хоста**:
   - **Tauri v2 (рекомендуется для лёгкого размера)**: системный WebKit (WKWebView на macOS, WebKitGTK на Linux, WebView2 на Windows), Rust-бэкенд для OAuth PKCE loopback и AES-256-GCM.
   - **Avalonia UI + CEF / WebView**: сохранение C#/.NET 10 кода (`GoogleSync.cs`, `Vpn.cs`, `Vault.cs`, `Shield.cs`) при замене только WinForms-слоя (`Browser.cs`, `ShellMenus.cs`).

## Этапы миграции
- **Этап 1**: вынести платформонезависимую бизнес-логику (`GoogleSync`, `Vault`, `Shield`, `HistoryImport`) в библиотеку `Klever.Core` (`net10.0`).
- **Этап 2**: определить интерфейс `IBrowserHost` для диалогов, контекстных меню и буфера обмена.
- **Этап 3**: реализовать прототип на Avalonia или Tauri v2 с импортом существующего `klever-sync-v1.bin`.
