> **Klever — A fast, lightweight, hyper-customizable Windows browser with an encrypted password & session vault, isolated containers, and zero telemetry.**

# Клевер — браузер для Windows (форк `zlUnO/klever-browser`, v1.0.27)

Быстрый портативный браузер для Windows 10/11 на базе **Microsoft WebView2** и **.NET 10** с акцентом на приватность, плавный интерфейс, встроенный VPN-роутер, зашифрованное хранилище паролей/сессий, рабочие пространства, режим чтения, AI-помощник и автообновление через GitHub Releases.

- **Репозиторий:** https://github.com/zlUnO/klever-browser
- **Релизы и загрузки:** https://github.com/zlUnO/klever-browser/releases/latest
- **Текущая версия:** `v1.0.27`
- **Платформа:** Windows 10 / 11 (x64, WebView2 Runtime)

<details>
<summary><b>Windows SmartScreen и проверка SHA-256</b></summary>

Поскольку сборка не подписана платным EV-сертификатом, Windows SmartScreen может показать предупреждение при первом запуске. Нажмите **«Подробнее» → «Выполнить в любом случае»**.

Для проверки целостности сравните хеш скачанного файла с `SHA256SUMS.txt` из релиза:
```powershell
Get-FileHash .\Klever-win-x64.exe -Algorithm SHA256
```
</details>

## Сравнение: оригинал (`dlsi13/klever-browser`) vs. форк (`zlUnO/klever-browser`)

| Возможность | Оригинал (`dlsi13`) | Форк (`zlUnO`, v1.0.27) |
|---|---|---|
| Темы и интерфейс | 7 классических тем, Normal / Game | + **«Матовый (тёмный)»** и **«Матовый (светлый)»**, автопереключение день/ночь, **вертикальные вкладки**, плавные GPU-анимации и карточки предпросмотра при наведении |
| Пароли, карты, TOTP, автозаполнение | Базовые настройки | Полное зашифрованное хранилище **AES-256-GCM + PBKDF2-SHA256 (310 000)** с генератором, 2FA/TOTP и автозаполнением |
| Сессии и вход по токену | Нет | Многоаккаунтные зашифрованные снимки сессий сайтов (`cookies` / `localStorage` / `sessionStorage` / токен) внутри `Profile/vault.bin` |
| Расширения | Базовая поддержка | Попапы, страницы настроек, закрепление на панели, установка из CRX/XPI/ZIP с защитой от zip-bomb |
| Встроенный VPN | Нет | Локальный VPN-роутер (только для браузера) с правилами маршрутизации и очисткой ресурсов |
| Защита / Shield / Отпечаток | Базовый фильтр | Единый `UpdateFilterListsAsync`, защита от трекинга, DoH, WebRTC и настройки отпечатка |
| Загрузки | Стандартные | Парковка скрытого `WebView2` (загрузки не обрываются при закрытии вкладки), защита от `COMException`, анимированные тосты |
| Продуктивность и медиа | Базовые вкладки | **Рабочие пространства**, **мини-плеер и PiP**, **режим чтения**, **AI-помощник** (Ollama / OpenAI API), **автосон вкладок** (`15 / 30 / 60 мин`) |
| Автообновление | Нет | Проверка **GitHub Releases** (`zlUnO/klever-browser`), потоковое скачивание, проверка **SHA-256**, безопасная замена `.exe` с `.bak` |
| Восстановление после сбоя | Пустой экран | Дружелюбная **карточка восстановления** (`CoreWebView2.ProcessFailed`) с перезагрузкой вкладки и возвратом сессии |

## Скриншоты

| Приветствие | Темы и каталог | Режим Game |
|---|---|---|
| ![Приветствие](docs/images/welcome.jpg) | ![Каталог](docs/images/catalog.jpg) | ![Game](docs/images/game.jpg) |

| Обычный режим | Защита Shield | Часы и виджеты |
|---|---|---|
| ![Обычный](docs/images/normal.jpg) | ![Shield](docs/images/shield.jpg) | ![Часы](docs/images/clock.jpg) |

## Обновления и публикация релизов

В **Настройках → Обновления** по умолчанию уже указан репозиторий **`zlUnO/klever-browser`**. Проверка выполняется в фоне через ~2.5 с после запуска и не мешает работе, если обновлений нет или отсутствует сеть.

В репозиторий встроен готовый workflow `.github/workflows/release.yml`:
1. Запушьте тег (например, `git tag v1.0.28 && git push --tags`).
2. GitHub Actions соберёт `Klever-win-x64.exe` на `windows-latest` (`.NET 10.0.x`, `--locked-mode`), посчитает `SHA256SUMS.txt` и опубликует релиз.

## Локальная сборка

```powershell
dotnet restore Klever.csproj -r win-x64 --locked-mode
dotnet publish Klever.csproj -c Release -r win-x64 --self-contained true --no-restore -o ./out
```

## Благодарности

Форк основан на оригинальном проекте [**dlsi13/klever-browser**](https://github.com/dlsi13/klever-browser).
