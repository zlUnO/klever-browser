<p align="center">
  <img src="docs/assets/hero-banner.svg" alt="Klever Browser — инженерный браузер для Windows" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/zlUnO/klever-browser/releases/latest"><img src="docs/assets/badge-win.svg" alt="Windows 10/11 x64" /></a>
  <a href="https://github.com/zlUnO/klever-browser/releases/latest"><img src="docs/assets/badge-delta.svg" alt="Бинарная дельта KLVDIFF1" /></a>
  <a href="SECURITY.md"><img src="docs/assets/badge-privacy.svg" alt="Zero Telemetry" /></a>
  <a href="LICENSE"><img src="docs/assets/badge-license.svg" alt="Apache-2.0" /></a>
</p>

<p align="center">
  <a href="https://github.com/zlUnO/klever-browser/releases/latest"><strong>Скачать v3.1.0</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="https://zluno.github.io/klever-browser/">Сайт</a>
  &nbsp;&middot;&nbsp;
  <a href="marketplace/catalog.json">Маркетплейс</a>
  &nbsp;&middot;&nbsp;
  <a href="CHANGELOG.md">Changelog</a>
  &nbsp;&middot;&nbsp;
  <a href="SECURITY.md">Безопасность</a>
  &nbsp;&middot;&nbsp;
  <a href="https://github.com/zlUnO/klever-browser/issues/new/choose">Баг / Идея</a>
</p>

<br/>

> **Почему Клевер, а не очередной форк Chrome:** в этом README нет списка «у нас есть история, закладки и инкогнито». Ниже — только то, чего нет в Chrome, Edge и Opera из коробки.

---

## Чем Клевер реально отличается

<table>
  <tr>
    <td width="52%" valign="top">
      <img src="docs/assets/ico-vpn.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp;<strong>Встроенный роутинг Xray / Sing-box + перехват любых VPN-ссылок</strong><br/><br/>
      Поддерживает прямую маршрутизацию <strong>только для браузера</strong> (без системного TUN): правила по доменам (<code>all</code> / <code>bypass</code> / <code>only</code>), пинг нод и выбор лучшей.<br/><br/>
      Нажимаешь «Подключить» на сайте-навигаторе — Клевер сам перехватывает и импортирует:<br/>
      <code>happ://add/</code>, <code>v2raytun://import/</code>, <code>v2rayng://</code>, <code>shadowrocket://add/</code>, <code>sing-box://</code>, <code>clash://</code>, <code>clashmeta://</code>, <code>nekobox://</code>, <code>hiddify://import/</code>, <code>streisand://import/</code>, <code>sub://</code> и прямые <code>vless://</code> / <code>vmess://</code> / <code>trojan://</code> / <code>ss://</code> / <code>hy2://</code> / <code>tuic://</code>.<br/><br/>
      Ядра <code>xray.exe</code> и <code>sing-box.exe</code> публикуются отдельными архивами и скачиваются по желанию из панели VPN (с проверкой Zip-Slip), не раздувая основной EXE.
    </td>
    <td width="48%" align="center" valign="middle">
      <img src="docs/images/shield.jpg" alt="Защита и сетевой слой Клевера" width="100%" />
      <sub>Shield + сетевой контроль и правила по доменам</sub>
    </td>
  </tr>
  <tr>
    <td width="52%" valign="top">
      <img src="docs/assets/ico-selection.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp;<strong>Контурное выделение текста без синей плашки</strong><br/><br/>
      Прозрачный <code>::selection</code> заменяется на аккуратную обводку по контуру букв (<code>-webkit-text-stroke</code> + <code>paint-order: stroke fill</code>) и точные строчные рамки через <code>TreeWalker</code> с мягким CSS-фоллбэком на длинных выделениях (&gt;750 видимых символов).<br/><br/>
      Одна команда <code>&gt;сброс</code> в адресной строке мгновенно снимает все визуальные эффекты на любом конкретном сайте.
    </td>
    <td width="48%" align="center" valign="middle">
      <img src="docs/images/contour.jpg" alt="Контурное выделение текста в Клевере" width="100%" />
      <sub>Контурное выделение букв без заливки</sub>
    </td>
  </tr>
  <tr>
    <td width="52%" valign="top">
      <img src="docs/assets/ico-winter.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp;<strong>Адаптивная тема + живые пресеты и 8 тем Obsidian v2</strong><br/><br/>
      Клевер вытягивает доминирующую палитру открытого сайта (кэш <code>sessionStorage</code> + C# LRU) и подкрашивает оболочку и заголовок окна Windows.<br/><br/>
      Поверх этого — сезонная «Зимняя сказка», Sakura, Midnight, Game-стиль и 8 строгих тем <code>v3.0.1</code>: <code>Obsidian Noir</code>, <code>Nordic Mist</code>, <code>Cyber Emerald</code>, <code>Espresso Warm</code>, <code>Slate Pro</code>, <code>Sakura Velvet</code>, <code>Ocean Abyss</code>, <code>Solar Paper</code>.
    </td>
    <td width="48%" align="center" valign="middle">
      <img src="docs/images/midnight.jpg" alt="Тема Midnight" width="49%" />
      <img src="docs/images/sakura.jpg" alt="Тема Sakura" width="49%" />
      <br/><br/>
      <img src="docs/images/game.jpg" alt="Игровая тема" width="49%" />
      <img src="docs/images/normal.jpg" alt="Чистый режим" width="49%" />
      <sub>Midnight / Sakura / Game / Чистый режим</sub>
    </td>
  </tr>
  <tr>
    <td width="52%" valign="top">
      <img src="docs/assets/ico-widgets.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp;<strong>Виджеты главного экрана + свои HTML/CSS/JS в песочнице</strong><br/><br/>
      На новой вкладке собирается собственный компактный дашборд: часы, живой счётчик вкладок/RAM, быстрые заметки, Помодоро с кольцом прогресса, калькулятор и чек-лист.<br/><br/>
      Плюс редактор <strong>кастомных HTML/CSS/JS-виджетов</strong>, каждый из которых изолирован в <code>&lt;iframe sandbox="allow-scripts"&gt;</code> (без доступа к IPC оболочки). Экспорт и бэкап в JSON одной кнопкой.
    </td>
    <td width="48%" align="center" valign="middle">
      <img src="docs/images/clock.jpg" alt="Виджет часов" width="49%" />
      <img src="docs/images/widget-focus.jpg" alt="Виджет фокуса" width="49%" />
      <br/><br/>
      <img src="docs/images/widget-week.jpg" alt="Виджет недели" width="100%" />
      <sub>Встроенные виджеты и фокус-карточки</sub>
    </td>
  </tr>
  <tr>
    <td width="52%" valign="top">
      <img src="docs/assets/ico-delta.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp;<strong>Трёхрежимные обновления: UI-патч (~200 КБ), KLVDIFF1 (~330 КБ), EXE</strong><br/><br/>
      Вместо постоянного скачивания 120 МБ при каждом патче Клевер выбирает самый лёгкий вариант: горячий архив интерфейса в <code>Profile/ui-override</code>, бинарная дельта <code>KLVDIFF1</code> с проверкой SHA-256 до и после, или полный EXE.<br/><br/>
      Проверка хэшей работает строго в режиме <strong>fail-closed</strong>: без валидного <code>SHA256SUMS.txt</code> установка отменяется.
    </td>
    <td width="48%" align="center" valign="middle">
      <img src="docs/images/catalog.jpg" alt="Каталог и маркетплейс Клевера" width="100%" />
      <sub>Каталог расширений и тем с CI-валидацией</sub>
    </td>
  </tr>
  <tr>
    <td width="52%" valign="top">
      <img src="docs/assets/ico-cli.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp;<strong>Локальный AI / MCP API и палитра команд <code>&gt;</code></strong><br/><br/>
      Встроенный loopback-сервер (<code>127.0.0.1</code>, bearer-токен, проверка <code>Host</code> против DNS rebinding) для автоматизации и AI-агентов (Codex, Claude Code, Antigravity), плюс полноценный <code>Клевер.exe --cli</code> с выводом в терминал.<br/><br/>
      В адресной строке работает <strong>35+ мгновенных команд</strong>: <code>&gt;сброс</code>, <code>&gt;виджеты</code>, <code>&gt;звук</code>, <code>&gt;усыпить</code>, <code>&gt;память</code>, <code>&gt;fps</code>, <code>&gt;json</code>, <code>&gt;вставка</code>, <code>&gt;md</code>, <code>&gt;впн-буфер</code>, <code>&gt;фильтры</code>, <code>&gt;дефолт</code>.
    </td>
    <td width="48%" align="center" valign="middle">
      <img src="docs/images/sidebar.jpg" alt="Боковая панель и инструменты" width="100%" />
      <sub>Веб-панели, вертикальная навигация и инструменты</sub>
    </td>
  </tr>
  <tr>
    <td width="52%" valign="top">
      <img src="docs/assets/ico-sync.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp;<strong>E2E-синхронизация без корпоративного облака + DPAPI</strong><br/><br/>
      Зашифрованные пакеты <code>.klvsync</code> (AES-256-GCM, PBKDF2-SHA256 310 000 итераций) и свой лёгкий <code>server/klever-sync-server.py</code> с защитой от угона аккаунта, блокировками и rate-limit.<br/><br/>
      Все локальные секреты (<code>vault.key</code>, <code>profile-sync.json</code>, <code>ai.json</code>) на Windows прикрыты нативным <strong>DPAPI</strong> с занулением буферов <code>ZeroMemory</code>. Встроенный TOTP понимает полные <code>otpauth://totp/...</code> URI (SHA1/256/512, 6–8 цифр).
    </td>
    <td width="48%" align="center" valign="middle">
      <img src="docs/images/menu.jpg" alt="Меню и управление" width="100%" />
      <sub>Быстрый доступ ко всем модулям безопасности</sub>
    </td>
  </tr>
  <tr>
    <td width="52%" valign="top">
      <img src="docs/assets/ico-sound.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp;<strong>Процедурный Web Audio звуковой движок</strong><br/><br/>
      14 звуковых событий интерфейса без единого MP3-файла: клик, ховер, открытие/закрытие/переключение вкладок, тогглы, закладки, загрузки, фокус-таймер, ошибки.<br/><br/>
      Три готовых пака (<strong>Soft</strong>, <strong>Mechanical</strong>, <strong>Cyber</strong>), ползунок громкости и мгновенный мьют через <code>&gt;звук</code>.
    </td>
    <td width="48%" align="center" valign="middle">
      <img src="docs/images/game-forms.jpg" alt="Игровые формы и UI" width="100%" />
      <sub>Кастомная геометрия и динамический отклик</sub>
    </td>
  </tr>
</table>

---

## Что скачать

Все файлы публикуются в [**GitHub Releases**](https://github.com/zlUnO/klever-browser/releases/latest) вместе с `SHA256SUMS.txt`.

| Файл | Размер (v3.1.0) | Назначение |
| :--- | :---: | :--- |
| **`Klever-win-x64.exe`** | `117.15 МБ` | Self-contained portable-бинарник для Windows 10/11 x64 |
| **`klever-delta-3.0.0-to-3.0.1.bin`** | `0.33 МБ` | Бинарный патч с предыдущей версии (`KLVDIFF1`) |
| **`xray-win-x64.zip`** | `15.92 МБ` | Опциональное ядро Xray (качается из панели VPN по желанию) |
| **`sing-box-win-x64.zip`** | `29.97 МБ` | Опциональное ядро Sing-box (качается из панели VPN по желанию) |
| **`SHA256SUMS.txt`** | `<1 КБ` | Контрольные суммы для ручной и fail-closed проверки |

> **Портативный режим:** создайте пустой файл `portable.flag` рядом с `Klever-win-x64.exe` — весь профиль, кэш и настройки будут храниться локально в папке `Profile`.
> **Windows SmartScreen:** релизы пока не имеют EV/Authenticode-подписи; проверяйте хэш по `SHA256SUMS.txt` перед первым запуском.

---

## CLI и автоматизация

Запуск с локальным API:

```powershell
.\Klever-win-x64.exe --agent-port 9222
```

Команды (работают прямо из терминала благодаря `AttachConsole`):

```powershell
.\Klever-win-x64.exe --cli status               # версия, вкладки, VPN
.\Klever-win-x64.exe --cli stats                # RAM процесса и состояние всех вкладок
.\Klever-win-x64.exe --cli sleep <id>           # усыпить вкладку для экономии памяти
.\Klever-win-x64.exe --cli reload <id>          # перезагрузить вкладку
.\Klever-win-x64.exe --cli reset-visuals <id>   # снять все __klv*-эффекты с сайта
.\Klever-win-x64.exe --cli open https://...     # открыть URL
.\Klever-win-x64.exe --cli screenshot <id>      # PNG-снимок в base64
.\Klever-win-x64.exe --cli vpn on               # включить/выключить роутинг
```

---

## Сборка из исходников

Требуются **.NET 10 SDK** и **Windows 10/11 x64**.

```powershell
dotnet restore Klever.csproj -r win-x64 --locked-mode
python tools/verify_klever.py
dotnet publish Klever.csproj -c Release -r win-x64 --self-contained true --no-restore -o .\out
```

Полная проверка перед релизом (встроенная в CI):
- `tools/verify_klever.py` — баланс скобок, проверка `styles[]`/`scripts[]` против `ui/`, `node --check`, CSS, YAML, `py_compile` (`tools/` + `server/`).
- `tools/security_check.py` — поиск SSL-байпасов, `--disable-web-security`, захардкоженных токенов и утечек в query string.
- `Klever-win-x64.exe --startup-check <guid>` — реальный дымовой тест холодного старта с проверкой `PASS` в `startup.log`.
- `.github/workflows/update-filters.yml` — еженедельное автообновление EasyList + RuAdList + `filters/rules.gz`.

---

## Архитектура

```text
src/
  Core/      Program.cs, Browser.cs, Tabs.cs, Containers.cs, Memory.cs,
             DefaultBrowser.cs, AgentControl.cs, Startup.cs
  Features/  V301PowerSuite.cs, AdaptiveTheme.cs, SmartSearch.cs,
             Translator.cs, VideoPerf.cs, AiAssistant.cs, BookmarksBackup.cs
  Network/   Vpn.cs (Xray/Sing-box + deep-link importer), Updater.cs,
             DeltaPatcher.cs, Downloads.cs, Extensions.cs
  Security/  Shield.cs, Vault.cs (DPAPI + AES-GCM + TOTP), Privacy.cs,
             Fingerprint.cs, VaultSessions.cs
  Sync/      ProfileSync.cs (.klvsync E2E)
  UI/        KleverPopups.cs (нативные DWM-попапы), FocusMode.cs, ViewersV10.cs
ui/          HTML/CSS/JS оболочки (Obsidian v2, 8 тем v3.0.1, виджеты, звуки)
filters/     EasyList + RuAdList + rules.gz (автообновление по расписанию)
server/      klever-sync-server.py (self-hosted E2E sync без зависимостей)
tools/       verify_klever.py, security_check.py, make_delta.py, release_helper.ps1
```

---

## Безопасность и документы

- Политика раскрытия и Bug Bounty: **[SECURITY.md](SECURITY.md)**
- Руководство пользователя: **[docs/GUIDE.md](docs/GUIDE.md)**
- Приватность: **[PRIVACY.md](PRIVACY.md)**
- Список изменений: **[RELEASE_NOTES.md](RELEASE_NOTES.md)** &middot; **[CHANGELOG.md](CHANGELOG.md)**
- Лицензии: **[LICENSE](LICENSE)** (Apache-2.0) &middot; **[THIRD_PARTY.md](THIRD_PARTY.md)**

---

<p align="center">
  <a href="https://star-history.com/#zlUnO/klever-browser&Date">
    <img src="https://api.star-history.com/svg?repos=zlUnO/klever-browser&type=Date&theme=dark" alt="Star History" width="640" />
  </a>
</p>
