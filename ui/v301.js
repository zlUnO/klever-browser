// Klever v3.0.1 — Sound Synth (14 events, 3 packs), Custom JS/CSS/HTML Widgets,
// 8 Curated Themes, Default Browser First-Run Banner, Power Studio Modal.
(function () {
  "use strict";

  // ── 1. Dynamic / Gaming UI Sound Engine (Web Audio API, 0 assets) ──────────
  const SOUND_KEY = "klever.sounds.v301";
  let soundCfg = { enabled: true, pack: "soft", volume: 0.25 };
  try {
    const raw = JSON.parse(localStorage.getItem(SOUND_KEY) || "null");
    if (raw && typeof raw === "object") soundCfg = Object.assign(soundCfg, raw);
  } catch {}
  soundCfg.enabled = true; // always-on UI feedback sounds
  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function tone(freq, dur, type, gainMul, endFreq) {
    if (!soundCfg.enabled || soundCfg.volume <= 0) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
      const peak = Math.max(0.001, Math.min(0.4, soundCfg.volume * (gainMul || 0.25)));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {}
  }

  const PACKS = {
    soft: {
      click: () => tone(520, 0.055, "sine", 0.16, 420),
      hover: () => tone(780, 0.025, "sine", 0.05),
      tabOpen: () => tone(440, 0.09, "sine", 0.2, 660),
      tabClose: () => tone(420, 0.08, "sine", 0.18, 240),
      tabSwitch: () => tone(580, 0.045, "sine", 0.12, 640),
      toggleOn: () => tone(500, 0.08, "triangle", 0.18, 760),
      toggleOff: () => tone(560, 0.08, "triangle", 0.16, 360),
      bookmark: () => { tone(660, 0.07, "sine", 0.18); setTimeout(() => tone(880, 0.11, "sine", 0.18), 55); },
      download: () => { tone(523, 0.08, "sine", 0.2); setTimeout(() => tone(659, 0.08, "sine", 0.2), 70); setTimeout(() => tone(784, 0.14, "sine", 0.2), 140); },
      notify: () => tone(740, 0.09, "sine", 0.16, 860),
      error: () => { tone(240, 0.11, "triangle", 0.22, 180); setTimeout(() => tone(190, 0.13, "triangle", 0.22, 150), 90); },
      focusStart: () => { tone(440, 0.12, "sine", 0.2); setTimeout(() => tone(554, 0.16, "sine", 0.2), 100); },
      focusBreak: () => { tone(659, 0.12, "sine", 0.2); setTimeout(() => tone(523, 0.18, "sine", 0.2), 110); },
      success: () => { tone(587, 0.07, "sine", 0.2); setTimeout(() => tone(880, 0.12, "sine", 0.2), 65); }
    },
    mechanical: {
      click: () => tone(165, 0.032, "square", 0.14, 90),
      hover: () => tone(310, 0.016, "triangle", 0.05),
      tabOpen: () => { tone(190, 0.035, "square", 0.14, 120); setTimeout(() => tone(320, 0.04, "triangle", 0.14), 30); },
      tabClose: () => tone(140, 0.045, "square", 0.16, 65),
      tabSwitch: () => tone(210, 0.025, "square", 0.1, 130),
      toggleOn: () => tone(280, 0.04, "square", 0.14, 420),
      toggleOff: () => tone(300, 0.04, "square", 0.14, 160),
      bookmark: () => { tone(260, 0.04, "square", 0.14); setTimeout(() => tone(420, 0.05, "square", 0.14), 45); },
      download: () => { tone(220, 0.05, "square", 0.14); setTimeout(() => tone(330, 0.05, "square", 0.14), 55); setTimeout(() => tone(440, 0.07, "square", 0.14), 110); },
      notify: () => tone(360, 0.05, "square", 0.12, 240),
      error: () => tone(110, 0.14, "sawtooth", 0.18, 70),
      focusStart: () => { tone(240, 0.06, "square", 0.15); setTimeout(() => tone(360, 0.08, "square", 0.15), 70); },
      focusBreak: () => { tone(360, 0.06, "square", 0.15); setTimeout(() => tone(240, 0.08, "square", 0.15), 70); },
      success: () => { tone(300, 0.045, "square", 0.15); setTimeout(() => tone(450, 0.065, "square", 0.15), 55); }
    },
    cyber: {
      click: () => tone(920, 0.045, "sawtooth", 0.1, 520),
      hover: () => tone(1400, 0.02, "sine", 0.04, 1100),
      tabOpen: () => tone(380, 0.09, "sawtooth", 0.12, 1180),
      tabClose: () => tone(980, 0.085, "sawtooth", 0.12, 190),
      tabSwitch: () => tone(640, 0.04, "triangle", 0.14, 960),
      toggleOn: () => tone(440, 0.07, "sawtooth", 0.11, 1320),
      toggleOff: () => tone(980, 0.07, "sawtooth", 0.11, 280),
      bookmark: () => { tone(880, 0.06, "sawtooth", 0.1); setTimeout(() => tone(1320, 0.1, "sine", 0.15), 50); },
      download: () => { tone(520, 0.06, "sawtooth", 0.1); setTimeout(() => tone(780, 0.06, "sawtooth", 0.1), 55); setTimeout(() => tone(1170, 0.12, "sine", 0.16), 110); },
      notify: () => tone(1040, 0.06, "triangle", 0.14, 1480),
      error: () => tone(210, 0.18, "sawtooth", 0.18, 75),
      focusStart: () => tone(320, 0.16, "sawtooth", 0.12, 960),
      focusBreak: () => tone(960, 0.16, "sawtooth", 0.12, 320),
      success: () => { tone(660, 0.06, "triangle", 0.15); setTimeout(() => tone(1320, 0.1, "sine", 0.16), 55); }
    }
  };

  function playSound(name) {
    const pack = PACKS[soundCfg.pack] || PACKS.soft;
    const fn = pack[name];
    if (fn) fn();
  }

  function saveSoundCfg() {
    try { localStorage.setItem(SOUND_KEY, JSON.stringify(soundCfg)); } catch {}
  }

  window.kleverSounds = {
    play: playSound,
    getConfig: () => ({ ...soundCfg }),
    setPack(p) { if (PACKS[p]) { soundCfg.pack = p; saveSoundCfg(); playSound("success"); } },
    setVolume(v) { soundCfg.volume = Math.max(0, Math.min(1, Number(v) || 0)); saveSoundCfg(); },
    toggle() { soundCfg.enabled = !soundCfg.enabled; saveSoundCfg(); if (soundCfg.enabled) playSound("toggleOn"); return soundCfg.enabled; },
    packs: Object.keys(PACKS),
    events: Object.keys(PACKS.soft)
  };

  document.addEventListener("pointerdown", e => {
    if (e.target.closest?.(".tab")) playSound("tabSwitch");
    else if (e.target.closest?.("button, [role='switch'], .tile")) playSound("click");
  }, { passive: true });

  // ── 2. 8 Brand-New Curated Themes ──────────────────────────────────────────
  const THEME_KEY = "klever.theme.v301";
  const THEMES = [
    ["obsidian-noir", "Obsidian Noir"],
    ["nordic-mist", "Nordic Mist"],
    ["cyber-emerald", "Cyber Emerald"],
    ["espresso-warm", "Espresso Warm"],
    ["slate-pro", "Slate Pro"],
    ["sakura-velvet", "Sakura Velvet"],
    ["ocean-abyss", "Ocean Abyss"],
    ["solar-paper", "Solar Paper"],
    ["", "По умолчанию"]
  ];

  function applyKTheme(id) {
    if (!document.body) return;
    if (id) document.body.setAttribute("data-ktheme", id);
    else document.body.removeAttribute("data-ktheme");
    try { localStorage.setItem(THEME_KEY, id || ""); } catch {}
  }

  // ── 2b. Classic vs Stitch UI Mode Switcher ─────────────────────────────────
  const UI_MODE_KEY = "klever.uiMode";
  function getUiMode() {
    try { return localStorage.getItem(UI_MODE_KEY) === "classic" ? "classic" : "stitch"; }
    catch { return "stitch"; }
  }
  function setUiMode(mode) {
    const next = mode === "classic" ? "classic" : "stitch";
    const root = document.documentElement;
    root.classList.toggle("klv-ui-stitch", next === "stitch");
    root.classList.toggle("klv-ui-classic", next === "classic");
    try { localStorage.setItem(UI_MODE_KEY, next); } catch {}
    document.querySelectorAll(".klv-ui-seg").forEach(seg => {
      seg.dataset.mode = next;
      seg.querySelectorAll("button[data-ui-mode]").forEach(b => {
        b.setAttribute("aria-pressed", String(b.dataset.uiMode === next));
      });
    });
    return next;
  }
  window.kleverUiMode = {
    get: getUiMode,
    set: setUiMode,
    toggle: () => setUiMode(getUiMode() === "stitch" ? "classic" : "stitch")
  };
  setUiMode(getUiMode());

  window.kleverThemesV301 = { list: THEMES, apply: applyKTheme, current: () => localStorage.getItem(THEME_KEY) || "" };

  // ── 3. Custom New-Tab Bento Widgets Engine ─────────────────────────────────
  let widgets = [];
  let clockTimer = 0;

  function ensureWidgetsDock() {
    let wrap = document.getElementById("klvWidgetsWrap");
    if (!wrap) {
      wrap = document.createElement("section");
      wrap.id = "klvWidgetsWrap";
      wrap.setAttribute("aria-label", "Виджеты главного экрана");
      const bar = document.createElement("div");
      bar.className = "klvDockBar";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "klvDockEditBtn";
      edit.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/></svg><span>Виджеты</span>`;
      edit.title = "Добавить, скрыть или написать свой HTML/CSS/JS-виджет (>виджеты)";
      edit.onclick = () => openStudioModal("widgets");
      const themesBtn = document.createElement("button");
      themesBtn.type = "button";
      themesBtn.className = "klvDockEditBtn";
      themesBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/></svg><span>Темы</span>`;
      themesBtn.onclick = () => openStudioModal("themes");
      const sndBtn = document.createElement("button");
      sndBtn.type = "button";
      sndBtn.className = "klvDockEditBtn";
      sndBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg><span>Звуки</span>`;
      sndBtn.onclick = () => openStudioModal("sounds");
      bar.append(edit, themesBtn, sndBtn);
      const dock = document.createElement("div");
      dock.id = "klvWidgetsDock";
      wrap.append(bar, dock);
      const center = document.getElementById("center") || document.body;
      center.appendChild(wrap);
    }
    return wrap.querySelector("#klvWidgetsDock");
  }

  function renderWidgets() {
    const dock = ensureWidgetsDock();
    dock.innerHTML = "";
    const active = (widgets || []).filter(w => w.enabled);
    for (const w of active) {
      const card = document.createElement("div");
      card.className = "klvWidgetCard" + (w.span === 2 ? " wide" : "");
      card.dataset.klvWid = w.id || "";
      const head = document.createElement("div");
      head.className = "klvWidgetHead";
      const ttl = document.createElement("span");
      ttl.textContent = w.title || "Виджет";
      const right = document.createElement("span");
      right.style.cssText = "display:inline-flex;align-items:center;gap:6px";
      const dot = document.createElement("i");
      dot.className = "klvWidgetDot";
      const hideBtn = document.createElement("button");
      hideBtn.type = "button";
      hideBtn.className = "klvWidgetHide";
      hideBtn.title = "Скрыть виджет";
      hideBtn.textContent = "×";
      hideBtn.onclick = e => {
        e.stopPropagation();
        sendSafe("v301Widgets", { action: "toggle", id: w.id });
      };
      right.append(dot, hideBtn);
      head.append(ttl, right);
      card.appendChild(head);

      if (w.kind === "clock") {
        const row = document.createElement("div");
        row.className = "klvWidgetClockRow";
        const clk = document.createElement("div");
        clk.className = "klvWidgetClock";
        clk.dataset.klvClock = "1";
        const sec = document.createElement("span");
        sec.className = "klvWidgetSec";
        sec.dataset.klvSec = "1";
        row.append(clk, sec);
        const dt = document.createElement("div");
        dt.className = "klvWidgetSub";
        dt.dataset.klvDate = "1";
        const upd = () => {
          const now = new Date();
          clk.textContent = now.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
          sec.textContent = ":" + String(now.getSeconds()).padStart(2, "0");
          dt.textContent = now.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
        };
        upd();
        card.append(row, dt);
      } else if (w.kind === "stats") {
        const list = (typeof tabs !== "undefined" && Array.isArray(tabs)) ? tabs : [];
        const cnt = list.length || 1;
        const asleep = list.filter(t => t && t.asleep).length;
        const num = document.createElement("div");
        num.className = "klvWidgetClock";
        num.textContent = cnt;
        const pills = document.createElement("div");
        pills.className = "klvStatPills";
        pills.innerHTML = `<span class="klvStatPill">активных ${Math.max(1, cnt - asleep)}</span><span class="klvStatPill">спят ${asleep}</span>`;
        card.style.cursor = "pointer";
        card.title = "Нажмите для отчёта RAM";
        card.onclick = () => sendSafe("power", { action: "memoryStats" });
        card.append(num, pills);
      } else if (w.kind === "notes") {
        const ta = document.createElement("textarea");
        ta.className = "klvWidgetArea";
        ta.placeholder = "Быстрая мысль или ссылка…";
        const nk = "klever.wnote." + w.id;
        try { ta.value = localStorage.getItem(nk) || ""; } catch {}
        ta.addEventListener("input", () => { try { localStorage.setItem(nk, ta.value); } catch {} });
        card.appendChild(ta);
      } else if (w.kind === "pomodoro") {
        const total = 25 * 60;
        const circ = 2 * Math.PI * 22;
        let left = total, iv = 0;
        const wrap = document.createElement("div");
        wrap.className = "klvPomoWrap";
        wrap.innerHTML = `<svg class="klvPomoRing" viewBox="0 0 54 54"><circle class="klvPomoTrack" cx="27" cy="27" r="22"/><circle class="klvPomoProg" cx="27" cy="27" r="22" stroke-dasharray="${circ}" stroke-dashoffset="0"/></svg>`;
        const prog = wrap.querySelector(".klvPomoProg");
        const meta = document.createElement("div");
        meta.style.cssText = "display:flex;flex-direction:column;gap:8px;min-width:0;flex:1";
        const t = document.createElement("div");
        t.className = "klvWidgetClock";
        t.style.fontSize = "26px";
        const fmt = () => `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
        const paint = () => {
          t.textContent = fmt();
          prog.style.strokeDashoffset = String(circ * (1 - left / total));
        };
        paint();
        const row = document.createElement("div");
        row.className = "klvWidgetRow";
        const start = document.createElement("button");
        start.className = "klvWidgetBtn primary";
        start.textContent = "Старт";
        start.onclick = () => {
          if (iv) { clearInterval(iv); iv = 0; start.textContent = "Старт"; return; }
          playSound("focusStart");
          start.textContent = "Пауза";
          iv = setInterval(() => {
            if (left <= 0) { clearInterval(iv); iv = 0; playSound("focusBreak"); start.textContent = "Старт"; return; }
            left--; paint();
          }, 1000);
        };
        const reset = document.createElement("button");
        reset.className = "klvWidgetBtn";
        reset.textContent = "Сброс";
        reset.onclick = () => { clearInterval(iv); iv = 0; left = total; paint(); start.textContent = "Старт"; };
        row.append(start, reset);
        meta.append(t, row);
        wrap.appendChild(meta);
        card.appendChild(wrap);
      } else if (w.kind === "calc") {
        const inp = document.createElement("input");
        inp.className = "klvWidgetInput";
        inp.placeholder = "2 + 2 * 5";
        const out = document.createElement("div");
        out.className = "klvWidgetClock";
        out.style.fontSize = "24px";
        out.textContent = "= 0";
        inp.addEventListener("input", () => {
          const clean = inp.value.replace(/[^0-9+\-*/().\s]/g, "");
          if (!clean.trim()) { out.textContent = "= 0"; return; }
          try {
            const val = Function(`"use strict";return (${clean})`)();
            out.textContent = Number.isFinite(val) ? "= " + Math.round(val * 1e6) / 1e6 : "…";
          } catch { out.textContent = "…"; }
        });
        card.append(inp, out);
      } else if (w.kind === "checklist") {
        const ck = "klever.wcheck." + w.id;
        let items = [];
        try { items = JSON.parse(localStorage.getItem(ck) || "[]"); } catch {}
        const list = document.createElement("div");
        list.style.cssText = "display:flex;flex-direction:column;gap:5px;font-size:12.5px";
        const draw = () => {
          list.innerHTML = "";
          items.forEach((it, idx) => {
            const row = document.createElement("label");
            row.style.cssText = "display:flex;align-items:center;gap:7px;cursor:pointer";
            const cb = document.createElement("input");
            cb.type = "checkbox"; cb.checked = !!it.done;
            cb.onchange = () => { items[idx].done = cb.checked; localStorage.setItem(ck, JSON.stringify(items)); playSound("toggleOn"); draw(); };
            const sp = document.createElement("span");
            sp.textContent = it.text;
            if (it.done) sp.style.cssText = "text-decoration:line-through;opacity:.55";
            row.append(cb, sp);
            list.appendChild(row);
          });
        };
        const add = document.createElement("input");
        add.className = "klvWidgetInput";
        add.placeholder = "Задача + Enter";
        add.addEventListener("keydown", e => {
          if (e.key === "Enter" && add.value.trim()) {
            items.push({ text: add.value.trim(), done: false });
            add.value = "";
            localStorage.setItem(ck, JSON.stringify(items));
            draw();
          }
        });
        draw();
        card.append(list, add);
      } else {
        const frame = document.createElement("iframe");
        frame.className = "klvWidgetFrame";
        frame.setAttribute("sandbox", "allow-scripts");
        frame.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{margin:0;color:#eef3fb;font:13px/1.4 Manrope,system-ui,sans-serif;background:transparent}${w.css || ""}</style>${w.html || ""}<script>${w.js || ""}<\/script>`;
        card.appendChild(frame);
      }
      dock.appendChild(card);
    }

    clearInterval(clockTimer);
    if (document.querySelector("[data-klv-clock]")) {
      clockTimer = setInterval(() => {
        if (document.hidden) return;
        const now = new Date();
        const hm = now.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
        const sc = ":" + String(now.getSeconds()).padStart(2, "0");
        document.querySelectorAll("[data-klv-clock]").forEach(el => { el.textContent = hm; });
        document.querySelectorAll("[data-klv-sec]").forEach(el => { el.textContent = sc; });
      }, 1000);
    }
  }

  function sendSafe(cmd, arg) {
    if (typeof send === "function") send(cmd, arg);
  }

  // ── 4. Studio Modal (Themes + Sound Packs + Custom Widgets) ────────────────
  function openStudioModal(tabName) {
    let modal = document.getElementById("klvV301Modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "klvV301Modal";
      modal.innerHTML = `<div id="klvV301Box"></div>`;
      modal.addEventListener("click", e => { if (e.target === modal) modal.hidden = true; });
      document.body.appendChild(modal);
    }
    const box = modal.firstElementChild;
    const mode = tabName || "widgets";
    modal.hidden = false;

    const head = `<div class="k301-head">
      <h3>${mode === "tasks" ? "Диспетчер задач вкладок" : mode === "sounds" ? "Звуки интерфейса" : mode === "themes" ? "Темы Obsidian v2" : "Кастомные виджеты"}</h3>
      <div class="klvWidgetRow">
        <button class="klvWidgetBtn" data-k301-tab="widgets">Виджеты</button>
        <button class="klvWidgetBtn" data-k301-tab="themes">Темы</button>
        <button class="klvWidgetBtn" data-k301-tab="tasks">Задачи</button>
        <button class="klvWidgetBtn" data-k301-tab="sounds">Звуки</button>
        <button class="klvWidgetBtn" data-k301-close="1">Закрыть</button>
      </div>
    </div>`;

    let body = "";
    if (mode === "tasks") {
      const list = (typeof tabs !== "undefined" && Array.isArray(tabs)) ? tabs : [];
      const live = list.filter(t => t && !t.asleep && !t.parked).length;
      const asleep = list.filter(t => t && t.asleep).length;
      const parked = list.filter(t => t && t.parked).length;
      body = `
        <div class="klvStatPills">
          <span class="klvStatPill">всего ${list.length}</span>
          <span class="klvStatPill">активных ${live}</span>
          <span class="klvStatPill">спят ${asleep}</span>
          <span class="klvStatPill">выгружено ${parked}</span>
          <button class="klvWidgetBtn" data-k301-sleepall="1" style="margin-left:auto">Усыпить фон</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${list.map(t => {
            const st = t.parked ? "выгружена" : t.asleep ? "спит" : "активна";
            const cls = t.asleep ? "asleep" : t.parked ? "" : "live";
            const lbl = (t.title || t.url || "Новая вкладка").replace(/</g, "&lt;");
            return `<div class="k301-task">
              <span class="k301-task-title" title="${lbl}">${lbl}</span>
              <span class="k301-pill ${cls}">${st}</span>
              <div class="klvWidgetRow">
                <button class="klvWidgetBtn" data-k301-tgo="${t.id}">Открыть</button>
                <button class="klvWidgetBtn" data-k301-tclose="${t.id}">✕</button>
              </div>
            </div>`;
          }).join("")}
        </div>`;
    } else if (mode === "themes") {
      const cur = window.kleverThemesV301.current();
      body = `<div class="k301-grid">${THEMES.map(([id, label]) =>
        `<button class="k301-chip ${cur === id ? "active" : ""}" data-k301-theme="${id}">${label}</button>`
      ).join("")}</div>`;
    } else if (mode === "sounds") {
      const packLabels = { soft: "Мягкий", mechanical: "Механика", cyber: "Кибер" };
      body = `
        <div class="klvWidgetRow">
          <label class="ksh-switch-label" style="flex:none">
            <span>Звуки интерфейса</span>
            <input type="checkbox" ${soundCfg.enabled ? "checked" : ""} data-k301-snd-toggle="1">
          </label>
          <input type="range" min="0" max="1" step="0.05" value="${soundCfg.volume}" data-k301-snd-vol="1" style="flex:1">
          <span class="ksh-val">${Math.round(soundCfg.volume * 100)}%</span>
        </div>
        <div class="k301-grid">${Object.keys(PACKS).map(pk =>
          `<button type="button" class="k301-chip ${soundCfg.pack === pk ? "active" : ""}" data-k301-snd-pack="${pk}">${packLabels[pk] || pk}</button>`
        ).join("")}</div>`;
    } else {
      body = `
        <div style="display:flex;flex-direction:column;gap:6px">
          ${widgets.map(w => `<div class="k301-item">
            <span><b>${w.title}</b> <small style="opacity:.6">(${w.kind})</small></span>
            <div class="klvWidgetRow">
              <button class="klvWidgetBtn" data-k301-wedit="${w.id}">Править</button>
              <button class="klvWidgetBtn" data-k301-wup="${w.id}" title="Выше">↑</button>
              <button class="klvWidgetBtn" data-k301-wdn="${w.id}" title="Ниже">↓</button>
              <button class="klvWidgetBtn" data-k301-wtog="${w.id}">${w.enabled ? "Скрыть" : "Показать"}</button>
              <button class="klvWidgetBtn" data-k301-wdel="${w.id}">Удалить</button>
            </div>
          </div>`).join("")}
        </div>
        <div style="border-top:1px solid var(--k-border);padding-top:12px;display:flex;flex-direction:column;gap:7px">
          <b id="k301FormTitle">Добавить / редактировать свой виджет (HTML / CSS / JS в песочнице)</b>
          <input type="hidden" id="k301EditId" value="">
          <input id="k301Title" class="klvWidgetInput" placeholder="Название виджета">
          <textarea id="k301Html" class="klvWidgetArea" placeholder="HTML: &lt;div id='x'&gt;Привет&lt;/div&gt;"></textarea>
          <textarea id="k301Css" class="klvWidgetArea" placeholder="CSS: #x { color: #7ce2ff; font-weight: 700; }"></textarea>
          <textarea id="k301Js" class="klvWidgetArea" placeholder="JS: document.getElementById('x').textContent += '!'"></textarea>
          <div class="klvWidgetRow">
            <button class="klvWidgetBtn primary" data-k301-wadd="1">Сохранить виджет</button>
            <button class="klvWidgetBtn" data-k301-wexp="1">Экспорт JSON</button>
            <button class="klvWidgetBtn" data-k301-wimp="1">Импорт JSON</button>
          </div>
        </div>`;
    }
    box.innerHTML = head + body;

    box.querySelectorAll("[data-k301-tab]").forEach(b => b.onclick = () => openStudioModal(b.dataset.k301Tab));
    box.querySelector("[data-k301-close]")?.addEventListener("click", () => { modal.hidden = true; });
    box.querySelectorAll("[data-k301-theme]").forEach(b => b.onclick = () => { applyKTheme(b.dataset.k301Theme); playSound("success"); openStudioModal("themes"); });
    box.querySelectorAll("[data-k301-snd-pack]").forEach(b => b.onclick = () => { window.kleverSounds.setPack(b.dataset.k301SndPack); openStudioModal("sounds"); });
    box.querySelector("[data-k301-snd-toggle]")?.addEventListener("change", e => { if (!!e.target.checked !== !!soundCfg.enabled) window.kleverSounds.toggle(); });
    box.querySelector("[data-k301-snd-vol]")?.addEventListener("input", e => window.kleverSounds.setVolume(e.target.value));
    box.querySelectorAll("[data-k301-wtog]").forEach(b => b.onclick = () => sendSafe("v301Widgets", { action: "toggle", id: b.dataset.k301Wtog }));
    box.querySelectorAll("[data-k301-wdel]").forEach(b => b.onclick = () => sendSafe("v301Widgets", { action: "delete", id: b.dataset.k301Wdel }));
    box.querySelectorAll("[data-k301-wup]").forEach(b => b.onclick = () => sendSafe("v301Widgets", { action: "move", id: b.dataset.k301Wup, dir: -1 }));
    box.querySelectorAll("[data-k301-wdn]").forEach(b => b.onclick = () => sendSafe("v301Widgets", { action: "move", id: b.dataset.k301Wdn, dir: 1 }));
    box.querySelectorAll("[data-k301-wedit]").forEach(b => b.onclick = () => {
      const w = widgets.find(x => x.id === b.dataset.k301Wedit);
      if (!w) return;
      document.getElementById("k301EditId").value = w.id;
      document.getElementById("k301Title").value = w.title || "";
      document.getElementById("k301Html").value = w.html || "";
      document.getElementById("k301Css").value = w.css || "";
      document.getElementById("k301Js").value = w.js || "";
      document.getElementById("k301FormTitle").textContent = "Редактирование: " + (w.title || w.id);
    });
    box.querySelector("[data-k301-wexp]")?.addEventListener("click", () => sendSafe("v301Widgets", { action: "exportJson" }));
    box.querySelector("[data-k301-wimp]")?.addEventListener("click", () => {
      const raw = prompt("Вставьте JSON массива виджетов:");
      if (!raw) return;
      try {
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr)) return;
        arr.forEach(w => sendSafe("v301Widgets", { action: "save", kind: w.kind || "custom", title: w.title || "Импорт", html: w.html || "", css: w.css || "", js: w.js || "", enabled: !!w.enabled }));
      } catch { alert("Некорректный JSON"); }
    });
    box.querySelector("[data-k301-sleepall]")?.addEventListener("click", () => { sendSafe("power", { action: "sleepAllBg" }); setTimeout(() => openStudioModal("tasks"), 250); });
    box.querySelectorAll("[data-k301-tgo]").forEach(b => b.onclick = () => { sendSafe("select", Number(b.dataset.k301Tgo)); modal.hidden = true; });
    box.querySelectorAll("[data-k301-tclose]").forEach(b => b.onclick = () => { sendSafe("close", Number(b.dataset.k301Tclose)); setTimeout(() => openStudioModal("tasks"), 150); });
    box.querySelector("[data-k301-wadd]")?.addEventListener("click", () => {
      const editId = document.getElementById("k301EditId")?.value || "";
      const existing = editId ? widgets.find(x => x.id === editId) : null;
      sendSafe("v301Widgets", {
        action: "save",
        id: editId,
        kind: existing?.kind || "custom",
        title: (document.getElementById("k301Title")?.value || "Мой виджет").trim(),
        html: document.getElementById("k301Html")?.value || "",
        css: document.getElementById("k301Css")?.value || "",
        js: document.getElementById("k301Js")?.value || "",
        enabled: true
      });
    });
  }

  window.kleverV301 = { openStudio: openStudioModal, renderWidgets };

  // ── 5. Default Browser First-Run Banner ────────────────────────────────────
  function updateDefaultBanner(state) {
    if (!state) return;
    let bar = document.getElementById("klvDefaultBanner");
    if (state.isDefault || state.prompted) {
      if (bar) bar.hidden = true;
      return;
    }
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "klvDefaultBanner";
      bar.innerHTML = `<span>Сделать <b>Клевер</b> браузером по умолчанию в Windows?</span>
        <div class="kdb-actions">
          <button class="primary" data-kdb="set">Сделать основным</button>
          <button data-kdb="dismiss">Позже</button>
        </div>`;
      bar.querySelector("[data-kdb='set']").onclick = () => { sendSafe("defaultBrowser", { action: "setDefault" }); bar.hidden = true; };
      bar.querySelector("[data-kdb='dismiss']").onclick = () => { sendSafe("defaultBrowser", { action: "dismiss" }); bar.hidden = true; };
      document.body.appendChild(bar);
    }
    bar.hidden = false;
  }

  // ── 6. Wire IPC listener & initial boot ────────────────────────────────────
  if (window.chrome?.webview?.addEventListener) {
    window.chrome.webview.addEventListener("message", e => {
      const d = e.data;
      if (!d) return;
      if (Array.isArray(d.v301Widgets)) {
        widgets = d.v301Widgets;
        renderWidgets();
        const modal = document.getElementById("klvV301Modal");
        if (modal && !modal.hidden) openStudioModal("widgets");
      }
      if (d.defaultBrowser) updateDefaultBanner(d.defaultBrowser);
    });
  }

  const THEME_SWATCHES = {
    "obsidian-noir": "#94a3b8",
    "nordic-mist":   "#88c0d0",
    "cyber-emerald": "#34d399",
    "espresso-warm": "#f0b27a",
    "slate-pro":     "#60a5fa",
    "sakura-velvet": "#f472b6",
    "ocean-abyss":   "#22d3ee",
    "solar-paper":   "#fbbf24",
    "":              "#aaffd8"
  };

  const SOUND_LABELS = { soft: "Мягкий", mechanical: "Механика", cyber: "Кибер" };

  const SETTINGS_CATS = [
    { key: "general", label: "Общие", rx: /общ|поиск|загрузк|заклад|импорт|язык|перевод|стартов|запуск/i },
    { key: "appearance", label: "Внешний вид", rx: /оформлен|тем|палитр|внешн|стиль|интерфейс|обои|шрифт|анимац/i },
    { key: "tabs", label: "Вкладки и окно", rx: /вкладк|окн|боков|панел|горяч|клавиш|быстр|ссылк|экспресс/i },
    { key: "privacy", label: "Приватность и защита", rx: /щит|защит|приват|парол|буфер|сниппет|webrtc|dns|безопас|хранилищ/i },
    { key: "network", label: "Сеть и VPN", rx: /сет|vpn|прокси|proxy|синхрониз|sync|туннел/i },
    { key: "system", label: "Обновления и система", rx: /обновл|верси|лиценз|сброс|диагност|профил|систем|ai|cli|агент/i }
  ];

  let activeSettingsCat = "general";
  let activeAppearanceExtra = ""; // "", "shaders", "fx"
  let wsOrganizing = false;

  function buildUiModeCard(idAttr, labelText) {
    const curMode = getUiMode();
    const wrap = document.createElement("div");
    wrap.id = idAttr;
    wrap.className = "klv-ui-mode-top";
    wrap.innerHTML = `
      <div class="klv-ui-mode-head">
        <span>${labelText}</span>
        <small>${curMode === "stitch" ? "Obsidian Minimal" : "Классика Клевера"}</small>
      </div>
      <div class="klv-ui-seg" data-mode="${curMode}" role="group" aria-label="Стиль интерфейса">
        <span class="klv-ui-seg-thumb" aria-hidden="true"></span>
        <button type="button" data-ui-mode="classic" aria-pressed="${curMode === "classic"}">Классический</button>
        <button type="button" data-ui-mode="stitch" aria-pressed="${curMode === "stitch"}">Новый</button>
      </div>`;
    wrap.querySelectorAll(".klv-ui-seg button[data-ui-mode]").forEach(btn => {
      btn.onclick = () => {
        const next = setUiMode(btn.dataset.uiMode);
        playSound(next === "stitch" ? "toggleOn" : "toggleOff");
        document.querySelectorAll(".klv-ui-mode-top small").forEach(sm => {
          sm.textContent = next === "stitch" ? "Obsidian Minimal" : "Классика Клевера";
        });
      };
    });
    return wrap;
  }

  function classifySettingHeading(title) {
    for (const c of SETTINGS_CATS) {
      if (c.rx.test(title)) return c.key;
    }
    return "general";
  }

  function organizeSettingsWorkspace(panelEl, body) {
    if (body.querySelector(".klv-ws-shell")) return;
    wsOrganizing = true;
    try {
      const children = Array.from(body.childNodes).filter(n => n.nodeType === 1);
      if (!children.length) return;

      // Group real DOM nodes under each H3 without cloning or detaching listeners
      const buckets = {};
      for (const c of SETTINGS_CATS) buckets[c.key] = [];
      let curCard = null;
      let curCat = "general";

      const flush = () => {
        if (curCard && curCard.childNodes.length) {
          buckets[curCat].push(curCard);
        }
        curCard = null;
      };

      for (const el of children) {
        if (el.id === "klvUiModeSettings" || el.classList?.contains("klv-ws-topbar")) continue;
        if (el.tagName === "H3") {
          flush();
          curCat = classifySettingHeading(el.textContent || "");
          curCard = document.createElement("section");
          curCard.className = "klv-ws-card";
          curCard.dataset.wsTitle = (el.textContent || "").toLowerCase();
          curCard.dataset.wsCat = curCat;
          curCard.appendChild(el);
        } else {
          if (!curCard) {
            curCard = document.createElement("section");
            curCard.className = "klv-ws-card";
            curCard.dataset.wsTitle = "";
            curCard.dataset.wsCat = curCat;
          }
          curCard.appendChild(el);
        }
      }
      flush();

      // Build compact top bar: Search + Классический / Новый switcher
      const topbar = document.createElement("div");
      topbar.className = "klv-ws-topbar";
      const searchWrap = document.createElement("div");
      searchWrap.className = "klv-ws-search-wrap";
      const searchInput = document.createElement("input");
      searchInput.type = "search";
      searchInput.className = "klv-ws-search";
      searchInput.placeholder = "Поиск по настройкам...";
      searchInput.setAttribute("aria-label", "Поиск по настройкам");
      searchWrap.appendChild(searchInput);
      const modeCard = buildUiModeCard("klvUiModeSettings", "Стиль интерфейса");
      topbar.append(searchWrap, modeCard);

      // Build 2-pane shell: Left pill navigation + Right Bento 2-column grid
      const shell = document.createElement("div");
      shell.className = "klv-ws-shell";

      const nav = document.createElement("nav");
      nav.className = "klv-ws-nav";
      nav.setAttribute("aria-label", "Категории настроек");

      const main = document.createElement("div");
      main.className = "klv-ws-main";

      const availableCats = SETTINGS_CATS.filter(c => buckets[c.key].length > 0);
      if (!availableCats.some(c => c.key === activeSettingsCat)) {
        activeSettingsCat = availableCats[0]?.key || "general";
      }

      const applyFilter = () => {
        const q = searchInput.value.trim().toLowerCase();
        main.querySelectorAll(".klv-ws-card").forEach(card => {
          if (q) {
            const text = (card.textContent || "").toLowerCase();
            card.hidden = !text.includes(q);
          } else {
            card.hidden = card.dataset.wsCat !== activeSettingsCat;
          }
        });
        nav.querySelectorAll("button[data-ws-cat]").forEach(btn => {
          btn.setAttribute("aria-pressed", String(!q && btn.dataset.wsCat === activeSettingsCat));
        });
      };

      for (const c of availableCats) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.wsCat = c.key;
        btn.innerHTML = `<span>${c.label}</span><small>${buckets[c.key].length}</small>`;
        btn.onclick = () => {
          activeSettingsCat = c.key;
          searchInput.value = "";
          applyFilter();
        };
        nav.appendChild(btn);
        for (const card of buckets[c.key]) main.appendChild(card);
      }

      searchInput.addEventListener("input", applyFilter);
      shell.append(nav, main);
      body.append(topbar, shell);
      applyFilter();
    } finally {
      wsOrganizing = false;
    }
  }

  function renderEffectsBox(container) {
    const calmOn = !!(window.kleverCalm?.isOn?.());
    const winterSitesOn = localStorage.getItem("klever.winterSites") !== "0";
    container.innerHTML = `
      <div class="k301-sound-box">
        <label class="ksh-switch-label ksh-row-switch" for="k301FxCalm">
          <span>Спокойный режим</span>
          <input type="checkbox" id="k301FxCalm" ${calmOn ? "checked" : ""}>
        </label>
        <label class="ksh-switch-label ksh-row-switch" for="k301FxWinSites">
          <span>Зимние эффекты на сайтах</span>
          <input type="checkbox" id="k301FxWinSites" ${winterSitesOn ? "checked" : ""}>
        </label>
        <label class="ksh-switch-label ksh-row-switch" for="k301FxSnd">
          <span>Звуки интерфейса</span>
          <input type="checkbox" id="k301FxSnd" ${soundCfg.enabled ? "checked" : ""}>
        </label>
        <div class="ksh-row">
          <label for="k301FxVol">Громкость</label>
          <input type="range" id="k301FxVol" min="0" max="1" step="0.05" value="${soundCfg.volume}">
          <span class="ksh-val" id="k301FxVolV">${Math.round(soundCfg.volume * 100)}%</span>
        </div>
        <div class="k301-sound-packs" role="group" aria-label="Пак звуков">
          ${Object.keys(PACKS).map(pk =>
            `<button type="button" class="ksh-btn ${soundCfg.pack === pk ? "active" : ""}" data-k301-fxp="${pk}">${SOUND_LABELS[pk] || pk}</button>`
          ).join("")}
        </div>
        <div class="ksh-actions">
          <button type="button" class="ksh-btn ksh-reset-btn" id="k301FxReset">Сбросить визуальные эффекты</button>
        </div>
      </div>`;

    container.querySelector("#k301FxCalm")?.addEventListener("change", e => {
      if (window.kleverCalm?.set) window.kleverCalm.set(e.target.checked);
      else document.body.classList.toggle("klv-calm", e.target.checked);
    });
    container.querySelector("#k301FxWinSites")?.addEventListener("change", e => {
      try { localStorage.setItem("klever.winterSites", e.target.checked ? "1" : "0"); } catch {}
      const isWinter = document.body?.dataset?.theme === "winter";
      sendSafe("winterSiteTheme", { active: isWinter, enabled: e.target.checked });
    });
    container.querySelector("#k301FxSnd")?.addEventListener("change", e => {
      if (!!e.target.checked !== !!soundCfg.enabled) window.kleverSounds.toggle();
    });
    container.querySelector("#k301FxVol")?.addEventListener("input", e => {
      window.kleverSounds.setVolume(e.target.value);
      const v = container.querySelector("#k301FxVolV");
      if (v) v.textContent = Math.round(Number(e.target.value) * 100) + "%";
    });
    container.querySelectorAll("[data-k301-fxp]").forEach(btn => {
      btn.onclick = () => {
        window.kleverSounds.setPack(btn.dataset.k301Fxp);
        renderEffectsBox(container);
      };
    });
    container.querySelector("#k301FxReset")?.addEventListener("click", () => {
      if (window.kleverCalm?.set) window.kleverCalm.set(false);
      else document.body.classList.remove("klv-calm");
      if (window.kleverShaders?.resetAll) window.kleverShaders.resetAll();
      soundCfg.enabled = true;
      soundCfg.pack = "soft";
      soundCfg.volume = 0.35;
      saveSoundCfg();
      playSound("success");
      renderEffectsBox(container);
    });
  }

  function mountIntoAppearancePanel() {
    if (wsOrganizing) return;
    const panelEl = document.getElementById("panel");
    if (!panelEl || panelEl.hidden) return;
    const head = panelEl.querySelector("h2, .panelHead, header");
    const headText = head ? (head.textContent || "") : "";
    const isAppearance = /Оформление/i.test(headText);
    const isSettings = /Настройки/i.test(headText);
    const body = panelEl.querySelector("#content") || panelEl;

    panelEl.classList.toggle("klv-wide-panel", isAppearance || isSettings);

    // 1. Settings: non-destructive 2-pane tabbed Bento workspace + search + top UI mode switcher
    if (isSettings) {
      activeAppearanceExtra = "";
      organizeSettingsWorkspace(panelEl, body);
      return;
    }

    if (!isAppearance) return;

    wsOrganizing = true;
    try {
      // 2. Appearance Studio: top UI mode switcher right above the section tabs
      if (!body.querySelector("#klvUiModeAppearance")) {
        body.prepend(buildUiModeCard("klvUiModeAppearance", "Стиль интерфейса"));
      }

      const secBar = body.querySelector(".sections");
      if (secBar && !secBar.querySelector('[data-klv-extra="shaders"]')) {
        const mkTab = (key, lbl) => {
          const b = document.createElement("button");
          b.type = "button";
          b.dataset.klvExtra = key;
          b.textContent = lbl;
          b.setAttribute("aria-pressed", String(activeAppearanceExtra === key));
          b.onclick = e => {
            e.stopPropagation();
            activeAppearanceExtra = key;
            mountIntoAppearancePanel();
          };
          return b;
        };
        secBar.append(mkTab("shaders", "Шейдеры"), mkTab("fx", "Эффекты и звук"));
        secBar.querySelectorAll('[data-key="section"]').forEach(nb => {
          nb.addEventListener("click", () => { activeAppearanceExtra = ""; });
        });
      }

      if (secBar) {
        secBar.querySelectorAll("[data-klv-extra]").forEach(b => {
          b.setAttribute("aria-pressed", String(activeAppearanceExtra === b.dataset.klvExtra));
        });
        if (activeAppearanceExtra) {
          secBar.querySelectorAll('[data-key="section"]').forEach(nb => nb.setAttribute("aria-pressed", "false"));
        }
      }

      const extraHostId = "klvV301ExtraView";
      let extraHost = body.querySelector("#" + extraHostId);

      // Hide/show native section nodes cleanly when viewing Шейдеры or Эффекты и звук
      const hideNative = !!activeAppearanceExtra;
      for (const ch of Array.from(body.children)) {
        if (ch.id === "klvUiModeAppearance" || ch.classList?.contains("sections") || ch.classList?.contains("switcher") || ch.id === extraHostId) continue;
        if (hideNative) {
          if (!ch.dataset.klvOrigDisplay) ch.dataset.klvOrigDisplay = ch.style.display || "__empty__";
          ch.style.display = "none";
        } else if (ch.dataset.klvOrigDisplay) {
          ch.style.display = ch.dataset.klvOrigDisplay === "__empty__" ? "" : ch.dataset.klvOrigDisplay;
          delete ch.dataset.klvOrigDisplay;
        }
      }

      if (activeAppearanceExtra) {
        body.querySelector("#klvV301SectionMount")?.remove();
        if (!extraHost) {
          extraHost = document.createElement("div");
          extraHost.id = extraHostId;
          body.appendChild(extraHost);
        }
        if (extraHost.dataset.extra !== activeAppearanceExtra) {
          extraHost.dataset.extra = activeAppearanceExtra;
          if (activeAppearanceExtra === "shaders" && window.kleverShaders?.mountStudioInline) {
            window.kleverShaders.mountStudioInline(extraHost);
          } else if (activeAppearanceExtra === "fx") {
            renderEffectsBox(extraHost);
          }
        }
        return;
      }

      if (extraHost) extraHost.remove();

      const activeSecBtn = body.querySelector('[data-key="section"][aria-pressed="true"], .sections button[aria-pressed="true"]');
      const secKey = activeSecBtn?.dataset?.value || "themes";
      const existing = body.querySelector("#klvV301SectionMount");
      if (existing && existing.dataset.sec === secKey) return;
      if (existing) existing.remove();

      const host = document.createElement("div");
      host.id = "klvV301SectionMount";
      host.dataset.sec = secKey;

      if (secKey === "themes") {
        // Keep Темы clean & scannable: global themes grid + compact secondary palettes ONLY
        const renderPalettes = () => {
          const cur = window.kleverThemesV301.current();
          host.innerHTML = `
            <h3>Дополнительные палитры</h3>
            <div class="k301-inline-themes" role="group" aria-label="Дополнительные палитры">
              ${THEMES.map(([id, label]) =>
                `<button type="button" class="k301-swatch-btn ${cur === id ? "active" : ""}" data-k301-ith="${id}">
                  <span class="k301-swatch-dot" style="background:${THEME_SWATCHES[id] || "#aaffd8"}"></span>
                  <span>${label}</span>
                </button>`
              ).join("")}
            </div>`;
          host.querySelectorAll("[data-k301-ith]").forEach(btn => {
            btn.onclick = () => {
              applyKTheme(btn.dataset.k301Ith);
              playSound("success");
              renderPalettes();
            };
          });
        };
        renderPalettes();
        body.appendChild(host);
      } else if (secKey === "walls") {
        const h = document.createElement("h3");
        h.textContent = "Быстрый выбор шейдера";
        const box = document.createElement("div");
        host.append(h, box);
        body.appendChild(host);
        if (window.kleverShaders?.mountInline) window.kleverShaders.mountInline(box);
      } else if (secKey === "clock") {
        host.innerHTML = `
          <h3>Кастомные виджеты</h3>
          <button type="button" class="k301-inline-row" data-k301-open-cw="1">
            <span>Редактор виджетов (HTML / CSS / JS)</span>
            <span style="opacity:.65">Открыть</span>
          </button>`;
        host.querySelector("[data-k301-open-cw]")?.addEventListener("click", () => openStudioModal("widgets"));
        body.appendChild(host);
      }
    } finally {
      wsOrganizing = false;
    }
  }

  function boot() {
    try {
      const savedTheme = localStorage.getItem(THEME_KEY);
      if (savedTheme) applyKTheme(savedTheme);
    } catch {}
    const panelEl = document.getElementById("panel");
    if (panelEl && typeof MutationObserver === "function") {
      new MutationObserver(() => mountIntoAppearancePanel()).observe(panelEl, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    }
    setTimeout(() => {
      sendSafe("v301Widgets", { action: "get" });
      sendSafe("defaultBrowser", { action: "status" });
      mountIntoAppearancePanel();
    }, 800);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
