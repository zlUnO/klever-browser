"use strict";

Object.assign(paths,{
 guard:"M12 2 21 5V11C21 17 16 21 12 22 8 21 3 17 3 11V5ZM8 12 11 15 16 9",
 unguard:"M12 2 21 5V11C21 17 16 21 12 22 8 21 3 17 3 11V5ZM8 12H16",
 pin:"M8 3H16L15 9 19 13V15H5V13L9 9ZM12 15V22"
});

Object.assign(titles,{
 pin:"Сайт на панели",
 shield:"Блокировка рекламы"
});

let editingPin = -1;
let shieldState = null;

const imageCache = new Map();
const sitesPresetCache = new Map();

const sitesMaxPins = 40;
const sitesMaxIcons = 100;
const sitesMaxIconSize = 24576;
const sitesDragType = "application/x-klever-site";

let sitesCacheTimer = 0;
let sitesCacheDirty = false;
let sitesDraggedPin = null;

/* Работа с адресами */

function sitesHost(url) {
 if (!url) return "";

 try {
  return String(host(url) || "").toLowerCase().replace(/\.$/, "");
 } catch {
  return "";
 }
}

function cleanDomain(url) {
 return sitesHost(url).replace(/^www\./, "");
}

function sitesNormalizeUrl(value) {
 const raw = String(value || "").trim();

 if (!raw || raw.length > 4096) return "";

 if (/[\u0000-\u001f\u007f]/.test(raw)) return "";

 if (/^(?:javascript|data|file|blob|vbscript|about|chrome|edge):/i.test(raw)) {
  return "";
 }

 if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https?:\/\//i.test(raw)) {
  return "";
 }

 try {
  const address = /^https?:\/\//i.test(raw)
   ? raw
   : raw.startsWith("//")
    ? "https:" + raw
    : "https://" + raw;

  const url = new URL(address);

  if (!["https:", "http:"].includes(url.protocol)) return "";
  if (!url.hostname || url.username || url.password) return "";

  const name = url.hostname;

  if (
   !name.includes(".") &&
   !name.includes(":") &&
   name !== "localhost" &&
   !/^https?:\/\//i.test(raw)
  ) {
   return "";
  }

  if (url.href.length > 4096) return "";

  return url.href;
 } catch {
  return "";
 }
}

function sitesUrlKey(value) {
 try {
  const url = new URL(value);

  if (!["http:", "https:"].includes(url.protocol)) return "";

  return url.href;
 } catch {
  return "";
 }
}

function sitesSameUrl(a, b) {
 if (!a || !b) return false;
 if (a === b) return true;

 const first = sitesUrlKey(a);

 return !!first && first === sitesUrlKey(b);
}

function sitesSearchText(value) {
 return String(value || "")
  .toLowerCase()
  .replace(/ё/g, "е")
  .replace(/\s+/g, " ")
  .trim();
}

function sitesTitle(item) {
 return String(item?.title || "").trim() ||
  cleanDomain(item?.url) ||
  "Без названия";
}

function sitesCount(value) {
 const n = Number(value);

 return Number.isFinite(n)
  ? Math.max(0, Math.floor(n))
  : 0;
}

/* Кеш иконок */

function sitesValidIcon(data) {
 return typeof data === "string" &&
  data.length >= 8 &&
  data.length <= sitesMaxIconSize &&
  /^[a-zA-Z0-9+/]+={0,2}$/.test(data);
}

try {
 const saved = JSON.parse(localStorage.getItem("favicons") || "[]");

 if (Array.isArray(saved)) {
  for (const entry of saved.slice(-sitesMaxIcons)) {
   if (!Array.isArray(entry) || entry.length !== 2) continue;

   const [key, data] = entry;

   if (
    typeof key === "string" &&
    key.length > 0 &&
    key.length <= 255 &&
    sitesValidIcon(data)
   ) {
    imageCache.set(key.toLowerCase(), data);
   }
  }
 }
} catch {}

function sitesFlushIcons() {
 if (sitesCacheTimer) clearTimeout(sitesCacheTimer);

 sitesCacheTimer = 0;

 if (!sitesCacheDirty) return;

 try {
  localStorage.setItem("favicons", JSON.stringify([...imageCache]));
  sitesCacheDirty = false;
 } catch {
  /* Кеш продолжит работать в памяти */
 }
}

function sitesQueueIconSave() {
 sitesCacheDirty = true;

 if (sitesCacheTimer) return;

 sitesCacheTimer = setTimeout(sitesFlushIcons, 700);
}

window.addEventListener("pagehide", sitesFlushIcons);

document.addEventListener("visibilitychange", () => {
 if (document.hidden) sitesFlushIcons();
});

function rememberIcon(url, data) {
 const key = sitesHost(url);

 if (!key || !sitesValidIcon(data)) return;

 if (document.body.classList.contains("incognito")) return;

 if (imageCache.get(key) === data) return;

 const pinned = (p.pins || []).some(t => sitesHost(t.url) === key);
 const tile = (p.tiles || []).some(t => sitesHost(t.url) === key);
 const marked = (p.bookmarks || []).some(t => sitesHost(t.url) === key);

 if (!pinned && !tile && !marked) return;

 imageCache.delete(key);
 imageCache.set(key, data);

 while (imageCache.size > sitesMaxIcons) {
  imageCache.delete(imageCache.keys().next().value);
 }

 sitesQueueIconSave();

 if (pinned && !sitesDraggedPin) pins();

 if (tile && typeof tiles === "function") tiles();

 if (marked && panel === "bookmarks" && typeof entries === "function") {
  const scroll = content.scrollTop;
  entries();
  content.scrollTop = scroll;
 }

 if (panel === "pin") {
  document.getElementById("pinUrl")?.preview?.();
 }
}

function rememberCurrent() {
 if (!tab?.url || typeof icons === "undefined") return;

 const markup = icons.get(tab.id);

 if (typeof markup !== "string") return;

 const src = markup.match(/base64,([A-Za-z0-9+/]+={0,2})/i);

 if (src) rememberIcon(tab.url, src[1]);
}

/* Иконки сайтов */

function sitesPreset(name) {
 const domain = name.replace(/^www\./, "");

 if (!domain) return null;

 if (sitesPresetCache.has(domain)) {
  return sitesPresetCache.get(domain);
 }

 const preset = (defaults?.tiles || []).find(
  item => cleanDomain(item.url) === domain
 );

 sitesPresetCache.set(domain, preset || null);

 if (sitesPresetCache.size > 250) {
  sitesPresetCache.delete(sitesPresetCache.keys().next().value);
 }

 return preset || null;
}

function sitesMonogram(name, title = "") {
 const text = name.replace(/^www\./, "") || String(title).trim();

 let color = 186;

 for (const char of text) {
  color = (color * 31 + char.codePointAt(0)) % 360;
 }

 const letter = Array.from(text)[0]?.toUpperCase() || "?";

 return `<b class="mono" aria-hidden="true" style="--h:${color}">${esc(letter)}</b>`;
}

function siteGlyph(item) {
 const name = sitesHost(item?.url);
 const png = imageCache.get(name);

 if (png) {
  return `<img
   alt=""
   draggable="false"
   decoding="async"
   data-site-icon="${esc(name)}"
   src="data:image/png;base64,${png}">`;
 }

 const preset = sitesPreset(name);

 if (preset) {
  const svg = brand(preset.title);

  if (svg) return svg;
 }

 return sitesMonogram(name, item?.title);
}

/* Повреждённые favicon */

document.addEventListener("error", e => {
 const img = e.target;

 if (!(img instanceof HTMLImageElement)) return;
 if (!img.hasAttribute("data-site-icon")) return;

 const name = img.dataset.siteIcon;

 if (!name) return;

 const cached = imageCache.get(name);

 if (cached && img.getAttribute("src") === `data:image/png;base64,${cached}`) {
  imageCache.delete(name);
  sitesQueueIconSave();
 }

 const replacement = document.createElement("span");

 replacement.innerHTML = sitesMonogram(name);

 if (replacement.firstElementChild) {
  img.replaceWith(replacement.firstElementChild);
 }
}, true);

/* Открытие закреплённых сайтов */

function goPinned(item) {
 if (!item?.url) return;

 const url = sitesNormalizeUrl(item.url);

 if (!url) {
  toast("Не удалось открыть сайт. Проверьте адрес");
  return;
 }

 const tabs = state?.tabs || [];

 const same = tabs.find(t => sitesSameUrl(t.url, url));

 show("");

 if (same) {
  if (same.id !== tab?.id) send("select", same.id);
 } else {
  send("newUrl", url);
 }
}

function markPins() {
 const slot = document.getElementById("pins");

 if (!slot) return;

 const current = tab?.url || "";

 for (const b of slot.querySelectorAll("button[data-index]")) {
  const item = p.pins[Number(b.dataset.index)];

  const active = !!item && sitesSameUrl(item.url, current);

  b.classList.toggle("here", active);

  if (active) b.setAttribute("aria-current", "page");
  else b.removeAttribute("aria-current");
 }
}

function sitesClearDrop() {
 document.querySelectorAll("#pins button.drop").forEach(b => {
  b.classList.remove("drop");
 });
}

function sitesMovePin(from, to, focus = false) {
 if (
  !Number.isInteger(from) ||
  !Number.isInteger(to) ||
  from === to ||
  from < 0 ||
  to < 0 ||
  from >= p.pins.length ||
  to >= p.pins.length
 ) return;

 const [item] = p.pins.splice(from, 1);

 p.pins.splice(to, 0, item);

 if (editingPin === from) {
  editingPin = to;
 } else if (from < editingPin && to >= editingPin) {
  editingPin--;
 } else if (from > editingPin && to <= editingPin) {
  editingPin++;
 }

 sitesDraggedPin = null;

 pins();
 save();

 const moved = document.getElementById("pins")?.children[to];

 if (moved) {
  if (focus) moved.focus({ preventScroll: true });

  moved.scrollIntoView({
   block: "nearest",
   inline: "nearest"
  });
 }
}

function pins() {
 const slot = document.getElementById("pins");

 if (!slot) return;

 const scroll = slot.scrollTop;
 const fragment = document.createDocumentFragment();

 (p.pins || []).forEach((item, i) => {
  const button = document.createElement("button");
  const title = sitesTitle(item);

  button.type = "button";
  button.dataset.index = String(i);
  button.draggable = true;

  button.innerHTML = siteGlyph(item);

  button.title =
   `${title}\n${item.url}\n` +
   "ПКМ — изменить\n" +
   "Средняя кнопка — открыть в новой вкладке\n" +
   "Перетащите для сортировки";

  button.setAttribute("aria-label", title);
  button.setAttribute("aria-keyshortcuts", "Alt+ArrowUp Alt+ArrowDown");

  button.onclick = e => {
   if (e.ctrlKey || e.metaKey) {
    const url = sitesNormalizeUrl(item.url);

    if (url) send("newUrl", url);

    return;
   }

   goPinned(item);
  };

  button.onauxclick = e => {
   if (e.button !== 1) return;

   e.preventDefault();

   const url = sitesNormalizeUrl(item.url);

   if (url) send("newUrl", url);
  };

  button.oncontextmenu = e => {
   e.preventDefault();
   editPin(i);
  };

  button.onkeydown = e => {
   if (e.altKey && ["ArrowUp", "ArrowDown"].includes(e.key)) {
    e.preventDefault();
    e.stopPropagation();

    sitesMovePin(i, i + (e.key === "ArrowUp" ? -1 : 1), true);
    return;
   }

   if (e.key === "F2") {
    e.preventDefault();
    editPin(i);
   }
  };

  button.ondragstart = e => {
   if (!e.dataTransfer) return;

   sitesDraggedPin = item;

   e.dataTransfer.setData(sitesDragType, String(i));
   e.dataTransfer.effectAllowed = "move";
  };

  button.ondragover = e => {
   if (!sitesDraggedPin || !e.dataTransfer) return;

   if (!Array.from(e.dataTransfer.types).includes(sitesDragType)) return;

   e.preventDefault();

   e.dataTransfer.dropEffect = "move";

   if (sitesDraggedPin === item) return;

   if (!button.classList.contains("drop")) {
    sitesClearDrop();
    button.classList.add("drop");
   }
  };

  button.ondragleave = e => {
   if (!button.contains(e.relatedTarget)) {
    button.classList.remove("drop");
   }
  };

  button.ondragend = () => {
   sitesDraggedPin = null;
   sitesClearDrop();
  };

  button.ondrop = e => {
   if (!sitesDraggedPin || !e.dataTransfer) return;

   e.preventDefault();
   e.stopPropagation();

   sitesClearDrop();

   const raw = e.dataTransfer.getData(sitesDragType);
   const source = sitesDraggedPin;

   sitesDraggedPin = null;

   if (!/^\d+$/.test(raw)) return;

   const from = Number(raw);

   if (p.pins[from] !== source) return;

   sitesMovePin(from, i);
  };

  fragment.append(button);
 });

 slot.replaceChildren(fragment);
 slot.scrollTop = scroll;

 markPins();

 if (typeof refreshEdges === "function") refreshEdges();
}

/* Редактор закреплённых сайтов */

function editPin(i = -1) {
 const index = Number(i);

 editingPin = Number.isInteger(index) && p.pins[index]
  ? index
  : -1;

 if (panel === "pin") renderPin();
 else show("pin");

 const field = document.getElementById("pinUrl");

 if (field) {
  field.focus();
  field.select();
 }
}

function renderPin() {
 const editing = editingPin >= 0 && !!p.pins[editingPin];
 const item = editing ? p.pins[editingPin] : tab || {};

 const bookmarks = p.bookmarks || [];

 const initialUrl = sitesNormalizeUrl(item.url);

 const initialTitle = initialUrl
  ? String(item.title || "").slice(0, 60)
  : "";

 const heading = document.getElementById("panelTitle");

 if (heading) {
  heading.textContent = editing ? "Изменить сайт" : "Добавить сайт";
 }

 content.innerHTML = `
  <div class="pinPreview"></div>

  <label class="fieldLabel" for="pinUrl">Адрес сайта</label>
  <input id="pinUrl"
         class="field"
         type="text"
         inputmode="url"
         autocomplete="off"
         autocapitalize="off"
         spellcheck="false"
         maxlength="4096"
         placeholder="example.com"
         value="${esc(initialUrl)}">

  <label class="fieldLabel" for="pinTitle">Название</label>
  <input id="pinTitle"
         class="field"
         maxlength="60"
         autocomplete="off"
         placeholder="Название сайта"
         value="${esc(initialTitle)}">

  <p id="pinHint" class="muted" aria-live="polite"></p>

  <button type="button" data-go="savePin" class="primary">
   ${icon("pin")}
   ${editing ? "Сохранить изменения" : "Закрепить на панели"}
  </button>

  ${editing ? `
   <button type="button" data-go="deletePin" class="secondary warn">
    Убрать с панели
   </button>
  ` : `
   <p class="muted">
    На панели ${p.pins.length} из ${sitesMaxPins} сайтов.
    Перетаскивайте значки для сортировки.
    Правый клик открывает настройки.
   </p>
  `}

  ${!editing && bookmarks.length ? `
   <h3>Из закладок</h3>

   ${bookmarks.length > 12 ? `
    <input id="pinBookmarkSearch"
           class="field"
           placeholder="Поиск по закладкам"
           autocomplete="off"
           aria-label="Поиск по закладкам">
   ` : ""}

   <div id="pinBookmarkGrid"></div>
  ` : ""}
 `;

 const urlField = document.getElementById("pinUrl");
 const titleField = document.getElementById("pinTitle");
 const previewBox = content.querySelector(".pinPreview");
 const hint = document.getElementById("pinHint");
 const saveButton = content.querySelector('[data-go="savePin"]');

 let autoTitle = !editing;
 let previousUrl = initialUrl;

 function preview() {
  const raw = urlField.value.trim();
  const url = sitesNormalizeUrl(raw);
  const name = cleanDomain(url);

  const title = titleField.value.trim() || name || "Новый сайт";

  previewBox.innerHTML = `
   ${url ? siteGlyph({ url, title }) : icon("pin")}
   <div style="min-width:0;flex:1">
    <div class="trim">${esc(title)}</div>
    ${name ? `
     <small class="muted" style="display:block;font-size:11px">
      ${esc(name)}
     </small>
    ` : ""}
   </div>`;

  const duplicate = url && p.pins.some(
   (t, i) => i !== editingPin && sitesSameUrl(t.url, url)
  );

  const full = !editing && p.pins.length >= sitesMaxPins;

  let message = "";

  if (full) {
   message = `На панели уже ${sitesMaxPins} сайтов`;
  } else if (duplicate) {
   message = "Этот сайт уже закреплён";
  } else if (raw && !url) {
   message = "Введите адрес сайта, например example.com";
  } else if (url?.startsWith("http:")) {
   message = "Сайт использует незащищённое соединение HTTP";
  } else {
   message = "Если оставить название пустым, будет использован адрес сайта";
  }

  hint.textContent = message;

  hint.classList.toggle("warn", !!(duplicate || full || (raw && !url)));

  urlField.setAttribute(
   "aria-invalid",
   String(!!raw && (!url || !!duplicate))
  );

  saveButton.disabled = !url || !!duplicate || full;
 }

 urlField.preview = preview;

 titleField.addEventListener("input", () => {
  autoTitle = !titleField.value.trim();
  preview();
 });

 urlField.addEventListener("input", () => {
  const next = sitesNormalizeUrl(urlField.value);

  if (autoTitle && next !== previousUrl) {
   titleField.value = "";
  }

  previousUrl = next;

  preview();
 });

 for (const field of [urlField, titleField]) {
  field.addEventListener("keydown", e => {
   if (e.key !== "Enter" || e.isComposing) return;

   e.preventDefault();
   e.stopPropagation();

   if (!saveButton.disabled) savePin();
   else urlField.focus();
  });
 }

 if (!editing && bookmarks.length) {
  const grid = document.getElementById("pinBookmarkGrid");
  const search = document.getElementById("pinBookmarkSearch");

  let bookmarkLimit = 48;

  const drawBookmarks = () => {
   const words = sitesSearchText(search?.value).split(" ").filter(Boolean);

   const list = bookmarks
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => {
     const text = sitesSearchText(`${m.title || ""} ${m.url || ""}`);

     return words.every(word => text.includes(word));
    });

   grid.innerHTML = list.length ? `
    <div class="markGrid">
     ${list.slice(0, bookmarkLimit).map(({ m, i }) => {
      const title = sitesTitle(m);

      return `
       <button type="button"
               data-pinpick="${i}"
               title="${esc(title + "\n" + m.url)}"
               aria-label="${esc(title)}">
        ${siteGlyph(m)}
       </button>`;
     }).join("")}
    </div>

    ${list.length > bookmarkLimit ? `
     <button type="button" class="secondary" id="pinMoreBookmarks">
      Показать ещё
     </button>
    ` : ""}
   ` : '<p class="muted">Подходящих закладок нет</p>';

   const more = document.getElementById("pinMoreBookmarks");

   if (more) {
    more.onclick = () => {
     bookmarkLimit += 48;
     drawBookmarks();
    };
   }
  };

  search?.addEventListener("input", () => {
   bookmarkLimit = 48;
   drawBookmarks();
  });

  grid.addEventListener("click", e => {
   const b = e.target.closest("[data-pinpick]");

   if (!b) return;

   const bookmark = bookmarks[Number(b.dataset.pinpick)];

   if (!bookmark) return;

   e.preventDefault();
   e.stopPropagation();

   urlField.value = bookmark.url || "";
   titleField.value = sitesTitle(bookmark).slice(0, 60);

   autoTitle = true;
   previousUrl = sitesNormalizeUrl(bookmark.url);

   grid.querySelectorAll("[data-pinpick]").forEach(item => {
    item.classList.toggle("active", item === b);
    item.setAttribute("aria-pressed", String(item === b));
   });

   preview();

   previewBox.scrollIntoView({ block: "nearest" });
  });

  drawBookmarks();
 }

 preview();
}

/* Сохранение закреплённого сайта */

function appendPin(item, index = -1) {
 const url = sitesNormalizeUrl(item?.url);

 if (!url) {
  toast("Проверьте адрес сайта");
  return false;
 }

 const title = String(item?.title || "").trim().slice(0, 60) ||
  cleanDomain(url);

 if (!Number.isInteger(index) || index < -1 || index >= p.pins.length) {
  toast("Не удалось найти закреплённый сайт");
  return false;
 }

 if (p.pins.some((t, i) => i !== index && sitesSameUrl(t.url, url))) {
  toast("Сайт уже на панели");
  return false;
 }

 if (index < 0 && p.pins.length >= sitesMaxPins) {
  toast(`На панели уже ${sitesMaxPins} сайтов`);
  return false;
 }

 const pin = {
  ...item,
  url,
  title
 };

 if (index < 0) {
  p.pins.push(pin);
 } else {
  p.pins[index] = {
   ...p.pins[index],
   ...pin
  };
 }

 const targetIndex = index < 0 ? p.pins.length - 1 : index;

 p.sidebar = true;

 appearance();

 if (sitesHost(tab?.url) === sitesHost(url)) rememberCurrent();

 pins();
 save();

 editingPin = -1;

 show("");

 requestAnimationFrame(() => {
  document.getElementById("pins")?.children[targetIndex]?.scrollIntoView({
   block: "nearest",
   inline: "nearest"
  });
 });

 toast(index < 0 ? "Сайт закреплён на панели" : "Изменения сохранены");

 return true;
}

function savePin() {
 const urlField = document.getElementById("pinUrl");
 const titleField = document.getElementById("pinTitle");

 if (!urlField || !titleField) return;

 const url = sitesNormalizeUrl(urlField.value);

 if (!url) {
  urlField.focus();
  urlField.setAttribute("aria-invalid", "true");

  toast("Введите корректный адрес сайта");
  return;
 }

 appendPin({
  url,
  title: titleField.value.trim().slice(0, 60) || cleanDomain(url)
 }, editingPin);
}

/* Закладки */

function bookmarkGrid(needle = "") {
 const root = document.getElementById("entries");

 if (!root) return;

 const words = sitesSearchText(needle).split(" ").filter(Boolean);
 const bookmarks = p.bookmarks || [];

 const list = bookmarks
  .map((m, i) => ({ m, i }))
  .filter(({ m }) => {
   if (!words.length) return true;

   const text = sitesSearchText(`${m.title || ""} ${m.url || ""}`);

   return words.every(word => text.includes(word));
  });

 const limit = typeof visibleRows === "number" && visibleRows > 0
  ? visibleRows
  : 40;

 if (!list.length) {
  root.innerHTML = `
   <div class="empty">
    ${icon("star")}
    <strong>${words.length ? "Ничего не найдено" : "Пока нет закладок"}</strong>
    <p>
     ${words.length
      ? "Попробуйте другое название или адрес"
      : "Добавьте страницу в закладки через Ctrl+D"}
    </p>
   </div>`;

  root.onauxclick = null;
  root.oncontextmenu = null;
  root.onkeydown = null;

  return;
 }

 root.innerHTML = `
  <div class="markGrid">
   ${list.slice(0, limit).map(({ m, i }) => {
    const title = sitesTitle(m);

    const hint = `${title}\n${m.url}\nПКМ — действия`;

    return `
     <button type="button"
             data-entry="${i}"
             title="${esc(hint)}"
             aria-label="${esc(title)}">
      ${siteGlyph(m)}
     </button>`;
   }).join("")}
  </div>

  ${list.length > limit ? `
   <button type="button" data-more="1" class="secondary">
    Показать ещё · ${list.length - limit}
   </button>
  ` : ""}

  <div id="markTools"></div>`;

 const tools = document.getElementById("markTools");

 function showActions(button) {
  const i = Number(button.dataset.entry);
  const item = bookmarks[i];

  if (!item || !tools) return;

  const wasActive = button.classList.contains("active");

  root.querySelectorAll(".markGrid button").forEach(b => {
   b.classList.remove("active");
   b.removeAttribute("aria-expanded");
  });

  if (wasActive) {
   tools.replaceChildren();
   return;
  }

  button.classList.add("active");
  button.setAttribute("aria-expanded", "true");

  const pinned = p.pins.some(t => sitesSameUrl(t.url, item.url));

  tools.innerHTML = `
   <div class="group">
    <div class="trim" title="${esc(item.url || "")}">
     ${esc(sitesTitle(item))}
    </div>

    <div class="muted" style="padding:0 6px 8px;font-size:11.5px">
     ${esc(cleanDomain(item.url))}
    </div>

    <button type="button" data-open="${i}" class="row">
     ${icon("arrow")}Открыть в новой вкладке
    </button>

    <button type="button"
            data-pinmark="${i}"
            class="row"
            ${pinned ? "disabled" : ""}>
     ${icon("pin")}
     ${pinned ? "Уже на боковой панели" : "На боковую панель"}
    </button>

    <button type="button" data-remove="${i}" class="row warn">
     ${icon("x")}Убрать из закладок
    </button>
   </div>`;

  tools.scrollIntoView({ block: "nearest" });
 }

 root.onauxclick = e => {
  if (e.button !== 1) return;

  const b = e.target.closest("button[data-entry]");

  if (!b) return;

  const item = bookmarks[Number(b.dataset.entry)];

  if (!item?.url) return;

  e.preventDefault();
  send("newUrl", item.url);
 };

 root.oncontextmenu = e => {
  const b = e.target.closest("button[data-entry]");

  if (!b) return;

  e.preventDefault();

  showActions(b);
 };

 root.onkeydown = e => {
  if (e.key === "Escape" && tools?.hasChildNodes()) {
   e.preventDefault();
   e.stopPropagation();

   const active = root.querySelector(".markGrid button.active");

   active?.classList.remove("active");
   active?.removeAttribute("aria-expanded");

   tools.replaceChildren();
   active?.focus({ preventScroll: true });

   return;
  }

  const b = e.target.closest("button[data-entry]");

  if (!b) return;

  if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
   e.preventDefault();
   showActions(b);
   return;
  }

  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
   return;
  }

  const buttons = [...root.querySelectorAll(".markGrid button[data-entry]")];
  const grid = root.querySelector(".markGrid");

  const index = buttons.indexOf(b);

  if (!grid || index < 0) return;

  const firstTop = buttons[0].offsetTop;

  const columns = buttons.findIndex(item => item.offsetTop !== firstTop);
  const step = columns > 0 ? columns : buttons.length;

  const offsets = {
   ArrowLeft: -1,
   ArrowRight: 1,
   ArrowUp: -step,
   ArrowDown: step
  };

  const next = e.key === "Home"
   ? 0
   : e.key === "End"
    ? buttons.length - 1
    : index + offsets[e.key];

  e.preventDefault();

  if (buttons[next]) buttons[next].focus();
 };
}

/* Состояние блокировщика */

function sitesExceptions() {
 if (!Array.isArray(shieldState?.exceptions)) return [];

 return shieldState.exceptions.filter(
  value => typeof value === "string" && value.trim()
 );
}

function allowedHere() {
 const domain = cleanDomain(tab?.url);

 if (!domain) return undefined;

 return sitesExceptions().find(value => {
  const exception = value
   .trim()
   .toLowerCase()
   .replace(/^www\./, "")
   .replace(/\.$/, "");

  return !!exception && (
   domain === exception ||
   domain.endsWith("." + exception)
  );
 });
}

function sitesShieldStatus() {
 const s = shieldState;

 if (!s) {
  return {
   on: false,
   label: "Получаем состояние защиты…",
   description: "Ожидание ответа браузера"
  };
 }

 if (s.installing) {
  return {
   on: false,
   label: "Применяем правила…",
   description: "Обновляем настройки защиты"
  };
 }

 if (s.error) {
  return {
   on: false,
   label: "Фильтр недоступен",
   description: "Не удалось применить правила блокировки"
  };
 }

 if (!s.enabled) {
  return {
   on: false,
   label: "Защита выключена",
   description: "Блокировка рекламы отключена"
  };
 }

 if (allowedHere()) {
  return {
   on: false,
   label: "Сайт в исключениях",
   description: "Для этого сайта блокировка отключена"
  };
 }

 return {
  on: true,
  label: "Защита включена",
  description: s.trackers !== false
   ? "Блокировка рекламы и трекеров активна"
   : "Блокировка рекламы активна"
 };
}

function updateShield() {
 const b = document.getElementById("shield");

 if (!b) return;

 const status = sitesShieldStatus();
 const domain = cleanDomain(tab?.url);

 const label = domain
  ? `${status.label} · ${domain}`
  : status.label;

 const glyph = status.on ? "guard" : "unguard";

 if (b.dataset.siteShieldGlyph !== glyph || !b.querySelector("svg")) {
  b.innerHTML = icon(glyph);
  b.dataset.siteShieldGlyph = glyph;
 }

 b.title = label;

 b.classList.toggle("on", status.on);

 b.setAttribute("aria-label", label);
 b.setAttribute("aria-busy", String(!!shieldState?.installing));
}

/* Панель щита */

function renderShield() {
 const s = shieldState;

 if (!s) {
  content.innerHTML = `
   <div class="shieldHero">
    ${icon("guard")}
    <strong>Загрузка защиты</strong>
    <small>Получаем настройки блокировщика…</small>
   </div>

   <button type="button" class="secondary" data-shield="retry">
    Повторить
   </button>`;

  return;
 }

 const scroll = content.scrollTop;

 const domain = cleanDomain(tab?.url);
 const exception = allowedHere();
 const exceptions = sitesExceptions();
 const status = sitesShieldStatus();

 const info = s.listInfo || {};

 const domains = sitesCount(info.domains);
 const totalRules = sitesCount(info.rules) + sitesCount(s.extraRules);
 const heuristic = sitesCount(s.heuristicRules);
 const compiled = sitesCount(s.compiledRules);
 const cosmetic = sitesCount(s.compiledCosmetic);

 const busy = !!s.installing;
 const updating = !!s.updatingLists;

 const canToggleSite = !!domain &&
  !!s.enabled &&
  !domain.includes(":") &&
  !/^[\d.]+$/.test(domain);

 const sw = (action, label, checked, disabled = false) => `
  <button type="button"
          class="row shieldToggle"
          data-shield="${action}"
          role="switch"
          aria-checked="${!!checked}"
          ${busy || disabled ? "disabled" : ""}>
   ${label}
   <i aria-hidden="true"></i>
  </button>`;

 const format = value => sitesCount(value).toLocaleString("ru-RU");

 const excRows = exceptions.map(domain => `
  <div class="shieldExc">
   <span class="trim" title="${esc(domain)}">
    ${esc(domain)}
   </span>

   <button type="button"
           data-shield-remove="${esc(domain)}"
           title="Убрать из исключений"
           aria-label="${esc("Убрать " + domain + " из исключений")}"
           ${busy ? "disabled" : ""}>
    ${icon("x")}
   </button>
  </div>`).join("");

 content.innerHTML = `
  <div class="shieldHero ${status.on ? "on" : "off"}"
       aria-live="polite"
       aria-busy="${busy}">
   ${icon(status.on ? "guard" : "unguard")}

   <strong>${esc(status.label)}</strong>

   <small>${esc(status.description)}</small>

   ${domain ? `
    <small title="${esc(domain)}">
     ${esc(domain)}
    </small>
   ` : ""}
  </div>

  <h3>Настройки защиты</h3>

  <div class="group">
   ${sw("global", "Блокировать рекламу везде", s.enabled)}

   ${canToggleSite ? sw(
    "site",
    `<span class="trim" title="${esc(exception || domain)}">
      Блокировать на ${esc(exception || domain)}
     </span>`,
    !exception
   ) : ""}

   ${sw(
    "videoskip",
    "Автопропуск видеорекламы",
    s.videoSkip !== false,
    !s.enabled
   )}

   ${sw(
    "trackers",
    "Блокировать трекеры и аналитику",
    s.trackers !== false,
    !s.enabled
   )}

   ${sw(
    "antidetect",
    "Защита от обнаружения блокировщика",
    s.antiDetect !== false,
    !s.enabled
   )}
  </div>

  ${s.error ? `
   <p class="warn" role="alert">${esc(String(s.error))}</p>

   <button type="button"
           class="secondary"
           data-shield="retry"
           ${busy ? "disabled" : ""}>
    ${icon("refresh")}Повторить
   </button>
  ` : ""}

  ${domain ? `
   <button type="button" class="secondary" data-go="reload">
    ${icon("refresh")}Обновить страницу
   </button>
  ` : ""}

  <h3>Статистика фильтров</h3>

  <div class="numbers">
   <div>
    <strong>${format(domains)}</strong>
    доменов
   </div>

   <div>
    <strong>${format(totalRules)}</strong>
    правил
   </div>
  </div>

  <p class="muted">
   Эвристических правил: ${format(heuristic)}.
   ${compiled || cosmetic ? `
    <br>Дополнительных правил: ${format(compiled)}.
    <br>Правил скрытия элементов: ${format(cosmetic)}.
   ` : ""}

   ${s.compiledUpdated ? `
    <br>Обновлено: ${esc(String(s.compiledUpdated))}
   ` : ""}
  </p>

  <button type="button"
          class="secondary"
          data-shield="updateLists"
          aria-busy="${updating}"
          ${updating || busy ? "disabled" : ""}>
   ${icon("refresh")}
   ${updating ? "Обновляем списки…" : "Обновить списки фильтров"}
  </button>

  <p class="muted">
   EasyList · RU AdList · EasyPrivacy
  </p>

  <h3>Инструменты</h3>

  <div class="toolsQuickRow">
   <button type="button"
           class="secondary"
           data-feat="pickElement"
           ${domain ? "" : "disabled"}>
    Скрыть элемент
   </button>

   <button type="button" class="secondary" data-go="blockedLog">
    Журнал блокировок
   </button>
  </div>

  ${exceptions.length ? `
   <h3>Исключения · ${exceptions.length}</h3>

   <p class="muted">
    На этих сайтах и их поддоменах блокировка отключена.
   </p>

   <div class="shieldExcList">${excRows}</div>

   <button type="button"
           data-shield="reset"
           class="secondary warn"
           ${busy ? "disabled" : ""}>
    Очистить все исключения
   </button>
  ` : ""}
 `;

 content.scrollTop = scroll;

 updateShield();
}

/* Управление памятью вкладок */

function refreshMemoryControls() {
 const box = document.getElementById("memoryControls");

 if (!box) return;

 const limit = sitesCount(p.limit);

 const description = !p.sleep
  ? "Сон и выгрузка вкладок отключены. Открытые страницы остаются в памяти."
  : limit > 0
   ? `До ${limit} страниц могут оставаться в памяти. ` +
     "После минуты в фоне старые вкладки сверх лимита могут выгружаться. " +
     "Через 15 минут могут выгружаться и остальные неактивные страницы. " +
     "При возвращении страница загрузится заново."
   : "Неактивные вкладки переходят в сон, но остаются в памяти. " +
     "При возвращении к ним страница не требует принудительной перезагрузки.";

 const keep = !!tab?.keep;

 const markup = `
  ${select("limit", "Вкладок в памяти", {
   0: "Без выгрузки",
   2: "2 страницы",
   4: "4 страницы",
   8: "8 страниц",
   12: "12 страниц"
  })}

  <p class="muted">${esc(description)}</p>

  ${tab?.url ? `
   <button type="button"
           class="secondary"
           data-go="keep"
           aria-pressed="${keep}">
    ${keep ? "Разрешить сон этой вкладки" : "Всегда держать вкладку в памяти"}
   </button>

   ${keep ? `
    <p class="muted">
     Эта вкладка исключена из автоматической выгрузки.
    </p>
   ` : ""}
  ` : ""}
 `;

 if (box.markup === markup) return;

 box.innerHTML = markup;
 box.markup = markup;
}