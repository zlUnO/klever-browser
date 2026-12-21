## Клевер v3.0.1

### Масштабное обновление: 30+ новых функций, универсальный VPN-импорт, виджеты, темы, авто-фильтры и безопасность
- **Браузер по умолчанию в Windows (`src/Core/DefaultBrowser.cs`, `ui/v301.js`):**
  - Полная регистрация HKCU (`StartMenuInternet\KleverBrowser`, `URLAssociations` для `http`/`https`, `FileAssociations` для `.html`/`.htm`/`.shtml`/`.xhtml`/`.pdf`).
  - Ненавязчивый баннер при первом запуске («Сделать Клевер браузером по умолчанию?» / «Позже») + команда `>дефолт` и открытие `ms-settings:defaultapps`.
- **Универсальный VPN-импорт + опциональные ядра (`src/Network/Vpn.cs`, `src/Core/Tabs.cs`, `src/UI/ViewersV10.cs`, `.github/workflows/release.yml`):**
  - Автоматический перехват deep-link ссылок с сайтов-навигаторов прямо из браузера: `happ://add/`, `v2raytun://import/`, `v2rayng://`, `v2rayn://`, `shadowrocket://add/`, `sing-box://`, `clash://`, `clashmeta://`, `nekobox://`, `hiddify://import/`, `streisand://import/`, `klever://vpn/import`, `sub://` (base64) и прямые `vless://` / `vmess://` / `trojan://` / `ss://` / `hysteria2://` / `hy2://` / `tuic://` URI.
  - Загрузка `xray.exe` и `sing-box.exe` по желанию пользователя (`downloadCore` с защитой от Zip-Slip) — в релизе публикуются отдельными архивами `xray-win-x64.zip` и `sing-box-win-x64.zip`, не раздувая основной `Klever-win-x64.exe`.
- **Авто-обновление фильтров Shield через GitHub (`.github/workflows/update-filters.yml`, `src/Security/Shield.cs`):**
  - Еженедельный workflow автоматически обновляет `filters/easylist.txt`, `filters/ruadlist.txt`, `filters/rules.gz` и `filters/summary.json`.
  - В `FilterListSources` добавлены зеркала репозитория Klever + `AdGuard Base`, и фоновая автопроверка раз в 48 часов (`ScheduleAutoFilterUpdate`) + команда `>фильтры`.
- **Дизайн Obsidian v2 + 8 новых тем (`ui/v301.css`, `ui/v301.js`):**
  - Единые токены, читаемая иерархия, контрастные focus-кольца без визуального шума (`anti-ui-slop`).
  - 8 новых тем: **Obsidian Noir**, **Nordic Mist**, **Cyber Emerald**, **Espresso Warm**, **Slate Pro**, **Sakura Velvet**, **Ocean Abyss**, **Solar Paper**.
- **Кастомные виджеты главного экрана (`src/Features/V301PowerSuite.cs`, `ui/v301.js`):**
  - 6 встроенных виджетов: Часы и дата, Память и вкладки, Быстрая заметка, Помодоро, Калькулятор, Чек-лист.
  - Поддержка **собственных HTML/CSS/JS-виджетов** в изолированном `<iframe sandbox="allow-scripts">` + включение/выключение/удаление/экспорт JSON (`>виджеты`).
- **Динамические / игровые звуки интерфейса (`ui/v301.js`):**
  - Web Audio синтезатор (0 внешних файлов): 14 событий (`click`, `hover`, `tabOpen`, `tabClose`, `tabSwitch`, `toggleOn`, `toggleOff`, `bookmark`, `download`, `notify`, `error`, `focusStart`, `focusBreak`, `success`), 3 звуковых пака (**Soft**, **Mechanical**, **Cyber**), громкость и вкл/выкл (`>звук`).
- **30+ новых утилит и команд (`src/Features/V301PowerSuite.cs`, `src/Features/SmartSearch.cs`, `ui/v31.js`):**
  - `>дубликат`, `>закрыть справа`, `>закрыть другие`, `>заглушить остальные`, `>усыпить`, `>память`, `>md`, `>инкогнито`, `>автообновление`, `>pip`, `>слова`, `>вверх`, `>вниз`, `>вставка`, `>json`, `>fps`, `>pdf`, `>куки`, `>логи`, `>впн-буфер`, `>фильтры`, `>passkeys`, `>вернуть`, `>сброс`, `>спокойный`, `>виджеты`, `>темы301`, `>звук`, `>дефолт`.
- **Vault, TOTP и Passkeys (`src/Security/Vault.cs`):**
  - TOTP теперь понимает полные `otpauth://totp/...` URI (`algorithm=SHA1|SHA256|SHA512`, `digits=6|7|8`, `period=10..120`) с `ZeroMemory` на декодированный ключ.
  - Проверка готовности Windows Hello / WebAuthn Passkeys (`>passkeys`).
- **Видео / Smooth / DRM (`src/Features/VideoPerf.cs`):**
  - Добавлен флаг `--enable-hardware-overlays=single-fullscreen`, Widevine/PlayReady EME DRM явно сохранён на уровне WebView2 Edge Runtime, добавлен живой FPS / dropped-frames оверлей (`>fps`).
- **Безопасность и Bug Bounty (`SECURITY.md`, `.github/ISSUE_TEMPLATE/security_report.yml`, `tools/security_check.py`, `tools/verify_klever.py`):**
  - Добавлена политика Bug Bounty / Hall of Fame, шаблон security-отчётов и автоматический статический сканер `tools/security_check.py` (подключён в `verify_klever.py` как проверка #10).
  - Исправлен путь `startup.log` в `.github/workflows/release.yml` (`Klever-launch-check-<guid>`).

### Важные честные заметки по инфраструктуре
- **Свой форк Chromium/Blink:** полная C++-сборка собственного форка требует 100+ ГБ диска и отдельной команды поддержки патчей безопасности; текущая архитектура Клевера расширяет движок поверх WebView2 через `AdditionalBrowserArguments`, перехват `klever://` и нативный Shield/MV3-слой.
- **Внешний аудит безопасности:** добавлены автоматизированный статический аудит (`tools/security_check.py`), `SECURITY.md` и шаблон Private Reporting для сообщества.
