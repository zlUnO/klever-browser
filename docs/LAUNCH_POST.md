# Как я сделал свой браузер для Windows на C# / WebView2 с дельта-патчами 330 КБ и роутингом Xray/Sing-box

Большинство «своих браузеров» на GitHub — это очередной Electron с одной новой темой.
Я пошёл другим путём: написал **[Клевер (Klever Browser)](https://github.com/zlUnO/klever-browser)** на **C# WinForms · `.NET 10` · `WebView2`**, заточенный под задачи, которых нет в Chrome/Edge/Opera из коробки.

## Что реально интересно внутри

1. **Обновления по бинарной дельте `KLVDIFF1` (~330 КБ вместо 120 МБ)**
   Вместо того чтобы каждый патч тащить весь self-contained EXE, релиз в GitHub Actions автоматически генерит дельта-файл `klever-delta-PREV-to-NEW.bin`. Клиент проверяет SHA-256 базы, применяет опкоды `COPY / DIFF / INSERT`, проверяет SHA-256 результата (fail-closed) и подменяет бинарник. Для чисто UI-правок есть ещё более лёгкий режим `ui-override` (~200 КБ).
2. **Роутинг Xray / Sing-box только для браузера + перехват любых VPN-ссылок**
   Никакого системного TUN: правила по доменам (`all / bypass / only`), пинг нод и автоперехват `happ://add/`, `v2raytun://import/`, `sing-box://`, `clash://`, `hiddify://`, `sub://` прямо с сайтов-навигаторов. Сами ядра `xray.exe` и `sing-box.exe` лежат отдельными опциональными архивами в релизе и скачиваются по желанию.
3. **Холодный старт -36% без переписывания движка**
   Фоновый прогрев встроенного CSS/JS-бандла параллельно с `CoreWebView2Environment.CreateAsync`, объединение бандла в 2 предсобранных буфера (`prefix`/`suffix`), перевод таймера в событийную модель `MutationObserver + rAF` и ослабление тяжёлых `backdrop-filter: blur(22–26px)`. Результат на `--startup-check`: `interface revealed` упал с **9.3 с до 4.6 с**.
4. **Контурное выделение, адаптивная тема, песочница виджетов и DPAPI**
   - Выделение текста без синей плашки (`-webkit-text-stroke` + `TreeWalker`).
   - Свои HTML/CSS/JS-виджеты в изолированном `<iframe sandbox="allow-scripts">`.
   - Локальные секреты (`vault.key`, sync-токен, AI API key) закрыты Windows **DPAPI** + `ZeroMemory`.
   - Loopback HTTP/CLI API (`Клевер.exe --cli stats|sleep|reset-visuals|...`) с проверкой `Host` против DNS rebinding.

Код открыт под **Apache-2.0**: https://github.com/zlUnO/klever-browser
Последний релиз: https://github.com/zlUnO/klever-browser/releases/latest
