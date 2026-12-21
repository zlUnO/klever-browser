<p align="center">
  <img src="docs/assets/hero-banner.svg" alt="Klever Browser" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/zlUnO/klever-browser/releases/latest"><img src="docs/assets/badge-win.svg" alt="Windows 10/11 x64" /></a>
  <a href="https://github.com/zlUnO/klever-browser/releases/latest"><img src="docs/assets/badge-delta.svg" alt="KLVDIFF1" /></a>
  <a href="SECURITY.md"><img src="docs/assets/badge-privacy.svg" alt="0 Telemetry" /></a>
  <a href="LICENSE"><img src="docs/assets/badge-license.svg" alt="Apache-2.0" /></a>
</p>

<p align="center">
  <a href="https://github.com/zlUnO/klever-browser/releases/latest"><strong>Скачать v3.2.0</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="https://zluno.github.io/klever-browser/">Сайт</a>
  &nbsp;&middot;&nbsp;
  <a href="marketplace/catalog.json">Маркетплейс</a>
  &nbsp;&middot;&nbsp;
  <a href="CHANGELOG.md">Changelog</a>
  &nbsp;&middot;&nbsp;
  <a href="SECURITY.md">Безопасность</a>
  &nbsp;&middot;&nbsp;
  <a href="docs/LAUNCH_POST.md">Тех-обзор</a>
</p>

---

<p align="center">
  <img src="docs/assets/card-vpn.svg" alt="Встроенный Xray / Sing-box и перехват VPN-ссылок" width="100%" />
</p>

<p align="center">
  <img src="docs/images/shield.jpg" alt="Shield и сетевой слой" width="49%" />
  <img src="docs/images/sidebar.jpg" alt="Боковая панель и инструменты" width="49%" />
</p>

<p align="center">
  <img src="docs/assets/card-ui.svg" alt="8 WebGL-шейдеров и единый минималистичный UI" width="100%" />
</p>

<p align="center">
  <img src="docs/images/contour.jpg" alt="Контурное выделение" width="49%" />
  <img src="docs/images/midnight.jpg" alt="Тема Midnight" width="49%" />
</p>
<p align="center">
  <img src="docs/images/sakura.jpg" alt="Тема Sakura" width="49%" />
  <img src="docs/images/game.jpg" alt="Игровая тема" width="49%" />
</p>

<p align="center">
  <img src="docs/assets/card-updates.svg" alt="Обновления KLVDIFF1 и виджеты в песочнице" width="100%" />
</p>

<p align="center">
  <img src="docs/images/clock.jpg" alt="Виджет часов" width="49%" />
  <img src="docs/images/widget-focus.jpg" alt="Виджет фокуса" width="49%" />
</p>

<p align="center">
  <img src="docs/assets/card-security.svg" alt="E2E-синхронизация, DPAPI, TOTP и CLI" width="100%" />
</p>

<p align="center">
  <img src="docs/images/catalog.jpg" alt="Каталог и маркетплейс" width="49%" />
  <img src="docs/images/menu.jpg" alt="Меню и управление" width="49%" />
</p>

---

## Что скачать

Все релизы публикуются в [**GitHub Releases**](https://github.com/zlUnO/klever-browser/releases/latest) вместе с `SHA256SUMS.txt`.

| Файл | Назначение |
| :--- | :--- |
| **`Klever-win-x64.exe`** | Self-contained portable-бинарник для Windows 10/11 x64 (установка не требуется) |
| **`KleverSetup-x64.exe`** | Установщик Inno Setup (публикуется на минорных релизах `X.Y.0`) |
| **`klever-delta-PREV-to-NEW.bin`** | Бинарная дельта `KLVDIFF1` (~330 КБ) |
| **`xray-win-x64.zip` / `sing-box-win-x64.zip`** | Опциональные VPN-ядра (качаются по желанию из панели VPN) |
| **`SHA256SUMS.txt`** | Контрольные суммы (проверяются в режиме fail-closed) |

---

## Быстрые команды (`>` в адресной строке и `--cli`)

```powershell
.\Klever-win-x64.exe --agent-port 9222
.\Klever-win-x64.exe --cli stats               # RAM и состояние всех вкладок
.\Klever-win-x64.exe --cli sleep <id>          # усыпить фоновую вкладку
.\Klever-win-x64.exe --cli reset-visuals <id>  # снять все __klv*-эффекты с сайта
.\Klever-win-x64.exe --cli vpn on              # включить/выключить роутинг
```

Палитра в адресной строке: `>шейдеры`, `>виджеты`, `>темы301`, `>звук`, `>задачи`, `>дефолт`, `>впн-буфер`, `>фильтры`, `>сброс`, `>спокойный`, `>fps`, `>json`, `>вставка`, `>pip`, `>md`, `>pdf`.

---

## Сборка из исходников

```powershell
dotnet restore Klever.csproj -r win-x64 --locked-mode
python tools/verify_klever.py
dotnet publish Klever.csproj -c Release -r win-x64 --self-contained true --no-restore -o .\out
```

---

<p align="center">
  <a href="SECURITY.md">SECURITY.md</a> &middot;
  <a href="PRIVACY.md">PRIVACY.md</a> &middot;
  <a href="RELEASE_NOTES.md">RELEASE_NOTES.md</a> &middot;
  <a href="CHANGELOG.md">CHANGELOG.md</a> &middot;
  <a href="LICENSE">Apache-2.0</a>
</p>
