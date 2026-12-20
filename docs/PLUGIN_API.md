# Klever Mod / Theme / Shader / Plugin API (`klever.mod.v1`)

Официальный безопасный формат модов для браузера Клевер. Произвольный нативный C#-код запрещён — поддерживаются только декларативные JSON-манифесты, CSS-темы, шейдеры, звуковые пакеты и ограниченные JS-скрипты с разрешениями.

## Типы пакетов
- **`theme`** — акцентные цвета, градиенты и пресет шейдера.
- **`shader`** — GPU-friendly CSS-эффект (`crt`, `vignette`, `grain`, `bloom`, `chromatic`, `paper`, `eyecare`).
- **`sound-pack`** — Web Audio пресет уведомлений и таймера Pomodoro (`permissions: ["audio"]`).
- **`plugin`** — лёгкий декларативный плагин (`permissions: ["css", "storage", "toast"]`).

## Пример манифеста
```json
{
  "id": "theme-midnight-glass",
  "type": "theme",
  "version": "1.0.0",
  "name": "Midnight Glass",
  "author": "Klever Team",
  "description": "Глубокий тёмный матовый стиль.",
  "accent": "#8774e1",
  "accent2": "#a78bfa",
  "shader": "vignette",
  "intensity": 30
}
```

## Поверхность `window.klever`
- `klever.apiVersion` → `"1.0"`
- `klever.theme.apply({ accent, accent2 })`
- `klever.shader.apply(shaderName, intensity)`
- `klever.toast(message)`
- `klever.storage.get(pluginId, key)` / `klever.storage.set(pluginId, key, value)`

## Как опубликовать мод в бесплатный маркетплейс
1. Сделайте Fork репозитория `zlUnO/klever-browser`.
2. Добавьте запись в `marketplace/catalog.json` (проходит проверку по `marketplace/schema.json`).
3. Откройте Pull Request — GitHub Actions автоматически проверит схему.
