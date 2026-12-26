"use strict";

/* Klever — Appearance & Themes */

const themes = [
 ["Сумерки", "dusk", "#ffc093", "#f48276", "#ffb483", "#ff705c"],
 ["Чаща", "stag", "#d2eaff", "#71abc9", "#bee7ff", "#4997ce"],
 ["Лагуна", "bay", "#c9ff85", "#14e2c5", "#a6ff00", "#00eec9"],
 ["Сакура", "blossom", "#ffe0e4", "#f69fbc", "#ffd3df", "#f58dae"],
 ["Маяк", "coast", "#ffe297", "#ff826f", "#ff3737", "#ffb51e"],
 ["Полночь", "midnight", "#96ceff", "#406aff", "#65baff", "#2956ff"],
 ["Сияние", "aurora", "#90ffb5", "#20d9b4", "#00ff91", "#4b8aff"],
 ["Матовый (тёмный)", "tgweb", "#8774e1", "#b6a4ff", "#9c87f5", "#c084fc"],
 ["Матовый (светлый)", "tgweb-light", "#7b61ff", "#a78bfa", "#7c3aed", "#a855f7"],
 ["Адаптивная", "adaptive", "#8774e1", "#b6a4ff", "#9c87f5", "#c084fc"],
 ["Зимняя сказка", "winter", "#8ae8ff", "#ffd875", "#38bdf8", "#f4f9ff"],
 ["Обсидиан Минимал", "obsidian-minimal", "#aaffd8", "#ffb95f", "#6ee7b7", "#ee9800"],
 ["Тёплый шёлк", "warm-silk", "#ffb95f", "#ffead5", "#ee9800", "#d49b63"],
 ["Северное стекло", "nordic-glass", "#6ee7b7", "#88c0d0", "#38bdf8", "#aaffd8"],
 ["Мятный кибер", "mint-cyber", "#aaffd8", "#34d399", "#00ff9d", "#10b981"]
];

let section = "themes";
let photoUrl = "";
let displayed = "";
let pendingArt = 0;
let artReady = Promise.resolve();
let pendingReveal = false;

const styleSections = [
 ["themes", "Темы"],
 ["walls", "Обои"],
 ["edges", "Контур"],
 ["clock", "Виджеты"],
 ["details", "Детали"]
];

const styleFonts = {
 manrope: "Manrope",
 system: '"Segoe UI Variable","Segoe UI"',
 tech: "Bahnschrift",
 classic: "Georgia"
};

const styleShapes = {
 soft: "28%",
 square: "9%",
 circle: "50%"
};

const styleThemeFiles = new Set(themes.map(t => t[1]));

const styleScenes = new Set([
 "auto",
 "gradient",
 "photo",
 ...styleThemeFiles
]);

let styleLayoutFrame = 0;
let styleTabsFrame = 0;
let styleResetTimer = 0;
let styleResetUntil = 0;
let styleLastSection = "";
let styleLastMode = null;
let styleLastCompact = null;
let styleCurrentArt = "";
let styleLoadingArt = "";

const styleScrollPositions = new Map();

/* Проверка настроек */

function styleClamp(value, min, max, fallback) {
 const n = Number(value);

 return Number.isFinite(n)
  ? Math.max(min, Math.min(max, n))
  : fallback;
}

function styleColor(value, fallback) {
 return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
  ? value
  : fallback;
}

function styleThemeIndex(value) {
 const index = Number(value);

 return Number.isInteger(index) && themes[index]
  ? index
  : 0;
}

function styleScene(value) {
 return styleScenes.has(value) ? value : "auto";
}

function stylePercent(value, fallback = 0) {
 return styleClamp(value, 0, 100, fallback) / 100;
}

function styleClone(value) {
 if (value === undefined) return undefined;

 if (typeof structuredClone === "function") {
  return structuredClone(value);
 }

 return JSON.parse(JSON.stringify(value));
}

function styleHasWallpaper() {
 return typeof wallpaper !== "undefined" && !!wallpaper;
}

/* Загрузка и миграция настроек */

function loadStyle(options) {
 const source = options && typeof options === "object"
  ? options
  : {};

 const data = {
  ...styleClone(defaults),
  ...source
 };

 const version = Number(source.version) || 0;

 if (version < 2) {
  data.theme = [0, 5, 2, 3, 4, 1, 0][source.theme] ?? 0;
  data.customColors = source.theme === 6;

  data.scene = source.gradient || data.customColors
   ? "gradient"
   : styleHasWallpaper()
    ? "photo"
    : "auto";

  delete data.gradient;
 }

 if (version < 3 && data.font === "system") {
  data.font = "manrope";
 }

 if (version < 4) {
  data.labels = false;
 }

 delete data.tabNames;

 data.version = 6;

 data.theme = styleThemeIndex(data.theme);
 data.scene = styleScene(data.scene);

 if (!Object.hasOwn(styleFonts, data.font)) {
  data.font = "manrope";
 }

 if (!Object.hasOwn(styleShapes, data.shape)) {
  data.shape = "soft";
 }

 if (!["up", "center", "down"].includes(data.align)) {
  data.align = "center";
 }

 if (!source.tileForm) {
  data.tileForm = ({
   circle: "pill",
   square: "square"
  })[data.shape] || (data.game ? "cut" : "soft");
 }

 const current = themes[data.theme];

 data.a = styleColor(data.a, current[2]);
 data.b = styleColor(data.b, current[3]);

 data.dim = styleClamp(data.dim, 0, 85, 20);
 data.opacity = styleClamp(data.opacity, 35, 95, 65);
 data.glow = styleClamp(data.glow, 0, 100, 45);
 data.tileSize = styleClamp(data.tileSize, 42, 70, 56);

 if (!data.outlines || typeof data.outlines !== "object" || Array.isArray(data.outlines)) {
  data.outlines = {};
 }

 const paired = themes.findIndex(t => t[1] === data.scene);

 if (data.linkPalette && paired >= 0 && !data.customColors) {
  data.theme = paired;
  data.scene = "auto";
 }

 if (!styleHasWallpaper() && data.scene === "photo") {
  data.scene = "auto";
 }

 try {
  const compact = localStorage.getItem("klever_compact");

  if (compact === "1" || compact === "0") {
   data.compact = compact === "1";
  }
 } catch {}

 return data;
}

/* Планирование пересчёта интерфейса */

function styleScheduleLayout() {
 if (styleLayoutFrame) return;

 styleLayoutFrame = requestAnimationFrame(() => {
  styleLayoutFrame = 0;

  if (typeof layout === "function") layout();
 });
}

function styleScheduleTabs() {
 if (styleTabsFrame) return;

 styleTabsFrame = requestAnimationFrame(() => {
  styleTabsFrame = 0;

  if (typeof fitTabs === "function") fitTabs();
 });
}

/* Работа с обоями */

function styleArtUrl(key) {
 if (key === "photo") return photoUrl || "";

 if (
  key === "gradient" ||
  key === "tgweb" ||
  key === "tgweb-light" ||
  key === "adaptive" ||
  key === "winter" ||
  key === "obsidian-minimal" ||
  key === "warm-silk" ||
  key === "nordic-glass" ||
  key === "mint-cyber"
 ) {
  return "";
 }

 return styleThemeFiles.has(key) ? `${key}.jpg` : "";
}

function styleRemoveArt(layer) {
 for (const img of layer.querySelectorAll(":scope > img")) {
  img.remove();
 }
}

function styleArtAnimationAllowed() {
 return document.body.classList.contains("mounted") &&
  !p.eco &&
  !p.game &&
  p.motion !== false &&
  !matchMedia("(prefers-reduced-motion: reduce)").matches &&
  (typeof animateUI !== "function" || animateUI());
}

function chooseArt(key) {
 const layer = document.getElementById("wall");

 if (!layer) return;

 const url = styleArtUrl(key);

 if (
  url === styleLoadingArt &&
  url &&
  displayed === url
 ) return;

 if (
  url &&
  url === styleCurrentArt &&
  layer.querySelector(":scope > img")
 ) {
  if (styleLoadingArt) {
   pendingArt++;
   styleLoadingArt = "";
   artReady = Promise.resolve();
  }

  displayed = url;
  return;
 }

 if (
  !url &&
  !styleCurrentArt &&
  !styleLoadingArt &&
  !layer.querySelector(":scope > img")
 ) {
  displayed = "";
  return;
 }

 const token = ++pendingArt;

 displayed = url;
 styleLoadingArt = url;

 if (!url) {
  styleCurrentArt = "";
  styleLoadingArt = "";

  styleRemoveArt(layer);

  document.documentElement.style.removeProperty("--wp-dominant");

  artReady = Promise.resolve();

  return;
 }

 const image = new Image();

 image.alt = "";
 image.decoding = "async";
 image.draggable = false;

 image.setAttribute("aria-hidden", "true");

 if ("fetchPriority" in image) {
  image.fetchPriority = "high";
 }

 image.src = url;

 artReady = image.decode().then(() => {
  if (token !== pendingArt) return;

  const oldImages = [...layer.querySelectorAll(":scope > img")];
  const liveVideo = layer.querySelector("#liveWall");

  if (liveVideo) {
   layer.insertBefore(image, liveVideo);
  } else {
   layer.append(image);
  }

  oldImages.forEach(old => old.remove());

  styleCurrentArt = url;
  styleLoadingArt = "";
  displayed = url;

  if (styleArtAnimationAllowed() && typeof image.animate === "function") {
   image.animate(
    [
     { opacity: .72 },
     { opacity: 1 }
    ],
    {
     duration: 240,
     easing: "cubic-bezier(.22,1,.36,1)"
    }
   );
  }

 }).catch(() => {
  if (token !== pendingArt) return;

  displayed = styleCurrentArt;
  styleLoadingArt = "";

  if (typeof toast === "function") {
   toast("Не удалось загрузить обои. Предыдущий фон сохранён");
  }
 });
}

/* Палитра */

function pairColors(t) {
 const theme = t || themes[0];

 return p.game
  ? [theme[4], theme[5]]
  : [theme[2], theme[3]];
}

function styleSetProperty(style, key, value) {
 const name = "--" + key;
 const text = String(value);

 if (style.getPropertyValue(name) !== text) {
  style.setProperty(name, text);
 }
}

function styleSetDataset(element, key, value) {
 const text = String(value);

 if (element.dataset[key] !== text) {
  element.dataset[key] = text;
 }
}

function styleSetVisible(element, visible) {
 if (!element) return;

 const hidden = !visible;

 if (element.hidden !== hidden) {
  element.hidden = hidden;
 }

 if (hidden) {
  if (element.style.getPropertyValue("display") !== "none") {
   element.style.setProperty("display", "none", "important");
   element.dataset.styleHidden = "1";
  }
 } else if (element.dataset.styleHidden === "1") {
  element.style.removeProperty("display");
  delete element.dataset.styleHidden;
 }
}

function styleSyncCompact() {
 const compact = !!p.compact;

 if (styleLastCompact === compact) {
  if (typeof syncCompactButtons === "function") {
   syncCompactButtons();
  }

  return;
 }

 styleLastCompact = compact;

 try {
  localStorage.setItem("klever_compact", compact ? "1" : "0");
 } catch {}

 if (typeof syncCompactButtons === "function") {
  syncCompactButtons();
 }
}

/* Применение оформления */

function appearance() {
 p.theme = styleThemeIndex(p.theme);

 const theme = themes[p.theme];
 if (typeof send === "function") { send("adaptiveTheme", { enabled: theme[1] === "adaptive" }); send("winterSiteTheme", { active: theme[1] === "winter", enabled: localStorage.getItem("klever.winterSites") !== "0" }); }
 const colors = pairColors(theme);

 const a = p.customColors
  ? styleColor(p.a, colors[0])
  : colors[0];

 const b = p.customColors
  ? styleColor(p.b, colors[1])
  : colors[1];

 const body = document.body;
 const style = document.documentElement.style;

 const scene = p.scene === "auto" || !styleScenes.has(p.scene)
  ? theme[1]
  : p.scene;

 const values = {
  a,
  b,
  dimness: styleClamp(p.dim, 0, 85, 20) / 100,
  glass: styleClamp(p.opacity, 35, 95, 65) / 100,
  glow: p.eco ? 0 : stylePercent(p.glow, 45),
  size: `${styleClamp(p.tileSize, 42, 70, 56)}px`,
  round: styleShapes[p.shape] || styleShapes.soft,
  letter: styleFonts[p.font] || styleFonts.manrope
 };

 for (const [key, value] of Object.entries(values)) {
  styleSetProperty(style, key, value);
 }

 const classes = {
  compact: !!p.compact,
  norail: !p.sidebar,
  gradient: scene === "gradient",
  still: !p.motion || !!p.eco,
  game: !!p.game,
  eco: !!p.eco,
  plain: !p.labels
 };

 for (const [key, value] of Object.entries(classes)) {
  if (body.classList.contains(key) !== value) {
   body.classList.toggle(key, value);
  }
 }

 styleSetDataset(body, "align", p.align || "center");
 styleSetDataset(body, "shape", p.shape || "soft");
 styleSetDataset(body, "font", p.font || "manrope");
 styleSetDataset(body, "theme", p.customColors ? "custom" : theme[1]);
 styleSetDataset(body, "scene", scene);

 const rail = document.getElementById("rail");

 if (rail) {
  const railChanged = rail.inert !== !p.sidebar;

  if (
   railChanged &&
   body.classList.contains("mounted") &&
   typeof slideLayout === "function"
  ) {
   slideLayout();
  }

  rail.inert = !p.sidebar;
 }

 styleSyncCompact();

 styleSetVisible(document.getElementById("clock"), !!p.clock);
 styleSetVisible(document.querySelector("#start h1"), !!p.logo);
 styleSetVisible(document.getElementById("shortcuts"), !!p.links);

 if (typeof updateClockStyle === "function") {
  updateClockStyle();
 }

 const engine = document.getElementById("engine");

 if (engine && engine.current !== p.engine) {
  engine.current = p.engine;
  engine.innerHTML = brand(p.engine) + icon("down");

  engine.setAttribute(
   "aria-label",
   `Поисковая система: ${p.engine}`
  );

  engine.title = `Поисковая система: ${p.engine}`;
 }

 chooseArt(scene);

 const gameButton = document.querySelector('#rail [data-go="game"]');

 if (gameButton) {
  const label = p.game
   ? "Включить обычный режим"
   : "Включить Game Mode";

  gameButton.setAttribute("aria-pressed", String(!!p.game));
  gameButton.setAttribute("aria-label", label);
  gameButton.title = `${label} · Ctrl+Shift+G`;
 }

 if (typeof applyDesign === "function") {
  applyDesign();
 }

 if (styleLastMode !== !!p.game) {
  styleLastMode = !!p.game;

  if (typeof syncGameMetricsPolling === "function") {
   syncGameMetricsPolling();
  }

  styleScheduleTabs();
 }

 if (typeof syncLiveWallpaper === "function") {
  const live = document.getElementById("liveWall");

  if (
   live ||
   (typeof liveWallActive !== "undefined" && liveWallActive)
  ) {
   syncLiveWallpaper();
  }
 }

 styleScheduleLayout();
}

/* Элементы панели оформления */

const slider = (key, label, min, max) => {
 const value = styleClamp(p[key], min, max, min);

 return `
  <label class="row range">
   <span>${esc(label)}</span>

   <input type="range"
          min="${min}"
          max="${max}"
          step="1"
          data-key="${esc(key)}"
          value="${value}"
          aria-label="${esc(label)}">

   <output>${value}</output>
  </label>`;
};

const pick = (data, key, name, on) => `
 <button type="button"
         data-${data}="${esc(String(key))}"
         aria-pressed="${!!on}">
  ${name}
 </button>`;

/* Каталог тем и обоев */

function styleThemePreview(file) {
 if (file === "tgweb") {
  return '<div class="sample tgwebSample"></div>';
 }

 if (file === "tgweb-light") {
  return '<div class="sample tgwebLightSample"></div>';
 }

 if (file === "adaptive") {
  return '<div class="sample adaptiveSample"></div>';
 }

 if (file === "winter") {
  return '<div class="sample winterSample"></div>';
 }

 if (file === "obsidian-minimal") {
  return '<div class="sample obsidianMinimalSample"></div>';
 }

 if (file === "warm-silk") {
  return '<div class="sample warmSilkSample"></div>';
 }

 if (file === "nordic-glass") {
  return '<div class="sample nordicGlassSample"></div>';
 }

 if (file === "mint-cyber") {
  return '<div class="sample mintCyberSample"></div>';
 }

 return `
  <img src="${file}-sm.jpg"
       alt=""
       draggable="false"
       loading="lazy"
       decoding="async"
       data-style-preview="${file}">`;
}

function catalog(asThemes) {
 const list = themes.map((theme, index) => {
  const [name, file] = theme;
  const [a, b] = pairColors(theme);

  const chosen = asThemes
   ? index === p.theme && !p.customColors
   : file === p.scene || (p.scene === "auto" && index === p.theme);

  const preview = styleThemePreview(file);

  const palette = asThemes
   ? `<i style="background:linear-gradient(110deg,${a},${b})"></i>`
   : "";

  return pick(
   asThemes ? "theme" : "scene",
   asThemes ? index : file,
   `${preview}
    <span>${esc(name)}${palette}</span>
    <b>${icon("check")}</b>`,
   chosen
  );
 }).join("");

 const a = styleColor(p.a, themes[0][2]);
 const b = styleColor(p.b, themes[0][3]);

 const last = asThemes
  ? pick(
     "style",
     "custom",
     `<div class="sample" style="background:linear-gradient(125deg,${a},${b})">
       ${icon("tune")}
      </div>
      <span>Свои цвета</span>
      <b>${icon("check")}</b>`,
     p.customColors
    )
  : pick(
     "scene",
     "gradient",
     `<div class="sample"></div>
      <span>Градиент</span>
      <b>${icon("check")}</b>`,
     p.scene === "gradient"
    );

 return `<div class="catalog">${list}${last}</div>`;
}

/* Запасное превью при отсутствии миниатюры */

document.addEventListener("error", e => {
 const img = e.target;

 if (!(img instanceof HTMLImageElement)) return;

 const file = img.dataset.stylePreview;

 if (!file) return;

 const theme = themes.find(t => t[1] === file);

 if (!theme) return;

 const [a, b] = pairColors(theme);

 const sample = document.createElement("div");

 sample.className = "sample";
 sample.style.background = `linear-gradient(135deg,${a},${b})`;

 img.replaceWith(sample);
}, true);

/* Раздел тем */

function styleThemesPanel() {
 const a = styleColor(p.a, themes[0][2]);
 const b = styleColor(p.b, themes[0][3]);

 const current = p.customColors
  ? "Свои цвета"
  : themes[styleThemeIndex(p.theme)][0];

 return `
  <h3>Темы оформления</h3>

  ${catalog(true)}

  <p class="muted">
   Выбрано: ${esc(current)}${p.game ? " · Game Mode" : ""}
  </p>

  <h3>Своя палитра</h3>

  <div class="group">
   <div class="row colors">
    <span>Цвета градиента</span>

    <input type="color"
           data-key="a"
           value="${a}"
           aria-label="Начальный цвет градиента"
           title="Начальный цвет">

    <input type="color"
           data-key="b"
           value="${b}"
           aria-label="Конечный цвет градиента"
           title="Конечный цвет">
   </div>

   ${p.game ? slider("glow", "Свечение", 0, 100) : ""}
  </div>

  <p class="muted">
   Выберите два цвета для кнопок, активных элементов и контуров браузера.
  </p>`;
}

/* Раздел обоев */

function styleWallsPanel() {
 const hasPhoto = styleHasWallpaper();

 return `
  <h3>Настройки фона</h3>

  <div class="group">
   ${toggle("linkPalette", "Менять палитру вместе с обоями")}
   ${slider("dim", "Затемнение", 0, 85)}
  </div>

  <h3>Источник обоев</h3>

  <div class="wallbar">
   ${pick("scene", "auto", "Из темы", p.scene === "auto")}

   ${hasPhoto
    ? pick("scene", "photo", "Моё фото", p.scene === "photo")
    : ""}

   <button type="button" data-go="pickWallpaper">
    ${icon("plus")}С диска
   </button>
  </div>

  ${catalog(false)}

  <p class="muted">
   ${p.linkPalette
    ? "При выборе встроенных обоев цвета браузера изменятся вместе с ними."
    : "Обои и цвета браузера можно настраивать независимо."}
  </p>

  ${hasPhoto ? `
   <button type="button"
           class="secondary"
           data-go="resetWallpaper">
    Убрать копию моих обоев
   </button>

   <p class="muted">
    Исходное изображение на компьютере останется без изменений.
   </p>
  ` : ""}`;
}

/* Раздел деталей */

function styleDetailsPanel() {
 return `
  <h3>Формы элементов</h3>

  ${shapePanel()}

  <h3>Стартовая страница</h3>

  <div class="group">
   ${toggle("logo", "Логотип и название")}
   ${toggle("links", "Быстрые ссылки")}
   ${toggle("labels", "Подписи быстрых ссылок")}
   ${slider("tileSize", "Размер плиток", 42, 70)}
   ${slider("opacity", "Плотность фона", 35, 95)}
  </div>

  ${select("font", "Шрифт названия", {
   manrope: "Manrope",
   system: "Системный",
   tech: "Bahnschrift",
   classic: "Georgia"
  })}

  ${select("align", "Расположение поиска", {
   up: "Выше",
   center: "По центру",
   down: "Ниже"
  })}

  ${menu("clockStyle", "history", "Настроить виджеты")}

  <h3>Интерфейс</h3>

  <div class="group">
   ${toggle("compact", "Компактные панели")}
   ${toggle("sidebar", "Боковая панель")}
   ${toggle("motion", "Анимации")}
   ${toggle("eco", "Лёгкий интерфейс")}
  </div>

  <h3>Запуск браузера</h3>

  <div class="group">
   ${toggle("welcome", "Приветствие при запуске")}
  </div>

  <button type="button"
          class="secondary"
          data-style="welcome">
   Посмотреть приветствие
  </button>

  <h3>Сброс</h3>

  <button type="button"
          class="secondary warn"
          data-style="reset">
   ${Date.now() < styleResetUntil
    ? "Подтвердить сброс оформления"
    : "Сбросить оформление"}
  </button>

  <p class="muted">
   Темы, формы и параметры оформления вернутся к исходным значениям.
   Закладки, история и сохранённые фотографии не удаляются.
  </p>`;
}

/* Отрисовка настроек */

function renderStyle() {
 if (!styleSections.some(([key]) => key === section)) {
  section = "themes";
 }

 const sameSection = styleLastSection === section;

 const scroll = sameSection
  ? content.scrollTop
  : styleScrollPositions.get(section) || 0;

 const oldField = document.activeElement;

 const focusedKey = content.contains(oldField)
  ? oldField?.dataset?.key
  : null;

 let html = `
  <div class="switcher" role="group" aria-label="Режим браузера">
   ${pick("mode", "normal", logo + "Обычный", !p.game)}
   ${pick("mode", "game", icon("game") + "Game", p.game)}
  </div>

  <div class="sections" role="group" aria-label="Разделы оформления">
   ${styleSections.map(([key, title]) =>
    pick("section", key, title, section === key)
   ).join("")}
  </div>`;

 switch (section) {
  case "themes":
   html += styleThemesPanel();
   break;

  case "walls":
   html += styleWallsPanel();
   break;

  case "edges":
   html += outlinePanel();
   break;

  case "clock":
   html += clockPanel();

   if (
    p.clock &&
    document.getElementById("clock")?.classList.contains("moved") &&
    typeof polishClockReset === "function"
   ) {
    html += `
     <button type="button"
             class="secondary"
             data-style="resetClockPosition">
      Вернуть часы на место
     </button>`;
   }

   break;

  case "details":
   html += styleDetailsPanel();
   break;
 }

 if (p.eco) {
  html += `
   <p class="muted">
    Включён лёгкий интерфейс.
    Анимации, размытие и декоративное свечение ограничены.
   </p>`;
 }

 content.innerHTML = html;

 styleLastSection = section;

 content.scrollTop = scroll;

 if (focusedKey && sameSection) {
  const field = [...content.querySelectorAll("[data-key]")].find(
   item => item.dataset.key === focusedKey
  );

  field?.focus({ preventScroll: true });
 }

 if (section === "clock" && p.widget === "focus") {
  clock();
 }

 if (section === "edges") {
  const preview = document.getElementById("edgePreview");

  if (preview) decorate(preview, "preview");
 }

 if (typeof syncSectionsPill === "function") {
  syncSectionsPill();
 }
}

/* Переключение обычного и игрового режима */

function switchMode(value) {
 const next = !!value;

 if (p.game === next) return;

 p.game = next;

 appearance();
 save();

 if (panel === "theme") {
  renderStyle();
 } else if (panel === "menu") {
  renderMenu();
 }

 styleScheduleTabs();
 styleScheduleLayout();
}

/* Сброс оформления */

function styleConfirmReset() {
 const now = Date.now();

 if (now < styleResetUntil) {
  clearTimeout(styleResetTimer);

  styleResetTimer = 0;
  styleResetUntil = 0;

  return true;
 }

 styleResetUntil = now + 4500;

 const button = content.querySelector('[data-style="reset"]');

 if (button) {
  button.textContent = "Подтвердить сброс оформления";
 }

 clearTimeout(styleResetTimer);

 styleResetTimer = setTimeout(() => {
  styleResetUntil = 0;
  styleResetTimer = 0;

  const current = content.querySelector('[data-style="reset"]');

  if (current) current.textContent = "Сбросить оформление";
 }, 4500);

 return false;
}

function styleResetAppearance() {
 const keys = [
  "theme",
  "a",
  "b",
  "customColors",
  "scene",
  "game",
  "dim",
  "clock",
  "links",
  "sidebar",
  "compact",
  "motion",
  "tileSize",
  "labels",
  "logo",
  "opacity",
  "glow",
  "align",
  "shape",
  "font",
  "hour12",
  "eco",
  "linkPalette",
  "tileForm",
  "widget",
  "clockSkin",
  "clockAnim",
  "focusMinutes",
  "zone",
  "clockType",
  "clockSize",
  "clockAlpha",
  "clockDate",
  "seconds"
 ];

 for (const key of keys) {
  if (Object.hasOwn(defaults, key)) {
   p[key] = styleClone(defaults[key]);
  } else {
   delete p[key];
  }
 }

 p.outlines = {};
 p.tabForm = defaults.tabForm || "cut";
 p.buttonForm = defaults.buttonForm || "cut";
 p.welcome = defaults.welcome ?? true;

 delete p.dayTabs;
 delete p.dayButtons;

 if (typeof polishClockReset === "function") {
  polishClockReset();
 }

 try {
  localStorage.removeItem("klever_clock_pos");
  localStorage.setItem("klever_compact", p.compact ? "1" : "0");
 } catch {}

 styleScrollPositions.clear();

 styleLastCompact = null;
 styleLastSection = "";

 section = "themes";

 content.scrollTop = 0;
}

/* Обработка действий оформления */

function styleClick(d) {
 if (!d) return false;

 if (d.style === "welcome") {
  send("welcome");
  return true;
 }

 if (d.style === "resetClockPosition") {
  if (typeof polishClockReset === "function") {
   polishClockReset();
   renderStyle();
   toast("Часы возвращены на место");
  }

  return true;
 }

 if (designClick(d)) return true;
 if (widgetClick(d)) return true;

 if (d.mode) {
  if (!["normal", "game"].includes(d.mode)) return false;

  switchMode(d.mode === "game");

  return true;
 }

 if (d.section) {
  if (!styleSections.some(([key]) => key === d.section)) {
   return false;
  }

  if (section === d.section) return true;

  styleScrollPositions.set(section, content.scrollTop);

  section = d.section;

  renderStyle();

  return true;
 }

 if (d.theme != null) {
  const index = Number(d.theme);

  if (!Number.isInteger(index) || !themes[index]) return false;

  p.theme = index;
  p.customColors = false;
  p.scene = "auto";

 } else if (d.scene) {
  if (!styleScenes.has(d.scene)) return false;

  if (d.scene === "photo" && !styleHasWallpaper()) {
   toast("Сначала выберите фотографию с диска");
   return true;
  }

  const index = themes.findIndex(t => t[1] === d.scene);

  if (p.linkPalette && index >= 0) {
   p.theme = index;
   p.customColors = false;
   p.scene = "auto";
  } else {
   p.scene = d.scene;
  }

 } else if (d.style === "custom") {
  p.a = styleColor(p.a, themes[p.theme][2]);
  p.b = styleColor(p.b, themes[p.theme][3]);

  p.customColors = true;

 } else if (d.style === "reset") {
  if (!styleConfirmReset()) return true;

  styleResetAppearance();

  appearance();
  save();
  renderStyle();

  toast("Оформление сброшено");

  return true;

 } else {
  return false;
 }

 appearance();
 save();
 renderStyle();

 return true;
}

/* Синхронизация компактного режима с палитрой команд */

const styleCompactObserver = new MutationObserver(() => {
 if (typeof p === "undefined" || !p) return;

 const active = document.body.classList.contains("compact");

 if (!!p.compact === active) return;

 p.compact = active;
 styleLastCompact = active;

 try {
  localStorage.setItem("klever_compact", active ? "1" : "0");
 } catch {}

 if (typeof save === "function") save();

 if (
  typeof panel !== "undefined" &&
  panel === "theme" &&
  section === "details"
 ) {
  renderStyle();
 }

 styleScheduleLayout();
});

styleCompactObserver.observe(document.body, {
 attributes: true,
 attributeFilter: ["class"]
});

/* Синхронизация размеров интерфейса */

const sizes = new ResizeObserver(() => {
 styleScheduleLayout();
});

const styleStripObserver = new ResizeObserver(() => {
 styleScheduleTabs();
});

const styleStrip = document.getElementById("strip");

if (styleStrip) {
 styleStripObserver.observe(styleStrip);
}

for (const element of [
 document.querySelector("header"),
 document.getElementById("rail"),
 document.getElementById("panel")
]) {
 if (element) sizes.observe(element);
}

window.addEventListener("resize", () => {
 styleScheduleLayout();
 styleScheduleTabs();
}, { passive: true });

if (document.fonts?.ready) {
 document.fonts.ready.then(() => {
  styleScheduleLayout();
  styleScheduleTabs();
 }).catch(() => {});
}

/* Готовность интерфейса WebView2 */

send("ready");