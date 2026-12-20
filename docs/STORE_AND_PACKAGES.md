# Публикация Клевера в WinGet, Scoop и Microsoft Store

## 1. WinGet (`microsoft/winget-pkgs`)
1. Выпустите релиз на GitHub с `KleverSetup-x64.exe` и `SHA256SUMS.txt`.
2. Подставьте реальный SHA-256 в `packaging/winget/zlUnO.Klever.installer.yaml`.
3. Проверьте манифест: `winget validate --manifest packaging\winget`.
4. Откройте PR в `microsoft/winget-pkgs` (или автоматизируйте через `wingetcreate submit`).

## 2. Scoop
1. Подставьте SHA-256 для `Klever-win-x64.exe` в `packaging/scoop/klever.json`.
2. Разместите файл в своём bucket-репозитории `bucket/klever.json`.
3. Пользователи смогут ставить браузер командой `scoop install klever`.

## 3. Microsoft Store (MSIX)
1. Подготовьте иконки `Assets\StoreLogo.png`, `Logo150.png`, `Logo44.png`.
2. Заполните Publisher в `packaging/msstore/AppxManifest.xml` значением из Partner Center.
3. Соберите пакет через `MakeAppx.exe pack`, подпишите сертификатом и загрузите в Microsoft Partner Center.
