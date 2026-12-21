<div align="center">

<img src="ui/clover.ico" alt="Клевер логотип" width="84" height="84" />

# 🍀 Клевер (Klever Browser)

**Быстрый, приватный и по-настоящему кастомизируемый браузер для Windows на C# WinForms · `.NET 10` · `WebView2`**

Актуальная версия: **<!-- KLEVER_VERSION -->v3.0.0<!-- /KLEVER_VERSION -->** · Обновлено: <!-- KLEVER_DATE -->2026-12-21<!-- /KLEVER_DATE -->

<p>
  <a href="https://github.com/zlUnO/klever-browser/releases/latest"><img src="https://img.shields.io/github/v/release/zlUnO/klever-browser?style=for-the-badge&color=4ade80&labelColor=131620&label=Релиз" alt="Последний релиз" /></a>
  <a href="https://github.com/zlUnO/klever-browser/releases"><img src="https://img.shields.io/github/downloads/zlUnO/klever-browser/total?style=for-the-badge&color=38bdf8&labelColor=131620&label=Скачиваний" alt="Скачивания" /></a>
  <a href="https://github.com/zlUnO/klever-browser/stargazers"><img src="https://img.shields.io/github/stars/zlUnO/klever-browser?style=for-the-badge&color=fbbf24&labelColor=131620&label=Звёзды" alt="Звёзды" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/zlUnO/klever-browser?style=for-the-badge&color=a78bfa&labelColor=131620&label=Лицензия" alt="Лицензия" /></a>
</p>

<p>
  <a href="https://github.com/zlUnO/klever-browser/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/zlUnO/klever-browser/release.yml?style=flat-square&label=release.yml&color=22c55e" alt="release.yml" /></a>
  <a href="https://github.com/zlUnO/klever-browser/actions/workflows/validate-marketplace.yml"><img src="https://img.shields.io/github/actions/workflow/status/zlUnO/klever-browser/validate-marketplace.yml?style=flat-square&label=validate-marketplace.yml" alt="validate-marketplace.yml" /></a>
  <a href="https://zluno.github.io/klever-browser/"><img src="https://img.shields.io/github/actions/workflow/status/zlUnO/klever-browser/pages.yml?style=flat-square&label=GitHub%20Pages" alt="GitHub Pages" /></a>
  <img src="https://img.shields.io/badge/Платформа-Windows%2010%2F11%20x64-0ea5e9?style=flat-square" alt="Windows 10/11" />
  <img src="https://img.shields.io/badge/.NET-10.0-8b5cf6?style=flat-square" alt=".NET 10" />
  <img src="https://img.shields.io/badge/Движок-WebView2-06b6d4?style=flat-square" alt="WebView2" />
  <img src="https://img.shields.io/badge/UI--патч-~200%20КБ-10b981?style=flat-square" alt="Размер UI-патча" />
  <img src="https://img.shields.io/github/repo-size/zlUnO/klever-browser?style=flat-square&label=Репозиторий" alt="Размер репозитория" />
</p>

<p>
  <a href="https://github.com/zlUnO/klever-browser/releases/latest"><b>⬇️ Скачать последний релиз</b></a> ·
  <a href="marketplace/catalog.json"><b>🧩 Маркетплейс</b></a> ·
  <a href="https://zluno.github.io/klever-browser/"><b>🌐 Сайт (GitHub Pages)</b></a> ·
  <a href="https://github.com/zlUnO/klever-browser/issues/new?labels=bug"><b>🐞 Сообщить о баге</b></a> ·
  <a href="https://github.com/zlUnO/klever-browser/issues/new?labels=enhancement"><b>💡 Предложить идею</b></a>
</p>

</div>

---

## ✨ Возможности Клевера

- ❄️ **Флагманская тема «Зимняя сказка» + Adaptive Theme** — живой снегопад, гирлянда, снеговик и сани Санты в оболочке и прямо на сайтах с кэшированием палитр (`sessionStorage` + C# LRU-кэш) и GPU-ускорением без просадок FPS.
- ✍️ **Уникальное выделение текста и изображений** — прозрачный `::selection` без синей плашки, обводка по контуру букв (`-webkit-text-stroke` + `paint-order: stroke fill`), точные строчные рамки через `TreeWalker` и мягкий CSS-фоллбэк на выделениях длиннее 750 видимых символов.
- ⚡ **Мгновенные обновления** — горячие UI-патчи (`klever-ui-<VER>.zip`), бинарные дельта-патчи (`KLVDIFF1`) и полный `Klever-win-x64.exe` с проверкой SHA-256 и единым тёмным окном обновления.
- 🛡️ **Приватность и безопасность** — встроенный блокировщик рекламы и трекеров **Shield**, менеджер паролей **Vault + Passkeys**, контейнеры вкладок и аккуратные уведомления без блокировки интерфейса.
- 🔐 **Синхронизация без облака Google** — экспорт/импорт зашифрованного пакета `.klvsync` (AES-256-GCM) и поддержка собственного self-hosted sync-сервера.
- 🧩 **Маркетплейс расширений и тем** — 6 типов пакетов с автоматической проверкой в CI (`validate-marketplace.yml`).
- 🌍 **Переводчик и фокус** — перевод с 4-провайдерным fallback, **Focus Mode**, **Live Captions** и встроенные PDF-аннотации.

---

## 🔄 Сравнение режимов обновления

| Режим | Файл | Размер | Что обновляет | Время |
| :--- | :--- | :---: | :--- | :---: |
| **UI-патч** | `klever-ui-<VER>.zip` | ~200 КБ | Только интерфейс (`ui/*` → `Profile/ui-override`) | ~5–10 сек |
| **Дельта-патч** | `klever-delta-PREV-to-NEW.bin` | ~1–15 МБ | Патчит текущий `Klever-win-x64.exe` (`KLVDIFF1`) | ~15–30 сек |
| **Полный релиз** | `Klever-win-x64.exe` | ~117 МБ | Полная замена self-contained бинарника | ~1–2 мин |

---

## 📊 Активность и статистика

<p align="center">
  <img src="https://img.shields.io/github/last-commit/zlUnO/klever-browser?style=flat-square&label=Последний%20коммит&color=38bdf8" alt="Последний коммит" />
  <img src="https://img.shields.io/github/commit-activity/m/zlUnO/klever-browser?style=flat-square&label=Коммитов/мес&color=4ade80" alt="Активность коммитов" />
  <img src="https://img.shields.io/github/languages/top/zlUnO/klever-browser?style=flat-square&label=Основной%20язык&color=a78bfa" alt="Основной язык" />
  <img src="https://img.shields.io/github/release-date/zlUnO/klever-browser?style=flat-square&label=Дата%20релиза&color=fbbf24" alt="Дата релиза" />
</p>

<p align="center">
  <a href="https://star-history.com/#zlUnO/klever-browser&Date">
    <img src="https://api.star-history.com/svg?repos=zlUnO/klever-browser&type=Date&theme=dark" alt="Star History Chart" width="680" />
  </a>
</p>

---

## 🛠️ Справка и разработка

<details>
<summary><b>🚀 Быстрый старт</b></summary>

1. Скачайте `Klever-win-x64.exe` (portable) или `KleverSetup-x64.exe` со страницы [последнего релиза](https://github.com/zlUnO/klever-browser/releases/latest).
2. Запустите браузер — при наличии файла `portable.flag` рядом с exe профиль хранится локально в папке `Profile`.
3. Обновления проверяются автоматически и применяются в один клик (приоритет: UI-патч → дельта-патч → полный exe).

</details>

<details>
<summary><b>🧱 Сборка из исходников</b></summary>

Требуются **.NET 10 SDK** и **Windows 10/11 x64**.

```powershell
dotnet restore Klever.csproj -r win-x64 --locked-mode
dotnet publish Klever.csproj -c Release -r win-x64 --self-contained true --no-restore -o .\out
```

</details>

<details>
<summary><b>📦 Выпуск релиза через <code>release.bat</code></b></summary>

Запустите `release.bat` в корне проекта и введите строгую SemVer-версию (например `2.2.10`):

1. Автоматически обновляет `<Version>` в `Klever.csproj`, а также версию и дату в `README.md`.
2. Анализирует `git diff --name-only <last-tag>..HEAD`:
   - Если менялся **только `ui/`** → собирает быстрый `out\klever-ui-<VER>.zip` (~200 КБ), считает `SHA256SUMS.txt`, пушит с `[skip ci] [ui-only]` и публикует релиз через `gh CLI`.
   - Если менялся **`src/` или `Klever.csproj`** → предлагает локальную сборку `dotnet publish` + `tools/make_delta.py` + опциональный Inno Setup + публикацию через `gh CLI` (или отправку в GitHub Actions).
3. Для локальной публикации один раз установите GitHub CLI:
   ```powershell
   winget install GitHub.cli
   gh auth login
   ```

</details>

<details>
<summary><b>🗂️ Структура проекта</b></summary>

- `src/Core/` — точка входа, загрузка ресурсов (`Program.cs` с поддержкой `Profile/ui-override`), основное окно браузера (`Browser.cs`).
- `src/Features/` — `AdaptiveTheme.cs` (кэшируемая адаптивная/зимняя тема и выделение на сайтах), переводчик, Focus Mode, PDF.
- `src/Network/` — `Updater.cs` (UI-патчи, дельта-патчи `KLVDIFF1`, проверка SHA-256).
- `src/Security/` — Shield, Vault + Passkeys, `.klvsync`.
- `ui/` — HTML/CSS/JS оболочки браузера.
- `tools/` — генератор бинарных дельт `make_delta.py`.
- `.github/workflows/` — автоматическая сборка `release.yml`, валидация маркетплейса и публикация GitHub Pages.

</details>

---

## 📄 Документация и благодарности

- Подробный список изменений: **[RELEASE_NOTES.md](RELEASE_NOTES.md)** · **[CHANGELOG.md](CHANGELOG.md)**
- Политика конфиденциальности: **[PRIVACY.md](PRIVACY.md)**
- Лицензии сторонних компонентов: **[THIRD_PARTY.md](THIRD_PARTY.md)**

Спасибо всем, кто тестирует Клевер, присылает баг-репорты и помогает развивать проект! 🍀

## Безопасность, установка и self-hosted Sync
- **Инсталлятор `KleverSetup-x64.exe`** собирается на минорных релизах (`X.Y.0`). На патч-релизах (`X.Y.Z`) публикуются `Klever-win-x64.exe`, дельта-патч и `SHA256SUMS.txt`.
- **SmartScreen и проверка целостности:** бинарники пока без EV-подписи; сверяйте хэш по `SHA256SUMS.txt` (`Get-FileHash Klever-win-x64.exe -Algorithm SHA256`).
- **HTTPS для `server/klever-sync-server.py`:** запускайте сервер за reverse-proxy с TLS (например, **Caddy**: `sync.example.com { reverse_proxy 127.0.0.1:8787 }` или **Nginx** с Let's Encrypt).
- **Скрипт релиза:** `release.bat` (строгие теги без force-push).
