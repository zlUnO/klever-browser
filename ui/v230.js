/* Klever v2.3.0 Mega Suite — Modular Client Runtime (no eval, safe DOM) */
(() => {
  "use strict";

  const THEMES = [
    ["winter", "Зимняя сказка", "#7ce2ff"],
    ["sakura", "Сакура", "#ff9ec4"],
    ["rain", "Дождь", "#64b5f6"],
    ["autumn", "Осень", "#f5a65b"],
    ["nordic", "Nordic", "#88c0d0"],
    ["tokyo-night", "Tokyo Night", "#7aa2f7"],
    ["midnight-glass", "Midnight Glass", "#a78bfa"],
    ["slate-minimal", "Slate Minimal", "#94a3b8"],
    ["desert-dusk", "Desert Dusk", "#e8a87c"],
    ["deep-forest", "Deep Forest", "#52b788"],
    ["monolith", "Monolith", "#e4e4e7"],
    ["ocean-depth", "Ocean Depth", "#2ec4b6"],
    ["amber-lounge", "Amber Lounge", "#f4b942"],
    ["aurora-dark", "Aurora Dark", "#48e5c2"]
  ];

  const state = {
    activeThemeV230: "winter",
    ambientMuted: true,
    spotlightBorder: true,
    cursorTrail: false,
    streamerMode: false,
    gameMode: false,
    crtWarp: false,
    xray3d: false,
    ghostMode: false,
    alwaysOnTop: false,
    weatherCity: "Moscow"
  };

  const sendV230 = (payload) => {
    try {
      if (typeof send === "function") send("v230", payload);
      else window.chrome?.webview?.postMessage({ type: "v230", arg: payload });
    } catch { }
  };

  // --- Ambient Audio (procedural Web Audio rain/lofi whisper, zero external assets) ---
  let audioCtx = null;
  let noiseNode = null;
  function setAmbient(muted) {
    state.ambientMuted = !!muted;
    const chk = document.getElementById("v230AmbientChk");
    if (chk) chk.checked = !state.ambientMuted;
    if (state.ambientMuted) {
      try { noiseNode?.stop(); } catch { }
      noiseNode = null;
      return;
    }
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const len = audioCtx.sampleRate * 2;
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * 0.025;
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 520;
      src.connect(filter);
      filter.connect(audioCtx.destination);
      src.start();
      noiseNode = src;
    } catch { }
  }

  function ensureAmbientToggle() {
    if (document.getElementById("v230AmbientBar")) return;
    const bar = document.createElement("label");
    bar.id = "v230AmbientBar";
    bar.title = "Фоновый эмбиент (вкл/выкл)";
    bar.innerHTML = `<input id="v230AmbientChk" type="checkbox" ${state.ambientMuted ? "" : "checked"} /><span>Эмбиент</span>`;
    bar.querySelector("input").addEventListener("change", (e) => {
      setAmbient(!e.target.checked);
      sendV230({ action: "setState", ambientMuted: state.ambientMuted });
    });
    document.body.appendChild(bar);
  }

  // --- Spotlight Border & Optional Cursor Trail ---
  let lastTrailTs = 0;
  document.addEventListener("pointermove", (e) => {
    if (state.spotlightBorder && !state.gameMode) {
      document.documentElement.style.setProperty("--v230-spot-x", e.clientX + "px");
      document.documentElement.style.setProperty("--v230-spot-y", e.clientY + "px");
    }
    if (state.cursorTrail && !state.gameMode) {
      const now = performance.now();
      if (now - lastTrailTs > 28) {
        lastTrailTs = now;
        const dot = document.createElement("div");
        dot.className = "v230-trail-dot";
        dot.style.left = e.clientX + "px";
        dot.style.top = e.clientY + "px";
        document.body.appendChild(dot);
        requestAnimationFrame(() => {
          dot.style.opacity = "0";
          dot.style.transform = "translate(-50%, -50%) scale(0.2)";
        });
        setTimeout(() => dot.remove(), 360);
      }
    }
  }, { passive: true });

  // --- Game / Battery Mode FPS & Frame Time Meter ---
  let fpsRaf = 0;
  let fpsFrames = 0;
  let fpsLast = 0;
  function updateFpsMeter() {
    let meter = document.getElementById("v230FpsMeter");
    if (!meter) {
      meter = document.createElement("div");
      meter.id = "v230FpsMeter";
      meter.hidden = true;
      document.body.appendChild(meter);
    }
    meter.hidden = !state.gameMode;
    if (!state.gameMode) {
      if (fpsRaf) cancelAnimationFrame(fpsRaf);
      fpsRaf = 0;
      return;
    }
    fpsFrames = 0;
    fpsLast = performance.now();
    const tick = (now) => {
      if (!state.gameMode) return;
      fpsFrames++;
      const dt = now - fpsLast;
      if (dt >= 500) {
        const fps = Math.round((fpsFrames * 1000) / dt);
        const ms = (dt / Math.max(1, fpsFrames)).toFixed(1);
        meter.textContent = `${fps} FPS · ${ms} ms`;
        fpsFrames = 0;
        fpsLast = now;
      }
      fpsRaf = requestAnimationFrame(tick);
    };
    fpsRaf = requestAnimationFrame(tick);
  }

  // --- Whiteboard Canvas Overlay ---
  function toggleWhiteboard() {
    let cv = document.getElementById("v230Whiteboard");
    if (!cv) {
      cv = document.createElement("canvas");
      cv.id = "v230Whiteboard";
      cv.hidden = true;
      document.body.appendChild(cv);
      let drawing = false;
      const ctx = cv.getContext("2d");
      cv.addEventListener("pointerdown", (e) => {
        drawing = true;
        ctx.strokeStyle = "#7ce2ff";
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(e.clientX, e.clientY);
      });
      cv.addEventListener("pointermove", (e) => {
        if (!drawing) return;
        ctx.lineTo(e.clientX, e.clientY);
        ctx.stroke();
      });
      window.addEventListener("pointerup", () => { drawing = false; });
      cv.addEventListener("dblclick", () => { cv.hidden = true; });
    }
    cv.width = window.innerWidth;
    cv.height = window.innerHeight;
    cv.hidden = !cv.hidden;
  }

  // --- Mind-Map Tabs Canvas Overlay ---
  function toggleMindMap() {
    let cv = document.getElementById("v230MindMap");
    if (!cv) {
      cv = document.createElement("canvas");
      cv.id = "v230MindMap";
      cv.hidden = true;
      cv.addEventListener("click", () => { cv.hidden = true; });
      document.body.appendChild(cv);
    }
    cv.width = window.innerWidth;
    cv.height = window.innerHeight;
    cv.hidden = !cv.hidden;
    if (!cv.hidden) {
      const ctx = cv.getContext("2d");
      ctx.clearRect(0, 0, cv.width, cv.height);
      const nodes = [...document.querySelectorAll(".tab")].slice(0, 12);
      const cx = cv.width / 2, cy = cv.height / 2;
      const r = Math.min(cv.width, cv.height) * 0.32;
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      nodes.forEach((el, i) => {
        const angle = (i / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        ctx.strokeStyle = "rgba(124,226,255,0.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.fillStyle = "#152338";
        ctx.beginPath();
        ctx.arc(x, y, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#eef2f8";
        ctx.fillText((el.textContent || "Tab").trim().slice(0, 10), x, y + 4);
      });
      ctx.fillStyle = "#7ce2ff";
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0b1220";
      ctx.fillText("Клевер", cx, cy + 4);
    }
  }

  // --- Drag Shelf ---
  function ensureDragShelf() {
    let shelf = document.getElementById("v230DragShelf");
    if (shelf) return shelf;
    shelf = document.createElement("div");
    shelf.id = "v230DragShelf";
    shelf.hidden = true;
    document.body.appendChild(shelf);
    return shelf;
  }
  document.addEventListener("drop", (e) => {
    const txt = e.dataTransfer?.getData("text/plain");
    if (txt && e.shiftKey) {
      e.preventDefault();
      const shelf = ensureDragShelf();
      shelf.hidden = false;
      const chip = document.createElement("span");
      chip.className = "v230-shelf-chip";
      chip.textContent = txt.slice(0, 40);
      shelf.appendChild(chip);
    }
  });

  // --- Glance (Shift+Click link preview card) ---
  function openGlance(url) {
    let card = document.getElementById("v230GlanceCard");
    if (!card) {
      card = document.createElement("div");
      card.id = "v230GlanceCard";
      card.hidden = true;
      card.innerHTML = `<header><span id="v230GlanceTitle">Glance</span><button type="button" class="v230-pill" id="v230GlanceClose">×</button></header><iframe sandbox="allow-scripts allow-same-origin"></iframe>`;
      card.querySelector("#v230GlanceClose").addEventListener("click", () => { card.hidden = true; });
      document.body.appendChild(card);
    }
    card.querySelector("#v230GlanceTitle").textContent = url.slice(0, 48);
    card.querySelector("iframe").src = url;
    card.hidden = false;
  }
  document.addEventListener("click", (e) => {
    const a = e.target?.closest?.("a[href]");
    if (a && e.shiftKey && /^https?:/i.test(a.href)) {
      e.preventDefault();
      openGlance(a.href);
    }
  });

  // --- Local Voice Control (RU/EN Web Speech API) ---
  function startVoiceControl() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    try {
      const rec = new SR();
      rec.lang = "ru-RU";
      rec.interimResults = false;
      rec.onresult = (ev) => {
        const phrase = (ev.results?.[0]?.[0]?.transcript || "").toLowerCase();
        if (phrase.includes("зим") || phrase.includes("winter")) applyTheme("winter");
        else if (phrase.includes("сакур") || phrase.includes("sakura")) applyTheme("sakura");
        else if (phrase.includes("вниз") || phrase.includes("down")) window.scrollBy({ top: 480, behavior: "smooth" });
        else if (phrase.includes("вверх") || phrase.includes("up")) window.scrollBy({ top: -480, behavior: "smooth" });
      };
      rec.start();
    } catch { }
  }

  // --- Apply Visual Flags ---
  function applyVisualFlags() {
    document.body.dataset.v230Theme = state.activeThemeV230 || "winter";
    document.body.classList.toggle("v230-spotlight", !!state.spotlightBorder);
    document.body.classList.toggle("v230-streamer", !!state.streamerMode);
    document.body.classList.toggle("v230-crt", !!state.crtWarp);
    document.body.classList.toggle("v230-xray", !!state.xray3d);
    updateFpsMeter();
  }

  function applyTheme(id) {
    state.activeThemeV230 = id;
    applyVisualFlags();
    sendV230({ action: "setState", activeThemeV230: id });
  }

  // --- v2.3.0 Hub Modal ---
  function toggleHubModal() {
    let modal = document.getElementById("v230HubModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "v230HubModal";
      modal.hidden = true;
      const themeBtns = THEMES.map(([id, label]) => `<button type="button" class="v230-pill" data-v230-theme="${id}">${label}</button>`).join("");
      modal.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <strong style="font-size:15px">Клевер v2.3.0 · Центр функций</strong>
          <button type="button" class="v230-pill" id="v230HubClose">×</button>
        </div>
        <div style="font-size:12px;opacity:.7;margin-bottom:6px">Атмосферные темы (14)</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">${themeBtns}</div>
        <div class="v230-grid">
          <button type="button" class="v230-pill" data-v230-toggle="streamerMode">Streamer Blur</button>
          <button type="button" class="v230-pill" data-v230-toggle="gameMode">Game Mode + FPS</button>
          <button type="button" class="v230-pill" data-v230-toggle="ghostMode">Ghost Window</button>
          <button type="button" class="v230-pill" data-v230-toggle="alwaysOnTop">Always-on-Top</button>
          <button type="button" class="v230-pill" data-v230-toggle="spotlightBorder">Spotlight Border</button>
          <button type="button" class="v230-pill" data-v230-toggle="cursorTrail">Cursor Trail</button>
          <button type="button" class="v230-pill" data-v230-toggle="crtWarp">CRT / Warp</button>
          <button type="button" class="v230-pill" data-v230-toggle="xray3d">3D X-Ray</button>
          <button type="button" class="v230-pill" id="v230BtnMindMap">Mind-Map вкладок</button>
          <button type="button" class="v230-pill" id="v230BtnWhiteboard">Whiteboard</button>
          <button type="button" class="v230-pill" id="v230BtnVoice">Голос (RU/EN)</button>
          <button type="button" class="v230-pill" id="v230BtnWeather">Обновить погоду</button>
        </div>`;
      modal.querySelector("#v230HubClose").addEventListener("click", () => { modal.hidden = true; });
      modal.querySelectorAll("[data-v230-theme]").forEach((btn) => {
        btn.addEventListener("click", () => applyTheme(btn.dataset.v230Theme));
      });
      modal.querySelectorAll("[data-v230-toggle]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const k = btn.dataset.v230Toggle;
          state[k] = !state[k];
          btn.classList.toggle("on", !!state[k]);
          applyVisualFlags();
          sendV230({ action: "setState", [k]: state[k] });
        });
      });
      modal.querySelector("#v230BtnMindMap").addEventListener("click", () => { modal.hidden = true; toggleMindMap(); });
      modal.querySelector("#v230BtnWhiteboard").addEventListener("click", () => { modal.hidden = true; toggleWhiteboard(); });
      modal.querySelector("#v230BtnVoice").addEventListener("click", startVoiceControl);
      modal.querySelector("#v230BtnWeather").addEventListener("click", () => sendV230({ action: "refreshWeather", city: state.weatherCity }));
      document.body.appendChild(modal);
    }
    modal.hidden = !modal.hidden;
  }

  // --- Global Hotkeys (Ctrl+Alt+...) ---
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      ["v230HubModal", "v230Whiteboard", "v230MindMap", "v230GlanceCard"].forEach((id) => {
        const el = document.getElementById(id);
        if (el && !el.hidden) el.hidden = true;
      });
      return;
    }
    if (!e.ctrlKey || !e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "k") { e.preventDefault(); toggleHubModal(); }
    else if (k === "w") { e.preventDefault(); toggleWhiteboard(); }
    else if (k === "m") { e.preventDefault(); toggleMindMap(); }
    else if (k === "x") { e.preventDefault(); state.xray3d = !state.xray3d; applyVisualFlags(); }
    else if (k === "s") { e.preventDefault(); state.streamerMode = !state.streamerMode; applyVisualFlags(); sendV230({ action: "setState", streamerMode: state.streamerMode }); }
    else if (k === "g") { e.preventDefault(); state.ghostMode = !state.ghostMode; sendV230({ action: "setState", ghostMode: state.ghostMode }); }
    else if (k === "p") { e.preventDefault(); state.gameMode = !state.gameMode; applyVisualFlags(); sendV230({ action: "setState", gameMode: state.gameMode }); }
    else if (k === "v") { e.preventDefault(); startVoiceControl(); }
  });

  window.addEventListener("DOMContentLoaded", () => {
    applyVisualFlags();
    ensureAmbientToggle();
    sendV230({ action: "getState" });
  });
})();
