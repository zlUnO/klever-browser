"use strict";

/* Klever — Visual Polish & UX */

const polishId = id => document.getElementById(id);

function polishRead(key, fallback = null) {
 try {
  return localStorage.getItem(key) ?? fallback;
 } catch {
  return fallback;
 }
}

function polishWrite(key, value) {
 try {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, String(value));
 } catch {}
}

function polishClamp(value, min, max) {
 return Math.max(min, Math.min(Math.max(min, max), value));
}

function polishNumber(value, fallback = 0) {
 const n = Number(value);
 return Number.isFinite(n) ? n : fallback;
}

function polishEco() {
 return document.body.classList.contains("eco") ||
  (typeof p !== "undefined" && !!p?.eco);
}

function polishMotion() {
 return !polishEco() &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
  (typeof p === "undefined" || p?.motion !== false);
}

function polishNotify(text) {
 if (typeof toast === "function") toast(text);
}

function polishLayout() {
 requestAnimationFrame(() => {
  if (typeof layout === "function") layout();
  if (typeof fitTabs === "function") fitTabs();
 });
}

/* Компактный режим */

function syncCompactButtons() {
 const active = document.body.classList.contains("compact");

 document.querySelectorAll("[data-compact-toggle]").forEach(b => {
  b.setAttribute(
   b.getAttribute("role") === "switch" ? "aria-checked" : "aria-pressed",
   String(active)
  );
 });
}

function setCompactMode(on) {
 const active = !!on;

 document.body.classList.toggle("compact", active);
 polishWrite("klever_compact", active ? "1" : "0");

 syncCompactButtons();
 polishLayout();
}

if (polishRead("klever_compact") === "1") {
 document.body.classList.add("compact");
}

/* Подсветка карточек */

let spotRaf = 0;
let spotX = 0;
let spotY = 0;
let spotEl = null;

const polishSpotMedia = matchMedia(
 "(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)"
);

function polishClearSpot() {
 if (spotRaf) cancelAnimationFrame(spotRaf);
 spotRaf = 0;
 spotEl = null;
}

document.addEventListener("pointermove", e => {
 if (
  !polishSpotMedia.matches ||
  document.hidden ||
  document.body.classList.contains("game") ||
  polishEco() ||
  (typeof p !== "undefined" && p?.motion === false)
 ) {
  if (spotEl) polishClearSpot();
  return;
 }

 const card = e.target.closest?.(".extCard,.vpnSub,.featBox,.themeCard");

 if (!card || card.hasAttribute("data-outlined")) {
  if (spotEl) polishClearSpot();
  return;
 }

 spotEl = card;
 spotX = e.clientX;
 spotY = e.clientY;

 if (spotRaf) return;

 spotRaf = requestAnimationFrame(() => {
  spotRaf = 0;

  if (!spotEl?.isConnected) return;

  const r = spotEl.getBoundingClientRect();

  spotEl.style.setProperty("--sx", `${Math.round(spotX - r.left)}px`);
  spotEl.style.setProperty("--sy", `${Math.round(spotY - r.top)}px`);
 });
}, { passive: true });

window.addEventListener("blur", polishClearSpot);

/* Перетаскиваемые часы */

let polishClockReset = null;

function initDraggableClock() {
 const clk = polishId("clock");

 if (!clk || clk.dataset.dragReady) return;

 clk.dataset.dragReady = "1";

 const key = "klever_clock_pos";
 const margin = 10;

 let drag = null;
 let frame = 0;
 let resizeFrame = 0;
 let position = null;
 let suppressClick = false;

 try {
  const saved = JSON.parse(polishRead(key, "null"));

  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
   position = { x: saved.x, y: saved.y };
  }
 } catch {
  polishWrite(key, null);
 }

 function bounds() {
  const start = polishId("start");
  const r = start?.getBoundingClientRect();

  const valid = r && r.width > 0 && r.height > 0;

  return {
   left: valid ? Math.max(margin, r.left + margin) : margin,
   top: valid ? Math.max(margin, r.top + margin) : margin,
   right: valid ? Math.min(innerWidth, r.right) - margin : innerWidth - margin,
   bottom: valid ? Math.min(innerHeight, r.bottom) - margin : innerHeight - margin
  };
 }

 function place(x, y) {
  clk.classList.add("moved");

  const r = clk.getBoundingClientRect();
  const b = bounds();

  if (!r.width || !r.height) return;

  const left = polishClamp(x, b.left, b.right - r.width);
  const top = polishClamp(y, b.top, b.bottom - r.height);

  const currentLeft = parseFloat(clk.style.left) || 0;
  const currentTop = parseFloat(clk.style.top) || 0;

  const offsetX = clk.style.left ? r.left - currentLeft : 0;
  const offsetY = clk.style.top ? r.top - currentTop : 0;

  clk.style.left = `${Math.round(left - offsetX)}px`;
  clk.style.top = `${Math.round(top - offsetY)}px`;

  position = {
   x: Math.round(left),
   y: Math.round(top)
  };
 }

 function savePosition() {
  if (position) polishWrite(key, JSON.stringify(position));
 }

 function restore() {
  if (!position || drag) return;
  place(position.x, position.y);
 }

 function reset() {
  if (frame) cancelAnimationFrame(frame);

  frame = 0;
  drag = null;
  position = null;

  clk.classList.remove("moved");
  clk.style.removeProperty("left");
  clk.style.removeProperty("top");

  polishWrite(key, null);
 }

 polishClockReset = reset;

 function scheduleRestore() {
  if (resizeFrame || !position || drag) return;

  resizeFrame = requestAnimationFrame(() => {
   resizeFrame = 0;
   restore();
  });
 }

 clk.addEventListener("pointerdown", e => {
  if (e.button !== 0 || !e.isPrimary || drag) return;

  const r = clk.getBoundingClientRect();

  suppressClick = false;

  drag = {
   id: e.pointerId,
   startX: e.clientX,
   startY: e.clientY,
   offsetX: e.clientX - r.left,
   offsetY: e.clientY - r.top,
   x: e.clientX,
   y: e.clientY,
   moved: false
  };

  try {
   clk.setPointerCapture(e.pointerId);
  } catch {}
 });

 clk.addEventListener("pointermove", e => {
  if (!drag || e.pointerId !== drag.id) return;

  drag.x = e.clientX;
  drag.y = e.clientY;

  if (!drag.moved) {
   const distance = Math.hypot(
    e.clientX - drag.startX,
    e.clientY - drag.startY
   );

   if (distance < 5) return;

   drag.moved = true;
   suppressClick = true;
  }

  if (frame) return;

  frame = requestAnimationFrame(() => {
   frame = 0;

   if (drag?.moved) {
    place(drag.x - drag.offsetX, drag.y - drag.offsetY);
   }
  });
 });

 function finish(e) {
  if (!drag || (e.pointerId != null && e.pointerId !== drag.id)) return;

  const current = drag;

  if (frame) cancelAnimationFrame(frame);

  frame = 0;
  drag = null;

  if (current.moved) {
   place(current.x - current.offsetX, current.y - current.offsetY);
   savePosition();
  }

  try {
   if (clk.hasPointerCapture(current.id)) {
    clk.releasePointerCapture(current.id);
   }
  } catch {}
 }

 clk.addEventListener("pointerup", finish);
 clk.addEventListener("pointercancel", finish);
 clk.addEventListener("lostpointercapture", finish);

 clk.addEventListener("click", e => {
  if (!suppressClick) return;

  e.preventDefault();
  e.stopImmediatePropagation();
  suppressClick = false;
 }, true);

 clk.addEventListener("dblclick", e => {
  if (!position) return;

  e.preventDefault();
  e.stopPropagation();

  reset();
  polishNotify("Положение часов сброшено");
 });

 if (!clk.title) {
  clk.title = "Перетащите часы · Двойной клик — вернуть на место";
 }

 window.addEventListener("resize", scheduleRestore, { passive: true });

 if (typeof ResizeObserver !== "undefined") {
  const observer = new ResizeObserver(scheduleRestore);

  observer.observe(clk);

  const start = polishId("start");

  if (start) observer.observe(start);
 }

 document.fonts?.ready.then(scheduleRestore).catch(() => {});

 if (position) requestAnimationFrame(restore);
}

/* Определение основного цвета обоев */

let polishWallpaperSource = "";

function sampleWallpaperAccent(img) {
 if (!img?.complete || !img.naturalWidth || !img.naturalHeight) return;

 try {
  const canvas = document.createElement("canvas");

  canvas.width = 24;
  canvas.height = 24;

  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  if (!ctx) return;

  ctx.drawImage(img, 0, 0, 24, 24);

  const pixels = ctx.getImageData(0, 0, 24, 24).data;

  let red = 0;
  let green = 0;
  let blue = 0;
  let weight = 0;

  for (let i = 0; i < pixels.length; i += 4) {
   const r = pixels[i];
   const g = pixels[i + 1];
   const b = pixels[i + 2];
   const a = pixels[i + 3];

   if (a < 128) continue;

   const lum = .2126 * r + .7152 * g + .0722 * b;

   if (lum < 28 || lum > 235) continue;

   const saturation = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
   const w = .4 + saturation;

   red += r * w;
   green += g * w;
   blue += b * w;
   weight += w;
  }

  if (!weight) {
   document.documentElement.style.removeProperty("--wp-dominant");
   return;
  }

  const color = `rgb(${Math.round(red / weight)},${Math.round(green / weight)},${Math.round(blue / weight)})`;

  document.documentElement.style.setProperty("--wp-dominant", color);
 } catch {
  document.documentElement.style.removeProperty("--wp-dominant");
 }
}

function polishSyncWallpaper() {
 const img = document.querySelector("#wall img");

 if (!img) {
  polishWallpaperSource = "";
  document.documentElement.style.removeProperty("--wp-dominant");
  return;
 }

 const src = img.currentSrc || img.src;

 if (!src || !img.complete || !img.naturalWidth) return;
 if (src === polishWallpaperSource) return;

 polishWallpaperSource = src;
 sampleWallpaperAccent(img);
}

const wallObs = new MutationObserver(polishSyncWallpaper);

function polishInitWallpaper() {
 const wall = polishId("wall");

 if (!wall) return;

 wallObs.observe(wall, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["src", "srcset"]
 });

 wall.addEventListener("load", e => {
  if (e.target instanceof HTMLImageElement) polishSyncWallpaper();
 }, true);

 wall.addEventListener("error", e => {
  if (!(e.target instanceof HTMLImageElement)) return;

  polishWallpaperSource = "";
  document.documentElement.style.removeProperty("--wp-dominant");
 }, true);

 polishSyncWallpaper();
}

/* Меню загрузок */

function polishCloseDownloadMenus(except = null) {
 document.querySelectorAll(".dlMoreMenu:not([hidden])").forEach(menu => {
  if (menu === except) return;

  menu.hidden = true;

  menu.closest(".dlMoreWrap")
   ?.querySelector("[data-dl-more]")
   ?.setAttribute("aria-expanded", "false");
 });
}

function polishToggleDownloadMenu(button) {
 const wrap = button.closest(".dlMoreWrap");
 const menu = wrap?.querySelector(".dlMoreMenu");

 if (!menu) return;

 const opening = menu.hidden;

 polishCloseDownloadMenus();

 menu.hidden = !opening;

 button.setAttribute("aria-expanded", String(opening));
 button.setAttribute("aria-haspopup", "true");

 if (!opening) return;

 menu.style.removeProperty("top");
 menu.style.removeProperty("bottom");

 const r = menu.getBoundingClientRect();
 const limit = polishId("content")?.getBoundingClientRect().bottom || innerHeight;

 if (r.bottom > limit - 8 && button.getBoundingClientRect().top > r.height + 12) {
  menu.style.top = "auto";
  menu.style.bottom = "calc(100% + 5px)";
 }
}

/* Вставка VPN-подписки */

async function polishPasteVpn(button) {
 if (button.disabled) return;

 const input = polishId("vpnSubUrl");

 if (!input) return;

 button.disabled = true;

 try {
  if (!navigator.clipboard?.readText) {
   throw new Error("Clipboard unavailable");
  }

  const text = (await navigator.clipboard.readText()).trim();

  if (!input.isConnected) return;

  if (!text) {
   polishNotify("Буфер обмена пуст");
   return;
  }

  if (text.length > 8192 || /[\r\n]/.test(text)) {
   polishNotify("В буфере должна быть одна ссылка на подписку");
   return;
  }

  let url;

  try {
   url = new URL(text);
  } catch {
   polishNotify("Скопируйте корректную ссылку на подписку");
   return;
  }

  if (!["https:", "http:"].includes(url.protocol) || !url.hostname) {
   polishNotify("Поддерживаются ссылки HTTP и HTTPS");
   return;
  }

  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();

  input.setSelectionRange?.(text.length, text.length);

  polishNotify(
   url.protocol === "https:"
    ? "Ссылка вставлена. Проверьте её и нажмите «Добавить»"
    : "Ссылка использует HTTP. Рекомендуется HTTPS"
  );
 } catch {
  input.focus();
  polishNotify("Нет доступа к буферу обмена — используйте Ctrl+V");
 } finally {
  if (button.isConnected) button.disabled = false;
 }
}

document.addEventListener("click", e => {
 const button = e.target.closest?.("button");

 if (button?.matches("[data-dl-more]")) {
  e.preventDefault();
  polishToggleDownloadMenu(button);
  return;
 }

 if (!e.target.closest?.(".dlMoreMenu") || button) {
  polishCloseDownloadMenus();
 }

 if (!button || button.disabled) return;

 if (button.matches("[data-vpn-paste]")) {
  e.preventDefault();
  void polishPasteVpn(button);
  return;
 }

 if (button.matches("[data-compact-toggle]")) {
  e.preventDefault();
  setCompactMode(!document.body.classList.contains("compact"));
 }
});

window.addEventListener("resize", () => {
 polishCloseDownloadMenus();
}, { passive: true });

/* Палитра команд — Ctrl+K */

let cmdIdx = 0;
let cmdItems = [];
let polishCmdFocus = null;
let polishCmdFrame = 0;

function polishNormalize(value) {
 return String(value ?? "")
  .toLowerCase()
  .replace(/ё/g, "е")
  .replace(/\s+/g, " ")
  .trim();
}

function polishCmdOpen() {
 const bd = polishId("cmdPaletteBackdrop");
 return !!bd && !bd.hidden;
}

function buildCmdBackdrop() {
 let bd = polishId("cmdPaletteBackdrop");

 if (bd) return bd;

 bd = document.createElement("div");
 bd.id = "cmdPaletteBackdrop";
 bd.hidden = true;

 bd.innerHTML = `
  <div id="cmdPalette" role="dialog" aria-modal="true"
       aria-label="Палитра команд">
   <input id="cmdInput"
          role="combobox"
          aria-label="Поиск команд и вкладок"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls="cmdList"
          placeholder="Найти вкладку, команду или открыть сайт…"
          autocomplete="off"
          spellcheck="false">
   <div id="cmdList" role="listbox" aria-label="Результаты поиска"></div>
   <div class="cmdFoot">
    <span>↑↓ Выбор · Enter Открыть</span>
    <span id="cmdCount"></span>
    <span>Esc Закрыть</span>
   </div>
  </div>`;

 document.body.append(bd);

 const input = polishId("cmdInput");
 const list = polishId("cmdList");

 bd.addEventListener("pointerdown", e => {
  if (e.target === bd) closeCmdPalette();
 });

 input.addEventListener("input", () => {
  cmdIdx = 0;

  if (polishCmdFrame) cancelAnimationFrame(polishCmdFrame);

  polishCmdFrame = requestAnimationFrame(() => {
   polishCmdFrame = 0;

   if (polishCmdOpen()) renderCmdList(input.value);
  });
 });

 input.addEventListener("keydown", e => {
  if (e.isComposing) return;

  if (!["ArrowDown", "ArrowUp", "Home", "End", "Enter", "Escape", "Tab"].includes(e.key)) {
   return;
  }

  e.preventDefault();
  e.stopPropagation();

  if (polishCmdFrame) {
   cancelAnimationFrame(polishCmdFrame);
   polishCmdFrame = 0;
   renderCmdList(input.value);
  }

  if (e.key === "Escape") {
   closeCmdPalette();
   return;
  }

  if (e.key === "Tab") {
   input.focus();
   return;
  }

  if (!cmdItems.length) return;

  switch (e.key) {
   case "ArrowDown":
    cmdIdx = (cmdIdx + 1) % cmdItems.length;
    break;

   case "ArrowUp":
    cmdIdx = (cmdIdx - 1 + cmdItems.length) % cmdItems.length;
    break;

   case "Home":
    cmdIdx = 0;
    break;

   case "End":
    cmdIdx = cmdItems.length - 1;
    break;

   case "Enter":
    polishRunCommand(cmdIdx);
    return;
  }

  highlightCmd();
 });

 list.addEventListener("pointerdown", e => {
  if (e.target.closest(".cmdItem")) e.preventDefault();
 });

 list.addEventListener("pointermove", e => {
  if (e.pointerType !== "mouse") return;

  const item = e.target.closest(".cmdItem");

  if (!item) return;

  const index = Number(item.dataset.cmdI);

  if (index !== cmdIdx) {
   cmdIdx = index;
   highlightCmd(false);
  }
 });

 list.addEventListener("click", e => {
  const item = e.target.closest(".cmdItem");
  if (item) polishRunCommand(Number(item.dataset.cmdI));
 });

 return bd;
}

function polishRunCommand(index) {
 const command = cmdItems[index];

 if (!command) return;

 closeCmdPalette(false);

 try {
  command.run();
 } catch (error) {
  console.error("Klever command:", error);
  polishNotify("Не удалось выполнить команду");
 }
}

function polishSetTheme(id) {
 if (typeof themes === "undefined" || !Array.isArray(themes)) return;

 const index = themes.findIndex(t => t?.[1] === id);

 if (index < 0) {
  polishNotify("Тема недоступна");
  return;
 }

 p.theme = index;
 p.customColors = false;
 p.scene = "auto";

 appearance();
 save();

 if (typeof panel !== "undefined" && panel === "theme") {
  renderStyle();
 }
}

function getCmdCandidates(q = "") {
 const raw = String(q).trim();
 const needle = polishNormalize(raw);
 const words = needle.split(" ").filter(Boolean);

 const commands = [];
 const tabs = [];

 let order = 0;

 function add(title, meta, run, aliases = "", isTab = false) {
  const name = polishNormalize(title);
  const details = polishNormalize(`${meta} ${aliases}`);
  const all = `${name} ${details}`;

  if (words.length && !words.every(word => all.includes(word))) return;

  let score = 0;

  if (needle) {
   if (name === needle) score += 150;
   else if (name.startsWith(needle)) score += 95;
   else if (name.includes(needle)) score += 65;

   if (details.startsWith(needle)) score += 30;
   if (details.includes(needle)) score += 15;

   for (const word of words) {
    if (name.includes(word)) score += 10;
    if (name.split(" ").some(part => part.startsWith(word))) score += 8;
   }
  }

  const item = { title, meta, run, score, order: order++ };

  (isTab ? tabs : commands).push(item);
 }

 const go = name => () => show(name);
 const feature = action => () => send("features", { action });

 const vault = section => () => {
  vaultTab = section;
  show("vault");
 };

 add("Настройки", "Ctrl+,", go("settings"), "параметры settings");
 add("Оформление и темы", "Внешний вид", go("theme"), "дизайн фон обои theme");
 add("Закладки", "Библиотека", go("bookmarks"), "избранное bookmarks");
 add("История", "Ctrl+H", go("history"), "посещения history");
 add("Загрузки", "Ctrl+J", go("downloads"), "файлы downloads");
 add("Расширения", "Меню", go("extensions"), "плагины addons extensions");
 add("Инструменты", "Меню", go("tools"), "tools функции");

 add(
  document.body.classList.contains("compact")
   ? "Выключить компактный режим"
   : "Включить компактный режим",
  "Вид",
  () => setCompactMode(!document.body.classList.contains("compact")),
  "compact скрыть панель"
 );

 add("VPN: включить или выключить", "VPN",
  () => send("vpn", { action: "toggle" }), "впн прокси");

 add("Настройки VPN", "Сеть", go("vpn"), "впн подписки сервер");
 add("Щит и блокировка рекламы", "Защита", go("shield"), "adblock реклама");
 add("Окно Инкогнито", "Ctrl+Shift+N", feature("incognito"), "приватное окно");
 add("Разделённый экран", "Вкладки", feature("splitToggle"), "split view");

 add("Диспетчер задач", "Shift+Esc", go("tasks"), "память cpu ram");
 add("Эквалайзер и усиление звука", "Звук", go("audioEq"), "громкость басы 200%");
 add("Переводчик", "Страница", go("translate"), "перевести translate");
 add("QR-код страницы", "Страница", go("qr"), "qr поделиться");
 add("Скриншот области", "Страница", feature("screenshot"), "снимок экрана");
 add("Разрешения сайта", "Приватность", go("sitePerms"), "камера микрофон");
 add("Отпечаток браузера", "Приватность", go("fingerprint"), "гео fingerprint");
 add("Журнал блокировок", "Защита", go("blockedLog"), "заблокировано реклама");
 add("Пользовательские скрипты", "Инструменты", go("snippets"), "сниппеты css js");

 add("Пароли и автозаполнение", "Хранилище", vault("logins"), "логины");
 add("Банковские карты", "Хранилище", vault("cards"), "платежи");
 add("Сессии аккаунтов", "Хранилище", vault("sessions"), "аккаунты");
 add("Сгенерировать пароль", "Хранилище", vault("gen"), "генератор пароля");

 add("Заблокировать хранилище", "Безопасность",
  () => send("vault", { action: "lock" }), "защита паролей");

 add("Тема: Матовый — тёмный", "Оформление",
  () => polishSetTheme("tgweb"), "dark темная");

 add("Тема: Матовый — светлый", "Оформление",
  () => polishSetTheme("tgweb-light"), "light светлая");

 add("Тема: Адаптивная (под цвет сайта)", "Оформление",
  () => polishSetTheme("adaptive"), "adaptive адаптивная авто цвет");

 add("Тема: Зимняя сказка ❄", "Оформление",
  () => polishSetTheme("winter"), "winter зима снег сказка новогодняя");

 if (polishId("clock")?.classList.contains("moved")) {
  add("Вернуть часы на место", "Новая вкладка", () => {
   polishClockReset?.();
   polishNotify("Положение часов сброшено");
  }, "сбросить часы положение");
 }

 if (typeof state !== "undefined" && Array.isArray(state?.tabs)) {
  for (const t of state.tabs) {
   if (!t || t.id == null) continue;

   let domain = "";

   try {
    if (t.url) domain = new URL(t.url).hostname.replace(/^www\./, "");
   } catch {}

   add(
    String(t.title || t.url || "Новая вкладка"),
    domain || "Вкладка",
    () => send("select", t.id),
    `вкладка сайт ${t.url || ""}`,
    true
   );
  }
 }

 if (!needle) {
  return [
   ...tabs.slice(0, 5),
   ...commands.slice(0, 18)
  ];
 }

 const results = [...tabs, ...commands]
  .sort((a, b) => b.score - a.score || a.order - b.order)
  .slice(0, 35);

 results.push({
  title: `Открыть или найти: ${raw}`,
  meta: "Переход",
  run: () => {
   if (/^(?:javascript|data|vbscript):/i.test(raw)) {
    polishNotify("Этот тип адреса нельзя открыть из палитры");
    return;
   }

   if (typeof urlOf === "function") {
    send("open", urlOf(raw));
   } else if (typeof openUrl === "function") {
    openUrl(raw);
   } else {
    send("open", raw);
   }
  }
 });

 return results;
}

function highlightCmd(scroll = true) {
 const list = polishId("cmdList");
 const input = polishId("cmdInput");

 if (!list || !input) return;

 const rows = list.querySelectorAll(".cmdItem");

 rows.forEach((row, index) => {
  const active = index === cmdIdx;

  row.classList.toggle("active", active);
  row.setAttribute("aria-selected", String(active));
 });

 const selected = rows[cmdIdx];

 if (selected) {
  input.setAttribute("aria-activedescendant", selected.id);

  if (scroll) {
   selected.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
 } else {
  input.removeAttribute("aria-activedescendant");
 }
}

function renderCmdList(q = "") {
 const list = polishId("cmdList");

 if (!list) return;

 cmdItems = getCmdCandidates(q);
 cmdIdx = polishClamp(cmdIdx, 0, cmdItems.length - 1);

 const fragment = document.createDocumentFragment();

 cmdItems.forEach((item, index) => {
  const button = document.createElement("button");
  const title = document.createElement("span");
  const meta = document.createElement("small");

  button.type = "button";
  button.className = "cmdItem";
  button.id = `kleverCommand${index}`;
  button.dataset.cmdI = String(index);
  button.tabIndex = -1;

  button.setAttribute("role", "option");

  title.className = "trim";
  title.textContent = item.title;
  title.title = item.title;

  meta.textContent = item.meta;

  if (item.meta.length > 28) {
   meta.textContent = `${item.meta.slice(0, 25)}…`;
   meta.title = item.meta;
  }

  button.append(title, meta);
  fragment.append(button);
 });

 list.replaceChildren(fragment);
 list.scrollTop = 0;

 const count = polishId("cmdCount");

 if (count) count.textContent = `${cmdItems.length} результатов`;

 highlightCmd(false);
}

function openCmdPalette() {
 const update = polishId("updateModalBackdrop");

 if (update && !update.hidden) return;

 const bd = buildCmdBackdrop();

 if (!bd.hidden) {
  polishId("cmdInput")?.focus();
  return;
 }

 polishCloseDownloadMenus();

 polishCmdFocus = document.activeElement;

 bd.hidden = false;
 cmdIdx = 0;

 const input = polishId("cmdInput");

 input.value = "";

 renderCmdList("");
 input.focus({ preventScroll: true });
}

function closeCmdPalette(restoreFocus = true) {
 const bd = polishId("cmdPaletteBackdrop");

 if (!bd || bd.hidden) return;

 bd.hidden = true;

 if (polishCmdFrame) cancelAnimationFrame(polishCmdFrame);

 polishCmdFrame = 0;
 cmdItems = [];
 cmdIdx = 0;

 polishId("cmdList")?.replaceChildren();

 if (restoreFocus && polishCmdFocus?.isConnected) {
  polishCmdFocus.focus?.({ preventScroll: true });
 }

 polishCmdFocus = null;
}

/* Игровой монитор */

let gameMetricsTimer = 0;

function polishMetricsActive() {
 return document.body.classList.contains("game") &&
  !document.hidden &&
  !document.body.classList.contains("full") &&
  innerWidth > 760;
}

function updateGameMetrics(m) {
 let chip = polishId("gameMetricsChip");

 if (!polishMetricsActive() || !m) {
  chip?.classList.remove("visible");
  return;
 }

 if (!chip) {
  chip = document.createElement("div");
  chip.id = "gameMetricsChip";

  chip.setAttribute("aria-label", "Использование ресурсов");
  document.body.append(chip);
 }

 const ram = Math.max(0, polishNumber(m.ramMb));
 const cpu = Math.max(0, polishNumber(m.cpuPct));

 const ramText = ram >= 1024
  ? `${(ram / 1024).toFixed(1)} ГБ`
  : `${Math.round(ram)} МБ`;

 const value = `RAM ${ramText} · CPU ${cpu.toFixed(1)}%`;

 if (chip.textContent !== value) chip.textContent = value;

 chip.classList.add("visible");
}

function polishRequestMetrics() {
 if (!polishMetricsActive()) {
  syncGameMetricsPolling();
  return;
 }

 if (typeof send === "function") {
  send("features", { action: "gameMetrics" });
 }
}

function syncGameMetricsPolling() {
 const active = polishMetricsActive();

 if (active && !gameMetricsTimer) {
  gameMetricsTimer = setInterval(polishRequestMetrics, 3000);
  polishRequestMetrics();
 } else if (!active) {
  if (gameMetricsTimer) clearInterval(gameMetricsTimer);

  gameMetricsTimer = 0;

  polishId("gameMetricsChip")?.classList.remove("visible");
 }
}

const polishBodyObserver = new MutationObserver(() => {
 syncGameMetricsPolling();
 syncCompactButtons();

 if (document.body.classList.contains("game") || polishEco()) {
  polishClearSpot();
 }
});

polishBodyObserver.observe(document.body, {
 attributes: true,
 attributeFilter: ["class"]
});

document.addEventListener("visibilitychange", () => {
 syncGameMetricsPolling();

 if (document.hidden) {
  polishClearSpot();
  polishCloseDownloadMenus();
 }
});

window.addEventListener("resize", syncGameMetricsPolling, { passive: true });

/* Звуки интерфейса */

let sfxCtx = null;
let polishLastSound = -Infinity;

function playSfx(kind = "click") {
 try {
  if (
   typeof p === "undefined" ||
   !p?.sfx ||
   document.hidden
  ) return;

  const time = performance.now();

  if (time - polishLastSound < 35) return;

  polishLastSound = time;

  if (!sfxCtx || sfxCtx.state === "closed") {
   const Audio = window.AudioContext || window.webkitAudioContext;

   if (!Audio) return;

   sfxCtx = new Audio();
  }

  if (sfxCtx.state === "suspended") {
   sfxCtx.resume().catch(() => {});
  }

  const sounds = {
   click: ["sine", 610, 470, .014, .042],
   toggle: ["sine", 510, 740, .023, .072],
   tab: ["triangle", 335, 415, .014, .055],
   game: ["sine", 430, 655, .029, .145]
  };

  const [type, from, to, volume, duration] = sounds[kind] || sounds.click;

  const now = sfxCtx.currentTime;
  const osc = sfxCtx.createOscillator();
  const gain = sfxCtx.createGain();

  osc.type = type;

  osc.frequency.setValueAtTime(from, now);
  osc.frequency.exponentialRampToValueAtTime(to, now + duration * .7);

  gain.gain.setValueAtTime(.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + .004);
  gain.gain.exponentialRampToValueAtTime(.0001, now + duration);

  osc.connect(gain);
  gain.connect(sfxCtx.destination);

  osc.onended = () => {
   osc.disconnect();
   gain.disconnect();
  };

  osc.start(now);
  osc.stop(now + duration + .008);
 } catch {}
}

document.addEventListener("click", e => {
 if (!e.isTrusted) return;

 const b = e.target.closest?.("button,.tab");

 if (!b || b.disabled || b.getAttribute("aria-disabled") === "true") return;

 if (b.dataset.go === "game") {
  playSfx("game");
 } else if (b.matches('[role="switch"],[data-ptog],[data-shield],.extSwitch')) {
  playSfx("toggle");
 } else if (b.closest(".tab") || b.hasAttribute("data-section")) {
  playSfx("tab");
 } else {
  playSfx("click");
 }
}, { passive: true });

/* Индикатор выбранного раздела */

let secRaf = 0;

const polishSectionResize = typeof ResizeObserver !== "undefined"
 ? new ResizeObserver(polishScheduleSections)
 : null;

let polishObservedSection = null;

function syncSectionsPill() {
 const bar = document.querySelector("#panel .sections");

 if (bar !== polishObservedSection) {
  polishSectionResize?.disconnect();
  polishObservedSection = bar;

  if (bar) polishSectionResize?.observe(bar);
 }

 if (!bar) return;

 const active = bar.querySelector(
  'button[aria-pressed="true"],button[aria-selected="true"],button.active,button.selected'
 );

 let pill = bar.querySelector(".morphPill");

 if (!active || !active.offsetWidth) {
  if (pill) pill.hidden = true;
  return;
 }

 if (!pill) {
  pill = document.createElement("span");
  pill.className = "morphPill";
  pill.setAttribute("aria-hidden", "true");

  bar.prepend(pill);
 }

 pill.hidden = false;

 const left = active.offsetLeft;
 const width = active.offsetWidth;

 pill.style.width = `${width}px`;
 pill.style.transform = `translateX(${left}px)`;
}

function polishScheduleSections() {
 if (secRaf) return;

 secRaf = requestAnimationFrame(() => {
  secRaf = 0;
  syncSectionsPill();
 });
}

const secObs = new MutationObserver(mutations => {
 let refresh = false;
 let compact = false;

 for (const m of mutations) {
  if (m.type === "attributes") {
   if (m.target.closest?.(".sections")) refresh = true;
   continue;
  }

  if (m.target.closest?.(".sections") || m.target.id === "content") {
   refresh = true;
  }

  for (const node of m.addedNodes) {
   if (node.nodeType !== 1) continue;

   if (node.matches(".sections") || node.querySelector(".sections")) {
    refresh = true;
   }

   if (
    node.matches("[data-compact-toggle]") ||
    node.querySelector("[data-compact-toggle]")
   ) {
    compact = true;
   }
  }
 }

 if (refresh) polishScheduleSections();
 if (compact) syncCompactButtons();
});

/* Обновления браузера */

const polishDefaultRepo = "zlUnO/klever-browser";

let updState = {
 currentVersion: "1.0.33",
 repo: polishDefaultRepo,
 autoCheck: true,
 skippedVersion: "",
 checking: false,
 downloading: false,
 status: "",
 statusKind: "idle",
 release: null
};

let updProgress = {
 percent: 0,
 downloadedMb: 0,
 totalMb: 0
};

let polishUpdaterDraft = null;
let polishUpdaterFocus = null;
let polishUpdaterPending = "";
let polishUpdaterTimeout = 0;

function polishVersion(value) {
 const version = String(value || "—").trim();
 return version === "—" ? version : `v${version.replace(/^v/i, "")}`;
}

function polishRepoValid(value) {
 const parts = value.split("/");

 if (parts.length !== 2) return false;

 const [owner, repo] = parts;

 return (
  owner.length >= 1 &&
  owner.length <= 39 &&
  repo.length >= 1 &&
  repo.length <= 100 &&
  /^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(owner) &&
  !owner.includes("--") &&
  /^[a-zA-Z0-9._-]+$/.test(repo) &&
  repo !== "." &&
  repo !== ".."
 );
}

function polishParseRepo(raw) {
 let value = String(raw || "").trim();

 if (/^https?:\/\//i.test(value)) {
  try {
   const url = new URL(value);

   if (
    !["github.com", "www.github.com"].includes(url.hostname.toLowerCase()) ||
    url.username ||
    url.password ||
    url.port
   ) return "";

   value = url.pathname;
  } catch {
   return "";
  }
 }

 value = value.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "");

 return polishRepoValid(value) ? value : "";
}

function polishUpdateOpen() {
 const bd = polishId("updateModalBackdrop");
 return !!bd && !bd.hidden;
}

function polishResetUpdaterPending() {
 clearTimeout(polishUpdaterTimeout);

 polishUpdaterTimeout = 0;
 polishUpdaterPending = "";
}

function polishUpdaterAction(action, payload = {}) {
 if (polishUpdaterPending) return;

 polishUpdaterPending = action;

 clearTimeout(polishUpdaterTimeout);

 polishUpdaterTimeout = setTimeout(() => {
  polishUpdaterPending = "";

  renderUpdaterSettings();

  if (polishUpdateOpen()) renderUpdateModalBody();

  polishNotify("Нет ответа от службы обновлений. Попробуйте ещё раз");
 }, 15000);

 renderUpdaterSettings();

 if (polishUpdateOpen()) renderUpdateModalBody();

 try {
  send("updater", { action, ...payload });
 } catch {
  polishResetUpdaterPending();

  renderUpdaterSettings();

  if (polishUpdateOpen()) renderUpdateModalBody();

  polishNotify("Служба обновлений недоступна");
 }
}

function polishRenderProgress() {
 const bar = polishId("updProgFill");
 const text = polishId("updProgText");
 const track = polishId("updProgTrack");

 const done = Math.max(0, polishNumber(updProgress.downloadedMb));
 const total = Math.max(0, polishNumber(updProgress.totalMb));

 const percent = polishClamp(
  polishNumber(updProgress.percent, total ? done / total * 100 : 0),
  0,
  100
 );

 const rounded = Math.round(percent);

 if (bar) bar.style.width = `${percent}%`;

 if (track) {
  if (total || percent > 0) {
   track.setAttribute("aria-valuenow", String(rounded));
  } else {
   track.removeAttribute("aria-valuenow");
  }
 }

 if (text) {
  text.textContent = total > 0
   ? `${done.toFixed(1)} / ${total.toFixed(1)} МБ · ${rounded}%`
   : done > 0
    ? `Загружено ${done.toFixed(1)} МБ`
    : "Подготовка загрузки…";
 }
}

function receiveUpdaterMessage(m) {
 if (!m || typeof m !== "object") return;

 if (m.updater && typeof m.updater === "object") {
  const previous = updState;

  updState = { ...updState, ...m.updater };

  if (
   (!previous.downloading && updState.downloading) ||
   previous.release?.version !== updState.release?.version
  ) {
   updProgress = {
    percent: 0,
    downloadedMb: 0,
    totalMb: 0
   };
  }

  if (
   m.updater.repo &&
   polishUpdaterDraft !== null &&
   polishParseRepo(polishUpdaterDraft) === m.updater.repo
  ) {
   polishUpdaterDraft = null;
  }

  polishResetUpdaterPending();
  renderUpdaterSettings();

  if (m.updater.openModal && updState.release) {
   openUpdateModal();
  } else if (polishUpdateOpen()) {
   if (updState.release) renderUpdateModalBody();
   else closeUpdateModal(true);
  }
 }

 if (m.updateProgress && typeof m.updateProgress === "object") {
  const progress = m.updateProgress;

  const done = Math.max(0, polishNumber(progress.downloadedMb));
  const total = Math.max(0, polishNumber(progress.totalMb));

  updProgress = {
   downloadedMb: done,
   totalMb: total,
   percent: polishClamp(
    polishNumber(progress.percent, total ? 100 * done / total : 0),
    0,
    100
   )
  };

  if (polishUpdaterPending === "install") {
   polishResetUpdaterPending();
  }

  polishRenderProgress();
 }
}

function renderUpdaterSettings() {
 const box = polishId("updaterSettingsBox");

 if (!box) return;

 const oldInput = polishId("updRepoInput");
 const focused = oldInput && document.activeElement === oldInput;

 const selection = focused
  ? [oldInput.selectionStart, oldInput.selectionEnd]
  : null;

 if (focused && oldInput.value !== (updState.repo || polishDefaultRepo)) {
  polishUpdaterDraft = oldInput.value;
 }

 const s = updState;

 const repo = polishUpdaterDraft ?? s.repo ?? polishDefaultRepo;
 const checking = s.checking || polishUpdaterPending === "check";

 const busy = !!(
  checking ||
  s.downloading ||
  polishUpdaterPending
 );

 const classes = {
  error: "err",
  uptodate: "ok",
  available: "avail"
 };

 const statusClass = classes[s.statusKind] || "";

 const status = s.status ||
  (s.downloading
   ? "Загружаем обновление…"
   : checking
    ? "Проверяем наличие обновлений…"
    : "Проверка обновлений доступна");

 box.innerHTML = `
  <div class="updVerRow">
   <span>Текущая версия</span>
   <b>${esc(polishVersion(s.currentVersion))}</b>
  </div>

  <label class="fieldLabel" for="updRepoInput">
   Репозиторий GitHub
  </label>

  <div class="updRepoRow">
   <input id="updRepoInput"
          class="field"
          placeholder="${polishDefaultRepo}"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          maxlength="300"
          value="${esc(String(repo))}"
          ${s.downloading ? "disabled" : ""}>

   <button type="button" class="secondary"
           data-upd-save="1" ${busy ? "disabled" : ""}>
    ${polishUpdaterPending === "save" ? "Сохраняем…" : "Сохранить"}
   </button>
  </div>

  <div class="muted" style="font-size:11px;margin-top:5px">
   Формат: владелец/репозиторий. Используйте только доверенный источник.
  </div>

  <button type="button" class="row shieldToggle"
          data-upd-auto="1"
          role="switch"
          aria-checked="${!!s.autoCheck}"
          ${busy ? "disabled" : ""}>
   Проверять обновления при запуске
   <i></i>
  </button>

  <div class="updActionsRow">
   <button type="button" class="primary"
           data-upd-check="1" ${busy ? "disabled" : ""}>
    ${icon("refresh")}
    ${checking ? "Проверяем…" : "Проверить сейчас"}
   </button>

   ${s.release ? `
    <button type="button" class="secondary" data-upd-open-modal="1">
     ${s.downloading ? "Ход загрузки" : "Показать релиз"}
    </button>` : ""}
  </div>

  <div class="updStatus ${statusClass}" role="status">
   ${esc(String(status))}
  </div>`;

 const input = polishId("updRepoInput");

 input.addEventListener("input", () => {
  polishUpdaterDraft = input.value;
  input.removeAttribute("aria-invalid");
 });

 input.addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.isComposing) return;

  e.preventDefault();

  box.querySelector("[data-upd-save]")?.click();
 });

 if (focused && !input.disabled) {
  input.focus({ preventScroll: true });

  try {
   input.setSelectionRange(...selection);
  } catch {}
 }
}

function ensureUpdateModal() {
 let bd = polishId("updateModalBackdrop");

 if (bd) return bd;

 bd = document.createElement("div");
 bd.id = "updateModalBackdrop";
 bd.hidden = true;

 bd.innerHTML = `
  <div id="updateModal"
       role="dialog"
       aria-modal="true"
       aria-labelledby="updDialogTitle"
       tabindex="-1">
  </div>`;

 bd.addEventListener("click", e => {
  if (e.target === bd) closeUpdateModal();
 });

 document.body.append(bd);

 return bd;
}

function openUpdateModal() {
 if (!updState.release) return;

 closeCmdPalette();

 const bd = ensureUpdateModal();
 const wasHidden = bd.hidden;

 if (wasHidden) polishUpdaterFocus = document.activeElement;

 renderUpdateModalBody();

 bd.hidden = false;

 if (wasHidden) {
  polishId("updateModal")?.focus({ preventScroll: true });
 }
}

function closeUpdateModal(force = false) {
 const bd = polishId("updateModalBackdrop");

 if (!bd || bd.hidden) return;

 if (
  !force &&
  (updState.downloading || polishUpdaterPending === "install")
 ) return;

 bd.hidden = true;

 if (polishUpdaterFocus?.isConnected) {
  polishUpdaterFocus.focus?.({ preventScroll: true });
 }

 polishUpdaterFocus = null;
}

function renderUpdateModalBody() {
 const modal = polishId("updateModal");
 const r = updState.release;

 if (!modal || !r) return;

 const previousNotes = modal.querySelector(".updNotes");
 const previousScroll = previousNotes?.scrollTop || 0;

 const currentFocus = document.activeElement;
 const restoreFocus = modal.contains(currentFocus);

 const focusAttribute = restoreFocus
  ? currentFocus.getAttributeNames?.().find(name => name.startsWith("data-upd-"))
  : null;

 const notes = String(r.body || "Описание изменений отсутствует.")
  .replace(/\r\n?/g, "\n")
  .trim();

 const size = Math.max(0, polishNumber(r.assetSize));

 const sizeLabel = size
  ? ` · ${(size / 1048576).toFixed(1)} МБ`
  : "";

 const title = String(r.name || r.tagName || "Новая версия");

 const downloading = !!updState.downloading;
 const installing = polishUpdaterPending === "install";
 const busy = !!polishUpdaterPending;
 const progress = downloading || installing;

 const error = updState.statusKind === "error" && updState.status;

 modal.innerHTML = `
  <div class="updHead">
   <div class="updHeadIcon">${icon("download")}</div>

   <div>
    <h3 id="updDialogTitle">
     ${progress ? "Обновление Клевера" : "Доступно обновление"}
    </h3>

    <div class="updBadges">
     <span class="updBadge">
      ${esc(polishVersion(updState.currentVersion))}
     </span>

     <span class="updArrow">→</span>

     <span class="updBadge next">
      ${esc(polishVersion(r.version || r.tagName))}
     </span>
    </div>
   </div>

   ${progress ? "" : `
    <button type="button" class="updCloseBtn"
            data-upd-later="1" aria-label="Закрыть">
     ${icon("x")}
    </button>`}
  </div>

  <div class="updTitle">
   ${esc(title)}${esc(sizeLabel)}

   ${r.hasHash ? `
    <span class="updHashOk"
          title="Для релиза доступна контрольная сумма SHA-256">
     SHA-256
    </span>` : ""}
  </div>

  <div class="updNotes" tabindex="0">${esc(notes)}</div>

  ${progress ? `
   <div class="updProgWrap">
    <div class="updProgTrack" id="updProgTrack"
         role="progressbar"
         aria-label="Загрузка обновления"
         aria-valuemin="0"
         aria-valuemax="100">

     <div id="updProgFill" class="updProgFill"></div>
    </div>

    <div id="updProgText" class="updProgText">
     Подготовка загрузки…
    </div>
   </div>` : ""}

  ${error ? `
   <div class="updStatus err" role="alert" style="margin-bottom:12px">
    ${esc(String(updState.status))}
   </div>` : ""}

  <div class="updBtns">
   ${progress ? `
    <button type="button" class="secondary"
            data-upd-cancel="1"
            ${busy ? "disabled" : ""}>
     ${polishUpdaterPending === "cancel" ? "Отменяем…" : "Отменить"}
    </button>
   ` : `
    <button type="button" class="primary"
            data-upd-install="1" ${busy ? "disabled" : ""}>
     ${icon("download")}
     ${error ? "Повторить" : "Обновить сейчас"}
    </button>

    <button type="button" class="secondary" data-upd-release="1">
     Открыть релиз
    </button>

    <button type="button" class="secondary" data-upd-later="1">
     Позже
    </button>

    <button type="button" class="updSkipBtn"
            data-upd-skip="1" ${busy ? "disabled" : ""}>
     Пропустить эту версию
    </button>
   `}
  </div>`;

 const newNotes = modal.querySelector(".updNotes");

 if (newNotes) newNotes.scrollTop = previousScroll;

 if (progress) polishRenderProgress();

 if (restoreFocus) {
  const next = focusAttribute
   ? modal.querySelector(`[${focusAttribute}]:not(:disabled)`)
   : null;

  (next || modal).focus({ preventScroll: true });
 }
}

document.addEventListener("click", e => {
 const b = e.target.closest?.("button");

 if (!b || b.disabled) return;

 const d = b.dataset;

 if (d.updSave !== undefined) {
  const input = polishId("updRepoInput");
  const repo = polishParseRepo(input?.value);

  if (!repo) {
   input?.setAttribute("aria-invalid", "true");
   input?.focus();

   polishNotify("Введите репозиторий в формате владелец/проект");
   return;
  }

  if (
   repo.toLowerCase() !== String(updState.repo || polishDefaultRepo).toLowerCase() &&
   repo.toLowerCase() !== polishDefaultRepo.toLowerCase()
  ) {
   const confirmed = window.confirm(
    `Изменить источник обновлений на ${repo}?\n\n` +
    "Устанавливайте обновления только из доверенных репозиториев."
   );

   if (!confirmed) return;
  }

  polishUpdaterDraft = repo;

  polishUpdaterAction("save", {
   repo,
   autoCheck: !!updState.autoCheck
  });

 } else if (d.updAuto !== undefined) {
  polishUpdaterAction("save", {
   repo: updState.repo || polishDefaultRepo,
   autoCheck: !updState.autoCheck
  });

 } else if (d.updCheck !== undefined) {
  if (!updState.checking && !updState.downloading) {
   polishUpdaterAction("check");
  }

 } else if (d.updOpenModal !== undefined) {
  openUpdateModal();

 } else if (d.updInstall !== undefined) {
  if (!updState.release || updState.downloading) return;

  updProgress = {
   percent: 0,
   downloadedMb: 0,
   totalMb: 0
  };

  polishUpdaterAction("install");

 } else if (d.updCancel !== undefined) {
  if (updState.downloading) polishUpdaterAction("cancel");

 } else if (d.updRelease !== undefined) {
  send("updater", { action: "openRelease" });

 } else if (d.updLater !== undefined) {
  closeUpdateModal();

 } else if (d.updSkip !== undefined) {
  if (!updState.release || updState.downloading) return;

  polishUpdaterAction("skip");
  closeUpdateModal();
 }
});

/* Горячие клавиши и управление фокусом */

function polishTrapFocus(e, modal) {
 const elements = [...modal.querySelectorAll(
  'button:not(:disabled),input:not(:disabled),a[href],[tabindex="0"]'
 )].filter(el => !el.hidden && el.getClientRects().length);

 if (!elements.length) {
  e.preventDefault();
  modal.focus();
  return;
 }

 const first = elements[0];
 const last = elements[elements.length - 1];

 if (!modal.contains(document.activeElement) || document.activeElement === modal) {
  e.preventDefault();
  (e.shiftKey ? last : first).focus();
  return;
 }

 if (e.shiftKey && document.activeElement === first) {
  e.preventDefault();
  last.focus();
 } else if (!e.shiftKey && document.activeElement === last) {
  e.preventDefault();
  first.focus();
 }
}

document.addEventListener("keydown", e => {
 if (e.isComposing) return;

 const ctrl = e.ctrlKey || e.metaKey;

 const paletteShortcut = ctrl &&
  !e.altKey &&
  !e.shiftKey &&
  (e.code === "KeyK" || e.key.toLowerCase() === "k");

 if (polishUpdateOpen()) {
  if (e.key === "Escape") {
   e.preventDefault();
   e.stopImmediatePropagation();
   closeUpdateModal();
   return;
  }

  if (e.key === "Tab") {
   const modal = polishId("updateModal");

   if (modal) polishTrapFocus(e, modal);

   e.stopPropagation();
   return;
  }

  if (paletteShortcut) {
   e.preventDefault();
   e.stopImmediatePropagation();
  }

  return;
 }

 if (paletteShortcut) {
  e.preventDefault();
  e.stopImmediatePropagation();

  if (e.repeat) return;

  if (polishCmdOpen()) closeCmdPalette();
  else openCmdPalette();

  return;
 }

 if (polishCmdOpen()) {
  if (e.key === "Escape") {
   e.preventDefault();
   e.stopImmediatePropagation();
   closeCmdPalette();
  }

  return;
 }

 if (e.key === "Escape") {
  const menu = document.querySelector(".dlMoreMenu:not([hidden])");

  if (menu) {
   e.preventDefault();
   e.stopImmediatePropagation();

   const button = menu.closest(".dlMoreWrap")
    ?.querySelector("[data-dl-more]");

   polishCloseDownloadMenus();
   button?.focus();
  }
 }
}, true);

/* Инициализация */

function polishInit() {
 initDraggableClock();
 polishInitWallpaper();
 syncCompactButtons();
 polishScheduleSections();
 syncGameMetricsPolling();

 const panelElement = polishId("panel");

 if (panelElement) {
  secObs.observe(panelElement, {
   childList: true,
   subtree: true,
   attributes: true,
   attributeFilter: ["aria-pressed", "aria-selected"]
  });
 }

 document.fonts?.ready.then(polishScheduleSections).catch(() => {});

 if (document.body.classList.contains("compact")) {
  polishLayout();
 }
}

if (document.readyState === "loading") {
 document.addEventListener("DOMContentLoaded", polishInit, { once: true });
} else {
 polishInit();
}