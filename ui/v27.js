"use strict";

/* Клевер — рабочие пространства и дополнительные возможности */

Object.assign(titles, {
  workspaces:"Рабочие пространства",
  ai:"AI-помощник"
});

Object.assign(paths, {
  pause:"M7 5H10V19H7ZM14 5H17V19H14Z",
  workspace:"M3 4H11V12H3ZM14 4H21V9H14ZM14 12H21V20H14ZM3 15H11V20H3Z",
  sendArrow:"M4 12H20M13 5L20 12L13 19",
  trash:"M4 7H20M9 7V4H15V7M6 7L7 20H17L18 7M10 10V17M14 10V17",
  chevronLeft:"M15 5L8 12L15 19",
  chevronRight:"M9 5L16 12L9 19"
});

let wsState = {
  activeId:"default",
  items:[
    {id:"default",name:"Основное",color:"#8774e1",icon:"home"},
    {id:"study",name:"Учёба",color:"#3b82f6",icon:"bookOpen"},
    {id:"code",name:"Код",color:"#10b981",icon:"code"},
    {id:"games",name:"Игры",color:"#f43f5e",icon:"game"},
    {id:"personal",name:"Личное",color:"#f59e0b",icon:"briefcase"}
  ]
};

let aiState = {
  provider:"ollama",
  baseUrl:"http://localhost:11434",
  model:"llama3.2",
  hasKey:false,
  busy:false
};

let aiChat = [];

let v27Reader = {
  fontSize:18,
  font:"sans",
  width:700,
  theme:"light",
  data:null
};

let crashedTabId = 0;
let hoverTimer = 0;
let hoverTabId = 0;

let v27HoverCloseTimer = 0;
let v27HoverElement = null;

let v27WorkspaceFrame = 0;
let v27WorkspaceSignature = "";
let v27WorkspaceDeleteTimer = 0;

let v27MediaId = null;
let v27MediaSignature = "";
let v27MediaDismissed = false;
let v27MediaPausedId = null;

let v27AiTimer = 0;
let v27AiDraft = "";
let v27AiPending = false;
let v27AiKeyTimer = 0;

let v27ReaderPending = false;
let v27ReaderTimer = 0;
let v27ReaderFocus = null;

let v27ScheduleTimer = 0;
let v27LastTab = null;
let v27LastThemeTime = "";

const v27CrashMap = new Map();

const v27WorkspaceIcons = {
  layers:"Слои",
  home:"Дом",
  briefcase:"Работа",
  bookOpen:"Учёба",
  code:"Разработка",
  game:"Игры",
  star:"Избранное",
  globe:"Интернет",
  folder:"Папка",
  sparkles:"Творчество"
};

/* Локальные настройки */

function v27LoadPref(key, fallback) {
  try {
    const value = localStorage.getItem("klever_" + key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function v27SavePref(key, value) {
  try {
    localStorage.setItem("klever_" + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function v27Clamp(value, min, max, fallback) {
  const n = Number(value);

  return Number.isFinite(n)
    ? Math.min(max, Math.max(min, n))
    : fallback;
}

function v27Color(value) {
  return /^#[0-9a-f]{6}$/i.test(String(value || ""))
    ? String(value)
    : "#8774e1";
}

function v27Notify(message) {
  if (typeof toast === "function") toast(message);
}

function v27Tabs() {
  return Array.isArray(state?.tabs) ? state.tabs : [];
}

function v27GetTab(id) {
  return v27Tabs().find(t => String(t.id) === String(id));
}

function v27ValidTime(value) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""));
}

function v27IsVisible(id) {
  const el = document.getElementById(id);

  return !!(
    el &&
    !el.hidden &&
    el.getClientRects().length
  );
}

function v27Button(attr, value, glyph, label, className = "") {
  return `<button type="button"
    class="${esc(className)}"
    data-${attr}="${esc(value)}"
    title="${esc(label)}"
    aria-label="${esc(label)}">${icon(glyph)}</button>`;
}

async function v27Copy(text) {
  const value = String(text || "");

  if (!value) return;

  try {
    await navigator.clipboard.writeText(value);
    v27Notify("Скопировано в буфер обмена");
  } catch {
    v27Notify("Не удалось скопировать текст");
  }
}

let vtabsOn = v27LoadPref("vtabs", false) === true;

let v27HoverEnabled = v27LoadPref("tab_hover", true) !== false;
let v27MediaEnabled = v27LoadPref("media_mini", true) !== false;

const v27SavedSchedule = v27LoadPref("theme_sched", {});

let themeSched = {
  enabled:!!v27SavedSchedule?.enabled,
  dayStart:v27ValidTime(v27SavedSchedule?.dayStart)
    ? v27SavedSchedule.dayStart
    : "07:00",
  nightStart:v27ValidTime(v27SavedSchedule?.nightStart)
    ? v27SavedSchedule.nightStart
    : "20:00"
};

const v27SavedReader = v27LoadPref("reader_prefs", {});

v27Reader.fontSize = v27Clamp(
  v27SavedReader?.fontSize,
  13,
  32,
  18
);

if (["sans","serif","mono"].includes(v27SavedReader?.font)) {
  v27Reader.font = v27SavedReader.font;
}

if ([580,700,880].includes(Number(v27SavedReader?.width))) {
  v27Reader.width = Number(v27SavedReader.width);
}

if (["light","dark","sepia","frosted"].includes(v27SavedReader?.theme)) {
  v27Reader.theme = v27SavedReader.theme;
}

function v27SaveReaderPrefs() {
  v27SavePref("reader_prefs", {
    fontSize:v27Reader.fontSize,
    font:v27Reader.font,
    width:v27Reader.width,
    theme:v27Reader.theme
  });
}

/* Удаляем старые сохранённые данные статьи */

if (v27SavedReader?.data) {
  v27SaveReaderPrefs();
}

/* Вертикальные вкладки */

function v27RevealActiveTab() {
  if (!vtabsOn) return;

  const tabs = $("#tabs");
  const current = $("#tabs .tab.selected");

  if (!tabs || !current || current.classList.contains("wsHidden")) {
    return;
  }

  const bounds = tabs.getBoundingClientRect();
  const rect = current.getBoundingClientRect();

  if (rect.top < bounds.top + 5) {
    tabs.scrollTop -= bounds.top - rect.top + 8;
  } else if (rect.bottom > bounds.bottom - 5) {
    tabs.scrollTop += rect.bottom - bounds.bottom + 8;
  }
}

function setVerticalTabs(on) {
  const next = !!on;

  vtabsOn = next;

  document.body.classList.toggle("vtabs", next);

  v27SavePref("vtabs", next);

  const button = $("#vtabsRailBtn");

  if (button) {
    button.classList.toggle("active", next);
    button.setAttribute("aria-pressed", String(next));

    button.title = next
      ? "Горизонтальные вкладки"
      : "Вертикальные вкладки";
  }

  const tabs = $("#tabs");

  if (tabs) {
    tabs.setAttribute(
      "aria-orientation",
      next ? "vertical" : "horizontal"
    );

    tabs.scrollLeft = 0;
    tabs.scrollTop = 0;
  }

  $$("[data-v27-vtabs]").forEach(el => {
    el.setAttribute("aria-checked", String(next));
  });

  v27HideHoverCard();

  requestAnimationFrame(() => {
    if (typeof fitTabs === "function") fitTabs();
    if (typeof refreshEdges === "function") refreshEdges(true);
    if (typeof layout === "function") layout();

    v27RevealActiveTab();

    requestAnimationFrame(() => {
      if (typeof layout === "function") layout();
    });
  });
}

if (vtabsOn) {
  document.body.classList.add("vtabs");
}

/* Вертикальная прокрутка не должна переключать вкладки */

document.addEventListener("wheel", e => {
  if (!vtabsOn || e.ctrlKey || e.metaKey) return;

  const strip = e.target.closest?.("#tabs");

  if (!strip) return;

  e.stopPropagation();
}, { capture:true, passive:true });

/* Навигация по видимым вкладкам */

document.addEventListener("keydown", e => {
  const el = e.target.closest?.("#tabs .tab");

  if (!el || e.target !== el || e.isComposing) return;

  const keys = vtabsOn
    ? ["ArrowUp","ArrowDown","Home","End"]
    : ["ArrowLeft","ArrowRight","Home","End"];

  if (!keys.includes(e.key)) return;

  const visible = $$("#tabs .tab:not(.wsHidden)");

  if (!visible.length) return;

  const current = visible.indexOf(el);

  if (current < 0) return;

  let next = current;

  if (e.key === "Home") next = 0;
  else if (e.key === "End") next = visible.length - 1;
  else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
    next = (current - 1 + visible.length) % visible.length;
  } else {
    next = (current + 1) % visible.length;
  }

  const target = visible[next];
  const item = v27GetTab(target.dataset.id);

  if (!item) return;

  e.preventDefault();
  e.stopPropagation();

  target.focus({ preventScroll:true });

  if (item.id !== state.id) send("select", item.id);
}, true);

/* Рабочие пространства */

function v27NormalizeWorkspaces(data) {
  if (!data || !Array.isArray(data.items)) return wsState;

  const seen = new Set();
  const items = [];

  for (const item of data.items) {
    if (!item || item.id == null) continue;

    const id = String(item.id);

    if (!id || seen.has(id)) continue;

    seen.add(id);

    items.push({
      ...item,
      id,
      name:String(item.name || "Пространство").slice(0, 80),
      color:v27Color(item.color),
      icon:Object.hasOwn(paths, item.icon) ? item.icon : "layers"
    });
  }

  if (!items.some(item => item.id === "default")) {
    items.unshift({
      id:"default",
      name:"Основное",
      color:"#8774e1",
      icon:"home"
    });
  }

  const active = String(data.activeId || "default");

  return {
    ...data,
    activeId:items.some(item => item.id === active)
      ? active
      : "default",
    items
  };
}

function v27WorkspaceCounts() {
  const counts = new Map();

  for (const item of v27Tabs()) {
    const id = String(item.wsId || "default");

    counts.set(id, (counts.get(id) || 0) + 1);
  }

  return counts;
}

function renderWsBar() {
  const rail = $("#rail");

  if (!rail) return;

  let bar = $("#wsBar");

  if (!bar) {
    bar = document.createElement("div");

    bar.id = "wsBar";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Рабочие пространства");

    const anchor = rail.querySelector('[data-go="downloads"]');

    if (anchor?.parentElement === rail) {
      rail.insertBefore(bar, anchor);
    } else {
      rail.append(bar);
    }

    v27WorkspaceSignature = "";
  }

  const counts = v27WorkspaceCounts();

  const signature = JSON.stringify([
    wsState.activeId,
    wsState.items,
    [...counts]
  ]);

  if (signature === v27WorkspaceSignature) return;

  v27WorkspaceSignature = signature;

  const previousScroll = bar.scrollTop;

  bar.innerHTML = wsState.items.map(w => {
    const active = w.id === wsState.activeId;
    const count = counts.get(w.id) || 0;

    const label = w.name + " · Вкладок: " + count;

    return `<button type="button"
      class="wsPill${active ? " active" : ""}"
      data-ws-switch="${esc(w.id)}"
      title="${esc(label)}"
      aria-label="${esc(label)}"
      aria-pressed="${active}"
      style="--ws-color:${v27Color(w.color)}">
      ${icon(w.icon)}
      <span class="wsDot"></span>
    </button>`;
  }).join("") +

  `<button type="button"
    class="wsPill"
    data-go="workspaces"
    title="Управление пространствами"
    aria-label="Управление пространствами">
    ${icon("plus")}
  </button>`;

  bar.scrollTop = previousScroll;
}

function filterTabsByWorkspace() {
  const tabs = v27Tabs();

  const tabMap = new Map(
    tabs.map(item => [String(item.id), item])
  );

  const active = String(wsState.activeId || "default");

  const known = new Set(wsState.items.map(w => w.id));

  let changed = false;

  for (const el of $$("#tabs .tab")) {
    const t = tabMap.get(el.dataset.id);

    if (!t) continue;

    const raw = String(t.wsId || "default");
    const workspace = known.has(raw) ? raw : "default";

    const hidden = workspace !== active &&
      !t.pinned &&
      t.id !== state.id;

    if (el.classList.contains("wsHidden") !== hidden) {
      el.classList.toggle("wsHidden", hidden);
      changed = true;
    }

    el.classList.toggle("asleep", !!(t.asleep || t.parked));

    if (hidden) {
      el.setAttribute("aria-hidden", "true");
    } else {
      el.removeAttribute("aria-hidden");
    }
  }

  if (changed) {
    if (typeof fitTabs === "function") fitTabs();
    if (typeof refreshEdges === "function") refreshEdges(true);
  }
}

function v27RenderWorkspaceRows() {
  const list = $("#v27WorkspaceRows");

  if (!list) return;

  const counts = v27WorkspaceCounts();

  list.innerHTML = wsState.items.map(w => {
    const active = w.id === wsState.activeId;
    const isDefault = w.id === "default";

    return `<div class="wsMgrRow${active ? " active" : ""}">
      <span class="wsMgrDot"
        style="background:${v27Color(w.color)}"></span>

      <span class="wsMgrName" title="${esc(w.name)}">
        ${esc(w.name)}
        <small style="display:block;font-weight:400">
          Вкладок: ${counts.get(w.id) || 0}
        </small>
      </span>

      <button type="button"
        data-ws-switch="${esc(w.id)}"
        ${active ? "disabled" : ""}>
        ${active ? "Активно" : "Открыть"}
      </button>

      ${isDefault ? "" :
        v27Button("ws-del", w.id, "trash", "Удалить пространство", "warn")}
    </div>`;
  }).join("");
}

function renderWorkspacesPanel() {
  const icons = Object.entries(v27WorkspaceIcons)
    .map(([value, label]) =>
      `<option value="${esc(value)}">${esc(label)}</option>`
    ).join("");

  content.innerHTML = `
    <h3>Ваши пространства</h3>

    <div id="v27WorkspaceRows"></div>

    <p class="muted">
      Закреплённые вкладки отображаются во всех пространствах.
    </p>

    <h3>Новое пространство</h3>

    <div class="featBox">
      <label class="fieldLabel">
        Название
        <input id="wsNewName"
          class="field"
          maxlength="40"
          autocomplete="off"
          placeholder="Например, работа">
      </label>

      <label class="fieldLabel">
        Значок
        <select id="wsNewIcon" class="field">${icons}</select>
      </label>

      <label class="row">
        Цвет пространства
        <input id="wsNewColor"
          type="color"
          value="#8774e1"
          style="flex:none;width:54px;margin-left:auto">
      </label>

      <button type="button" class="primary" data-ws-add="1">
        ${icon("plus")} Создать пространство
      </button>
    </div>
  `;

  v27RenderWorkspaceRows();

  $("#wsNewName").onkeydown = e => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      v27AddWorkspace();
    }
  };
}

function v27AddWorkspace() {
  const input = $("#wsNewName");

  if (!input) return;

  const name = input.value.trim();

  if (!name) {
    input.focus();
    v27Notify("Введите название пространства");
    return;
  }

  if (wsState.items.some(w =>
    w.name.toLocaleLowerCase("ru") === name.toLocaleLowerCase("ru")
  )) {
    v27Notify("Такое пространство уже существует");
    input.focus();
    return;
  }

  const color = v27Color($("#wsNewColor")?.value);
  const selectedIcon = $("#wsNewIcon")?.value || "layers";

  send("v27", {
    action:"wsAdd",
    name,
    color,
    icon:Object.hasOwn(v27WorkspaceIcons, selectedIcon)
      ? selectedIcon
      : "layers"
  });

  input.value = "";
}

function v27DeleteWorkspace(button) {
  const id = button.dataset.wsDel;

  if (!id || id === "default") return;

  if (!button.dataset.confirm) {
    clearTimeout(v27WorkspaceDeleteTimer);

    $$("[data-ws-del][data-confirm]").forEach(other => {
      delete other.dataset.confirm;
      other.innerHTML = icon("trash");
      other.title = "Удалить пространство";
    });

    button.dataset.confirm = "1";
    button.innerHTML = icon("check");
    button.title = "Подтвердить удаление";

    v27Notify("Нажмите ещё раз, чтобы удалить пространство");

    v27WorkspaceDeleteTimer = setTimeout(() => {
      if (!button.isConnected) return;

      delete button.dataset.confirm;
      button.innerHTML = icon("trash");
      button.title = "Удалить пространство";
    }, 4500);

    return;
  }

  clearTimeout(v27WorkspaceDeleteTimer);

  send("v27", { action:"wsDelete", id });
}

/* Мини-плеер */

function v27MediaTabs() {
  return v27Tabs().filter(t =>
    t.audio ||
    t.id === v27MediaPausedId
  );
}

function syncMediaMiniPlayer() {
  let mini = $("#mediaMini");

  const mediaTabs = v27MediaTabs();

  if (!mediaTabs.length) {
    v27MediaId = null;
    v27MediaSignature = "";
    v27MediaDismissed = false;

    if (mini) mini.hidden = true;
    if (typeof send === "function") {
      try { send("mediaPopup", { action: "hide" }); } catch {}
    }

    return;
  }

  if (
    !v27MediaEnabled ||
    v27MediaDismissed ||
    document.body.classList.contains("full") ||
    v27IsVisible("readerOverlay")
  ) {
    if (mini) mini.hidden = true;
    if (typeof send === "function") {
      try { send("mediaPopup", { action: "hide" }); } catch {}
    }
    return;
  }

  const mediaTab =
    mediaTabs.find(t => t.id === v27MediaId) ||
    mediaTabs.find(t => t.id === state.id) ||
    mediaTabs[0];

  if (!mediaTab) return;

  v27MediaId = mediaTab.id;

  if (!mini) {
    mini = document.createElement("div");

    mini.id = "mediaMini";
    mini.setAttribute("role", "group");
    mini.setAttribute("aria-label", "Мини-плеер");

    document.body.append(mini);
  }

  mini.dataset.tabId = String(mediaTab.id);
  if (document.body.classList.contains("klv-site-active") && typeof send === "function") {
    mini.hidden = true;
    const eqPreset = (typeof tabEqMap === "object" && tabEqMap && tabEqMap[mediaTab.id]) || "flat";
    send("mediaPopup", {
      action: "show",
      tabId: mediaTab.id,
      title: mediaTab.title || host(mediaTab.url || "") || "Медиа",
      playing: !!mediaTab.audio,
      muted: !!mediaTab.muted,
      preset: eqPreset
    });
    return;
  }
  mini.hidden = false;

  const signature = JSON.stringify([
    mediaTab.id,
    mediaTab.title,
    mediaTab.url,
    mediaTab.audio,
    mediaTab.muted,
    mediaTabs.length,
    v27MediaPausedId
  ]);

  if (signature === v27MediaSignature) return;

  v27MediaSignature = signature;

  const title = mediaTab.title || host(mediaTab.url) || "Медиа";

  const index = mediaTabs.findIndex(t => t.id === mediaTab.id);

  const paused = mediaTab.id === v27MediaPausedId && !mediaTab.audio;

  mini.innerHTML = `
    <div class="mmHead">
      <span class="mmDot"
        style="${paused ? "background:var(--dim);box-shadow:none" : ""}">
      </span>

      <span class="mmTitle"
        title="${esc(title)}"
        data-media-open="1"
        style="cursor:pointer">
        ${esc(title)}
      </span>

      ${mediaTabs.length > 1
        ? `<small class="muted">${index + 1}/${mediaTabs.length}</small>`
        : ""}

      ${v27Button("mm", "hide", "x", "Скрыть мини-плеер")}
    </div>

    <div class="mmBtns">
      ${v27Button("mm", "seekBack", "skipBack", "Назад на 10 секунд")}

      ${v27Button(
        "mm",
        "playPause",
        paused ? "play" : "pause",
        paused ? "Продолжить" : "Пауза"
      )}

      ${v27Button("mm", "seekFwd", "skipFwd", "Вперёд на 10 секунд")}

      ${v27Button(
        "mm",
        "mute",
        mediaTab.muted ? "mute" : "audio",
        mediaTab.muted ? "Включить звук" : "Выключить звук"
      )}

      ${v27Button("mm", "pip", "pip", "Картинка в картинке")}
    </div>

    ${mediaTabs.length > 1 ? `
      <div class="mmBtns" style="margin-top:7px">
        ${v27Button("mm", "previous", "chevronLeft", "Предыдущий источник")}
        <button type="button" data-mm="open">К вкладке</button>
        ${v27Button("mm", "next", "chevronRight", "Следующий источник")}
      </div>` : ""}
  `;
}

function v27MediaAction(op) {
  const t = v27GetTab(v27MediaId);

  if (!t) {
    syncMediaMiniPlayer();
    return;
  }

  if (op === "hide") {
    v27MediaDismissed = true;

    const mini = $("#mediaMini");
    if (mini) mini.hidden = true;

    return;
  }

  if (op === "open") {
    show("");
    send("select", t.id);
    return;
  }

  if (op === "next" || op === "previous") {
    const items = v27MediaTabs();

    if (items.length < 2) return;

    const current = items.findIndex(item => item.id === t.id);
    const direction = op === "next" ? 1 : -1;

    v27MediaId = items[
      (current + direction + items.length) % items.length
    ].id;

    v27MediaSignature = "";
    syncMediaMiniPlayer();
    return;
  }

  if (!["seekBack","seekFwd","playPause","mute","pip"].includes(op)) {
    return;
  }

  if (op === "playPause") {
    v27MediaPausedId = t.audio ? t.id : null;
  }

  send("v27", {
    action:"media",
    op,
    tabId:t.id
  });
}

function v27ShowMiniPlayer() {
  v27MediaDismissed = false;
  v27MediaEnabled = true;

  v27SavePref("media_mini", true);

  syncMediaMiniPlayer();

  if (!v27MediaTabs().length) {
    v27Notify("Нет вкладок с воспроизведением");
  }
}

/* Режим чтения */

function ensureReaderOverlay() {
  let overlay = $("#readerOverlay");

  if (overlay) return overlay;

  overlay = document.createElement("div");

  overlay.id = "readerOverlay";
  overlay.hidden = true;

  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Режим чтения");

  document.body.append(overlay);

  return overlay;
}

function applyReaderStyle(overlay) {
  if (!overlay) return;

  const fonts = {
    sans:"Manrope, system-ui, sans-serif",
    serif:"Georgia, 'Times New Roman', serif",
    mono:"'Cascadia Mono', Consolas, monospace"
  };

  overlay.dataset.rtheme = v27Reader.theme;

  overlay.style.setProperty("--rf", v27Reader.fontSize + "px");
  overlay.style.setProperty("--rw", v27Reader.width + "px");

  overlay.style.setProperty(
    "--rfont",
    fonts[v27Reader.font] || fonts.sans
  );

  const size = $("#v27ReaderSize");

  if (size) size.textContent = v27Reader.fontSize + " px";

  const dec = overlay.querySelector('[data-reader="fdec"]');
  const inc = overlay.querySelector('[data-reader="finc"]');

  if (dec) dec.disabled = v27Reader.fontSize <= 13;
  if (inc) inc.disabled = v27Reader.fontSize >= 32;
}

function v27ReaderSelect(key, values) {
  const labels = {
    font:"Шрифт",
    width:"Ширина текста",
    theme:"Тема чтения"
  };

  return `<select data-reader-sel="${esc(key)}"
    aria-label="${esc(labels[key])}">
    ${Object.entries(values).map(([value, name]) =>
      `<option value="${esc(value)}"
        ${String(v27Reader[key]) === value ? "selected" : ""}>
        ${esc(name)}
      </option>`
    ).join("")}
  </select>`;
}

function v27SafeReaderImage(value) {
  try {
    const url = new URL(value);

    if (!["http:", "https:"].includes(url.protocol)) return "";
    if (url.username || url.password) return "";

    return url.href;
  } catch {
    return "";
  }
}

function v27ReaderBlocks(blocks) {
  const fragment = document.createDocumentFragment();

  let list = null;
  let words = 0;

  for (const block of blocks.slice(0, 10000)) {
    if (!block || typeof block !== "object") continue;

    const type = block.t;
    const text = String(block.text || "");

    if (type !== "li") list = null;

    if (type === "img") {
      const url = v27SafeReaderImage(block.src);

      if (!url) continue;

      const img = document.createElement("img");

      img.alt = String(block.alt || "");
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";

      img.onerror = () => img.remove();

      img.src = url;

      fragment.append(img);
      continue;
    }

    if (!text.trim()) continue;

    words += text.trim().split(/\s+/).length;

    if (type === "li") {
      if (!list) {
        list = document.createElement("ul");
        fragment.append(list);
      }

      const li = document.createElement("li");

      li.textContent = text;
      list.append(li);
      continue;
    }

    const tag = ["h2","h3","h4","blockquote","pre"].includes(type)
      ? type
      : "p";

    const el = document.createElement(tag);

    el.textContent = text;
    fragment.append(el);
  }

  return { fragment, words };
}

function v27ReaderProgress() {
  const scroll = $("#readerOverlay .readerScroll");
  const progress = $("#v27ReaderProgress");

  if (!scroll || !progress) return;

  const total = scroll.scrollHeight - scroll.clientHeight;

  const value = total > 0
    ? Math.min(100, Math.max(0, scroll.scrollTop / total * 100))
    : 100;

  progress.style.transform = `scaleX(${value / 100})`;

  const label = $("#v27ReaderPercent");

  if (label) label.textContent = Math.round(value) + "%";
}

function openReaderOverlay(data) {
  if (!data || typeof data !== "object") return;

  clearTimeout(v27ReaderTimer);
  v27ReaderPending = false;

  if (typeof uiSetEngines === "function") uiSetEngines(false);

  v27HideHoverCard();

  const overlay = ensureReaderOverlay();

  if (overlay.hidden) v27ReaderFocus = document.activeElement;

  v27Reader.data = data;

  const blocks = Array.isArray(data.blocks) ? data.blocks : [];

  const processed = v27ReaderBlocks(blocks);

  const minutes = Math.max(1, Math.ceil(processed.words / 210));

  overlay.innerHTML = `
    <div class="readerBar">

      <strong style="display:flex;align-items:center;gap:7px">
        ${icon("bookOpen")} Чтение
      </strong>

      <button type="button" data-reader="fdec"
        title="Уменьшить шрифт">A−</button>

      <span id="v27ReaderSize"
        style="min-width:40px;text-align:center;font-size:12px">
      </span>

      <button type="button" data-reader="finc"
        title="Увеличить шрифт">A+</button>

      ${v27ReaderSelect("font", {
        sans:"Без засечек",
        serif:"Книжный",
        mono:"Моноширинный"
      })}

      ${v27ReaderSelect("width", {
        580:"Узко",
        700:"Средне",
        880:"Широко"
      })}

      ${v27ReaderSelect("theme", {
        light:"Светлая",
        sepia:"Сепия",
        dark:"Тёмная",
        frosted:"Матовая"
      })}

      <button type="button" data-reader="copy">
        ${icon("copy")} Копировать
      </button>

      <span id="v27ReaderPercent"
        style="font-size:12px;opacity:.75">0%</span>

      <button type="button" data-reader="close"
        style="margin-left:auto;gap:5px"
        title="Закрыть · Escape">
        ${icon("x")} Закрыть
      </button>

      <div id="v27ReaderProgress"
        style="position:absolute;bottom:0;left:0;width:100%;height:3px;
        background:var(--reader-link);transform:scaleX(0);
        transform-origin:left;pointer-events:none">
      </div>

    </div>

    <div class="readerScroll" tabindex="0">
      <article class="readerCol">

        <h1>${esc(data.title || "Статья")}</h1>

        <div class="readerHost">
          ${esc(data.host || host(tab?.url) || "")}
          ${processed.words
            ? ` · ${minutes} мин чтения · ${processed.words.toLocaleString("ru-RU")} слов`
            : ""}
        </div>

        <div id="v27ReaderArticle"></div>

      </article>
    </div>
  `;

  const article = $("#v27ReaderArticle");

  if (data.error) {
    article.textContent = String(data.error);
  } else if (processed.fragment.childNodes.length) {
    article.append(processed.fragment);
  } else {
    article.textContent = "Не удалось выделить текст статьи на этой странице.";
  }

  applyReaderStyle(overlay);

  overlay.hidden = false;

  const scroll = overlay.querySelector(".readerScroll");

  scroll.scrollTop = 0;
  scroll.focus({ preventScroll:true });

  let frame = 0;

  scroll.addEventListener("scroll", () => {
    if (frame) return;

    frame = requestAnimationFrame(() => {
      frame = 0;
      v27ReaderProgress();
    });
  }, { passive:true });

  article.addEventListener("load", v27ReaderProgress, true);

  requestAnimationFrame(v27ReaderProgress);

  syncMediaMiniPlayer();
}

function v27CloseReader() {
  const overlay = $("#readerOverlay");

  if (!overlay || overlay.hidden) return;

  overlay.hidden = true;
  overlay.replaceChildren();

  v27Reader.data = null;

  if (v27ReaderFocus?.isConnected) {
    v27ReaderFocus.focus({ preventScroll:true });
  }

  v27ReaderFocus = null;

  syncMediaMiniPlayer();
}

function triggerReaderMode() {
  if (v27IsVisible("readerOverlay")) {
    v27CloseReader();
    return;
  }

  if (v27ReaderPending) return;

  if (!tab?.url) {
    v27Notify("Сначала откройте страницу со статьёй");
    return;
  }

  v27ReaderPending = true;

  send("v27", { action:"readerExtract" });

  clearTimeout(v27ReaderTimer);

  v27ReaderTimer = setTimeout(() => {
    v27ReaderPending = false;
    v27Notify("Не удалось получить текст страницы");
  }, 15000);
}

function v27ReaderAction(action) {
  const overlay = $("#readerOverlay");

  if (!overlay) return;

  if (action === "close") {
    v27CloseReader();
    return;
  }

  if (action === "copy") {
    v27Copy($("#v27ReaderArticle")?.innerText || "");
    return;
  }

  if (!["finc","fdec"].includes(action)) return;

  const scroll = overlay.querySelector(".readerScroll");

  const ratio = scroll
    ? scroll.scrollTop / Math.max(1, scroll.scrollHeight - scroll.clientHeight)
    : 0;

  const step = action === "finc" ? 1 : -1;

  v27Reader.fontSize = Math.max(
    13,
    Math.min(32, v27Reader.fontSize + step)
  );

  applyReaderStyle(overlay);
  v27SaveReaderPrefs();

  requestAnimationFrame(() => {
    if (scroll) {
      scroll.scrollTop = ratio *
        Math.max(0, scroll.scrollHeight - scroll.clientHeight);
    }

    v27ReaderProgress();
  });
}

/* AI-помощник */

function v27AiAppend(role, text) {
  const message = String(text ?? "").trim();

  if (!message) return;

  aiChat.push({
    role,
    text:message,
    time:Date.now()
  });

  if (aiChat.length > 100) {
    aiChat.splice(0, aiChat.length - 100);
  }
}

function v27AiRenderLog(forceScroll = false) {
  const log = $("#aiLog");

  if (!log) return;

  const previous = log.scrollTop;

  const atBottom =
    log.scrollHeight - log.clientHeight - previous < 70;

  const start = Math.max(0, aiChat.length - 50);

  const fragment = document.createDocumentFragment();

  if (!aiChat.length) {
    const message = document.createElement("div");

    message.className = "aiMsg bot";

    message.textContent =
      "Чем помочь? Могу кратко пересказать страницу, перевести " +
      "выделенный текст или объяснить сложный материал.";

    fragment.append(message);
  }

  aiChat.slice(start).forEach((entry, index) => {
    const message = document.createElement("div");

    const role = ["user","bot","err"].includes(entry.role)
      ? entry.role
      : "bot";

    message.className = "aiMsg " + role;

    const text = document.createElement("div");

    text.textContent = entry.text;
    message.append(text);

    if (role !== "err") {
      const footer = document.createElement("div");

      footer.style.cssText =
        "display:flex;align-items:center;justify-content:space-between;" +
        "gap:8px;margin-top:7px;font-size:10.5px;opacity:.75";

      const time = document.createElement("span");

      time.textContent = entry.time
        ? new Date(entry.time).toLocaleTimeString("ru-RU", {
            hour:"2-digit",
            minute:"2-digit"
          })
        : "";

      const copy = document.createElement("button");

      copy.type = "button";
      copy.className = "small";
      copy.dataset.aiCopy = String(start + index);
      copy.title = "Копировать";
      copy.setAttribute("aria-label", "Копировать сообщение");
      copy.innerHTML = icon("copy");

      footer.append(time, copy);
      message.append(footer);
    }

    fragment.append(message);
  });

  if (aiState.busy || v27AiPending) {
    const busy = document.createElement("div");

    busy.className = "aiMsg bot";
    busy.setAttribute("aria-busy", "true");
    busy.textContent = "Подготавливаю ответ…";

    fragment.append(busy);
  }

  log.replaceChildren(fragment);

  if (forceScroll || atBottom) {
    log.scrollTop = log.scrollHeight;
  } else {
    log.scrollTop = previous;
  }

  const disabled = !!(aiState.busy || v27AiPending);

  content.querySelectorAll("[data-ai-ask],[data-ai-send]").forEach(b => {
    b.disabled = disabled;
  });

  const clear = $("[data-ai-clear]");

  if (clear) clear.disabled = disabled || !aiChat.length;
}

function renderAiPanel() {
  const provider = aiState.provider === "openai" ? "openai" : "ollama";

  content.innerHTML = `
    <div class="aiQuick">
      <button type="button" data-ai-ask="summary">
        ${icon("sparkles")} Резюме
      </button>

      <button type="button" data-ai-ask="translate">
        ${icon("globe")} Перевести
      </button>

      <button type="button" data-ai-ask="explain">
        ${icon("bookOpen")} Проще
      </button>

      <button type="button" data-ai-clear="1" title="Очистить диалог">
        ${icon("trash")}
      </button>
    </div>

    <div id="aiLog" class="aiLog"
      role="log" aria-live="polite"></div>

    <div class="aiComposer">
      <textarea id="aiInput"
        rows="1"
        maxlength="12000"
        placeholder="Спросите о странице…"
        aria-label="Сообщение помощнику"
        style="resize:none;overflow-y:auto"></textarea>

      <button type="button"
        class="primary"
        data-ai-send="1"
        title="Отправить · Enter"
        aria-label="Отправить">
        ${icon("sendArrow")}
      </button>
    </div>

    <p class="muted">
      Enter — отправить · Shift+Enter — новая строка.
    </p>

    <p class="muted">
      Запросы о странице могут передавать её содержимое выбранному
      провайдеру. Не отправляйте конфиденциальные данные.
    </p>

    <details id="v27AiSettings" class="notice">
      <summary>
        Подключение ·
        ${provider === "openai" ? "OpenAI API" : "Ollama"}
      </summary>

      <div class="featBox" style="margin-top:10px">

        <label class="fieldLabel">
          Провайдер
          <select id="aiProv" class="field">
            <option value="ollama"
              ${provider === "ollama" ? "selected" : ""}>
              Ollama
            </option>

            <option value="openai"
              ${provider === "openai" ? "selected" : ""}>
              OpenAI-совместимый API
            </option>
          </select>
        </label>

        <label class="fieldLabel">
          Адрес API
          <input id="aiUrl"
            class="field"
            type="url"
            autocomplete="off"
            spellcheck="false"
            maxlength="2048"
            value="${esc(aiState.baseUrl || "http://localhost:11434")}">
        </label>

        <label class="fieldLabel">
          Модель
          <input id="aiModel"
            class="field"
            autocomplete="off"
            maxlength="160"
            value="${esc(aiState.model || "llama3.2")}">
        </label>

        <label class="fieldLabel">
          API-ключ
          <input id="aiKey"
            type="password"
            class="field"
            autocomplete="new-password"
            spellcheck="false"
            placeholder="${aiState.hasKey
              ? "Ключ сохранён — оставьте пустым"
              : "Необязательно для Ollama"}">
        </label>

        <button type="button"
          class="secondary"
          data-ai-save="1">
          Сохранить подключение
        </button>
      </div>
    </details>
  `;

  const input = $("#aiInput");

  input.value = v27AiDraft;

  function resize() {
    input.style.height = "auto";
    input.style.height = Math.min(140, input.scrollHeight) + "px";
  }

  input.oninput = () => {
    v27AiDraft = input.value;
    resize();
  };

  input.onkeydown = e => {
    if (
      e.key === "Enter" &&
      !e.shiftKey &&
      !e.isComposing
    ) {
      e.preventDefault();
      v27AskAi("chat");
    }
  };

  const providerInput = $("#aiProv");

  providerInput.onchange = () => {
    const url = $("#aiUrl");

    if (providerInput.value === "openai") {
      if (url.value === "http://localhost:11434") {
        url.value = "https://api.openai.com/v1";
      }
    } else if (url.value === "https://api.openai.com/v1") {
      url.value = "http://localhost:11434";
    }
  };

  $("#v27AiSettings").addEventListener("input", e => {
    e.currentTarget.dataset.edited = "1";
  });

  resize();
  v27AiRenderLog(true);
}

function v27AskAi(mode) {
  if (v27AiPending || aiState.busy) return;

  const input = $("#aiInput");

  const labels = {
    summary:"Кратко перескажи страницу",
    translate:"Переведи выделенный текст",
    explain:"Объясни содержание простыми словами"
  };

  if (mode !== "chat" && !Object.hasOwn(labels, mode)) return;

  if (mode !== "chat" && !tab?.url) {
    v27Notify("Сначала откройте страницу");
    return;
  }

  const question = mode === "chat"
    ? String(input?.value || "").trim()
    : labels[mode];

  if (!question) {
    input?.focus();
    return;
  }

  if (question.length > 12000) {
    v27Notify("Слишком длинное сообщение");
    return;
  }

  v27AiAppend("user", question);

  if (mode === "chat" && input) {
    input.value = "";
    input.style.height = "auto";
    v27AiDraft = "";
    input.focus();
  }

  v27AiPending = true;
  aiState.busy = true;

  v27AiRenderLog(true);

  const payload = {
    action:"ask",
    mode
  };

  if (mode === "chat") payload.question = question;

  send("ai", payload);

  clearTimeout(v27AiTimer);

  v27AiTimer = setTimeout(() => {
    if (!v27AiPending) return;

    v27AiPending = false;
    aiState.busy = false;

    v27AiAppend(
      "err",
      "Ответ не получен за две минуты. Проверьте подключение и модель."
    );

    if (panel === "ai") v27AiRenderLog(true);
  }, 120000);
}

function v27SaveAiSettings() {
  const provider = $("#aiProv")?.value || "ollama";
  const rawUrl = $("#aiUrl")?.value.trim() || "";
  const model = $("#aiModel")?.value.trim() || "";
  const keyInput = $("#aiKey");
  const key = keyInput?.value.trim() || "";

  if (!["ollama","openai"].includes(provider)) return;

  let url;

  try {
    url = new URL(rawUrl);

    if (!["https:","http:"].includes(url.protocol)) throw new Error();

    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new Error();
    }

    const local = [
      "localhost",
      "127.0.0.1",
      "[::1]"
    ].includes(url.hostname);

    if (!local && url.protocol !== "https:") {
      v27Notify("Для удалённого API используйте HTTPS");
      return;
    }
  } catch {
    v27Notify("Проверьте адрес API");
    return;
  }

  if (!model) {
    v27Notify("Укажите название модели");
    return;
  }

  const baseUrl = url.href.replace(/\/+$/, "");

  let changedProvider = provider !== aiState.provider;

  try {
    const previous = new URL(aiState.baseUrl);

    if (previous.origin !== url.origin) changedProvider = true;
  } catch {
    changedProvider = true;
  }

  if (changedProvider && aiState.hasKey && !key) {
    v27Notify("При смене сервера укажите новый API-ключ");
    return;
  }

  send("ai", {
    action:"save",
    provider,
    baseUrl,
    model,
    apiKey:key || "__KEEP__"
  });

  if (keyInput) keyInput.value = "";

  const settings = $("#v27AiSettings");

  if (settings) delete settings.dataset.edited;

  clearTimeout(v27AiKeyTimer);

  v27AiKeyTimer = setTimeout(() => {
    if (panel === "ai") send("ai", { action:"get" });
  }, 500);

  v27Notify("Настройки отправлены на сохранение");
}

function v27ReceiveAi(data) {
  if (!data || typeof data !== "object") return;

  for (const key of ["provider","baseUrl","model","hasKey","busy"]) {
    if (Object.hasOwn(data, key)) aiState[key] = data[key];
  }

  if (data.reply || data.error) {
    clearTimeout(v27AiTimer);

    v27AiPending = false;
    aiState.busy = false;

    if (data.reply) v27AiAppend("bot", data.reply);
    else v27AiAppend("err", data.error);
  }

  if (panel !== "ai") return;

  const settings = $("#v27AiSettings");

  if (!settings?.dataset.edited) {
    const provider = $("#aiProv");
    const url = $("#aiUrl");
    const model = $("#aiModel");

    if (provider) provider.value = aiState.provider;
    if (url) url.value = aiState.baseUrl;
    if (model) model.value = aiState.model;

    const summary = settings?.querySelector("summary");

    if (summary) {
      summary.textContent = "Подключение · " +
        (aiState.provider === "openai" ? "OpenAI API" : "Ollama");
    }

    const key = $("#aiKey");

    if (key) {
      key.placeholder = aiState.hasKey
        ? "Ключ сохранён — оставьте пустым"
        : "Необязательно для Ollama";
    }
  }

  v27AiRenderLog(!!(data.reply || data.error));
}

/* Предпросмотр вкладок */

function ensureHoverCard() {
  let card = $("#tabHoverCard");

  if (card) return card;

  card = document.createElement("div");

  card.id = "tabHoverCard";
  card.hidden = true;

  card.setAttribute("role", "group");
  card.setAttribute("aria-label", "Действия с вкладкой");

  card.addEventListener("pointerenter", () => {
    clearTimeout(v27HoverCloseTimer);
  });

  card.addEventListener("pointerleave", () => {
    v27ScheduleHoverClose();
  });

  document.body.append(card);

  return card;
}

function v27HideHoverCard() {
  clearTimeout(hoverTimer);
  clearTimeout(v27HoverCloseTimer);

  hoverTimer = 0;
  hoverTabId = 0;

  v27HoverElement = null;

  const card = $("#tabHoverCard");

  if (card) card.hidden = true;
  if (typeof send === "function") {
    try { send("tabPreview", { action: "hide" }); } catch {}
  }
}

function v27ScheduleHoverClose() {
  clearTimeout(v27HoverCloseTimer);

  v27HoverCloseTimer = setTimeout(() => {
    const card = $("#tabHoverCard");

    if (card?.matches(":hover")) return;
    if (card?.contains(document.activeElement)) return;
    if (v27HoverElement?.matches(":hover")) return;

    v27HideHoverCard();
  }, 180);
}

function showHoverCardForTab(el) {
  if (
    !v27HoverEnabled ||
    !el?.isConnected ||
    el.classList.contains("wsHidden") ||
    document.hidden ||
    document.body.classList.contains("full") ||
    v27IsVisible("readerOverlay") ||
    v27IsVisible("crashCard")
  ) {
    return;
  }

  const t = v27GetTab(el.dataset.id);

  if (!t) return;

  hoverTabId = t.id;
  v27HoverElement = el;

  const card = ensureHoverCard();

  const workspace = wsState.items.find(
    w => w.id === String(t.wsId || "default")
  );

  const hostname = t.url
    ? host(t.url) || "Страница"
    : "Новая вкладка";

  if (document.body.classList.contains("klv-site-active") && typeof send === "function") {
    const tr = el.getBoundingClientRect();
    card.hidden = true;
    send("tabPreview", {
      action: "show",
      tabId: t.id,
      title: t.title || hostname,
      host: hostname,
      badge: workspace ? workspace.name : "",
      pinned: !!t.pinned,
      muted: !!t.muted,
      audio: !!t.audio,
      x: tr.left,
      y: tr.top,
      w: tr.width,
      h: tr.height
    });
    return;
  }

  card.innerHTML = `
    <div class="thTitle">${esc(t.title || hostname)}</div>

    <div class="thHost">${esc(hostname)}</div>

    <div class="thMeta">

      ${workspace ? `
        <span class="thBadge ws"
          style="--ws-color:${v27Color(workspace.color)}">
          ${esc(workspace.name)}
        </span>` : ""}

      ${t.pinned
        ? '<span class="thBadge">Закреплена</span>'
        : ""}

      ${t.parked
        ? '<span class="thBadge sleep">Выгружена</span>'
        : t.asleep
          ? '<span class="thBadge sleep">Спит</span>'
          : ""}

      ${t.audio || t.muted
        ? `<span class="thBadge audio">
            ${t.muted ? "Без звука" : "Воспроизведение"}
          </span>`
        : ""}

      ${t.busy
        ? '<span class="thBadge">Загрузка…</span>'
        : ""}

    </div>

    <div class="thActs">

      ${v27Button(
        "th",
        "mute",
        t.muted ? "audio" : "mute",
        t.muted ? "Включить звук" : "Выключить звук"
      )}

      ${v27Button(
        "th",
        "pin",
        "star",
        t.pinned ? "Открепить" : "Закрепить",
        t.pinned ? "active" : ""
      )}

      ${v27Button("th", "close", "x", "Закрыть вкладку", "danger")}

    </div>
  `;

  const rect = el.getBoundingClientRect();

  card.style.visibility = "hidden";
  card.hidden = false;

  const bounds = card.getBoundingClientRect();

  let left = vtabsOn ? rect.right + 7 : rect.left;
  let top = vtabsOn ? rect.top : rect.bottom + 6;

  if (left + bounds.width > innerWidth - 8) {
    left = vtabsOn
      ? rect.left - bounds.width - 7
      : innerWidth - bounds.width - 8;
  }

  if (top + bounds.height > innerHeight - 8) {
    top = innerHeight - bounds.height - 8;
  }

  card.style.left = Math.max(8, Math.round(left)) + "px";
  card.style.top = Math.max(8, Math.round(top)) + "px";
  card.style.visibility = "";
}

document.addEventListener("pointerover", e => {
  if (!v27HoverEnabled || e.pointerType === "touch") return;
  if (e.buttons) return;

  const el = e.target.closest?.("#tabs .tab");

  if (!el) return;

  if (el.contains(e.relatedTarget)) return;

  clearTimeout(hoverTimer);
  clearTimeout(v27HoverCloseTimer);

  if (v27HoverElement && v27HoverElement !== el) {
    const card = $("#tabHoverCard");
    if (card) card.hidden = true;
  }

  v27HoverElement = el;

  hoverTimer = setTimeout(() => {
    if (el.matches(":hover")) showHoverCardForTab(el);
  }, 380);
}, { passive:true });

document.addEventListener("pointerout", e => {
  const el = e.target.closest?.("#tabs .tab");

  if (!el || el.contains(e.relatedTarget)) return;

  clearTimeout(hoverTimer);

  if (e.relatedTarget?.closest?.("#tabHoverCard")) return;

  v27ScheduleHoverClose();
}, { passive:true });

document.addEventListener("pointerdown", e => {
  if (!e.target.closest?.("#tabHoverCard")) {
    v27HideHoverCard();
  }
}, { passive:true });

document.addEventListener("dragstart", v27HideHoverCard);

window.addEventListener("blur", v27HideHoverCard);

window.addEventListener("resize", () => {
  v27HideHoverCard();

  if (vtabsOn) v27RevealActiveTab();

  if (v27IsVisible("readerOverlay")) v27ReaderProgress();
});

$("#tabs")?.addEventListener("scroll", v27HideHoverCard, {
  passive:true
});

/* Автоматическое переключение темы */

function v27TimeMinutes(value) {
  if (!v27ValidTime(value)) return 0;

  const [hours, minutes] = value.split(":").map(Number);

  return hours * 60 + minutes;
}

function checkThemeSchedule(force = false) {
  if (!themeSched.enabled) return;

  if (
    typeof p === "undefined" ||
    typeof themes === "undefined" ||
    !Array.isArray(themes) ||
    !document.body.classList.contains("mounted")
  ) {
    return;
  }

  const day = v27TimeMinutes(themeSched.dayStart);
  const night = v27TimeMinutes(themeSched.nightStart);

  if (day === night) return;

  const now = new Date();

  const current = now.getHours() * 60 + now.getMinutes();

  const isDay = day < night
    ? current >= day && current < night
    : current >= day || current < night;

  const themeId = isDay ? "tgweb-light" : "tgweb";

  const index = themes.findIndex(theme => theme[1] === themeId);

  if (index < 0) return;

  const phase = [
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    themeId
  ].join(":");

  if (!force && phase === v27LastThemeTime) return;

  v27LastThemeTime = phase;

  if (p.theme === index && !p.customColors) return;

  p.theme = index;
  p.customColors = false;

  if (p.linkPalette && p.scene !== "photo") {
    p.scene = "auto";
  }

  if (typeof appearance === "function") appearance();
  if (typeof save === "function") save();

  if (panel === "theme" && typeof renderStyle === "function") {
    renderStyle();
  }
}

function v27ScheduleNextCheck() {
  clearTimeout(v27ScheduleTimer);

  if (!themeSched.enabled) return;

  const now = new Date();

  const delay =
    (60 - now.getSeconds()) * 1000 -
    now.getMilliseconds() + 100;

  v27ScheduleTimer = setTimeout(() => {
    if (!document.hidden) checkThemeSchedule();

    v27ScheduleNextCheck();
  }, Math.max(1000, delay));
}

function v27SaveSchedule() {
  const day = $("#schedDay")?.value;
  const night = $("#schedNight")?.value;

  if (!v27ValidTime(day) || !v27ValidTime(night)) {
    v27Notify("Укажите корректное время");
    return false;
  }

  if (day === night) {
    v27Notify("Время начала дня и ночи должно отличаться");
    return false;
  }

  themeSched.dayStart = day;
  themeSched.nightStart = night;

  v27SavePref("theme_sched", themeSched);

  v27LastThemeTime = "";

  if (themeSched.enabled) checkThemeSchedule(true);

  v27ScheduleNextCheck();

  v27Notify("Расписание сохранено");
  return true;
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    v27HideHoverCard();
    return;
  }

  checkThemeSchedule();
  v27ScheduleNextCheck();
});

/* Восстановление после сбоя */

function v27HideCrashCard() {
  const card = $("#crashCard");

  if (!card || card.hidden) return;

  card.hidden = true;

  send("shell-overlay", {
    id:"#crashCard",
    open:false
  });
}

function showCrashCard(tabId, reason = "") {
  if (tabId == null) return;

  v27CrashMap.set(String(tabId), String(reason || ""));

  if (String(tabId) !== String(state.id)) {
    const item = v27GetTab(tabId);

    v27Notify(
      "Сбой вкладки: " +
      (item?.title || host(item?.url) || "Фоновая вкладка")
    );

    return;
  }

  crashedTabId = tabId;

  v27HideHoverCard();
  v27CloseReader();

  let card = $("#crashCard");

  if (!card) {
    card = document.createElement("div");

    card.id = "crashCard";
    card.hidden = true;

    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-labelledby", "v27CrashTitle");

    document.body.append(card);
  }

  const current = v27GetTab(tabId);
  const title = current?.title || host(current?.url) || "";

  card.innerHTML = `
    <div class="crashBox">
      <div class="crashIcon">
        ${icon("shieldAlert")}
      </div>

      <h3 id="v27CrashTitle">Страница перестала отвечать</h3>

      ${title
        ? `<p style="font-weight:600">${esc(title)}</p>`
        : ""}

      <p>
        Во вкладке произошла ошибка.
        Попробуйте перезагрузить страницу или восстановить сеанс.
        Несохранённые изменения на странице могли быть потеряны.
      </p>

      ${reason ? `
        <details class="notice" style="margin-bottom:14px;text-align:left">
          <summary>Подробности ошибки</summary>
          <pre>${esc(String(reason).slice(0, 2000))}</pre>
        </details>` : ""}

      <div class="crashBtns">

        <button type="button" class="primary" data-crash="reload">
          ${icon("refresh")} Перезагрузить
        </button>

        <button type="button" class="secondary" data-crash="restore">
          Восстановить сеанс
        </button>

        <button type="button" class="secondary" data-crash="close">
          Скрыть
        </button>

      </div>
    </div>
  `;

  card.hidden = false;

  send("shell-overlay", {
    id:"#crashCard",
    open:true
  });

  card.querySelector('[data-crash="reload"]')?.focus();
}

function v27HandleCrash(action) {
  const id = crashedTabId;

  if (id == null) return;

  v27CrashMap.delete(String(id));

  v27HideCrashCard();

  if (action === "reload") {
    send("v27", {
      action:"crashReload",
      tabId:id
    });
  } else if (action === "restore") {
    send("v27", {
      action:"crashRestore"
    });
  }

  crashedTabId = 0;
}

function v27SyncCrashState() {
  const ids = new Set(v27Tabs().map(t => String(t.id)));

  for (const key of v27CrashMap.keys()) {
    if (!ids.has(key)) v27CrashMap.delete(key);
  }

  if (
    v27IsVisible("crashCard") &&
    String(crashedTabId) !== String(state.id)
  ) {
    v27HideCrashCard();
  }

  const reason = v27CrashMap.get(String(state.id));

  if (reason !== undefined && !v27IsVisible("crashCard")) {
    showCrashCard(state.id, reason);
  }
}

/* Дополнительные кнопки браузера */

function injectV27ChromeButtons() {
  const addressBar = $("#addressForm");
  const rail = $("#rail");

  if (addressBar && !$("#readerBtn")) {
    const button = document.createElement("button");

    button.type = "button";
    button.id = "readerBtn";

    button.title = "Режим чтения · Ctrl+Alt+R";
    button.setAttribute("aria-label", "Режим чтения");
    button.setAttribute("aria-keyshortcuts", "Control+Alt+R");

    button.innerHTML = icon("bookOpen");
    button.onclick = triggerReaderMode;

    const bookmark = addressBar.querySelector('[data-go="bookmark"]');

    if (bookmark) addressBar.insertBefore(button, bookmark);
    else addressBar.append(button);
  }

  if (rail) {
    const settings = rail.querySelector('[data-go="settings"]');

    function insert(button) {
      if (settings?.parentElement === rail) {
        rail.insertBefore(button, settings);
      } else {
        rail.append(button);
      }
    }

    if (!$("#aiRailBtn")) {
      const ai = document.createElement("button");

      ai.type = "button";
      ai.id = "aiRailBtn";
      ai.dataset.go = "ai";

      ai.title = "AI-помощник";
      ai.setAttribute("aria-label", "AI-помощник");

      ai.innerHTML = icon("sparkles");

      insert(ai);
    }

    if (!$("#vtabsRailBtn")) {
      const vertical = document.createElement("button");

      vertical.type = "button";
      vertical.id = "vtabsRailBtn";
      vertical.title = "Вертикальные вкладки";

      vertical.setAttribute("aria-label", "Вертикальные вкладки");
      vertical.setAttribute("aria-pressed", String(vtabsOn));

      vertical.innerHTML = icon("layoutSidebar");

      vertical.onclick = () => setVerticalTabs(!vtabsOn);

      insert(vertical);
    }
  }

  renderWsBar();

  setVerticalTabs(vtabsOn);

  v27UpdateChromeButtons();

  send("v27", { action:"wsGet" });
}

function v27UpdateChromeButtons() {
  const reader = $("#readerBtn");

  if (reader) {
    reader.disabled = !tab?.url;

    reader.hidden = !tab?.url || innerWidth < 660;
  }

  const vertical = $("#vtabsRailBtn");

  if (vertical) {
    vertical.classList.toggle("active", vtabsOn);
    vertical.setAttribute("aria-pressed", String(vtabsOn));
  }

  const rail = $("#rail");

  if (rail) {
    const overflow = rail.scrollHeight > rail.clientHeight + 2;

    rail.style.overflowY = overflow ? "auto" : "";
    rail.style.scrollbarWidth = overflow ? "none" : "";
  }
}

window.addEventListener("resize", v27UpdateChromeButtons);

/* Интеграция с настройками */

function v27SettingsSwitch(attr, label, enabled) {
  return `<button type="button"
    class="row shieldToggle"
    data-${attr}="1"
    role="switch"
    aria-checked="${!!enabled}">
    ${esc(label)}<i></i>
  </button>`;
}

function v27RenderSettings() {
  if ($("#v27SettingsBox")) return;

  const box = document.createElement("section");

  box.id = "v27SettingsBox";
  box.className = "uiSettingsGroup";

  box.dataset.search =
    "рабочие пространства вкладки вертикальные мини плеер " +
    "предпросмотр расписание день ночь ai помощник";

  box.innerHTML = `
    <h3>Вкладки и рабочие пространства</h3>

    <div class="group">

      ${menu("workspaces", "layers", "Рабочие пространства")}

      ${v27SettingsSwitch(
        "v27-vtabs",
        "Вертикальные вкладки",
        vtabsOn
      )}

      ${v27SettingsSwitch(
        "v27-hover",
        "Предпросмотр вкладок",
        v27HoverEnabled
      )}

      ${v27SettingsSwitch(
        "v27-media",
        "Показывать мини-плеер",
        v27MediaEnabled
      )}

      <button type="button" class="row" data-v27-show-media="1">
        ${icon("play")} Открыть мини-плеер
      </button>

      ${menu("ai", "sparkles", "AI-помощник")}

    </div>

    <h3>Автоматическая тема</h3>

    <div class="featBox">

      ${v27SettingsSwitch(
        "v27-sched",
        "Светлая днём, тёмная вечером",
        themeSched.enabled
      )}

      <div class="schedRow">

        <label for="schedDay">День</label>
        <input id="schedDay"
          type="time"
          value="${esc(themeSched.dayStart)}">

        <label for="schedNight">Ночь</label>
        <input id="schedNight"
          type="time"
          value="${esc(themeSched.nightStart)}">

      </div>

      <button type="button"
        class="secondary"
        data-v27-sched-save="1">
        Сохранить расписание
      </button>

      <p class="muted">
        Используются светлая и тёмная матовые темы.
        Время определяется по системным часам.
      </p>

    </div>
  `;

  const search = $("#uiSettingsSearch");
  const empty = $("#uiSettingsEmpty");

  if (empty) empty.after(box);
  else if (search) search.after(box);
  else content.prepend(box);

  if (typeof uiFilterSettings === "function") {
    uiFilterSettings();
  }
}

/* Подключение к основному render из ui.js */

const v27OriginalRender = typeof render === "function"
  ? render
  : null;

if (v27OriginalRender) {
  render = function(...args) {
    const heading = $("#panelTitle") || $("#panel h2");

    if (panel === "workspaces") {
      if (heading) heading.textContent = titles.workspaces;

      renderWorkspacesPanel();

      send("v27", { action:"wsGet" });

      return;
    }

    if (panel === "ai") {
      if (heading) heading.textContent = titles.ai;

      renderAiPanel();

      send("ai", { action:"get" });

      return;
    }

    if (panel === "miniPlayer") {
      if (heading) heading.textContent = "Мини-плеер";

      content.innerHTML = `
        <div class="featBox">
          <p class="muted">
            Управляйте воспроизведением на открытых сайтах.
          </p>

          <button type="button"
            class="primary"
            data-v27-show-media="1">
            ${icon("play")} Показать мини-плеер
          </button>
        </div>
      `;

      return;
    }

    v27OriginalRender.apply(this, args);

    if (panel === "settings") v27RenderSettings();
  };
}

/* Синхронизация с WebView2 */

function v27ScheduleWorkspaceSync() {
  if (v27WorkspaceFrame) return;

  v27WorkspaceFrame = requestAnimationFrame(() => {
    v27WorkspaceFrame = 0;

    const changed = v27LastTab !== state.id;

    filterTabsByWorkspace();
    renderWsBar();

    if (panel === "workspaces") {
      v27RenderWorkspaceRows();
    }

    if (changed) {
      v27HideHoverCard();
      v27RevealActiveTab();

      if (v27LastTab !== null && v27IsVisible("readerOverlay")) {
        v27CloseReader();
      }

      v27LastTab = state.id;
    }

    if (
      v27MediaPausedId != null &&
      !v27GetTab(v27MediaPausedId)
    ) {
      v27MediaPausedId = null;
    }

    syncMediaMiniPlayer();
    v27SyncCrashState();
    v27UpdateChromeButtons();
  });
}

function receiveV27Message(m) {
  if (!m || typeof m !== "object") return;

  if (m.workspaces) {
    wsState = v27NormalizeWorkspaces(m.workspaces);

    v27WorkspaceSignature = "";

    renderWsBar();
    filterTabsByWorkspace();

    if (panel === "workspaces") {
      v27RenderWorkspaceRows();
    }

    if (vtabsOn) {
      requestAnimationFrame(v27RevealActiveTab);
    }
  }

  if (m.ai) v27ReceiveAi(m.ai);

  if (m.reader) {
    openReaderOverlay(m.reader);
  }

  if (m.tabCrashed?.tabId != null) {
    showCrashCard(
      m.tabCrashed.tabId,
      m.tabCrashed.reason || ""
    );
  }

  if (Array.isArray(m.tabs)) {
    v27ScheduleWorkspaceSync();
  }

  if ("full" in m) {
    v27HideHoverCard();
    syncMediaMiniPlayer();
  }

  if (m.init) {
    v27LastThemeTime = "";

    setTimeout(() => {
      checkThemeSchedule(true);
      v27ScheduleNextCheck();
    }, 1800);
  }
}

/* Делегирование действий */

document.addEventListener("click", e => {
  if (e.defaultPrevented || !(e.target instanceof Element)) return;

  const mediaTitle = e.target.closest("[data-media-open]");

  if (mediaTitle) {
    v27MediaAction("open");
    return;
  }

  const button = e.target.closest("button");

  if (!button || button.disabled) return;

  const d = button.dataset;

  if (d.wsSwitch) {
    if (d.wsSwitch === wsState.activeId) return;

    send("v27", {
      action:"wsSwitch",
      id:d.wsSwitch
    });

    return;
  }

  if (d.wsAdd) {
    v27AddWorkspace();
    return;
  }

  if (d.wsDel) {
    v27DeleteWorkspace(button);
    return;
  }

  if (d.mm) {
    v27MediaAction(d.mm);
    return;
  }

  if (d.reader) {
    v27ReaderAction(d.reader);
    return;
  }

  if (d.aiAsk) {
    v27AskAi(d.aiAsk);
    return;
  }

  if (d.aiSend) {
    v27AskAi("chat");
    return;
  }

  if (d.aiSave) {
    v27SaveAiSettings();
    return;
  }

  if (d.aiCopy != null) {
    const message = aiChat[Number(d.aiCopy)];

    if (message) v27Copy(message.text);

    return;
  }

  if (d.aiClear) {
    if (v27AiPending || aiState.busy) return;

    if (!button.dataset.confirm) {
      button.dataset.confirm = "1";
      button.innerHTML = icon("check");

      v27Notify("Нажмите ещё раз для очистки диалога");

      setTimeout(() => {
        if (!button.isConnected) return;

        delete button.dataset.confirm;
        button.innerHTML = icon("trash");
      }, 4000);

      return;
    }

    aiChat.length = 0;
    v27AiDraft = "";

    const input = $("#aiInput");

    if (input) input.value = "";

    delete button.dataset.confirm;

    button.innerHTML = icon("trash");

    v27AiRenderLog();

    return;
  }

  if (d.th) {
    const item = v27GetTab(hoverTabId);

    if (!item) {
      v27HideHoverCard();
      return;
    }

    switch (d.th) {
      case "mute":
        send("mute", item.id);
        break;

      case "pin":
        send("pinTab", item.id);
        break;

      case "close":
        send("close", item.id);
        break;
    }

    v27HideHoverCard();
    return;
  }

  if (d.crash) {
    v27HandleCrash(d.crash);
    return;
  }

  if (d.v27Vtabs) {
    setVerticalTabs(!vtabsOn);
    return;
  }

  if (d.v27Hover) {
    v27HoverEnabled = !v27HoverEnabled;

    v27SavePref("tab_hover", v27HoverEnabled);

    button.setAttribute("aria-checked", String(v27HoverEnabled));

    if (!v27HoverEnabled) v27HideHoverCard();

    return;
  }

  if (d.v27Media) {
    v27MediaEnabled = !v27MediaEnabled;
    v27MediaDismissed = false;

    v27SavePref("media_mini", v27MediaEnabled);

    button.setAttribute("aria-checked", String(v27MediaEnabled));

    syncMediaMiniPlayer();
    return;
  }

  if (d.v27ShowMedia) {
    v27ShowMiniPlayer();

    const toggle = $("[data-v27-media]");

    if (toggle) toggle.setAttribute("aria-checked", "true");

    return;
  }

  if (d.v27Sched) {
    const next = !themeSched.enabled;

    if (next) {
      const day = $("#schedDay")?.value;
      const night = $("#schedNight")?.value;

      if (
        !v27ValidTime(day) ||
        !v27ValidTime(night) ||
        day === night
      ) {
        v27Notify("Проверьте время начала дня и ночи");
        return;
      }

      themeSched.dayStart = day;
      themeSched.nightStart = night;
    }

    themeSched.enabled = next;

    v27SavePref("theme_sched", themeSched);

    button.setAttribute("aria-checked", String(next));

    v27LastThemeTime = "";

    if (next) checkThemeSchedule(true);

    v27ScheduleNextCheck();

    return;
  }

  if (d.v27SchedSave) {
    v27SaveSchedule();
  }
});

document.addEventListener("change", e => {
  const select = e.target.closest?.("select[data-reader-sel]");

  if (!select) return;

  const key = select.dataset.readerSel;

  if (key === "width") {
    const width = Number(select.value);

    if ([580,700,880].includes(width)) v27Reader.width = width;
  } else if (
    key === "theme" &&
    ["light","dark","sepia","frosted"].includes(select.value)
  ) {
    v27Reader.theme = select.value;
  } else if (
    key === "font" &&
    ["sans","serif","mono"].includes(select.value)
  ) {
    v27Reader.font = select.value;
  } else {
    return;
  }

  v27SaveReaderPrefs();

  applyReaderStyle($("#readerOverlay"));

  requestAnimationFrame(v27ReaderProgress);
});

/* Горячие клавиши */

document.addEventListener("keydown", e => {
  if (e.defaultPrevented || e.isComposing) return;

  if (
    e.ctrlKey &&
    e.altKey &&
    !e.shiftKey &&
    (e.code === "KeyR" || e.key.toLowerCase() === "r")
  ) {
    e.preventDefault();
    e.stopPropagation();

    if (!e.repeat) triggerReaderMode();

    return;
  }

  if (e.key === "Escape" && v27IsVisible("tabHoverCard")) {
    e.preventDefault();
    e.stopPropagation();

    v27HideHoverCard();
    return;
  }

  if (
    e.key === "Escape" &&
    v27IsVisible("crashCard") &&
    !v27IsVisible("cmdPaletteBackdrop") &&
    !v27IsVisible("updateModalBackdrop")
  ) {
    e.preventDefault();
    e.stopPropagation();

    v27HandleCrash("close");
    return;
  }

  const overlay = $("#readerOverlay");

  if (
    !overlay ||
    overlay.hidden ||
    v27IsVisible("cmdPaletteBackdrop") ||
    v27IsVisible("updateModalBackdrop")
  ) {
    return;
  }

  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();

    v27CloseReader();
    return;
  }

  if (e.key === "Tab") {
    const focusable = [
      ...overlay.querySelectorAll(
        'button:not(:disabled),select:not(:disabled),[tabindex="0"]'
      )
    ];

    if (!focusable.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }

    return;
  }

  if (e.ctrlKey && ["Equal","NumpadAdd"].includes(e.code)) {
    e.preventDefault();
    e.stopPropagation();

    v27ReaderAction("finc");
    return;
  }

  if (e.ctrlKey && ["Minus","NumpadSubtract"].includes(e.code)) {
    e.preventDefault();
    e.stopPropagation();

    v27ReaderAction("fdec");
    return;
  }

  if (e.ctrlKey && e.code === "Digit0") {
    e.preventDefault();
    e.stopPropagation();

    v27Reader.fontSize = 18;

    applyReaderStyle(overlay);
    v27SaveReaderPrefs();
    v27ReaderProgress();
  }
}, true);

/* Инициализация */

function v27Init() {
  injectV27ChromeButtons();

  v27ScheduleWorkspaceSync();
  v27ScheduleNextCheck();

  if (themeSched.enabled) {
    setTimeout(() => checkThemeSchedule(true), 1800);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", v27Init, {
    once:true
  });
} else {
  v27Init();
}

window.addEventListener("pagehide", () => {
  clearTimeout(hoverTimer);
  clearTimeout(v27HoverCloseTimer);
  clearTimeout(v27WorkspaceDeleteTimer);
  clearTimeout(v27AiTimer);
  clearTimeout(v27AiKeyTimer);
  clearTimeout(v27ReaderTimer);
  clearTimeout(v27ScheduleTimer);

  if (v27WorkspaceFrame) {
    cancelAnimationFrame(v27WorkspaceFrame);
  }
});