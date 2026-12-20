"use strict";

Object.assign(titles, {
  sourceView:"Исходный код",
  kleverLinks:"Служебные страницы",
  siteInfo:"Что сайт о вас знает",
  dataViewer:"Просмотр CSV / JSON",
  templates:"Шаблоны текста",
  agentPanel:"AI-агент и CLI",
  miniPlayer:"Мини-плеер",
  fingerprint:"Отпечаток браузера"
});

let v10State = {
  tabIndicator:"line",
  themeTransition:true,
  minerGuard:true,
  clickjackGuard:true,
  httpPasswordWarn:true,
  shortUrlExpand:true,
  autoMaxQuality:false,
  weatherCity:"",
  textTemplates:[],
  agentRunning:false,
  agentPort:0,
  agentToken:""
};

let sourceData = { url:"", title:"", code:"" };
let siteInfoData = null;
let vpnExitData = null;
let fpState = null;

let v10SourceResult = "";
let v10SourceOriginal = "";
let v10SourceWrap = true;
let v10SourceMethod = "original";

let v10WeatherData = null;
let v10TemplateFilter = "";
let v10DeleteTimer = 0;
let v10AgentTimer = 0;

const v10Limits = {
  source:2000000,
  transform:500000,
  viewer:3000000,
  rows:500,
  columns:80,
  cells:12000
};

function v10Notify(message) {
  if (typeof toast === "function") toast(message);
}

async function v10Copy(text) {
  const value = String(text ?? "");

  if (!value) {
    v10Notify("Нет данных для копирования");
    return false;
  }

  try {
    await navigator.clipboard.writeText(value);
    v10Notify("Скопировано в буфер обмена");
    return true;
  } catch {
    v10Notify("Не удалось скопировать текст");
    return false;
  }
}

function v10Row(name, value, small = false) {
  const tag = small ? "small" : "b";

  return '<div class="infoRow">' +
    "<span>" + esc(name) + "</span>" +
    "<" + tag + ">" + esc(value ?? "—") + "</" + tag + ">" +
    "</div>";
}

function v10Button(attr, value, label, className = "histImportBtn") {
  return '<button type="button" class="' + className + '" ' +
    "data-" + attr + '="' + esc(value) + '">' +
    esc(label) + "</button>";
}

function v10Error(container, message) {
  if (!container) return;

  const el = document.createElement("div");

  el.className = "histImportMsg err";
  el.textContent = String(message);

  container.replaceChildren(el);
}

function v10DownloadText(name, text, type = "text/plain;charset=utf-8") {
  try {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = name;

    document.body.append(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 3000);
  } catch {
    v10Notify("Не удалось подготовить файл");
  }
}

/* Переключение вкладок */

(() => {
  let accumulated = 0;
  let lastWheel = 0;
  let lastSwitch = 0;

  document.addEventListener("wheel", e => {
    if (e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!(e.target instanceof Element)) return;

    const strip = e.target.closest("#strip");

    if (!strip || !Array.isArray(state?.tabs)) return;
    if (state.tabs.length < 2) return;
    if (e.target.closest("#windowKeys")) return;

    const tabs = $("#tabs");

    if (
      e.target.closest("#tabs") &&
      tabs &&
      tabs.scrollWidth > tabs.clientWidth + 1
    ) {
      return;
    }

    if (!e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      return;
    }

    e.preventDefault();

    const now = performance.now();

    if (now - lastWheel > 180) accumulated = 0;

    lastWheel = now;

    const factor = e.deltaMode === 1
      ? 32
      : e.deltaMode === 2
        ? 100
        : 1;

    accumulated += e.deltaY * factor;

    if (Math.abs(accumulated) < 45) return;
    if (now - lastSwitch < 130) return;

    const index = state.tabs.findIndex(t => t.id === state.id);

    if (index < 0) return;

    const direction = accumulated > 0 ? 1 : -1;

    const next = state.tabs[
      (index + direction + state.tabs.length) % state.tabs.length
    ];

    accumulated = 0;
    lastSwitch = now;

    if (next) send("select", next.id);
  }, { passive:false });
})();

/* Получение данных от WebView2 */

function receiveV10Message(m) {
  if (!m || typeof m !== "object") return;

  if (m.v10 && typeof m.v10 === "object") {
    v10State = {
      ...v10State,
      ...m.v10
    };

    if (!Array.isArray(v10State.textTemplates)) {
      v10State.textTemplates = [];
    }

    const indicators = ["line", "dot", "glow", "corner", "off", "none"];

    document.body.dataset.tabInd =
      indicators.includes(v10State.tabIndicator)
        ? v10State.tabIndicator
        : "line";

    document.body.classList.toggle(
      "smoothTheme",
      !!v10State.themeTransition
    );

    if (panel === "templates") {
      if ($("#tplTrig")) v10RenderTemplateList();
      else renderTemplates();
    }

    if (panel === "agentPanel") renderAgentPanel();
  }

  if (m.sourceData) {
    sourceData = {
      url:String(m.sourceData.url || ""),
      title:String(m.sourceData.title || ""),
      code:String(m.sourceData.code || "")
    };

    v10SourceOriginal = sourceData.code;
    v10SourceResult = sourceData.code;
    v10SourceMethod = "original";

    if (panel === "sourceView") renderSourceView();
  }

  if (m.siteInfoData) {
    siteInfoData = m.siteInfoData;

    if (panel === "siteInfo") renderSiteInfo();
  }

  if (m.fingerprint) {
    fpState = m.fingerprint;

    if (panel === "fingerprint") renderFingerprint();
  }

  if ("vpnExit" in m) {
    vpnExitData = m.vpnExit || null;

    const button = $('#rail [data-go="vpn"]');

    if (button) {
      button.title = vpnExitData?.ip
        ? "VPN · " + vpnExitData.ip +
          (vpnExitData.country ? " (" + vpnExitData.country + ")" : "")
        : "VPN";
    }

    if (panel === "siteInfo") renderSiteInfo();
  }

  if (m.weather) {
    v10WeatherData = m.weather;
    renderWeatherChip(m.weather);
  }

  if (
    m.expandedUrl?.expanded &&
    m.expandedUrl.expanded !== m.expandedUrl.original
  ) {
    v10Notify("Адрес: " + m.expandedUrl.expanded);
  }

  if (m.pickedColor) {
    const hex = m.pickedColor.hex || "";
    const rgb = m.pickedColor.rgb || "";

    v10Notify("Цвет: " + [hex, rgb].filter(Boolean).join(" · "));
  }
}

/* Статическая обработка исходного кода */

function v10CodePoint(original, value, base) {
  const number = parseInt(value, base);

  if (
    !Number.isInteger(number) ||
    number < 0 ||
    number > 0x10ffff ||
    (number >= 0xd800 && number <= 0xdfff)
  ) {
    return original;
  }

  return String.fromCodePoint(number);
}

function v10FormatCode(input) {
  const text = String(input);
  const trimmed = text.trim();

  if (
    trimmed.startsWith("{") ||
    trimmed.startsWith("[")
  ) {
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {}
  }

  const result = [];

  let indent = 0;
  let quote = "";
  let escape = false;
  let lineComment = false;
  let blockComment = false;
  let pendingSpace = false;
  let lineStart = true;
  let parentheses = 0;

  const write = value => {
    if (lineStart) {
      result.push("  ".repeat(Math.min(indent, 40)));
      lineStart = false;
    }

    result.push(value);
  };

  const newline = () => {
    if (!lineStart) result.push("\n");

    lineStart = true;
    pendingSpace = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (lineComment) {
      if (ch === "\n") {
        lineComment = false;
        newline();
      } else {
        write(ch);
      }

      continue;
    }

    if (blockComment) {
      write(ch);

      if (ch === "*" && next === "/") {
        write("/");
        i++;
        blockComment = false;
        newline();
      }

      continue;
    }

    if (quote) {
      write(ch);

      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === quote) {
        quote = "";
      }

      continue;
    }

    if (/\s/.test(ch)) {
      if (ch === "\n") newline();
      else pendingSpace = true;

      continue;
    }

    if (pendingSpace && !lineStart) write(" ");

    pendingSpace = false;

    if (ch === "/" && next === "/") {
      write("//");
      lineComment = true;
      i++;
      continue;
    }

    if (ch === "/" && next === "*") {
      write("/*");
      blockComment = true;
      i++;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      write(ch);
      continue;
    }

    if (ch === "(") parentheses++;
    if (ch === ")") parentheses = Math.max(0, parentheses - 1);

    if (ch === "{") {
      write(ch);
      indent++;
      newline();
      continue;
    }

    if (ch === "}") {
      indent = Math.max(0, indent - 1);

      newline();
      write(ch);

      if (![";", ",", ")", "]"].includes(next)) {
        newline();
      }

      continue;
    }

    write(ch);

    if (ch === ";" && !parentheses) newline();
  }

  return result.join("").trim();
}

function staticDeobfuscate(input, method) {
  let s = String(input ?? "");

  if (!s || method === "original") return s;

  if (s.length > v10Limits.transform) {
    throw new Error("Для обработки выберите исходный код до 500 000 символов.");
  }

  const use = key => method === "all" || method === key;

  if (use("htmlEntities")) {
    const named = {
      amp:"&",
      lt:"<",
      gt:">",
      quot:'"',
      apos:"'",
      nbsp:"\u00a0"
    };

    s = s
      .replace(/&#x([0-9a-f]{1,6});/gi,
        (original, hex) => v10CodePoint(original, hex, 16))
      .replace(/&#(\d{1,7});/g,
        (original, value) => v10CodePoint(original, value, 10))
      .replace(/&(amp|lt|gt|quot|apos|nbsp);/g,
        (_, key) => named[key]);
  }

  if (use("url")) {
    s = s.replace(/(?:%[0-9a-f]{2})+/gi, match => {
      try {
        return decodeURIComponent(match);
      } catch {
        return match;
      }
    });
  }

  if (use("jsEscape")) {
    s = s
      .replace(/\\u\{([0-9a-f]{1,6})\}/gi,
        (original, hex) => v10CodePoint(original, hex, 16))
      .replace(/\\u([0-9a-f]{4})/gi,
        (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\x([0-9a-f]{2})/gi,
        (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  }

  if (use("octal")) {
    s = s.replace(/\\([0-3][0-7]{2})/g, (_, value) =>
      String.fromCharCode(parseInt(value, 8))
    );
  }

  if (use("fromCharCode")) {
    s = s.replace(
      /String\.fromCharCode\(([\d,\s]{1,16000})\)/g,
      (original, numbers) => {
        const values = numbers.split(",").map(value => value.trim());

        if (
          values.length > 4096 ||
          values.some(value => !/^\d+$/.test(value))
        ) {
          return original;
        }

        const codes = values.map(Number);

        if (codes.some(number => number > 65535)) return original;

        return JSON.stringify(String.fromCharCode(...codes));
      }
    );
  }

  if (use("base64")) {
    s = s.replace(
      /atob\(\s*(['"])([A-Za-z0-9+/]{4,131072}={0,2})\1\s*\)/g,
      (original, quote, encoded) => {
        try {
          return JSON.stringify(atob(encoded));
        } catch {
          return original;
        }
      }
    );

    if (method === "base64") {
      const raw = s.trim();

      if (
        raw.length >= 4 &&
        raw.length <= 131072 &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(raw)
      ) {
        try {
          const bytes = Uint8Array.from(
            atob(raw),
            ch => ch.charCodeAt(0)
          );

          s = new TextDecoder("utf-8", { fatal:true }).decode(bytes);
        } catch {}
      }
    }
  }

  if (use("hexArray")) {
    const match = s.match(
      /(?:const|let|var)\s+(_0x[a-f0-9]+)\s*=\s*\[([^\]]{1,16000})\]\s*;/i
    );

    if (match) {
      const items = match[2].match(
        /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g
      ) || [];

      if (items.length && items.length <= 1000) {
        const pattern = new RegExp(
          "\\b" + match[1] + "\\[(\\d+)\\]",
          "g"
        );

        let expanded = 0;

        s = s.replace(pattern, (original, index) => {
          const item = items[Number(index)];

          if (!item || expanded + item.length > 1000000) {
            return original;
          }

          expanded += item.length;
          return item;
        });
      }
    }
  }

  if (use("json")) {
    const trimmed = s.trim();

    if (
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"))
    ) {
      try {
        s = JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {}
    }
  }

  if (method === "beautify") {
    s = v10FormatCode(s);
  }

  return s;
}

/* Просмотр исходного кода */

function v10PaintSource() {
  const output = $("#srcOut");
  const stats = $("#v10SourceStats");

  if (!output) return;

  const source = v10SourceResult;
  const limited = source.length > v10Limits.source;

  output.textContent = limited
    ? source.slice(0, v10Limits.source)
    : source;

  output.classList.toggle("nowrap", !v10SourceWrap);

  if (stats) {
    const lines = source ? source.split("\n").length : 0;

    stats.textContent =
      lines.toLocaleString("ru-RU") + " строк · " +
      source.length.toLocaleString("ru-RU") + " символов" +
      (limited ? " · Предпросмотр сокращён" : "");
  }

  content.querySelectorAll("[data-deob]").forEach(button => {
    const active = button.dataset.deob === v10SourceMethod;

    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  const wrap = $('[data-v10-source="wrap"]');

  if (wrap) {
    wrap.classList.toggle("active", v10SourceWrap);
    wrap.setAttribute("aria-pressed", String(v10SourceWrap));
  }
}

function renderSourceView() {
  const code = String(sourceData.code || "");

  if (v10SourceOriginal !== code) {
    v10SourceOriginal = code;
    v10SourceResult = code;
    v10SourceMethod = "original";
  }

  const methods = [
    ["original", "Оригинал"],
    ["all", "Авто"],
    ["beautify", "Формат"],
    ["base64", "Base64"],
    ["url", "URL"],
    ["htmlEntities", "HTML"],
    ["jsEscape", "\\x / \\u"],
    ["octal", "Octal"],
    ["fromCharCode", "CharCode"],
    ["hexArray", "Массивы"],
    ["json", "JSON"]
  ];

  content.innerHTML =
    '<div class="featBox">' +

    '<small class="muted" style="overflow-wrap:anywhere;user-select:text">' +
    esc(sourceData.url || "Нет открытой страницы") +
    "</small>" +

    '<div class="histImportBtns">' +
    methods.map(([key, label]) =>
      v10Button("deob", key, label)
    ).join("") +
    "</div>" +

    '<input id="v10SourceSearch" class="field" type="search" ' +
    'autocomplete="off" placeholder="Найти в исходном коде…">' +

    '<div class="histImportBtns">' +
    v10Button("v10-source", "find", "Найти") +
    v10Button("v10-source", "wrap", "Перенос строк") +
    v10Button("v10-source", "copy", "Копировать") +
    v10Button("v10-source", "save", "Сохранить") +
    "</div>" +

    '<p class="muted" id="v10SourceStats"></p>' +

    '<pre id="srcOut" class="srcPre" tabindex="0"></pre>' +

    '<p class="muted">Обработка выполняется локально, без запуска кода. ' +
    "Форматирование предназначено для просмотра.</p>" +

    "</div>";

  v10PaintSource();

  const input = $("#v10SourceSearch");

  input.onkeydown = e => {
    if (e.key !== "Enter") return;

    e.preventDefault();
    v10FindSource();
  };

  input.oninput = () => {
    input.dataset.position = "0";
  };
}

function v10FindSource() {
  const input = $("#v10SourceSearch");
  const output = $("#srcOut");

  if (!input || !output) return;

  const query = input.value;
  const node = output.firstChild;

  if (!query || !node || node.nodeType !== Node.TEXT_NODE) return;

  const text = node.textContent;
  const position = Number(input.dataset.position) || 0;

  let index = text.indexOf(query, position);

  if (index < 0 && position > 0) {
    index = text.indexOf(query);
  }

  if (index < 0) {
    v10Notify("Совпадений нет");
    return;
  }

  const range = document.createRange();

  range.setStart(node, index);
  range.setEnd(node, index + query.length);

  const selection = window.getSelection();

  selection.removeAllRanges();
  selection.addRange(range);

  const matchRect = range.getBoundingClientRect();
  const outputRect = output.getBoundingClientRect();

  output.scrollTop += matchRect.top - outputRect.top - 50;

  if (!v10SourceWrap) {
    output.scrollLeft += matchRect.left - outputRect.left - 30;
  }

  input.dataset.position = String(index + query.length);
}

/* Служебные страницы */

function renderKleverLinks() {
  const links = [
    ["settings", "Настройки", "settings"],
    ["vpn", "VPN", "vpn"],
    ["shield", "Блокировка рекламы", "shieldCheck"],
    ["extensions", "Расширения", "puzzle"],
    ["history", "История", "history"],
    ["bookmarks", "Закладки", "bookmark"],
    ["downloads", "Загрузки", "download"],
    ["privacy", "Приватность", "lock"],
    ["tasks", "Диспетчер задач", "tasks"],
    ["notes", "Заметки", "edit"],
    ["snippets", "Сниппеты", "code"],
    ["source", "Исходный код", "file"],
    ["info", "Информация о сайте", "globe"]
  ];

  content.innerHTML =
    '<p class="muted">Внутренние страницы браузера Клевер.</p>' +

    '<div class="group">' +

    links.map(([path, name, glyph]) =>
      '<button type="button" class="row" data-klever="klever://' +
      path + '">' +

      icon(glyph) +

      '<span class="trim">' + esc(name) +
      "<small>klever://" + path + "</small></span>" +

      "</button>"
    ).join("") +

    "</div>";
}

/* Информация о сайте */

function renderSiteInfo() {
  const data = siteInfoData || {};
  const currentHost = host(tab?.url || "");

  const stale = !!(
    currentHost &&
    data.host &&
    currentHost.toLowerCase() !== String(data.host).toLowerCase()
  );

  const s = stale ? {} : data;

  const timezone = Intl.DateTimeFormat()
    .resolvedOptions().timeZone;

  const ip = vpnExitData?.ip || s.vpnIp || "";
  const country = vpnExitData?.country || s.vpnCountry || "";

  const vpnText = s.vpnEnabled
    ? (ip || "Проверка…") + (country ? " · " + country : "")
    : "Выключен";

  content.innerHTML =
    '<div class="featBox">' +

    "<h3>Текущий сайт</h3>" +

    v10Row("Сайт", s.host || currentHost || "—") +
    v10Row("User-Agent", s.ua || navigator.userAgent, true) +
    v10Row("WebView2", s.runtime || "—") +
    v10Row("Выход VPN", vpnText) +

    (s.homograph
      ? '<div class="histImportMsg err">' +
        esc(s.homographReason || "Обнаружены похожие символы в домене.") +
        "</div>"
      : "") +

    "<h3>Параметры интерфейса</h3>" +

    v10Row("Язык", navigator.language) +
    v10Row("Часовой пояс", timezone) +
    v10Row("Экран", screen.width + " × " + screen.height) +
    v10Row("Масштаб экрана", Math.round(devicePixelRatio * 100) + "%") +

    '<p class="muted">Параметры оболочки могут отличаться от данных, ' +
    "которые получает открытый сайт.</p>" +

    v10Button("v10", "siteInfo", "Обновить сведения", "secondary") +
    v10Button("v10", "vpnExit", "Обновить IP выхода VPN", "secondary") +
    v10Button("v10", "saveUrl", "Сохранить ярлык .url", "secondary") +
    v10Button("v10", "pickColor", "Пипетка цвета · HEX / RGB", "secondary") +

    "</div>";
}

/* CSV и TSV */

function v10DetectSeparator(text) {
  const counts = {
    ",":0,
    ";":0,
    "\t":0
  };

  let quoted = false;
  let lines = 0;

  for (let i = 0; i < Math.min(text.length, 16000); i++) {
    const ch = text[i];

    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        i++;
      } else {
        quoted = !quoted;
      }

      continue;
    }

    if (quoted) continue;

    if (Object.hasOwn(counts, ch)) counts[ch]++;

    if (ch === "\n" && ++lines >= 8) break;
  }

  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])[0][0];
}

function parseCsvRows(text, separator = "") {
  const source = String(text ?? "")
    .replace(/^\uFEFF/, "");

  const sep = separator || v10DetectSeparator(source);

  const rows = [];

  let row = [];
  let field = "";
  let quoted = false;
  let quotedField = false;
  let truncated = false;
  let cellCount = 0;

  function pushField() {
    if (
      row.length < v10Limits.columns &&
      cellCount < v10Limits.cells
    ) {
      row.push(quotedField ? field : field.trim());
      cellCount++;
    } else {
      truncated = true;
    }

    field = "";
    quotedField = false;
  }

  function pushRow() {
    pushField();

    if (row.some(value => value !== "")) {
      rows.push(row);
    }

    row = [];
  }

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];

    if (
      rows.length >= v10Limits.rows ||
      cellCount >= v10Limits.cells
    ) {
      truncated = true;
      break;
    }

    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }

      continue;
    }

    if (ch === '"' && !field.trim()) {
      field = "";
      quoted = true;
      quotedField = true;
      continue;
    }

    if (ch === sep) {
      pushField();
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && source[i + 1] === "\n") i++;

      pushRow();
      continue;
    }

    field += ch;
  }

  if (quoted && !truncated) {
    throw new Error("В CSV обнаружена незакрытая кавычка.");
  }

  if (
    (field || row.length) &&
    rows.length < v10Limits.rows &&
    cellCount < v10Limits.cells
  ) {
    pushRow();
  }

  rows.truncated = truncated;

  return rows;
}

/* JSON в таблицу */

function v10Cell(value) {
  if (value === null) return "null";
  if (value === undefined) return "";

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}

function v10JsonRows(data) {
  const rows = [];
  let truncated = false;

  if (!Array.isArray(data)) {
    rows.push(["Параметр", "Значение"]);

    if (data && typeof data === "object") {
      const entries = Object.entries(data);

      for (const [key, value] of entries.slice(0, v10Limits.rows - 1)) {
        rows.push([key, v10Cell(value)]);
      }

      truncated = entries.length >= v10Limits.rows;
    } else {
      rows.push(["Значение", v10Cell(data)]);
    }

    rows.truncated = truncated;
    return rows;
  }

  if (!data.length) return rows;

  const sample = data.slice(0, v10Limits.rows - 1);

  truncated = sample.length !== data.length;

  const objects = sample.every(item =>
    item !== null &&
    typeof item === "object" &&
    !Array.isArray(item)
  );

  if (objects) {
    const keys = new Set();

    for (const item of sample) {
      for (const key of Object.keys(item)) {
        if (keys.size >= v10Limits.columns && !keys.has(key)) {
          truncated = true;
          break;
        }

        keys.add(key);
      }
    }

    const columns = [...keys];

    if (!columns.length) {
      rows.push(["Значение"]);

      for (const item of sample) {
        rows.push([v10Cell(item)]);
      }
    } else {
      rows.push(columns);

      const max = Math.max(
        1,
        Math.floor(v10Limits.cells / columns.length) - 1
      );

      for (const item of sample.slice(0, max)) {
        rows.push(columns.map(key =>
          Object.hasOwn(item, key) ? v10Cell(item[key]) : ""
        ));
      }

      if (sample.length > max) truncated = true;
    }
  } else if (sample.every(Array.isArray)) {
    const width = Math.min(
      v10Limits.columns,
      Math.max(1, ...sample.map(row => row.length))
    );

    rows.push(Array.from(
      { length:width },
      (_, i) => "Столбец " + (i + 1)
    ));

    for (const row of sample) {
      if (rows.length * width >= v10Limits.cells) {
        truncated = true;
        break;
      }

      if (row.length > width) truncated = true;

      rows.push(row.slice(0, width).map(v10Cell));
    }
  } else {
    rows.push(["№", "Значение"]);

    sample.forEach((item, i) => {
      rows.push([String(i + 1), v10Cell(item)]);
    });
  }

  rows.truncated = truncated;

  return rows;
}

function v10DisplayTable(rows, output) {
  if (!rows.length) {
    v10Error(output, "Нет данных для отображения.");
    return;
  }

  const width = Math.min(
    v10Limits.columns,
    Math.max(...rows.map(row => row.length))
  );

  const maxRows = Math.max(
    1,
    Math.floor(v10Limits.cells / Math.max(width, 1))
  );

  const visibleRows = rows.slice(0, maxRows);

  const info = document.createElement("p");
  info.className = "muted";

  info.textContent =
    "Строк: " + Math.max(0, visibleRows.length - 1) +
    " · Столбцов: " + width +
    (rows.truncated || rows.length > maxRows
      ? " · Показана часть данных"
      : "");

  const scroll = document.createElement("div");

  scroll.className = "dvScroll";
  scroll.tabIndex = 0;
  scroll.setAttribute("aria-label", "Таблица данных");

  const table = document.createElement("table");
  table.className = "dvTable";

  const head = document.createElement("thead");
  const body = document.createElement("tbody");

  visibleRows.forEach((row, index) => {
    const tr = document.createElement("tr");

    for (let i = 0; i < width; i++) {
      const cell = document.createElement(index === 0 ? "th" : "td");

      const value = String(row[i] ?? "");

      if (index === 0) {
        cell.scope = "col";
        cell.textContent = value || "Столбец " + (i + 1);
      } else {
        cell.textContent = value;
      }

      tr.append(cell);
    }

    if (index === 0) head.append(tr);
    else body.append(tr);
  });

  table.append(head, body);
  scroll.append(table);

  output.replaceChildren(info, scroll);
}

function renderDataViewer() {
  content.innerHTML =
    '<div class="featBox">' +

    '<textarea id="dvInput" class="field" rows="6" ' +
    'spellcheck="false" autocomplete="off" ' +
    'placeholder="Вставьте CSV, TSV или JSON…"></textarea>' +

    '<label class="fieldLabel">Формат данных' +
    '<select id="dvFormat" class="field">' +
    '<option value="auto">Определять автоматически</option>' +
    '<option value="json">JSON</option>' +
    '<option value="csv">CSV · запятая</option>' +
    '<option value="semicolon">CSV · точка с запятой</option>' +
    '<option value="tsv">TSV · табуляция</option>' +
    "</select></label>" +

    '<div class="histImportBtns">' +
    v10Button("dv", "table", "Показать таблицу", "primary") +
    v10Button("dv", "pretty", "Форматировать JSON", "secondary") +
    "</div>" +

    '<div class="histImportBtns">' +
    v10Button("dv", "file", "Открыть файл") +
    v10Button("dv", "copy", "Копировать") +
    v10Button("dv", "clear", "Очистить") +
    "</div>" +

    '<input id="v10DataFile" type="file" ' +
    'accept=".csv,.tsv,.json,.txt" hidden>' +

    '<p class="muted">Обработка выполняется локально. Ctrl+Enter — показать таблицу.</p>' +

    '<div id="dvOut"></div>' +
    "</div>";

  const input = $("#dvInput");
  const fileInput = $("#v10DataFile");

  input.onkeydown = e => {
    if (e.ctrlKey && e.key === "Enter") {
      e.preventDefault();
      v10HandleData("table");
    }
  };

  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];

    if (!file) return;

    if (file.size > v10Limits.viewer) {
      v10Notify("Размер файла не должен превышать 3 МБ");
      fileInput.value = "";
      return;
    }

    try {
      const text = await file.text();

      if (!input.isConnected) return;

      input.value = text;

      const format = $("#dvFormat");

      format.value = /\.json$/i.test(file.name)
        ? "json"
        : /\.tsv$/i.test(file.name)
          ? "tsv"
          : "auto";

      v10HandleData("table");
    } catch {
      v10Notify("Не удалось прочитать файл");
    } finally {
      fileInput.value = "";
    }
  };
}

function v10HandleData(action) {
  const input = $("#dvInput");
  const output = $("#dvOut");

  if (!input || !output) return;

  if (action === "file") {
    $("#v10DataFile")?.click();
    return;
  }

  if (action === "clear") {
    input.value = "";
    output.replaceChildren();
    input.focus();
    return;
  }

  if (action === "copy") {
    const formatted = output.querySelector("pre");

    v10Copy(formatted?.textContent || input.value);
    return;
  }

  const text = input.value.replace(/^\uFEFF/, "");
  const trimmed = text.trim();

  if (!trimmed) {
    v10Error(output, "Вставьте данные или выберите файл.");
    return;
  }

  if (text.length > v10Limits.viewer) {
    v10Error(output, "Слишком большой объём данных.");
    return;
  }

  try {
    const format = $("#dvFormat")?.value || "auto";

    const isJson = format === "json" || (
      format === "auto" &&
      /^[\[{]/.test(trimmed)
    );

    if (action === "pretty") {
      const parsed = JSON.parse(trimmed);
      const result = JSON.stringify(parsed, null, 2);

      const pre = document.createElement("pre");

      pre.className = "srcPre";
      pre.tabIndex = 0;
      pre.textContent = result;

      output.replaceChildren(pre);
      return;
    }

    let rows;

    if (isJson) {
      rows = v10JsonRows(JSON.parse(trimmed));
    } else {
      const separators = {
        csv:",",
        semicolon:";",
        tsv:"\t"
      };

      rows = parseCsvRows(text, separators[format] || "");
    }

    v10DisplayTable(rows, output);
  } catch (error) {
    v10Error(output, "Ошибка обработки: " + error.message);
  }
}

/* Шаблоны текста */

function v10RenderTemplateList() {
  const list = $("#v10TemplateList");

  if (!list) return;

  const templates = Array.isArray(v10State.textTemplates)
    ? v10State.textTemplates
    : [];

  const filter = v10TemplateFilter.trim().toLowerCase();

  const visible = templates.filter(item =>
    !filter ||
    (String(item.trigger) + " " + String(item.value))
      .toLowerCase().includes(filter)
  );

  const count = $("#v10TemplateCount");

  if (count) count.textContent = "Шаблоны · " + templates.length;

  if (!visible.length) {
    list.innerHTML =
      '<p class="muted">' +
      (filter ? "Ничего не найдено." : "Пока нет сохранённых шаблонов.") +
      "</p>";

    return;
  }

  list.innerHTML = visible.map(item => {
    const preview = String(item.value || "").slice(0, 130);

    return '<div class="taskRow">' +

      '<div class="trim">' +
      "<b>" + esc(item.trigger) + "</b>" +
      "<small>" + esc(preview) + "</small>" +
      "</div>" +

      '<button type="button" class="small" ' +
      'data-tpl-copy="' + esc(item.id) + '" ' +
      'title="Копировать" aria-label="Копировать">' +
      icon("copy") + "</button>" +

      '<button type="button" class="small" ' +
      'data-tpl-edit="' + esc(item.id) + '" ' +
      'title="Редактировать" aria-label="Редактировать">' +
      icon("edit") + "</button>" +

      '<button type="button" class="small warn" ' +
      'data-tpl-del="' + esc(item.id) + '" ' +
      'title="Удалить" aria-label="Удалить">' +
      icon("x") + "</button>" +

      "</div>";
  }).join("");
}

function renderTemplates() {
  content.innerHTML =
    '<div class="featBox">' +

    '<label>Команда' +
    '<input id="tplTrig" class="field" maxlength="64" ' +
    'autocomplete="off" spellcheck="false" ' +
    'placeholder="Например, ;mail"></label>' +

    '<label>Текст для вставки' +
    '<textarea id="tplVal" class="field" rows="4" ' +
    'maxlength="20000" placeholder="Введите текст шаблона"></textarea>' +
    "</label>" +

    '<button type="button" class="primary" data-tpl-save="1">' +
    icon("check") + "Сохранить шаблон</button>" +

    '<p class="muted">Шаблоны хранятся локально в открытом виде. ' +
    "Не сохраняйте здесь пароли и другие секретные данные.</p>" +

    "</div>" +

    '<h3 id="v10TemplateCount">Шаблоны</h3>' +

    '<input id="v10TemplateSearch" class="field" type="search" ' +
    'placeholder="Поиск шаблонов…" value="' +
    esc(v10TemplateFilter) + '">' +

    '<div class="featList" id="v10TemplateList"></div>';

  $("#v10TemplateSearch").oninput = e => {
    v10TemplateFilter = e.target.value;
    v10RenderTemplateList();
  };

  $("#tplVal").onkeydown = e => {
    if (e.ctrlKey && e.key === "Enter") {
      e.preventDefault();
      v10SaveTemplate();
    }
  };

  v10RenderTemplateList();
}

function v10SaveTemplate() {
  const triggerInput = $("#tplTrig");
  const valueInput = $("#tplVal");

  if (!triggerInput || !valueInput) return;

  const trigger = triggerInput.value.trim();
  const value = valueInput.value;

  if (!trigger || !value.trim()) {
    v10Notify("Введите команду и текст шаблона");
    return;
  }

  if (/\s/.test(trigger)) {
    v10Notify("Команда не должна содержать пробелы");
    triggerInput.focus();
    return;
  }

  if (trigger.length > 64 || value.length > 20000) {
    v10Notify("Превышен допустимый размер шаблона");
    return;
  }

  send("v10", {
    action:"templateSave",
    trigger,
    value
  });
}

/* Локальный API и CLI */

function renderAgentPanel() {
  const s = v10State;

  const running = !!s.agentRunning;

  const previousPort = $("#agPort");

  const port = previousPort?.dataset.edited
    ? previousPort.value
    : Number(s.agentPort) || 9229;

  clearTimeout(v10AgentTimer);

  content.innerHTML =
    '<div class="featBox">' +

    "<h3>Локальный API</h3>" +

    v10Row("Состояние", running ? "Запущен" : "Остановлен") +

    (running
      ? v10Row("Адрес", "127.0.0.1:" + (Number(s.agentPort) || "—"))
      : "") +

    '<label>Порт API' +
    '<input id="agPort" class="field" type="number" ' +
    'min="1024" max="65535" step="1" ' +
    'value="' + esc(port) + '"' +
    (running ? " disabled" : "") + "></label>" +

    (s.agentToken
      ? v10Row("Токен доступа", "••••••••••••") +
        '<p class="muted">Токен настроен и скрыт в интерфейсе.</p>'
      : '<p class="muted">Сведения о токене не получены.</p>') +

    '<button type="button" class="' +
    (running ? "secondary warn" : "primary") +
    '" data-agent="' + (running ? "stop" : "start") + '">' +

    (running ? "Остановить API" : "Запустить локальный API") +

    "</button>" +

    '<p class="muted">API предназначен для локального управления. ' +
    "Останавливайте его, когда он не используется.</p>" +

    "</div>" +

    "<h3>Командная строка</h3>" +

    '<pre class="srcPre" tabindex="0">' +
    esc(
      "Клевер.exe --cli tabs\n" +
      "Клевер.exe --cli open <url>\n" +
      "Клевер.exe --cli text <id>\n" +
      "Клевер.exe --cli screenshot <id>\n" +
      "Клевер.exe --cli vpn on|off"
    ) +
    "</pre>";

  const input = $("#agPort");

  input.oninput = () => {
    input.dataset.edited = "1";
  };
}

function v10ToggleAgent(button) {
  const input = $("#agPort");
  const enabled = button.dataset.agent === "start";

  const port = Number(input?.value);

  if (
    enabled &&
    (!Number.isInteger(port) || port < 1024 || port > 65535)
  ) {
    v10Notify("Введите порт от 1024 до 65535");
    input?.focus();
    return;
  }

  button.disabled = true;
  button.textContent = enabled ? "Запуск…" : "Остановка…";

  send("v10", {
    action:"agentToggle",
    enabled,
    port:enabled ? port : Number(v10State.agentPort) || 9229
  });

  clearTimeout(v10AgentTimer);

  v10AgentTimer = setTimeout(() => {
    if (!button.isConnected) return;

    button.disabled = false;
    button.textContent = enabled
      ? "Запустить локальный API"
      : "Остановить API";

    v10Notify("Нет ответа от локального API");

    send("v10", { action:"getState" });
  }, 8000);
}

/* Виджет погоды */

function v10CloseWeatherEditor() {
  $("#v10WeatherEditor")?.remove();

  const chip = $("#weatherChip");

  if (chip) chip.setAttribute("aria-expanded", "false");
}

function v10OpenWeatherEditor() {
  const chip = $("#weatherChip");

  if (!chip) return;

  if ($("#v10WeatherEditor")) {
    v10CloseWeatherEditor();
    return;
  }

  const editor = document.createElement("div");

  editor.id = "v10WeatherEditor";
  editor.className = "featBox";
  editor.setAttribute("role", "dialog");
  editor.setAttribute("aria-label", "Настройки погоды");

  editor.style.cssText = [
    "position:absolute",
    "right:0",
    "bottom:calc(100% + 12px)",
    "width:min(280px,80vw)",
    "padding:15px",
    "border-radius:16px",
    "background:var(--bar)",
    "border:1px solid var(--line)",
    "box-shadow:0 14px 40px #0005",
    "z-index:30",
    "text-shadow:none",
    "color:var(--v10-text)"
  ].join(";");

  editor.innerHTML =
    '<label>Город для прогноза' +

    '<input id="v10WeatherCity" class="field" maxlength="80" ' +
    'placeholder="Например, Москва" autocomplete="off" value="' +
    esc(v10State.weatherCity || v10WeatherData?.city || "") +
    '"></label>' +

    '<button type="button" class="primary" id="v10WeatherSave">' +
    "Обновить погоду</button>" +

    '<button type="button" class="secondary" id="v10WeatherCancel">' +
    "Отмена</button>";

  chip.parentElement.append(editor);
  chip.setAttribute("aria-expanded", "true");

  const input = $("#v10WeatherCity");

  function submit() {
    const city = input.value.trim();

    if (!city) {
      v10Notify("Введите название города");
      input.focus();
      return;
    }

    chip.setAttribute("aria-busy", "true");

    send("v10", {
      action:"weather",
      city
    });

    v10CloseWeatherEditor();

    setTimeout(() => {
      chip.removeAttribute("aria-busy");
    }, 12000);
  }

  $("#v10WeatherSave").onclick = submit;

  $("#v10WeatherCancel").onclick = () => {
    v10CloseWeatherEditor();
    chip.focus();
  };

  editor.onkeydown = e => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      submit();
    }

    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      v10CloseWeatherEditor();
      chip.focus();
    }
  };

  input.focus();
  input.select();
}

function renderWeatherChip(w) {
  if (!w || typeof w !== "object") return;

  let chip = $("#weatherChip");

  if (!chip) {
    const footer = $("#start footer");

    if (!footer) return;

    chip = document.createElement("button");

    chip.id = "weatherChip";
    chip.type = "button";

    chip.setAttribute("aria-haspopup", "dialog");
    chip.setAttribute("aria-expanded", "false");

    chip.onclick = v10OpenWeatherEditor;

    const themeButton = footer.querySelector("#themeBtn");

    if (themeButton) footer.insertBefore(chip, themeButton);
    else footer.append(chip);
  }

  chip.removeAttribute("aria-busy");

  const city = String(w.city || "");
  const description = String(w.desc || "");

  let temperature = String(w.temp ?? "");

  if (/^-?\d+(?:[.,]\d+)?$/.test(temperature)) {
    temperature += "°C";
  }

  const label = w.ok
    ? [city, temperature, description].filter(Boolean).join(" · ")
    : city
      ? city + " · Нет данных"
      : "Погода";

  const span = document.createElement("span");

  span.textContent = label;

  chip.replaceChildren(span);

  chip.title = w.ok
    ? label + "\nНажмите, чтобы изменить город"
    : String(w.error || "Нажмите, чтобы выбрать город");

  chip.setAttribute("aria-label", label);
}

document.addEventListener("pointerdown", e => {
  const editor = $("#v10WeatherEditor");

  if (!editor || !(e.target instanceof Element)) return;

  if (!e.target.closest("#weatherChip,#v10WeatherEditor")) {
    v10CloseWeatherEditor();
  }
});

/* Профиль браузера */

function renderFingerprint() {
  const st = fpState || {};

  const profile = st.profile || {
    country:"FI",
    timezone:"Europe/Helsinki",
    language:"fi-FI",
    locale:"fi-FI",
    enabled:false
  };

  const fallback = [
    { code:"FI", name:"Финляндия", timezone:"Europe/Helsinki" },
    { code:"DE", name:"Германия", timezone:"Europe/Berlin" },
    { code:"NL", name:"Нидерланды", timezone:"Europe/Amsterdam" },
    { code:"GB", name:"Великобритания", timezone:"Europe/London" },
    { code:"US", name:"США", timezone:"America/New_York" },
    { code:"RU", name:"Россия", timezone:"Europe/Moscow" }
  ];

  const presets = Array.isArray(st.presets) && st.presets.length
    ? st.presets
    : fallback;

  const options = presets.map(item =>
    '<option value="' + esc(item.code) + '"' +
    (item.code === profile.country ? " selected" : "") + ">" +
    esc(item.name) + " (" + esc(item.code) + ") · " +
    esc(item.timezone || "") +
    "</option>"
  ).join("");

  content.innerHTML =
    '<div class="featBox">' +

    v10Row("Страна VPN", st.vpnCountry || "Не определена") +

    '<button type="button" class="row shieldToggle" ' +
    'data-fp="toggle" role="switch" aria-checked="' +
    !!profile.enabled + '">' +
    "Применять профиль<i></i></button>" +

    '<label>Страна / профиль' +
    '<select id="fpCountry" class="field">' +
    options + "</select></label>" +

    v10Button("fp", "matchVpn", "Подобрать под IP VPN", "primary") +
    v10Button("fp", "generate", "Сгенерировать профиль", "secondary") +

    "<h3>Текущий профиль</h3>" +

    v10Row("Часовой пояс", profile.timezone || "—") +
    v10Row("Язык", profile.language || "—") +
    v10Row("Локаль", profile.locale || "—") +

    '<p class="muted">Изменение профиля не гарантирует анонимность ' +
    "и не заменяет настройки приватности.</p>" +

    '<details class="notice">' +
    "<summary>Параметры JSON</summary>" +
    '<pre class="srcPre" tabindex="0">' +
    esc(JSON.stringify(profile, null, 2)) +
    "</pre></details>" +

    '<div class="histImportBtns">' +
    v10Button("fp", "copyJson", "Копировать JSON") +
    v10Button("fp", "exportJson", "Скачать JSON") +
    "</div>" +

    "</div>";
}

function renderV10Panel() {
  const renderers = {
    sourceView:renderSourceView,
    kleverLinks:renderKleverLinks,
    siteInfo:renderSiteInfo,
    dataViewer:renderDataViewer,
    templates:renderTemplates,
    agentPanel:renderAgentPanel,
    fingerprint:renderFingerprint
  };

  if (Object.hasOwn(renderers, panel)) {
    renderers[panel]();
  }
}

/* Обработка действий */

document.addEventListener("click", e => {
  if (e.defaultPrevented || !(e.target instanceof Element)) return;

  const button = e.target.closest("button");

  if (!button || button.disabled) return;

  const d = button.dataset;

  if (d.deob) {
    try {
      v10SourceResult = staticDeobfuscate(
        v10SourceOriginal,
        d.deob
      );

      v10SourceMethod = d.deob;

      v10PaintSource();

      const input = $("#v10SourceSearch");

      if (input) input.dataset.position = "0";
    } catch (error) {
      v10Notify(error.message || "Ошибка обработки исходного кода");
    }

    return;
  }

  if (d.v10Source) {
    switch (d.v10Source) {
      case "find":
        v10FindSource();
        break;

      case "wrap":
        v10SourceWrap = !v10SourceWrap;
        v10PaintSource();
        break;

      case "copy":
        v10Copy(v10SourceResult);
        break;

      case "save":
        if (!v10SourceResult) {
          v10Notify("Нет исходного кода для сохранения");
          return;
        }

        v10DownloadText(
          "klever-source.txt",
          v10SourceResult
        );

        break;
    }

    return;
  }

  if (d.klever) {
    if (/^klever:\/\/[a-z0-9-]+$/i.test(d.klever)) {
      send("open", d.klever);
    }

    return;
  }

  if (d.v10) {
    send("v10", { action:d.v10 });
    return;
  }

  if (d.dv) {
    v10HandleData(d.dv);
    return;
  }

  if (d.tplSave) {
    v10SaveTemplate();
    return;
  }

  if (d.tplCopy != null || d.tplEdit != null) {
    const id = d.tplCopy ?? d.tplEdit;

    const item = v10State.textTemplates.find(
      entry => String(entry.id) === id
    );

    if (!item) return;

    if (d.tplCopy != null) {
      v10Copy(item.value);
      return;
    }

    const trigger = $("#tplTrig");
    const value = $("#tplVal");

    if (trigger && value) {
      trigger.value = item.trigger || "";
      value.value = item.value || "";

      value.focus();
      content.scrollTop = 0;
    }

    return;
  }

  if (d.tplDel != null) {
    if (!button.dataset.confirm) {
      const previous = button.innerHTML;

      button.dataset.confirm = "1";
      button.innerHTML = icon("check");
      button.title = "Нажмите ещё раз для удаления";

      clearTimeout(v10DeleteTimer);

      content.querySelectorAll("[data-tpl-del][data-confirm]")
        .forEach(other => {
          if (other === button) return;

          delete other.dataset.confirm;
          other.innerHTML = icon("x");
          other.title = "Удалить";
        });

      v10DeleteTimer = setTimeout(() => {
        if (!button.isConnected) return;

        delete button.dataset.confirm;
        button.innerHTML = previous;
        button.title = "Удалить";
      }, 4000);

      return;
    }

    clearTimeout(v10DeleteTimer);
    delete button.dataset.confirm;

    send("v10", {
      action:"templateDelete",
      id:d.tplDel
    });

    return;
  }

  if (d.fp) {
    if (d.fp === "generate") {
      send("fingerprint", {
        action:"generate",
        country:$("#fpCountry")?.value || "FI"
      });
    } else if (d.fp === "toggle") {
      send("fingerprint", {
        action:"toggle",
        enabled:!fpState?.profile?.enabled
      });
    } else if (["matchVpn", "copyJson", "exportJson"].includes(d.fp)) {
      send("fingerprint", { action:d.fp });
    }

    return;
  }

  if (d.agent) {
    v10ToggleAgent(button);
  }
});