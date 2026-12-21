"use strict";

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const send = (cmd, arg) => {
  const bridge = window.chrome?.webview;
  if (!bridge) return false;

  try {
    bridge.postMessage({ cmd, arg });
    return true;
  } catch (error) {
    console.error("[Клевер] Ошибка команды:", cmd, error);
    return false;
  }
};

const paths = {
  game:"M9 6H15C19 5 20 7 21 12L22 17C22 20 19 20 17 18L15 16H9L7 18C5 20 2 20 2 17L3 12C4 7 5 5 9 6ZM6 11H10M8 9V13M15 12H15.2M18 10H18.2",
  check:"M4 13L9 18 20 6",
  home:"M3 10 12 3 21 10V20Q21 21 20 21H15V14H9V21H4Q3 21 3 20Z",
  bookmark:"M5 5Q5 3 7 3H17Q19 3 19 5V21L12 16 5 21Z",
  history:"M3 4V10H9M3.3 10A9 9 0 1 1 4 16M12 7V12L15 14",
  download:"M12 3V15M7 10L12 15 17 10M4 15V19Q4 21 6 21H18Q20 21 20 19V15",
  palette:"M14 21A9.2 9.2 0 1 1 21 12Q20.5 15 17 15H15C11 15 18 21 14 21ZM7 11h.5M10 7h.5M15 7.5h.5M17 11h.5",
  settings:"M10 2H14L15 4.5 17 5.6 19.5 5.3 21.6 8.8 20 11V13L21.6 15.2 19.5 18.7 17 18.4 15 19.5 14 22H10L9 19.5 7 18.4 4.5 18.7 2.4 15.2 4 13V11L2.4 8.8 4.5 5.3 7 5.6 9 4.5ZM15.5 12A3.5 3.5 0 1 1 8.5 12 3.5 3.5 0 1 1 15.5 12",
  plus:"M12 5V19M5 12H19",
  min:"M4 12H20",
  max:"M4 4H20V20H4Z",
  restore:"M8 8H20V20H8ZM4 16V4H16",
  x:"M5 5 19 19M5 19 19 5",
  back:"M20 12H4M11 5 4 12 11 19",
  forward:"M4 12H20M13 5 20 12 13 19",
  refresh:"M20 4V10H14M20 10A8.3 8.3 0 1 0 20 15",
  qr:"M3 3H10V10H3ZM5 5V8H8V5ZM14 3H21V10H14ZM16 5V8H19V5ZM3 14H10V21H3ZM5 16V19H8V16ZM14 14H17V17H14ZM18 18H21V21H18ZM14 20H16M19 14H21",
  translate:"M4 6H14M9 4V6M12 6C11 10 8.5 13 5 15M7 10C8.5 12 10.5 13.5 13 15M13 20L16.5 11L20 20M14.2 17H18.8",
  key:"M21 2L19 4M11.4 11.4A5.5 5.5 0 1 1 3.6 19.2A5.5 5.5 0 0 1 11.4 11.4ZM11.4 11.4L21 2M15.5 7.5L18.5 10.5",
  creditCard:"M3 6Q3 4 5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18ZM3 10H21M7 15H11",
  userCard:"M3 6Q3 4 5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18ZM9 11A2 2 0 1 1 9 7A2 2 0 0 1 9 11ZM5.5 16.5C5.8 14.5 7.2 13.5 9 13.5C10.8 13.5 12.2 14.5 12.5 16.5M14.5 10H18.5M14.5 14H18.5",
  shieldCheck:"M12 2L20 6V12C20 17.5 16.5 21 12 22C7.5 21 4 17.5 4 12V6ZM9 12L11.2 14.2L15.5 9.8",
  copy:"M9 9H20V20H9ZM5 15H4Q3 15 3 14V4Q3 3 4 3H14Q15 3 15 4V5",
  eye:"M2 12C4.5 7 8 5 12 5C16 5 19.5 7 22 12C19.5 17 16 19 12 19C8 19 4.5 17 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 0 1 15 12Z",
  eyeOff:"M3 3L21 21M10.6 10.6A2.5 2.5 0 0 0 13.4 13.4M6.7 6.7C4.8 7.9 3.2 9.7 2 12C4.5 17 8 19 12 19C13.8 19 15.5 18.5 17 17.6M9.9 5.2C10.6 5.1 11.3 5 12 5C16 5 19.5 7 22 12C21.2 13.6 20.2 15 19 16.1",
  layers:"M12 2L2 7L12 12L22 7ZM2 17L12 22L22 17M2 12L12 17L22 12",
  logIn:"M15 3H19Q21 3 21 5V19Q21 21 19 21H15M10 17L15 12L10 7M15 12H3",
  logOut:"M9 21H5Q3 21 3 19V5Q3 3 5 3H9M16 17L21 12L16 7M21 12H9",
  archive:"M3 4H21V8H3ZM5 8V20H19V8M10 12H14",
  image:"M4 5H20V19H4ZM8.5 10A1.5 1.5 0 1 1 8.5 7A1.5 1.5 0 0 1 8.5 10ZM4 16L9 11L13 15L16 12L20 16",
  moon:"M21 12.8A9 9 0 1 1 11.2 3A7 7 0 0 0 21 12.8Z",
  sun:"M12 3V5M12 19V21M3 12H5M19 12H21M5.6 5.6L7 7M17 17L18.4 18.4M18.4 5.6L17 7M7 17L5.6 18.4M16 12A4 4 0 1 1 8 12A4 4 0 0 1 16 12Z",
  bookOpen:"M2 5Q7 3 12 6Q17 3 22 5V19Q17 17 12 20Q7 17 2 19ZM12 6V20",
  sparkles:"M12 3L13.8 8.2L19 10L13.8 11.8L12 17L10.2 11.8L5 10L10.2 8.2ZM19 16L19.8 18.2L22 19L19.8 19.8L19 22L18.2 19.8L16 19L18.2 18.2Z",
  pip:"M3 5H21V19H3ZM12 11H19V16H12Z",
  layoutSidebar:"M3 4H21V20H3ZM9 4V20",
  briefcase:"M3 8H21V20H3ZM8 8V5Q8 4 9 4H15Q16 4 16 5V8",
  shieldAlert:"M12 2L20 6V12C20 17.5 16.5 21 12 22C7.5 21 4 17.5 4 12V6ZM12 8V13M12 16.5H12.01",
  skipBack:"M19 20L9 12L19 4ZM5 19V5",
  skipFwd:"M5 4L15 12L5 20ZM19 5V19",
  star:"M12 2L15.1 8.5 22 9.4 17 14.4 18.2 21.4 12 18 5.8 21.4 7 14.4 2 9.4 8.9 8.5Z",
  sidebar:"M3 6Q3 4 5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18ZM9 4V20",
  menu:"M3 6H21M3 12H21M3 18H21",
  search:"M17.5 10.5A7 7 0 1 1 3.5 10.5 7 7 0 1 1 17.5 10.5M16 16L21 21",
  tune:"M3 7H7M12 7H21M3 17H12M17 17H21M12 7A2.5 2.5 0 1 1 7 7 2.5 2.5 0 1 1 12 7M17 17A2.5 2.5 0 1 1 12 17 2.5 2.5 0 1 1 17 17",
  globe:"M21 12A9 9 0 1 1 3 12 9 9 0 1 1 21 12M3 12H21M12 3Q4 12 12 21Q20 12 12 3",
  lock:"M5 10H19V21H5ZM8 10V7A4 4 0 1 1 16 7V10",
  down:"M6 9 12 15 18 9",
  sleep:"M5 10H12L5 19H12M14 4H20L14 12H20",
  audio:"M3 9H7L12 4V20L7 15H3ZM16 9Q19 12 16 15M19 6Q25 12 19 18",
  mute:"M3 9H7L12 4V20L7 15H3ZM16 9L22 15M22 9L16 15",
  full:"M3 9V3H9M15 3H21V9M3 15V21H9M15 21H21V15",
  edit:"M4 16 16 4 20 8 8 20 3 21Z",
  puzzle:"M10 4A2 2 0 1 1 14 4V6H18Q20 6 20 8V12H18A2 2 0 1 0 18 16H20V19Q20 21 18 21H6Q4 21 4 19V16H6A2 2 0 1 0 6 12H4V8Q4 6 6 6H10Z",
  vpn:"M12 2L20 6V12C20 17.5 16.5 21 12 22C7.5 21 4 17.5 4 12V6ZM9.5 12A2.5 2.5 0 1 1 14.5 12A2.5 2.5 0 1 1 9.5 12",
  ping:"M4 17A9 9 0 1 1 20 17M12 13L16 9",
  cookie:"M12 3A9 9 0 1 0 21 12A4 4 0 0 1 17 8A4 4 0 0 1 12 3ZM8.5 10.5H8.51M13 15.5H13.01M9.5 15.5H9.51M15.5 12.5H15.51",
  zap:"M13 2L4 14H11L10 22L20 10H13Z",
  folder:"M3 9V6Q3 4 5 4H10L13 7H19Q21 7 21 9V18Q21 20 19 20H5Q3 20 3 18ZM3 10H21",
  file:"M14 2H6Q4 2 4 4V20Q4 22 6 22H18Q20 22 20 20V8ZM14 2V8H20M8 13H16M8 17H13",
  tools:"M4 6H20M4 12H20M4 18H20M8 4V8M16 10V14M10 16V20",
  incognito:"M3 13H21M6 13L8 5L12 7L16 5L18 13M10 17A3 3 0 1 1 4 17A3 3 0 1 1 10 17ZM20 17A3 3 0 1 1 14 17A3 3 0 1 1 20 17ZM10 17H14",
  win:"M3 4H21V20H3ZM3 9H21M7 6.5H7.1",
  tasks:"M4 20V12M10 20V5M16 20V9M22 20H2",
  play:"M8 5V19L20 12Z",
  backup:"M12 16V3M7 8L12 3L17 8M4 14V20H20V14",
  code:"M8 6L2 12L8 18M16 6L22 12L16 18M14 3L10 21",
  md:"M3 5H21V19H3ZM6 15V9L9 12L12 9V15M17 9V15M15 13L17 15L19 13",
  command:"M8 8H16V16H8ZM8 8H5A3 3 0 1 1 8 5ZM16 8V5A3 3 0 1 1 19 8ZM8 16V19A3 3 0 1 1 5 16ZM16 16H19A3 3 0 1 1 16 19Z"
};

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

const uiIconCache = new Map();

const icon = key => {
  const path = Object.hasOwn(paths, key) ? paths[key] : paths.globe;
  const cached = uiIconCache.get(key);

  if (cached?.path === path) return cached.html;

  const html =
    '<svg width="20" height="20" viewBox="0 0 24 24" ' +
    'fill="none" stroke="currentColor" stroke-width="1.8" ' +
    'stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true" focusable="false">' +
    '<path d="' + esc(path) + '"/></svg>';

  if (Object.hasOwn(paths, key)) {
    uiIconCache.set(key, { path, html });
  }

  return html;
};

const logo =
  '<svg aria-hidden="true" focusable="false">' +
  '<use href="#clover"/></svg>';

function uiInitIcons() {
  $$("[data-icon]").forEach(el => {
    const name = el.dataset.icon;
    if (!name || !Object.hasOwn(paths, name)) return;

    if (el._uiIcon === paths[name]) return;

    el.innerHTML = icon(name);
    el._uiIcon = paths[name];

    if (el.title && !el.hasAttribute("aria-label")) {
      el.setAttribute("aria-label", el.title);
    }
  });
}

uiInitIcons();

const art = {
  Google:
    '<path fill="#4285f4" d="M22.6 12.2q0-1.1-.2-2.2H12v4.3h6a5.2 5.2 0 0 1-2.2 3.3v2.8h3.6q3.2-3 3.2-8.2"/>' +
    '<path fill="#34a853" d="M12 23q4.4 0 7.4-2.6l-3.6-2.8a6.6 6.6 0 0 1-10-3.5H2.2V17Q5 23 12 23"/>' +
    '<path fill="#fbbc05" d="M5.8 14.1a7 7 0 0 1 0-4.2V7H2.2a11 11 0 0 0 0 10Z"/>' +
    '<path fill="#ea4335" d="M2.2 7 5.8 9.9A6.5 6.5 0 0 1 16.6 7l3.2-3.1A11 11 0 0 0 2.2 7"/>',

  Яндекс:
    '<circle cx="12" cy="12" r="12" fill="#fc4026"/>' +
    '<text x="12" y="18" font-size="17" font-weight="600" fill="white" text-anchor="middle">Я</text>',

  DuckDuckGo:
    '<circle cx="12" cy="12" r="12" fill="#ea673f"/>' +
    '<text x="12" y="18" font-size="17" font-weight="bold" fill="white" text-anchor="middle">D</text>',

  YouTube:
    '<rect x=".3" y="4" width="23.4" height="16" rx="5" fill="#ff0033"/>' +
    '<path d="M10 8.5V15.5L16 12Z" fill="white"/>',

  Telegram:
    '<circle cx="12" cy="12" r="12" fill="#29a9eb"/>' +
    '<path d="M5 11.6 18 6.6Q19 6.2 18.8 7.4L16.8 17.3Q16.6 18.5 15.4 17.8L10.8 14.5Q10.1 14 10.9 13.3L15.5 9.1Q15.8 8.7 15.3 9L8.7 13.3 5.1 12.3Q4.2 12 5 11.6" fill="white"/>',

  VK:
    '<rect width="24" height="24" rx="7" fill="#087ffc"/>' +
    '<path fill="white" d="M3 7h3c.3 4 2.2 6 4 6.5V7h2.9v3.8c1.9-.2 3.5-2 4-3.8H20c-.4 2.3-2.3 4.1-3.7 4.9 1.4.6 3.6 2.2 4.4 5.1h-3.3c-.6-1.8-2.3-3.2-4.5-3.4V17C6.5 17.5 3.3 13.2 3 7"/>',

  GitHub:
    '<path fill="currentColor" d="M12 .7a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.2.8-.6v-2.1c-3.2.7-3.9-1.3-3.9-1.3-.5-1.3-1.3-1.7-1.3-1.7-1.1-.7.1-.7.1-.7 1.1.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.3 1 .1-.7.4-1.2.7-1.5-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.7.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v2.9c0 .4.2.7.8.6A11.5 11.5 0 0 0 12 .7"/>'
};

const brand = name => Object.hasOwn(art, name)
  ? '<svg viewBox="0 0 24 24" aria-hidden="true">' + art[name] + "</svg>"
  : icon("globe");

const engines = {
  Google:"https://www.google.com/search?q=",
  Яндекс:"https://yandex.ru/search/?text=",
  DuckDuckGo:"https://duckduckgo.com/?q="
};

const defaults = {
  version:6,

  theme:0,
  a:"#ff4678",
  b:"#9a6aff",
  customColors:false,
  scene:"auto",
  game:false,
  dim:9,

  engine:"Google",
  clock:true,
  links:true,
  sidebar:true,
  compact:false,
  motion:true,

  pins:[],
  limit:4,
  welcome:true,

  tabForm:"cut",
  buttonForm:"cut",
  outlines:{},
  linkPalette:true,

  widget:"time",
  clockSkin:"theme",
  clockAnim:"rise",
  focusMinutes:25,
  note:"",
  zone:"Europe/Moscow",

  tileForm:"soft",
  clockType:"glass",
  clockSize:100,
  clockAlpha:52,
  clockDate:true,
  seconds:false,
  hour12:false,

  tileSize:56,
  labels:false,
  logo:true,
  opacity:60,
  glow:55,
  align:"center",
  shape:"soft",
  font:"manrope",

  eco:false,
  remember:true,
  restore:true,
  sfx:false,
  sleep:5,

  bookmarks:[],

  tiles:[
    ["YouTube","https://www.youtube.com/"],
    ["VK","https://vk.com/"],
    ["Telegram","https://web.telegram.org/"],
    ["GitHub","https://github.com/"],
    ["Яндекс","https://ya.ru/"]
  ].map(([title, url]) => ({ title, url }))
};

let p = structuredClone(defaults);

let state = {
  tabs:[],
  id:null,
  zoom:1,
  back:false,
  forward:false
};

let tab = {};
let visits = [];
let panel = "";
let timer = 0;
let dragId = null;
let prevId = null;
let editing = -1;
let wallpaper = false;

const icons = new Map();

const address = $("#address");
const search = $("#search");
const content = $("#content");

const uiTabs = $("#tabs");
const uiPanel = $("#panel");
const uiHeader = $("header");
const uiEngines = $("#engines");
const uiEngine = $("#engine");

const uiTileMime = "application/x-klever-tile";
const uiTabMime = "application/x-klever-tab";

const host = url => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};

function uiSearchUrl(query) {
  const engine = Object.hasOwn(engines, p.engine)
    ? engines[p.engine]
    : engines.Google;

  return engine + encodeURIComponent(query);
}

function urlOf(value, only = false) {
  const text = String(value ?? "").trim();

  if (!text) return "";

  if (/[\u0000-\u001f\u007f]/.test(text)) {
    return only ? "" : uiSearchUrl(text);
  }

  const explicit = /^https?:\/\//i.test(text);
  const authority = text.split(/[/?#]/, 1)[0];

  const local = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?$/i
    .test(authority);

  const ipv6 = /^\[[\da-f:.]+\](?::\d+)?$/i.test(authority);

  const domain = authority.includes(".") &&
    !authority.startsWith(".") &&
    !authority.includes("@");

  const portAddress = /^[a-z\d-]+:\d{1,5}$/i.test(authority);

  const unsupported = /^[a-z][a-z\d+.-]*:/i.test(text) &&
    !explicit && !portAddress &&
    !/^[^/?#]+:\d{1,5}(?:[/?#]|$)/.test(text);

  if (unsupported || text.startsWith("//") || text.includes("\\")) {
    return only ? "" : uiSearchUrl(text);
  }

  if (!/\s/.test(text) && (explicit || domain || local || ipv6 || portAddress || only)) {
    try {
      const prefix = local ? "http://" : "https://";
      const url = new URL(explicit ? text : prefix + text);

      if (
        ["http:", "https:"].includes(url.protocol) &&
        url.hostname &&
        !url.username &&
        !url.password
      ) {
        return url.href;
      }

      if (url.username || url.password) return "";
    } catch {
      if (only) return "";
    }
  }

  return only ? "" : uiSearchUrl(text);
}

function toast(text) {
  const el = $("#toast");
  if (!el || text == null) return;

  clearTimeout(timer);

  el.textContent = String(text);
  el.classList.add("show");

  const delay = Math.min(
    5000,
    Math.max(2200, el.textContent.length * 42)
  );

  timer = setTimeout(() => {
    el.classList.remove("show");
  }, delay);
}

/* Геометрия нативного WebView2 */

let lastLayout = "";
let layoutFrame = 0;
let layoutUntil = 0;

function slideLayout() {
  if (typeof animateUI === "function" && animateUI()) {
    layoutUntil = performance.now() + 300;
  }

  layout();
}

function layout() {
  if (layoutFrame) return;

  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = 0;

    const headerRect = uiHeader.getBoundingClientRect();
    const drawer = uiPanel.getBoundingClientRect();

    const full = document.body.classList.contains("full");

    const dims = [
      full ? 0 : Math.max(0, Math.round(headerRect.left)),
      full ? 0 : Math.max(0, Math.round(headerRect.height)),
      drawer.width && !uiPanel.hidden
        ? Math.max(0, Math.min(innerWidth, Math.round(innerWidth - drawer.left)))
        : 0
    ];

    const key = dims.join(",");

    if (key !== lastLayout) {
      if (send("layout", dims)) lastLayout = key;
    }

    if (tab.url && performance.now() < layoutUntil) {
      layout();
    }
  });
}

function save() {
  send("options", p);
}

let uiSaveTimer = 0;

function uiSaveSoon() {
  clearTimeout(uiSaveTimer);

  uiSaveTimer = setTimeout(() => {
    uiSaveTimer = 0;
    save();
  }, 250);
}

function uiFlushSave() {
  if (!uiSaveTimer) return;

  clearTimeout(uiSaveTimer);
  uiSaveTimer = 0;
  save();
}

window.addEventListener("pagehide", uiFlushSave);

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    uiFlushSave();
  } else {
    layout();
  }
});

/* Быстрые ссылки */

function uiMoveTile(from, to) {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= p.tiles.length ||
    to >= p.tiles.length
  ) return;

  const [item] = p.tiles.splice(from, 1);
  p.tiles.splice(to, 0, item);

  tiles();
  save();

  $("#shortcuts").children[to]?.focus({ preventScroll:true });
}

function tiles() {
  const list = $("#shortcuts");
  const fragment = document.createDocumentFragment();

  if (!Array.isArray(p.tiles)) p.tiles = [];

  [...p.tiles, null].forEach((item, i) => {
    const b = document.createElement("button");

    b.type = "button";
    b.className = "tile";
    b.dataset.tileIndex = String(i);
    b.style.setProperty("--i", i);

    const title = item
      ? String(item.title || host(item.url) || "Сайт")
      : "Добавить ссылку";

    b.title = item
      ? title + "\n" + item.url +
        "\nПКМ — изменить · Ctrl+клик — новая вкладка"
      : title;

    b.setAttribute("aria-label", title);

    const glyph = !item
      ? icon("plus")
      : typeof siteGlyph === "function"
        ? siteGlyph(item)
        : icon("globe");

    b.innerHTML =
      "<i>" + glyph + "</i>" +
      '<span class="trim">' + esc(title) + "</span>";

    if (item) {
      b.draggable = true;

      b.ondragstart = e => {
        if (!e.dataTransfer) return;

        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData(uiTileMime, String(i));
        b.classList.add("dragging");
      };

      b.ondragend = () => {
        b.classList.remove("dragging");

        list.querySelectorAll(".drop").forEach(el => {
          el.classList.remove("drop");
        });
      };

      b.ondragover = e => {
        if (!e.dataTransfer?.types.includes(uiTileMime)) return;

        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        b.classList.add("drop");
      };

      b.ondragleave = e => {
        if (!b.contains(e.relatedTarget)) {
          b.classList.remove("drop");
        }
      };

      b.ondrop = e => {
        const source = e.dataTransfer?.getData(uiTileMime);

        b.classList.remove("drop");

        if (!/^\d+$/.test(source || "")) return;

        e.preventDefault();
        uiMoveTile(Number(source), i);
      };

      b.onauxclick = e => {
        if (e.button !== 1) return;

        e.preventDefault();

        const url = urlOf(item.url, true);
        if (url) send("newUrl", url);
      };

      b.onkeydown = e => {
        if (e.key === "F2") {
          e.preventDefault();
          editTile(i);
          return;
        }

        if (!e.altKey) return;

        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          uiMoveTile(i, i + (e.key === "ArrowLeft" ? -1 : 1));
        }
      };
    }

    b.onclick = e => {
      if (!item) {
        editTile(-1);
        return;
      }

      const url = urlOf(item.url, true);

      if (!url) {
        toast("Некорректный адрес быстрой ссылки");
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        send("newUrl", url);
      } else {
        openUrl(url);
      }
    };

    b.oncontextmenu = e => {
      e.preventDefault();
      editTile(item ? i : -1);
    };

    fragment.append(b);
  });

  list.replaceChildren(fragment);

  if (typeof refreshEdges === "function") refreshEdges();
}

/* Адресная строка и поисковики */

function openUrl(url) {
  if (typeof url !== "string" || !url.trim()) return;

  show("");
  uiSetEngines(false);

  search.value = "";
  addressEditing = false;
  addressDraft = "";
  address.blur();

  send("open", url);
}

function uiSubmitUrl(input) {
  const text = input.value.trim();
  if (!text) return;

  const url = urlOf(text);

  if (!url) {
    toast("Проверьте адрес сайта");
    return;
  }

  openUrl(url);
}

$("#searchForm").onsubmit = e => {
  e.preventDefault();
  uiSubmitUrl(search);
};

$("#addressForm").onsubmit = e => {
  e.preventDefault();
  uiSubmitUrl(address);
};

let addressEditing = false;
let addressDraft = "";

address.addEventListener("input", () => {
  addressEditing = true;
  addressDraft = address.value;
});

address.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    addressEditing = false;
    addressDraft = "";
  }
});

address.onfocus = () => {
  if (!addressEditing) {
    address.select();
  }
};

address.onblur = () => {
  if (!addressEditing) {
    address.value = tab.url || "";
  }
};

function uiSetEngines(open) {
  uiEngines.hidden = !open;

  uiEngine.setAttribute("aria-expanded", String(open));

  if (open) {
    uiEngines.querySelectorAll("button").forEach(b => {
      const active = b.dataset.engine === p.engine;

      b.classList.toggle("active", active);
      b.setAttribute("aria-checked", String(active));
    });
  }
}

uiEngine.setAttribute("aria-haspopup", "menu");
uiEngine.setAttribute("aria-controls", "engines");
uiEngines.setAttribute("role", "menu");

uiEngine.onclick = e => {
  e.preventDefault();
  uiSetEngines(uiEngines.hidden);
};

uiEngine.onkeydown = e => {
  if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;

  e.preventDefault();
  uiSetEngines(true);

  const selected = uiEngines.querySelector(".active");

  (selected || uiEngines.querySelector("button"))?.focus();
};

uiEngines.replaceChildren();

Object.keys(engines).forEach(name => {
  const b = document.createElement("button");

  b.type = "button";
  b.dataset.engine = name;
  b.setAttribute("role", "menuitemradio");
  b.innerHTML = brand(name) + esc(name);

  b.onclick = () => {
    if (p.engine !== name) {
      p.engine = name;
      save();
      appearance();
    }

    uiSetEngines(false);
    search.focus();
  };

  uiEngines.append(b);
});

uiEngines.onkeydown = e => {
  const buttons = [...uiEngines.querySelectorAll("button")];
  const index = buttons.indexOf(document.activeElement);

  if (!buttons.length) return;

  let next = index;

  switch (e.key) {
    case "ArrowDown":
      next = (index + 1) % buttons.length;
      break;

    case "ArrowUp":
      next = (index - 1 + buttons.length) % buttons.length;
      break;

    case "Home":
      next = 0;
      break;

    case "End":
      next = buttons.length - 1;
      break;

    default:
      return;
  }

  e.preventDefault();
  buttons[next]?.focus();
};

uiSetEngines(false);

document.addEventListener("pointerdown", e => {
  if (!(e.target instanceof Element)) return;

  if (!e.target.closest("#engine,#engines")) {
    uiSetEngines(false);
  }

  if (
    panel &&
    e.target.closest("main") &&
    !e.target.closest("#themeBtn")
  ) {
    show("");
  }
});

document.addEventListener("focusin", e => {
  if (
    !uiEngines.hidden &&
    !uiEngines.contains(e.target) &&
    e.target !== uiEngine
  ) {
    uiSetEngines(false);
  }
});

/* Верхние кнопки */

function activeButtons() {
  const current = panel || (!tab.url ? "home" : "");

  $$("nav [data-go],#tools [data-go]").forEach(b => {
    b.classList.toggle("active", b.dataset.go === current);
  });

  const star = $('#tools [data-go="bookmark"]');

  if (star) {
    const saved = !!tab.url &&
      p.bookmarks.some(item => item.url === tab.url);

    star.disabled = !tab.url;
    star.classList.toggle("saved", saved);
    star.setAttribute("aria-pressed", String(saved));

    star.title = (
      saved ? "Удалить из закладок" : "Добавить в закладки"
    ) + " · Ctrl+D";

    star.setAttribute("aria-label", star.title);
  }

  if (typeof updateShield === "function") updateShield();
}

/* Вкладки */

uiTabs.setAttribute("role", "tablist");
uiTabs.setAttribute("aria-label", "Открытые вкладки");

function uiSelectTab(id) {
  show("");

  if (id !== state.id) send("select", id);
}

function uiCreateTab(id) {
  const b = document.createElement("div");

  b.id = "tab" + id;
  b.dataset.id = String(id);
  b.className = "tab";
  b.draggable = true;

  b.setAttribute("role", "tab");
  b.tabIndex = -1;

  if (
    p.motion &&
    !p.eco &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    b.classList.add("new");

    b.addEventListener("animationend", e => {
      if (e.target === b) b.classList.remove("new");
    });
  }

  b.ondragstart = e => {
    if (!e.dataTransfer) return;

    dragId = id;

    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(uiTabMime, String(id));

    b.classList.add("dragging");
  };

  b.ondragend = () => {
    dragId = null;
    b.classList.remove("dragging");

    uiTabs.querySelectorAll(".drop").forEach(el => {
      el.classList.remove("drop");
    });
  };

  b.ondragover = e => {
    if (dragId == null || dragId === id) return;
    if (!e.dataTransfer?.types.includes(uiTabMime)) return;

    e.preventDefault();

    e.dataTransfer.dropEffect = "move";
    b.classList.add("drop");
  };

  b.ondragleave = e => {
    if (!b.contains(e.relatedTarget)) {
      b.classList.remove("drop");
    }
  };

  b.ondrop = e => {
    b.classList.remove("drop");

    if (dragId == null || dragId === id) return;
    if (!e.dataTransfer?.types.includes(uiTabMime)) return;

    e.preventDefault();

    const source = dragId;
    dragId = null;

    send("move", [source, id]);
  };

  b.onauxclick = e => {
    if (e.button !== 1) return;

    e.preventDefault();
    send("close", id);
  };

  b.onmousedown = e => {
    if (e.button === 1) e.preventDefault();
  };

  b.ondblclick = e => {
    if (e.button !== 0 || e.target.closest("button")) return;

    e.preventDefault();
    send("close", id);
  };

  b.onkeydown = e => {
    if (e.target !== b) return;

    const tabs = state.tabs;
    const index = tabs.findIndex(t => t.id === id);

    if (index < 0 || !tabs.length) return;

    let next = index;

    switch (e.key) {
      case "Enter":
      case " ":
        e.preventDefault();
        uiSelectTab(id);
        return;

      case "Delete":
        e.preventDefault();
        send("close", id);
        return;

      case "ArrowLeft":
        next = (index - 1 + tabs.length) % tabs.length;
        break;

      case "ArrowRight":
        next = (index + 1) % tabs.length;
        break;

      case "Home":
        next = 0;
        break;

      case "End":
        next = tabs.length - 1;
        break;

      default:
        return;
    }

    e.preventDefault();

    const target = tabs[next];
    const el = document.getElementById("tab" + target.id);

    el?.focus();
    uiSelectTab(target.id);
  };

  b.onclick = e => {
    const button = e.target.closest("button");

    if (button) {
      const cmd = button.dataset.act;

      if (cmd === "mute" || cmd === "close") {
        e.stopPropagation();

        if (e.detail < 2) send(cmd, id);
      }

      return;
    }

    if (e.detail < 2) uiSelectTab(id);
  };

  return b;
}

function uiPaintTab(b, t) {
  const selected = t.id === state.id;

  b.classList.toggle("selected", selected);
  b.classList.toggle("pinned", !!t.pinned);
  b.classList.toggle("dormant", !!(t.parked || t.asleep));

  b.tabIndex = selected ? 0 : -1;

  if (b.getAttribute("aria-selected") !== String(selected)) {
    b.setAttribute("aria-selected", String(selected));
  }

  if (t.group) {
    b.dataset.group = t.group;
  } else if (b.dataset.group) {
    delete b.dataset.group;
  }

  const favicon = icons.get(t.id);

  const signature = JSON.stringify([
    t.title,
    t.url,
    t.asleep,
    t.parked,
    t.keep,
    t.muted,
    t.audio,
    t.busy,
    t.pinned
  ]);

  if (b.snapshot === signature && b.favicon === favicon) return;

  b.snapshot = signature;
  b.favicon = favicon;

  const title = t.title || host(t.url) || "Новая вкладка";

  let hint = title;

  if (t.parked) hint += " · Выгружена";
  else if (t.asleep) hint += " · Спит";
  else if (t.keep) hint += " · Оставлена в памяти";

  if (t.pinned) hint += " · Закреплена";
  if (t.muted) hint += " · Звук выключен";

  hint += "\nДвойной щелчок — закрыть";

  b.title = hint;
  b.setAttribute("aria-label", title);

  let glyph;

  if (t.busy) {
    glyph = '<i class="spin">' + icon("refresh") + "</i>";
  } else if (t.url) {
    glyph = favicon || (
      typeof siteGlyph === "function"
        ? siteGlyph(t)
        : icon("globe")
    );
  } else {
    glyph = logo;
  }

  const audioTitle = t.muted
    ? "Включить звук"
    : "Выключить звук";

  const audio = t.audio || t.muted
    ? '<button type="button" data-act="mute" ' +
      'title="' + audioTitle + '" aria-label="' + audioTitle + '">' +
      icon(t.muted ? "mute" : "audio") +
      "</button>"
    : "";

  const close = t.pinned
    ? ""
    : '<button type="button" data-act="close" data-close="' +
      esc(t.id) + '" title="Закрыть вкладку · Ctrl+W" ' +
      'aria-label="Закрыть вкладку">' +
      icon("x") + "</button>";

  const html =
    glyph +
    "<span>" + esc(title) + "</span>" +
    audio + close;

  if (b.markup !== html) {
    const focused = b.contains(document.activeElement)
      ? document.activeElement.dataset?.act
      : "";

    b.innerHTML = html;
    b.markup = html;

    if (focused === "mute" || focused === "close") {
      b.querySelector('[data-act="' + focused + '"]')
        ?.focus({ preventScroll:true });
    }
  }
}

let uiScrollFrame = 0;

function uiRevealTab() {
  cancelAnimationFrame(uiScrollFrame);

  uiScrollFrame = requestAnimationFrame(() => {
    const current = document.getElementById("tab" + tab.id);

    if (!current || uiTabs.scrollWidth <= uiTabs.clientWidth) return;

    const rect = current.getBoundingClientRect();
    const bounds = uiTabs.getBoundingClientRect();

    if (rect.left < bounds.left) {
      uiTabs.scrollLeft -= bounds.left - rect.left + 4;
    } else if (rect.right > bounds.right) {
      uiTabs.scrollLeft += rect.right - bounds.right + 4;
    }
  });
}

function redraw() {
  const tabs = Array.isArray(state.tabs) ? state.tabs : [];

  const oldUrl = tab.url || "";

  tab = tabs.find(t => t.id === state.id) || tabs[0] || {};

  if (tab.id != null && state.id !== tab.id) {
    state.id = tab.id;
  }

  const ids = new Set(tabs.map(t => String(t.id)));

  for (const el of [...uiTabs.children]) {
    if (!ids.has(el.dataset.id)) el.remove();
  }

  for (let i = 0; i < tabs.length; i++) {
    const t = tabs[i];

    let b = document.getElementById("tab" + t.id);

    if (!b) b = uiCreateTab(t.id);

    if (b !== uiTabs.children[i]) {
      uiTabs.insertBefore(b, uiTabs.children[i] || null);
    }

    uiPaintTab(b, t);
  }

  const changed = prevId !== tab.id;

  if (changed) {
    if (panel) show("");

    uiSetEngines(false);

    if (!$("#findBar")?.hidden) {
      uiCloseFind(false);
    }

    if (prevId != null && prevId !== tab.id) {
      addressEditing = false;
      addressDraft = "";
      address.blur();
    }
    search.value = "";

    prevId = tab.id;

    uiRevealTab();
  }

  if (!tab.url && (changed || oldUrl)) {
    if (typeof clock === "function") clock(true);
  }

  for (const id of icons.keys()) {
    if (!ids.has(String(id))) icons.delete(id);
  }

  if (document.activeElement !== address && !addressEditing) {
    const value = tab.url || "";

    if (address.value !== value) address.value = value;
  }

  const status = $("#status");

  const statusIcon = tab.url
    ? /^https:/i.test(tab.url) ? "lock" : "globe"
    : "search";

  if (status.glyph !== statusIcon) {
    status.innerHTML = icon(statusIcon);
    status.glyph = statusIcon;
  }

  status.title = tab.url
    ? (host(tab.url) || "Сведения о сайте")
    : "Поиск";

  status.setAttribute("aria-label", status.title);

  if (
    tab.url &&
    !(panel === "theme" && section === "clock" && p.widget === "focus") &&
    typeof clockJob !== "undefined"
  ) {
    clearTimeout(clockJob);
  }

  document.body.classList.toggle("web", !!tab.url);
  document.body.classList.toggle("busy", !!tab.busy);

  for (const dir of ["back", "forward"]) {
    const button = $('#tools [data-go="' + dir + '"]');
    if (button) button.disabled = !state[dir];
  }

  const reload = $('#tools [data-go="reload"]');

  if (reload) {
    reload.disabled = !tab.url;

    if (reload.busy !== !!tab.busy) {
      reload.busy = !!tab.busy;
      reload.innerHTML = icon(tab.busy ? "x" : "refresh");

      reload.title = tab.busy
        ? "Остановить загрузку"
        : "Обновить · Ctrl+R";

      reload.setAttribute("aria-label", reload.title);
    }
  }

  if (state.focusNew && !tab.url) {
    search.focus();
    state.focusNew = false;
  }

  activeButtons();

  if (typeof markPins === "function") markPins();
  if (typeof fitTabs === "function") fitTabs();
  if (typeof refreshEdges === "function") refreshEdges(true);

  if (panel === "settings") refreshMemoryControls();
  if (panel === "menu") renderMenu();

  if (typeof updateStorePrompt === "function") {
    updateStorePrompt();
  }

  if (changed || !!oldUrl !== !!tab.url) {
    layout();
  }
}

uiTabs.addEventListener("wheel", e => {
  if (e.ctrlKey || e.metaKey) return;
  if (uiTabs.scrollWidth <= uiTabs.clientWidth) return;
  if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;

  const factor = e.deltaMode === 1
    ? 32
    : e.deltaMode === 2
      ? uiTabs.clientWidth
      : 1;

  e.preventDefault();
  uiTabs.scrollLeft += e.deltaY * factor;
}, { passive:false });

/* Закладки */

function bookmark() {
  if (!tab.url) return;

  const i = p.bookmarks.findIndex(item => item.url === tab.url);

  if (i < 0) {
    p.bookmarks.unshift({
      url:tab.url,
      title:tab.title || host(tab.url) || tab.url
    });

    if (typeof rememberCurrent === "function") {
      rememberCurrent();
    }
  } else {
    p.bookmarks.splice(i, 1);
  }

  save();
  activeButtons();

  toast(i < 0 ? "Добавлено в закладки" : "Закладка удалена");

  if (panel === "bookmarks") renderLibrary();
}

/* Панели */

const titles = {
  theme:"Оформление",
  settings:"Настройки",
  menu:"Меню",
  history:"История",
  downloads:"Загрузки",
  bookmarks:"Закладки",
  edit:"Быстрая ссылка",
  clear:"Очистка данных",
  about:"О Клевере",
  tools:"Инструменты",
  tasks:"Диспетчер задач",
  sitePerms:"Разрешения сайта",
  qr:"QR-код",
  translate:"Перевод",
  audioEq:"Эквалайзер",
  snippets:"Сниппеты",
  blockedLog:"Журнал блокировок",
  extensions:"Расширения",
  vpn:"VPN",
  vault:"Пароли",
  pin:"Сайт на панели",
  shield:"Блокировка рекламы",
  fingerprint:"Отпечаток браузера",
  siteInfo:"Сведения о сайте",
  dataViewer:"Просмотр данных",
  templates:"Шаблоны текста",
  agentPanel:"Локальный агент",
  kleverLinks:"Страницы Клевера",
  sourceView:"Исходный код"
};

const toggle = (key, name) =>
  '<label class="row">' + esc(name) +
  '<input type="checkbox" data-key="' + esc(key) + '"' +
  (p[key] ? " checked" : "") + "></label>";

const select = (key, name, values) =>
  '<label class="row">' + esc(name) +
  '<select data-key="' + esc(key) + '">' +
  Object.entries(values).map(([value, label]) =>
    '<option value="' + esc(value) + '"' +
    (String(value) === String(p[key]) ? " selected" : "") +
    ">" + esc(label) + "</option>"
  ).join("") + "</select></label>";

const menu = (key, glyph, name, hint = "") =>
  '<button type="button" class="row menuitem" data-go="' +
  esc(key) + '">' + icon(glyph) + esc(name) +
  "<small>" + esc(hint) + "</small></button>";

function show(name) {
  name = String(name || "");

  if (panel === name) return;

  if (name && !Object.hasOwn(titles, name)) {
    console.warn("[Клевер] Неизвестная панель:", name);
    return;
  }

  uiFlushSave();
  uiSetEngines(false);

  panel = name;

  if (typeof movePanel === "function") {
    movePanel(name);
  } else {
    uiPanel.hidden = !name;
  }

  if (name) {
    render();
    content.scrollTop = 0;
  }

  activeButtons();
  slideLayout();
}

function editTile(index) {
  if (index !== -1 && !p.tiles[index]) return;

  editing = index;

  if (panel === "edit") render();
  else show("edit");

  const input = $("#tileName");

  input?.focus();
  input?.select();
}

/* Настройки */

function uiPrivacySwitch(key, label, on) {
  return '<button type="button" class="row shieldToggle" ' +
    'data-ptog="' + esc(key) + '" role="switch" ' +
    'aria-checked="' + !!on + '">' +
    esc(label) + "<i></i></button>";
}

function uiSettingsGroup(title, html, keywords = "") {
  return '<section class="uiSettingsGroup" data-search="' +
    esc((title + " " + keywords).toLowerCase()) + '">' +
    "<h3>" + esc(title) + "</h3>" + html + "</section>";
}

function uiFilterSettings() {
  const input = $("#uiSettingsSearch");
  if (!input) return;

  const words = input.value.trim()
    .toLocaleLowerCase("ru")
    .split(/\s+/)
    .filter(Boolean);

  let count = 0;

  content.querySelectorAll(".uiSettingsGroup").forEach(group => {
    const text = (
      group.dataset.search + " " + group.textContent
    ).toLocaleLowerCase("ru");

    const visible = words.every(word => text.includes(word));

    group.hidden = !visible;
    if (visible) count++;
  });

  const empty = $("#uiSettingsEmpty");

  if (empty) empty.hidden = count !== 0;
}

function uiSyncPrivacySettings() {
  if (panel !== "settings") return;

  const ps = typeof privacyState !== "undefined"
    ? privacyState || {}
    : {};

  content.querySelectorAll("[data-ptog]").forEach(button => {
    const key = button.dataset.ptog;

    if (Object.hasOwn(ps, key)) {
      button.setAttribute("aria-checked", String(!!ps[key]));
    }
  });

  const mode = $("#dohMode");
  const custom = $("#dohCustom");

  if (!mode || !custom || mode.dataset.dirty) return;

  if (ps.dohMode && document.activeElement !== mode) {
    mode.value = ps.dohMode;
  }

  if (document.activeElement !== custom) {
    custom.value = ps.dohCustom || "";
  }

  custom.hidden = mode.value !== "custom";
}

function uiRenderSettings() {
  const ps = typeof privacyState !== "undefined"
    ? privacyState || {}
    : {};

  const sw = (key, name) => uiPrivacySwitch(key, name, ps[key]);

  const modes = {
    system:"Системный",
    cloudflare:"Cloudflare",
    adguard:"AdGuard",
    quad9:"Quad9",
    custom:"Свой URL"
  };

  const dns = Object.entries(modes).map(([key, label]) =>
    '<option value="' + key + '"' +
    (ps.dohMode === key ? " selected" : "") +
    ">" + label + "</option>"
  ).join("");

  const live = typeof liveWallActive !== "undefined" && liveWallActive;

  const cookieStatus = typeof cookieImportStatus !== "undefined"
    ? cookieImportStatus
    : "";

  content.innerHTML =
    '<input id="uiSettingsSearch" class="field" type="search" ' +
    'placeholder="Поиск по настройкам" autocomplete="off" ' +
    'aria-label="Поиск по настройкам">' +

    '<div id="uiSettingsEmpty" class="muted" hidden>' +
    "Ничего не найдено. Попробуйте другой запрос.</div>" +

    uiSettingsGroup("Окна и запуск",
      '<div class="group">' +

      select(
        "engine",
        "Поисковик",
        Object.fromEntries(Object.keys(engines).map(name => [name, name]))
      ) +

      toggle("restore", "Открывать прошлые вкладки") +
      toggle("welcome", "Приветствие при запуске") +
      sw("autoGameMode", "Автоматический Game-режим") +

      '<button class="row" data-feat="incognito">' +
      icon("incognito") +
      'Окно инкогнито<kbd>Ctrl+Shift+N</kbd></button>' +

      '<button class="row" data-feat="newWindow">' +
      icon("win") +
      'Новое окно<kbd>Ctrl+N</kbd></button>' +

      '<button class="row" data-compact-toggle="1">' +
      icon("full") + "Компактный режим</button>" +

      '<button class="row" data-go="commandPalette">' +
      icon("command") +
      'Палитра команд<kbd>Ctrl+K</kbd></button>' +

      '<button class="row" data-go="tasks">' +
      icon("tasks") +
      'Диспетчер задач<kbd>Shift+Esc</kbd></button>' +

      "</div>",
      "поиск браузер старт запуск вкладки"
    ) +

    uiSettingsGroup("Приватность и сеть",
      '<div class="group">' +

      sw("stripTracking", "Удалять метки отслеживания") +
      sw("httpsUpgrade", "Автоматический переход на HTTPS") +
      sw("antiClipboardHijack", "Защита буфера обмена") +
      sw("darkSites", "Тёмная тема для светлых сайтов") +

      menu("fingerprint", "lock", "Отпечаток браузера") +
      menu("siteInfo", "globe", "Что сайт о вас знает") +
      menu("shield", "guard", "Блокировка рекламы") +
      menu("vpn", "vpn", "VPN для браузера") +

      "</div>" +

      '<div class="featBox">' +
      '<label class="fieldLabel">DNS поверх HTTPS (DoH)' +
      '<select id="dohMode" class="field">' +
      dns + "</select></label>" +

      '<input id="dohCustom" class="field" type="url" ' +
      'placeholder="https://dns.example/dns-query" ' +
      'value="' + esc(ps.dohCustom || "") + '"' +
      (ps.dohMode === "custom" ? "" : " hidden") + ">" +

      '<button class="secondary" data-paction="saveDoh">' +
      "Сохранить DNS</button></div>",
      "dns doh vpn utm gclid yclid безопасность геолокация"
    ) +

    uiSettingsGroup("Оформление",
      '<div class="group">' +

      menu("theme", "palette", "Темы, цвета и обои") +
      menu("clockStyle", "history", "Часы и виджеты") +
      menu("addPin", "plus", "Сайт на боковую панель") +

      '<button class="row" data-feat="liveWallpaper">' +
      icon("play") + "Живые обои · WebM / MP4</button>" +

      (live
        ? '<button class="row warn" data-feat="clearLiveWallpaper">' +
          icon("x") + "Убрать живые обои</button>"
        : "") +

      "</div>",
      "фон дизайн тема градиент часы"
    ) +

    uiSettingsGroup("Производительность",
      '<div class="group">' +

      toggle("eco", "Лёгкий интерфейс") +

      '<div class="muted">' +
      "Снижает нагрузку от визуальных эффектов." +
      "</div>" +

      select("sleep", "Сон вкладок", {
        0:"Выкл.",
        1:"Через 1 мин",
        5:"Через 5 мин",
        15:"Через 15 мин",
        30:"Через 30 мин",
        60:"Через 60 мин"
      }) +

      '<div id="memoryControls"></div>' +

      toggle("motion", "Анимации") +
      toggle("sfx", "Звуки интерфейса") +

      "</div>",
      "память оперативная ram cpu экономия выгрузка"
    ) +

    uiSettingsGroup("Загрузки и данные",
      '<div class="group">' +

      toggle("remember", "Сохранять историю посещений") +
      sw("smartDownloads", "Сортировать загрузки по категориям") +

      menu("extensions", "puzzle", "Расширения") +
      menu("vault", "key", "Пароли и автозаполнение") +

      '<button class="row" data-bmio="backupZip">' +
      icon("backup") + "Резервная копия профиля</button>" +

      '<button class="row" data-bmio="restoreZip">' +
      icon("refresh") + "Восстановить профиль из ZIP</button>" +

      '<button class="row" data-bmio="importHtml">' +
      icon("download") + "Импорт закладок из HTML</button>" +

      '<button class="row" data-bmio="exportHtml">' +
      icon("backup") + "Экспорт закладок в HTML</button>" +

      '<button class="row warn" data-go="clear">' +
      icon("x") + "Очистить данные сайтов</button>" +

      "</div>",
      "история кэш кеш cookie файлы закладки"
    ) +

    uiSettingsGroup("Инструменты",
      '<div class="group">' +

      menu("tools", "tune", "Все инструменты") +
      menu("snippets", "code", "Сниппеты userCSS / userJS") +
      menu("templates", "md", "Шаблоны текста") +
      menu("dataViewer", "file", "Просмотр CSV / JSON") +
      menu("agentPanel", "zap", "CLI / AI-агент") +
      menu("kleverLinks", "home", "Страницы klever://") +

      "</div>",
      "переводчик qr скриншот код"
    ) +

    uiSettingsGroup("Импорт cookie",
      '<button class="secondary" data-cookie-import="1">' +
      "Импортировать из файла…</button>" +

      '<div class="muted" id="cookieImportStatus">' +
      esc(cookieStatus || "Поддерживаются cookies.txt и JSON-файлы собственного профиля.") +
      "</div>",
      "куки cookies"
    ) +

    uiSettingsGroup("Быстрые ссылки",
      '<div class="group">' +

      p.tiles.map((item, i) =>
        '<button class="row" data-edit="' + i + '">' +
        icon("edit") +
        '<span class="trim">' + esc(item.title) + "</span></button>"
      ).join("") +

      "</div>" +

      '<button class="secondary" data-edit="-1">' +
      "Добавить ссылку</button>",
      "ярлыки плитки стартовая страница"
    ) +

    uiSettingsGroup("Обновления",
      '<div id="updaterSettingsBox" class="featBox"></div>' +
      menu("about", "globe", "Версия и лицензии"),
      "версия обновление браузера github"
    );

  $("#uiSettingsSearch").oninput = uiFilterSettings;

  const mode = $("#dohMode");
  const custom = $("#dohCustom");

  mode.onchange = () => {
    mode.dataset.dirty = "1";
    custom.hidden = mode.value !== "custom";

    if (!custom.hidden) custom.focus();
  };

  custom.addEventListener("input", () => {
    mode.dataset.dirty = "1";
  });

  content.querySelector('[data-paction="saveDoh"]')
    ?.addEventListener("click", () => {
      delete mode.dataset.dirty;
    });

  if (typeof refreshMemoryControls === "function") {
    refreshMemoryControls();
  }

  if (typeof syncCompactButtons === "function") {
    syncCompactButtons();
  }

  if (typeof renderUpdaterSettings === "function") {
    renderUpdaterSettings();
    send("updater", { action:"get" });
  }

  send("privacy", { action:"get" });
}

function uiRenderTileEditor() {
  const item = p.tiles[editing] || { title:"", url:"" };

  content.innerHTML =
    '<label>Название' +
    '<input class="field" id="tileName" maxlength="32" ' +
    'autocomplete="off" placeholder="Название сайта" ' +
    'value="' + esc(item.title) + '"></label>' +

    '<label>Адрес' +
    '<input class="field" id="tileUrl" maxlength="4096" ' +
    'spellcheck="false" autocomplete="off" ' +
    'placeholder="example.com" ' +
    'value="' + esc(item.url) + '"></label>' +

    '<div class="muted" id="uiTileHint">' +
    "Можно указать адрес без https://" +
    "</div>" +

    '<button class="primary" data-go="saveTile">' +
    icon("check") + "Сохранить</button>" +

    (editing >= 0
      ? '<button class="secondary warn" data-go="deleteTile">' +
        "Удалить ссылку</button>"
      : "");

  const input = $("#tileUrl");
  const hint = $("#uiTileHint");

  input.oninput = () => {
    const value = input.value.trim();
    const url = urlOf(value, true);

    hint.textContent = !value
      ? "Можно указать адрес без https://"
      : url
        ? host(url)
        : "Проверьте адрес сайта";
  };
}

function render() {
  const title = $("#panelTitle") || $("#panel h2");

  if (title) title.textContent = titles[panel] || "Клевер";

  try {
    switch (panel) {
      case "pin":
        renderPin();
        break;

      case "shield":
        renderShield();
        break;

      case "extensions":
        renderExtensions();
        send("extensions", { action:"list" });
        break;

      case "vault":
        renderVault();
        send("vault", { action:"get" });
        break;

      case "vpn":
        renderVpn();
        send("vpn", { action:"get" });
        break;

      case "tools":
        renderTools();
        send("privacy", { action:"get" });
        break;

      case "sitePerms":
        renderSitePerms();
        send("privacy", { action:"get" });
        break;

      case "tasks":
        renderTasks();
        send("features", { action:"taskList" });
        break;

      case "snippets":
        renderSnippets();
        send("features", { action:"snippetsGet" });
        break;

      case "blockedLog":
        renderBlockedLog();
        send("features", { action:"blockedLog" });
        break;

      case "audioEq":
        renderAudioEq();
        send("features", { action:"getAudioEq" });
        break;

      case "translate":
        renderTranslate();
        send("privacy", { action:"get" });
        break;

      case "qr":
        renderQr();
        break;

      case "sourceView":
        renderSourceView();
        break;

      case "kleverLinks":
        renderKleverLinks();
        break;

      case "siteInfo":
        renderSiteInfo();
        send("v10", { action:"siteInfo" });
        break;

      case "dataViewer":
        renderDataViewer();
        break;

      case "templates":
        renderTemplates();
        send("v10", { action:"getState" });
        break;

      case "agentPanel":
        renderAgentPanel();
        send("v10", { action:"getState" });
        break;

      case "fingerprint":
        renderFingerprint();
        send("fingerprint", { action:"get" });
        break;

      case "menu":
        renderMenu();
        break;

      case "theme":
        renderStyle();
        break;

      case "settings":
        uiRenderSettings();
        break;

      case "edit":
        uiRenderTileEditor();
        break;

      case "about":
        content.innerHTML =
          '<div class="muted">Получаем сведения о версии…</div>';

        send("about");
        break;

      case "clear":
        content.innerHTML =
          "<h3>Удалить данные браузера?</h3>" +
          "<p>Будут удалены история, кэш, файлы cookie и локальные данные сайтов.</p>" +
          '<p class="muted">На сайтах потребуется снова войти в аккаунты. Закладки сохранятся.</p>' +
          '<button class="secondary warn" data-go="clearData">' +
          "Удалить данные</button>" +
          '<button class="secondary" data-go="settings">Отмена</button>';
        break;

      case "history":
      case "bookmarks":
      case "downloads":
        renderLibrary();
        break;
    }
  } catch (error) {
    console.error("[Клевер] Ошибка панели:", panel, error);

    content.innerHTML =
      "<h3>Не удалось открыть раздел</h3>" +
      '<p class="muted">Проверьте подключение модуля браузера и повторите попытку.</p>' +
      '<button class="primary" data-go="retryPanel">Повторить</button>' +
      '<button class="secondary" data-go="settings">Настройки</button>';
  }
}

/* Изменение параметров */

content.oninput = e => {
  const el = e.target;

  if (el.dataset.edge) {
    if (typeof editOutline === "function") editOutline(el);
    return;
  }

  const key = el.dataset.key;

  if (!key || ["__proto__", "constructor", "prototype"].includes(key)) {
    return;
  }

  let value = el.value;

  if (el.type === "checkbox") {
    value = el.checked;
  } else if (
    el.type === "range" ||
    el.type === "number" ||
    key === "sleep" ||
    key === "limit"
  ) {
    value = Number(el.value);

    if (!Number.isFinite(value)) return;
  }

  p[key] = value;

  if (key === "limit" || key === "sleep") {
    refreshMemoryControls();
  }

  if (key === "linkPalette") {
    if (p.linkPalette) {
      const index = themes.findIndex(theme => theme[1] === p.scene);

      if (index >= 0) {
        p.theme = index;
        p.customColors = false;
        p.scene = "auto";
      }
    }

    renderStyle();
  }

  if (key === "note") {
    updateClockStyle();
    uiSaveSoon();
    return;
  }

  if (el.type === "color" && (key === "a" || key === "b")) {
    p.customColors = true;
  }

  if (el.type === "range" && el.nextElementSibling) {
    el.nextElementSibling.textContent = el.value;
  }

  const cssKeys = {
    glow:"glow",
    dim:"dimness",
    opacity:"glass",
    tileSize:"size"
  };

  if (el.type === "range" && Object.hasOwn(cssKeys, key)) {
    const cssValue = key === "tileSize"
      ? p[key] + "px"
      : p.eco && key === "glow"
        ? 0
        : p[key] / 100;

    document.documentElement.style.setProperty(
      "--" + cssKeys[key],
      cssValue
    );

    if (key === "tileSize" && typeof refreshEdges === "function") {
      refreshEdges();
    }
  } else if ([
    "seconds",
    "hour12",
    "clockDate",
    "clockAnim",
    "zone",
    "clockAlpha",
    "clockSize",
    "focusMinutes"
  ].includes(key)) {
    updateClockStyle();
  } else {
    appearance();
  }

  if (el.type === "range" || el.type === "color") {
    uiSaveSoon();
  } else {
    save();
  }
};

content.onchange = e => {
  const el = e.target;

  if (el.type === "range" || el.type === "color") {
    if (uiSaveTimer) uiFlushSave();
    else if (el.dataset.key || el.dataset.edge) save();
  }

  if (el.type === "color" && !el.dataset.edge && panel === "theme") {
    const top = content.scrollTop;

    renderStyle();

    content.scrollTop = top;
  }
};

/* Основные команды */

let uiHistoryConfirmTimer = 0;

function action(cmd) {
  if (!cmd || typeof cmd !== "string") return;

  if (Object.hasOwn(titles, cmd)) {
    show(panel === cmd ? "" : cmd);
    return;
  }

  switch (cmd) {
    case "retryPanel":
      render();
      return;

    case "commandPalette":
      if (typeof openCmdPalette === "function") {
        show("");
        openCmdPalette();
      } else {
        toast("Палитра команд недоступна");
      }
      return;

    case "addPin":
      editPin(-1);
      return;

    case "savePin":
      savePin();
      return;

    case "deletePin":
      if (
        !Number.isInteger(editingPin) ||
        editingPin < 0 ||
        editingPin >= p.pins.length
      ) return;

      p.pins.splice(editingPin, 1);
      pins();
      save();
      show("");
      toast("Сайт удалён с панели");
      return;

    case "keep":
      send("keep");
      return;

    case "clockStyle":
      section = "clock";

      if (panel === "theme") {
        renderStyle();
        content.scrollTop = 0;
      } else {
        show("theme");
      }
      return;

    case "game":
      switchMode(!p.game);
      return;

    case "pickWallpaper":
    case "resetWallpaper":
      send(cmd);
      return;

    case "sidebar":
      p.sidebar = !p.sidebar;
      appearance();
      save();
      slideLayout();
      return;

    case "bookmark":
      bookmark();
      return;

    case "home":
      show("");

      if (tab.url) {
        send("new");
      } else {
        search.focus();
      }
      return;

    case "find":
      openFindBar();
      return;

    case "address":
      address.focus();
      address.select();
      return;

    case "saveTile": {
      const nameInput = $("#tileName");
      const urlInput = $("#tileUrl");

      if (!nameInput || !urlInput) return;

      const title = nameInput.value.trim();
      const url = urlOf(urlInput.value, true);

      if (!title) {
        toast("Введите название сайта");
        nameInput.focus();
        return;
      }

      if (!url) {
        toast("Проверьте адрес сайта");
        urlInput.focus();
        return;
      }

      const duplicate = p.tiles.some((item, i) =>
        i !== editing && urlOf(item.url, true) === url
      );

      if (duplicate) {
        toast("Такая ссылка уже есть на стартовой странице");
        urlInput.focus();
        return;
      }

      if (editing < 0) {
        if (p.tiles.length >= 11) {
          toast("Можно добавить до 11 быстрых ссылок");
          return;
        }

        p.tiles.push({ title, url });
      } else {
        if (!p.tiles[editing]) return;

        p.tiles[editing] = { title, url };
      }

      p.links = true;

      save();
      tiles();
      appearance();
      show("");

      toast(editing < 0 ? "Ссылка добавлена" : "Ссылка изменена");
      return;
    }

    case "deleteTile":
      if (editing < 0 || editing >= p.tiles.length) return;

      p.tiles.splice(editing, 1);

      tiles();
      save();
      show("");

      toast("Быстрая ссылка удалена");
      return;

    case "clearHistory": {
      const button = $('[data-go="clearHistory"]');

      if (!button) return;

      if (!button.dataset.confirm) {
        const original = button.innerHTML;

        button.dataset.confirm = "1";
        button.textContent = "Подтвердить очистку истории";

        clearTimeout(uiHistoryConfirmTimer);

        uiHistoryConfirmTimer = setTimeout(() => {
          if (!button.isConnected) return;

          delete button.dataset.confirm;
          button.innerHTML = original;
        }, 4000);

        return;
      }

      clearTimeout(uiHistoryConfirmTimer);
      delete button.dataset.confirm;

      send(cmd);
      return;
    }

    case "clearData":
      if (panel !== "clear") return;

      show("");
      send("clearData");
      return;
  }

  if (!["min", "max", "quit"].includes(cmd)) show("");

  if (cmd === "quit") uiFlushSave();

  send(cmd);
}

/* Общий обработчик кнопок */

document.addEventListener("click", e => {
  if (e.defaultPrevented || !(e.target instanceof Element)) return;

  const b = e.target.closest("button");

  if (!b || b.disabled) return;

  const d = b.dataset;

  if (d.act || d.find || d.engine || d.tileIndex != null) return;

  if (d.shieldRemove) {
    send("shield", {
      action:"removeSite",
      site:d.shieldRemove
    });
    return;
  }

  if (d.shield) {
    send("shield", d.shield);
    return;
  }

  if (d.pinmark != null) {
    const item = p.bookmarks[Number(d.pinmark)];

    if (item) appendPin(item);
    return;
  }

  if (d.pinpick != null) {
    const item = p.bookmarks[Number(d.pinpick)];
    const title = $("#pinTitle");
    const url = $("#pinUrl");

    if (item && title && url) {
      title.value = item.title || "";
      url.value = item.url || "";
      url.preview?.();
    }

    return;
  }

  if (typeof vpnClick === "function" && vpnClick(b)) return;
  if (typeof extensionsClick === "function" && extensionsClick(b)) return;
  if (typeof vaultClick === "function" && vaultClick(b)) return;
  if (typeof libraryClick === "function" && libraryClick(b)) return;
  if (typeof styleClick === "function" && styleClick(d)) return;

  if (d.entry != null) {
    const items = panel === "history" ? visits : p.bookmarks;
    const item = items[Number(d.entry)];

    if (!item?.url) return;

    if (e.ctrlKey || e.metaKey) {
      send("newUrl", item.url);
    } else {
      openUrl(item.url);
    }

    return;
  }

  if (d.remove != null) {
    const index = Number(d.remove);

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= p.bookmarks.length
    ) return;

    p.bookmarks.splice(index, 1);

    save();
    activeButtons();
    entries();

    return;
  }

  if (d.edit != null) {
    const index = Number(d.edit);

    if (Number.isInteger(index)) editTile(index);
    return;
  }

  if (d.zoom != null) {
    const direction = Number(d.zoom);

    if (!Number.isFinite(direction)) return;

    const current = Number(state.zoom) || 1;

    const value = direction
      ? Math.round((current + .1 * direction) * 100) / 100
      : 1;

    send("zoom", Math.max(.25, Math.min(5, value)));
    return;
  }

  if (d.go) action(d.go);
});

$("#panelClose").onclick = e => { e?.stopPropagation?.(); show(""); };
document.addEventListener("pointerdown", e => {
  if (!panel) return;
  if (e.target.closest?.("#panel, #themeBtn, #rail, #tools, #tabs, #bar, #smartDrop, .syncModal, #updateModal, #cmdPalette")) return;
  show("");
}, { passive: true });

/* Горячие клавиши */

function uiModalOpen() {
  const selectors = [
    "#cmdPaletteBackdrop",
    "#updateModalBackdrop",
    "#vaultModal",
    "#syncModalBackdrop",
    "#marketModalBackdrop",
    "#containersModalBackdrop",
    "#focusModalBackdrop",
    "#pdfAnnotBackdrop",
    "#onboardingBackdrop",
    "#visualsModalBackdrop",
    "#focusModalBackdrop",
    "#v27CmdOverlay",
    "#studioModal",
    "#v31StudioOverlay",
    "#shotEditor",
    "#v30ShotOverlay",
    "#readerOverlay",
    "#v27ReaderOverlay"
  ];

  return selectors.some(selector => {
    const el = $(selector);

    return el &&
      !el.hidden &&
      el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility !== "hidden";
  });
}

document.addEventListener("keydown", e => {
  if (e.defaultPrevented || e.isComposing) return;

  if (e.key === "Escape") {
    if (uiModalOpen()) return;

    if (!uiEngines.hidden) {
      e.preventDefault();
      uiSetEngines(false);
      uiEngine.focus();
      return;
    }

    const find = $("#findBar");

    if (find && !find.hidden) {
      e.preventDefault();
      uiCloseFind(true);
      return;
    }

    if (panel) {
      e.preventDefault();
      show("");

      if (tab.url) send("focus");
      return;
    }

    if (document.activeElement === address) {
      e.preventDefault();
      addressEditing = false;
      addressDraft = "";
      address.value = tab.url || "";
      address.blur();

      if (tab.url) send("focus");
      return;
    }

    if (document.activeElement === search) {
      e.preventDefault();

      if (search.value) search.value = "";
      else search.blur();

      return;
    }

    send("focus");
    return;
  }

  if (uiModalOpen()) return;

  if (
    (e.key === "F5" || (e.ctrlKey && e.code === "KeyR")) &&
    tab.url &&
    !e.altKey
  ) {
    e.preventDefault();

    if (!e.repeat) send("reload");
    return;
  }

  if (e.key !== "Enter" || e.repeat) return;

  if (
    panel === "edit" &&
    ["tileName", "tileUrl"].includes(e.target.id)
  ) {
    e.preventDefault();
    action("saveTile");
    return;
  }

  if (
    panel === "pin" &&
    ["pinTitle", "pinUrl"].includes(e.target.id)
  ) {
    e.preventDefault();
    action("savePin");
  }
});

/* Поиск на странице */

let findTimer = 0;

function uiSendFind(back = false) {
  clearTimeout(findTimer);
  findTimer = 0;

  const bar = $("#findBar");
  const input = $("#findInput");

  if (!bar || bar.hidden || !input) return;

  send("find", {
    query:input.value,
    back:!!back
  });

  if (!input.value) $("#findStatus").textContent = "";
}

function openFindBar() {
  const bar = $("#findBar");
  const input = $("#findInput");

  if (!bar || !input) return;

  uiSetEngines(false);

  bar.hidden = false;

  input.focus();
  input.select();

  if (input.value) uiSendFind(false);

  layout();
}

function uiCloseFind(focusPage = true) {
  const bar = $("#findBar");

  if (!bar || bar.hidden) return;

  clearTimeout(findTimer);
  findTimer = 0;

  bar.hidden = true;

  const status = $("#findStatus");
  if (status) status.textContent = "";

  send("find", { query:"" });

  if (focusPage && tab.url) send("focus");

  layout();
}

(() => {
  const bar = $("#findBar");
  const input = $("#findInput");

  if (!bar || !input) return;

  input.oninput = e => {
    if (e.isComposing) return;

    clearTimeout(findTimer);

    if (!input.value) {
      uiSendFind(false);
      return;
    }

    findTimer = setTimeout(() => {
      uiSendFind(false);
    }, 120);
  };

  input.onkeydown = e => {
    if (e.isComposing || e.key !== "Enter") return;

    e.preventDefault();
    uiSendFind(e.shiftKey);
  };

  bar.onclick = e => {
    const b = e.target.closest("button[data-find]");

    if (!b) return;

    e.preventDefault();

    switch (b.dataset.find) {
      case "next":
        uiSendFind(false);
        break;

      case "prev":
        uiSendFind(true);
        break;

      case "close":
        uiCloseFind(true);
        return;
    }

    input.focus();
  };
})();

/* Сообщения WebView2 */

function uiReceiveModule(name, callback, data) {
  if (typeof callback !== "function") return;

  try {
    callback(data);
  } catch (error) {
    console.error("[Клевер] Ошибка модуля:", name, error);
  }
}

function uiReceiveAbout(m) {
  if (panel !== "about") return;

  const notices = m.notices && typeof m.notices === "object"
    ? m.notices
    : {};

  content.innerHTML =
    "<h3>Клевер " + esc(m.about) + "</h3>" +

    '<p class="muted">Windows x64 · WebView2 ' +
    esc(m.runtime || "—") + "</p>" +

    "<h3>Лицензии компонентов</h3>" +

    Object.entries(notices).map(([name, value]) =>
      '<details class="notice">' +
      "<summary>" + esc(name) + "</summary>" +
      "<pre>" + esc(value) + "</pre>" +
      "</details>"
    ).join("") +

    '<button class="secondary" data-go="settings">' +
    "Вернуться в настройки</button>";
}

function uiReceiveFavicon(m) {
  const id = m.favicon;

  if (id == null) return;

  const current = state.tabs.find(t => String(t.id) === String(id));

  const key = current?.id ?? id;

  if (
    typeof m.image === "string" &&
    m.image.length > 0 &&
    m.image.length <= 524288 &&
    /^[a-zA-Z0-9+/]+={0,2}$/.test(m.image)
  ) {
    const image = m.image;

    if (m.source && typeof rememberIcon === "function") {
      rememberIcon(m.source, image);
    }

    icons.set(
      key,
      '<img width="16" height="16" alt="" draggable="false" ' +
      'src="data:image/png;base64,' + image + '">'
    );
  } else {
    icons.delete(key);
  }

  if (!current) return;

  const el = document.getElementById("tab" + key);

  if (el) {
    uiPaintTab(el, current);

    if (typeof refreshEdges === "function") refreshEdges(true);
  }
}

function uiRevealApplication() {
  if (!pendingReveal) return;

  pendingReveal = false;

  Promise.race([
    Promise.resolve(artReady).catch(() => {}),
    new Promise(resolve => setTimeout(resolve, 1300))
  ]).then(() => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.body.classList.add("mounted");

        layout();
        send("painted");
      });
    });
  });
}

function uiReceiveMessage(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return;

  if ("wallpaper" in m) {
    wallpaper = m.wallpaper;
    photoUrl = wallpaper ? "wallpaper?" + Date.now() : "";
  }

  if (m.init) {
    p = loadStyle(m.options || {});

    if (!Array.isArray(p.tiles)) {
      p.tiles = structuredClone(defaults.tiles);
    }

    if (!Array.isArray(p.pins)) p.pins = [];
    if (!Array.isArray(p.bookmarks)) p.bookmarks = [];

    if (!Object.hasOwn(engines, p.engine)) {
      p.engine = defaults.engine;
    }

    uiInitIcons();

    appearance();
    tiles();
    pins();

    pendingReveal = true;

    lastLayout = "";
    layout();
  }

  if ("wallpaper" in m && !m.init) {
    p.scene = wallpaper ? "photo" : "auto";

    save();
    appearance();

    if (panel === "theme") renderStyle();
  }

  if ("full" in m) {
    document.body.classList.toggle("full", !!m.full);
    lastLayout = "";
    layout();
  }

  if ("maximized" in m && typeof windowState === "function") {
    windowState(m.maximized);
  }

  if (Array.isArray(m.tabs)) {
    state = m;

    redraw();

    if (typeof syncLiveWallpaper === "function") {
      syncLiveWallpaper();
    }

    uiRevealApplication();

    if (m.measure && tab.id != null) {
      const id = Number(tab.id);

      if (Number.isFinite(id)) send("marked", id);
    }
  }

  if (m.favicon != null) {
    uiReceiveFavicon(m);
  }

  if (m.about) uiReceiveAbout(m);

  if (m.shield) {
    shieldState = m.shield;
    updateShield();

    if (panel === "shield") renderShield();
  }

  if (m.transfers && typeof receiveDownloads === "function") {
    uiReceiveModule("Загрузки", receiveDownloads, m.transfers);
  }

  if (m.downloadStarted && typeof showDownloadToast === "function") {
    uiReceiveModule("Уведомление загрузки", showDownloadToast, m.downloadStarted);
  }

  if (m.gameMetrics && typeof updateGameMetrics === "function") {
    uiReceiveModule("Game", updateGameMetrics, m.gameMetrics);
  }

  if (typeof receiveUpdaterMessage === "function") {
    uiReceiveModule("Обновления", receiveUpdaterMessage, m);
  }

  if (typeof receiveV27Message === "function") {
    uiReceiveModule("V27", receiveV27Message, m);
  }

  if (typeof receiveV30Message === "function") {
    uiReceiveModule("V30", receiveV30Message, m);
  }

  if (m.containers && typeof receiveContainersMessage === "function") {
    uiReceiveModule("Контейнеры", receiveContainersMessage, m);
  }

  if (m.focus && typeof receiveFocusMessage === "function") {
    uiReceiveModule("Фокус", receiveFocusMessage, m);
  }

  if (m.sync && typeof receiveSyncMessage === "function") {
    uiReceiveModule("Синхронизация", receiveSyncMessage, m);
  }

  if (m.nativeQuickMenuPick && typeof activateSmartItem === "function" && typeof smartState === "object") {
    const pick = m.nativeQuickMenuPick;
    if (pick.kind === "smartDrop" && smartState.items && smartState.items[pick.index]) {
      activateSmartItem(smartState.items[pick.index]);
    }
  }
  if (m.nativeEq && typeof tabEqMap === "object") {
    tabEqMap[m.nativeEq.tabId] = m.nativeEq.preset;
  }
  if (m.sbMenuAction && typeof receiveSbMenuAction === "function") {
    uiReceiveModule("Меню панели", receiveSbMenuAction, m.sbMenuAction);
  }

  if (typeof receiveV31Message === "function") {
    uiReceiveModule("V31", receiveV31Message, m);
  }

  if (m.extensions && typeof receiveExtensions === "function") {
    uiReceiveModule("Расширения", receiveExtensions, m.extensions);
  }

  if (m.vault && typeof receiveVault === "function") {
    uiReceiveModule("Хранилище", receiveVault, m.vault);
  }

  if (m.vaultGenerated && typeof receiveVaultGenerated === "function") {
    uiReceiveModule("Генератор", receiveVaultGenerated, m.vaultGenerated);
  }

  if (m.vaultReveal && typeof receiveVaultReveal === "function") {
    uiReceiveModule("Хранилище", receiveVaultReveal, m.vaultReveal);
  }

  if ("vaultPrompt" in m && typeof receiveVaultPrompt === "function") {
    uiReceiveModule("Хранилище", receiveVaultPrompt, m.vaultPrompt);
  }

  if (m.vpn && typeof receiveVpn === "function") {
    uiReceiveModule("VPN", receiveVpn, m.vpn);
  }

  if ("vpnClipboard" in m && typeof receiveVpnClipboard === "function") {
    uiReceiveModule("VPN", receiveVpnClipboard, m.vpnClipboard);
  }

  if (typeof receiveFeaturesMessage === "function") {
    uiReceiveModule("Инструменты", receiveFeaturesMessage, m);
  }

  if (typeof receiveV10Message === "function") {
    uiReceiveModule("V10", receiveV10Message, m);
  }

  if (m.privacy && panel === "settings") {
    uiSyncPrivacySettings();
  }

  if (m.findResult) {
    const status = $("#findStatus");
    const bar = $("#findBar");

    if (status && bar && !bar.hidden) {
      const result = m.findResult;

      if (result.cleared) {
        status.textContent = "";
      } else if (
        Number.isFinite(result.current) &&
        Number.isFinite(result.total) &&
        result.total > 0
      ) {
        status.textContent = result.current + " / " + result.total;
      } else {
        status.textContent = result.found
          ? "Найдено"
          : "Не найдено";
      }
    }
  }

  if ("storePrompt" in m && typeof updateStorePrompt === "function") {
    storePrompt = m.storePrompt;
    updateStorePrompt();
  }

  if (m.cookieImport && typeof receiveCookieImport === "function") {
    uiReceiveModule("Импорт cookie", receiveCookieImport, m.cookieImport);
  }

  if (m.historyImportSources) {
    historyImportSources = m.historyImportSources;

    if (panel === "history") renderHistoryImport();
  }

  if (m.historyImportResult) {
    historyImportResult = m.historyImportResult;
    historyImportBusy = false;

    if (panel === "history") renderHistoryImport();
  }

  if (Array.isArray(m.history)) {
    visits = m.history;

    if (panel === "history") entries();
  }

  if (m.visit?.url) {
    visits = [
      m.visit,
      ...visits.filter(item => item.url !== m.visit.url)
    ].slice(0, 5000);

    if (panel === "history") entries();
  }

  if (m.openPanel) show(m.openPanel);

  if (m.toast) toast(m.toast);

  switch (m.action) {
    case "find":
      openFindBar();
      break;

    case "address":
      address.focus();
      address.select();
      break;

    case "type":
      search.focus();
      break;

    case "home":
      show("");
      search.value = "";
      break;

    default:
      if (m.action) action(m.action);
  }
}

if (window.chrome?.webview) {
  window.chrome.webview.addEventListener("message", event => {
    try {
      uiReceiveMessage(event.data);
    } catch (error) {
      console.error("[Клевер] Ошибка обработки сообщения:", error);
    }
  });
} else {
  console.warn("[Клевер] WebView2 недоступен. Нативные команды отключены.");
}

/* Размеры интерфейса */

let uiResizeFrame = 0;

window.addEventListener("resize", () => {
  if (uiResizeFrame) return;

  uiResizeFrame = requestAnimationFrame(() => {
    uiResizeFrame = 0;

    layout();

    if (typeof fitTabs === "function") fitTabs();

    uiRevealTab();
  });
});

if (typeof ResizeObserver !== "undefined") {
  const observer = new ResizeObserver(() => layout());

  observer.observe(uiHeader);
  observer.observe(uiPanel);

  const rail = $("#rail");
  if (rail) observer.observe(rail);
}

/* Синхронизация модальных окон с нативным WebView2 */

(() => {
  const selectors = [
    "#updateModalBackdrop",
    "#cmdPaletteBackdrop",
    "#cmdPalette",
    "#v27CmdOverlay",
    "#readerOverlay",
    "#v27ReaderOverlay",
    "#crashCard",
    "#syncModalBackdrop",
    "#marketModalBackdrop",
    "#annotBackdrop",
    "#transPopover",
    "#translatePop",
    "#v31TransPop",
    "#smartDrop",
    "#sbMenu",
    "#studioModal",
    "#v31StudioOverlay",
    "#shotEditor",
    "#v30ShotOverlay",
    "#vaultModal",
    "#visualsModalBackdrop",
    ".v27-modal-bg",
    ".v30-modal-bg",
    ".v31-overlay"
  ];

  const combined = selectors.join(",");
  const visibility = new Map();
  const tracked = new Set();

  let frame = 0;
  let delayed = 0;

  function isShown(el) {
    if (!el?.isConnected || el.hidden) return false;
    if (el.closest("[hidden]")) return false;

    const style = getComputedStyle(el);

    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      Number(style.opacity) === 0
    ) return false;

    const rect = el.getBoundingClientRect();

    return rect.width > 20 &&
      rect.height > 20 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.left < innerWidth &&
      rect.top < innerHeight;
  }

  function sync() {
    frame = 0;

    const opened = new Set();

    for (const el of [...tracked]) {
      if (!el.isConnected) {
        tracked.delete(el);
        continue;
      }

      if (!isShown(el)) continue;

      for (const selector of selectors) {
        if (el.matches(selector)) opened.add(selector);
      }
    }

    for (const id of selectors) {
      const open = opened.has(id);
      const previous = visibility.get(id) || false;

      if (previous === open) continue;

      if (send("shell-overlay", { id, open })) {
        visibility.set(id, open);
      }
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(sync);
  }

  function scheduleAfterAnimation() {
    schedule();

    clearTimeout(delayed);

    delayed = setTimeout(schedule, 280);
  }

  function collect(node) {
    if (!(node instanceof Element)) return false;

    let changed = false;

    if (node.matches(combined)) {
      tracked.add(node);
      changed = true;
    }

    if (node.childElementCount) {
      node.querySelectorAll(combined).forEach(el => {
        tracked.add(el);
        changed = true;
      });
    }

    return changed;
  }

  function start() {
    document.querySelectorAll(combined).forEach(el => tracked.add(el));

    const observer = new MutationObserver(records => {
      let changed = false;

      for (const record of records) {
        if (record.type === "childList") {
          for (const node of record.addedNodes) {
            if (collect(node)) changed = true;
          }

          if (record.removedNodes.length && tracked.size) {
            for (const el of tracked) {
              if (!el.isConnected) {
                changed = true;
                break;
              }
            }
          }

          continue;
        }

        const target = record.target;

        if (!(target instanceof Element)) continue;

        if (target.matches(combined)) {
          tracked.add(target);
          changed = true;
          continue;
        }

        if (tracked.has(target)) {
          tracked.delete(target);
          changed = true;
          continue;
        }

        for (const el of tracked) {
          if (target.contains(el)) {
            changed = true;
            break;
          }
        }
      }

      if (changed) scheduleAfterAnimation();
    });

    observer.observe(document.body, {
      childList:true,
      subtree:true,
      attributes:true,
      attributeFilter:["hidden", "class", "style", "open"]
    });

    document.addEventListener("transitionend", e => {
      if (tracked.has(e.target)) schedule();
    });

    document.addEventListener("animationend", e => {
      if (tracked.has(e.target)) schedule();
    });

    window.addEventListener("resize", schedule);
    document.addEventListener("visibilitychange", schedule);

    sync();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once:true });
  } else {
    start();
  }
})();

/* Единый обработчик Escape для закрытия верхнего оверлея или меню */
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  const order = [
    "#annotBackdrop",
    "#updateModalBackdrop",
    "#cmdPaletteBackdrop",
    "#transPopover",
    "#smartDrop",
    "#sbMenu",
    "#readerOverlay"
  ];
  for (const sel of order) {
    const el = document.querySelector(sel);
    if (!el || el.hidden) continue;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
    const closeBtn = el.querySelector?.("[data-close],[data-upd='close'],.close,button[aria-label*='Закрыть']");
    if (closeBtn) {
      closeBtn.click();
    } else {
      el.hidden = true;
    }
    e.stopPropagation();
    return;
  }
});
