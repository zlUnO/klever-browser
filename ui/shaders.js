// Klever v3.2.0 — Real-time WebGL Fragment Shaders Studio (8 interactive GPU shaders, per-shader settings)
(function () {
  "use strict";

  const KEY = "klever.shaders.v320";
  const LEGACY_KEY = "klever.shaders.v310";

  const TINTS = {
    arctic:  { rgb: [0.24, 0.84, 1.00], label: "Арктика",  hex: "#3dd6ff" },
    emerald: { rgb: [0.20, 0.90, 0.62], label: "Изумруд",  hex: "#33e69e" },
    violet:  { rgb: [0.68, 0.50, 1.00], label: "Аметист",  hex: "#ad80ff" },
    gold:    { rgb: [1.00, 0.76, 0.34], label: "Золото",   hex: "#ffc257" },
    rose:    { rgb: [1.00, 0.48, 0.72], label: "Роза",     hex: "#ff7ab8" }
  };

  const PRESETS = [
    ["aurora",    "Северное сияние"],
    ["blizzard",  "Метель"],
    ["frost",     "Морозные узоры"],
    ["starlight", "Туманность"],
    ["caustics",  "Ледяные каустики"],
    ["hearth",    "Угли камина"],
    ["moonmist",  "Лунный туман"],
    ["prism",     "Арктик-призма"]
  ];

  const PRESET_DEFAULTS = {
    aurora:    { opacity: 0.72, speed: 1.00, scale: 1.00, wind: 0.25, interactive: true, tint: "arctic" },
    blizzard:  { opacity: 0.68, speed: 1.05, scale: 1.05, wind: 0.45, interactive: true, tint: "arctic" },
    frost:     { opacity: 0.62, speed: 0.85, scale: 1.10, wind: 0.20, interactive: true, tint: "arctic" },
    starlight: { opacity: 0.78, speed: 0.90, scale: 1.00, wind: 0.15, interactive: true, tint: "violet" },
    caustics:  { opacity: 0.64, speed: 1.00, scale: 1.00, wind: 0.30, interactive: true, tint: "emerald" },
    hearth:    { opacity: 0.72, speed: 1.00, scale: 1.00, wind: 0.20, interactive: true, tint: "gold" },
    moonmist:  { opacity: 0.66, speed: 0.80, scale: 1.00, wind: 0.25, interactive: true, tint: "violet" },
    prism:     { opacity: 0.58, speed: 0.95, scale: 1.00, wind: 0.20, interactive: true, tint: "rose" }
  };

  function defaultFor(id) {
    return Object.assign({ enabled: true }, PRESET_DEFAULTS[id] || PRESET_DEFAULTS.aurora);
  }

  function makeInitialCfg() {
    const perShader = {};
    for (const [id] of PRESETS) perShader[id] = defaultFor(id);
    return { enabled: true, preset: "aurora", perShader };
  }

  function sanitizeShaderCfg(id, raw) {
    const base = defaultFor(id);
    if (!raw || typeof raw !== "object") return base;
    const clamp = (v, lo, hi, fb) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb;
    };
    return {
      enabled: typeof raw.enabled === "boolean" ? raw.enabled : true,
      opacity: clamp(raw.opacity, 0, 1, base.opacity),
      speed: clamp(raw.speed, 0.1, 2.5, base.speed),
      scale: clamp(raw.scale, 0.5, 2.0, base.scale),
      wind: clamp(raw.wind, -1, 1, base.wind),
      interactive: typeof raw.interactive === "boolean" ? raw.interactive : base.interactive,
      tint: TINTS[raw.tint] ? raw.tint : base.tint
    };
  }

  let cfg = makeInitialCfg();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved && typeof saved === "object") {
      if (typeof saved.enabled === "boolean") cfg.enabled = saved.enabled;
      if (typeof saved.preset === "string" && PRESET_DEFAULTS[saved.preset]) cfg.preset = saved.preset;
      if (saved.perShader && typeof saved.perShader === "object") {
        for (const [id] of PRESETS) {
          cfg.perShader[id] = sanitizeShaderCfg(id, saved.perShader[id]);
        }
      }
    } else {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || "null");
      if (legacy && typeof legacy === "object") {
        if (typeof legacy.enabled === "boolean") cfg.enabled = legacy.enabled;
        if (typeof legacy.preset === "string" && PRESET_DEFAULTS[legacy.preset]) {
          cfg.preset = legacy.preset;
          cfg.perShader[legacy.preset] = sanitizeShaderCfg(legacy.preset, legacy);
        }
      }
    }
  } catch {}

  function activeCfg() {
    if (!cfg.perShader[cfg.preset]) cfg.perShader[cfg.preset] = defaultFor(cfg.preset);
    return cfg.perShader[cfg.preset];
  }

  function saveCfg() {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {}
  }

  const VERT = `attribute vec2 aPos;void main(){gl_Position=vec4(aPos,0.0,1.0);}`;

  const COMMON = `
    precision mediump float;
    uniform vec2 uRes;
    uniform float uTime;
    uniform vec2 uMouse;
    uniform vec2 uClick;
    uniform float uClickTime;
    uniform float uScale;
    uniform float uWind;
    uniform vec3 uTint;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);
      f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);
    }
    float fbm(vec2 p){
      float v=0.0,a=0.5;
      for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(17.1,31.7);a*=0.5;}
      return v;
    }
    float ripple(vec2 uv){
      float age=uTime-uClickTime;
      if(age<0.0||age>2.4)return 0.0;
      float d=length(uv-uClick);
      return exp(-abs(d-age*0.42)*28.0)*exp(-age*1.4);
    }
  `;

  const FRAGS = {
    aurora: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 m=(uMouse-0.5)*0.18;
      vec2 p=(uv-0.5+m)*vec2(uRes.x/uRes.y,1.0)*uScale;
      float t=uTime*0.35;
      float w1=sin(p.x*2.4+t+fbm(vec2(p.x*1.6+uWind*t,t*0.6))*2.4)*0.18;
      float band1=exp(-abs(uv.y-0.66-w1)*7.5);
      float w2=cos(p.x*1.9-t*0.8+fbm(vec2(p.x*1.2-t*0.2,t*0.5))*2.0)*0.2;
      float band2=exp(-abs(uv.y-0.54-w2)*8.5);
      float stars=smoothstep(0.996,1.0,hash(floor(gl_FragCoord.xy/2.0)))*(0.5+0.5*sin(uTime*2.0+p.x*20.0));
      vec3 sky=mix(vec3(0.02,0.05,0.12),vec3(0.05,0.11,0.20),1.0-uv.y);
      vec3 col=sky+uTint*band1*0.68+vec3(0.45,0.32,0.95)*band2*0.44+vec3(stars*0.85)+uTint*ripple(uv)*0.6;
      gl_FragColor=vec4(col,1.0);
    }`,
    blizzard: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      float t=uTime;
      vec3 col=mix(vec3(0.03,0.06,0.13),vec3(0.08,0.15,0.26),1.0-uv.y);
      for(int i=0;i<3;i++){
        float fi=float(i+1);
        vec2 p=uv*vec2(uRes.x/uRes.y,1.0)*(8.0*fi*uScale);
        p.x-=t*uWind*(1.6+fi*0.7)+(uMouse.x-0.5)*fi*0.8;
        p.y+=t*(0.8+fi*0.55);
        vec2 id=floor(p),f=fract(p)-0.5;
        float h=hash(id+fi*19.3);
        vec2 o=(vec2(h,fract(h*13.7))-0.5)*0.55;
        float d=length(f-o);
        float s=smoothstep(0.11,0.02,d)*(0.45+0.35*h);
        col+=mix(vec3(0.9,0.96,1.0),uTint,0.3)*s;
      }
      col+=uTint*ripple(uv)*0.55;
      gl_FragColor=vec4(col,1.0);
    }`,
    frost: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 p=(uv-0.5)*vec2(uRes.x/uRes.y,1.0)*3.2*uScale+(uMouse-0.5)*0.6;
      float t=uTime*0.18;
      float n1=fbm(p+t*0.3);
      float n2=fbm(p*1.9-n1*1.4+vec2(uWind*t,-t*0.2));
      float crystal=pow(max(0.0,1.0-abs(n2*2.0-1.0)),3.0);
      vec3 col=vec3(0.03,0.06,0.12)+uTint*crystal*0.62+vec3(0.85,0.95,1.0)*smoothstep(0.75,1.0,crystal)*0.45+uTint*ripple(uv)*0.5;
      gl_FragColor=vec4(col,1.0);
    }`,
    starlight: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 p=(uv-0.5+(uMouse-0.5)*0.15)*vec2(uRes.x/uRes.y,1.0)*2.6*uScale;
      float t=uTime*0.12;
      float neb=fbm(p+vec2(t*uWind,t));
      float neb2=fbm(p*1.8-neb*1.5-t*0.5);
      float s=smoothstep(0.994,1.0,hash(floor(gl_FragCoord.xy/1.5)))*(0.45+0.55*sin(uTime*1.8+neb*18.0));
      vec3 col=vec3(0.02,0.03,0.09)+uTint*pow(max(0.0,neb),1.8)*0.46+vec3(0.65,0.38,0.95)*pow(max(0.0,neb2),2.2)*0.44+vec3(s)+uTint*ripple(uv)*0.5;
      gl_FragColor=vec4(col,1.0);
    }`,
    caustics: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 p=uv*vec2(uRes.x/uRes.y,1.0)*4.2*uScale+(uMouse-0.5)*0.8;
      float t=uTime*0.45;
      float c=sin(p.x+sin(p.y+t))+cos(p.y+cos(p.x-t*0.8+uWind*t));
      float k=pow(abs(sin(c*1.4)),5.0);
      vec3 col=vec3(0.02,0.07,0.14)+uTint*k*0.66+uTint*ripple(uv)*0.5;
      gl_FragColor=vec4(col,1.0);
    }`,
    hearth: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 p=(uv-vec2(0.5,0.0))*vec2(uRes.x/uRes.y,1.0)*3.0*uScale;
      float t=uTime*0.55;
      float glow=exp(-length(p-vec2((uMouse.x-0.5)*0.6,0.12))*1.6);
      float n=fbm(vec2(p.x*1.8+sin(t+p.y)*0.25,p.y*1.4-t));
      vec3 col=vec3(0.05,0.03,0.04)+mix(vec3(1.0,0.44,0.12),uTint,0.35)*glow*0.68+vec3(1.0,0.72,0.28)*pow(max(0.0,n*glow),1.6)*0.78+uTint*ripple(uv)*0.35;
      gl_FragColor=vec4(col,1.0);
    }`,
    moonmist: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 p=uv*vec2(uRes.x/uRes.y,1.0)*2.2*uScale;
      float t=uTime*0.2;
      float moon=exp(-length(uv-vec2(0.76,0.76)+(uMouse-0.5)*0.05)*6.5);
      float fog=fbm(vec2(p.x+t*uWind,p.y*1.3-t*0.1))*smoothstep(0.72,0.0,uv.y);
      vec3 col=mix(vec3(0.03,0.05,0.11),vec3(0.06,0.11,0.19),1.0-uv.y)+vec3(0.85,0.93,1.0)*moon*0.72+uTint*fog*0.48+uTint*ripple(uv)*0.45;
      gl_FragColor=vec4(col,1.0);
    }`,
    prism: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 p=(uv-0.5+(uMouse-0.5)*0.2)*vec2(uRes.x/uRes.y,1.0)*uScale;
      float t=uTime*0.35;
      float a=atan(p.y,p.x)+t*0.4;
      float r=length(p);
      float wave=sin(r*9.0-t*2.0+a*2.0)*0.5+0.5;
      vec3 rainbow=0.5+0.5*cos(a+vec3(0.0,2.1,4.2)+r*2.5);
      vec3 col=vec3(0.03,0.05,0.1)+mix(uTint,rainbow,0.55)*wave*exp(-r*1.1)*0.65+uTint*ripple(uv)*0.55;
      gl_FragColor=vec4(col,1.0);
    }`
  };

  let canvas = null, gl = null, prog = null, quadBuf = null, locs = {}, raf = 0;
  let contextLost = false;
  let mouseX = 0.5, mouseY = 0.5, clickX = 0.5, clickY = 0.5, clickTime = -10;
  let startMs = performance.now();

  function compile(type, src, label) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn("[Klever Shaders] compile failed (" + label + "):", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function ensureQuadBuffer() {
    if (!gl || quadBuf) return;
    quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  }

  function loadProgram(name) {
    if (!gl || contextLost) return false;
    const key = FRAGS[name] ? name : "aurora";
    const vs = compile(gl.VERTEX_SHADER, VERT, "vert");
    const fs = compile(gl.FRAGMENT_SHADER, FRAGS[key], key);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return false;
    }
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.warn("[Klever Shaders] link failed (" + key + "):", gl.getProgramInfoLog(p));
      gl.deleteProgram(p);
      return false;
    }
    if (prog) gl.deleteProgram(prog);
    prog = p;
    gl.useProgram(prog);
    ensureQuadBuffer();
    const pos = gl.getAttribLocation(prog, "aPos");
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    locs = {
      res: gl.getUniformLocation(prog, "uRes"),
      time: gl.getUniformLocation(prog, "uTime"),
      mouse: gl.getUniformLocation(prog, "uMouse"),
      click: gl.getUniformLocation(prog, "uClick"),
      clickTime: gl.getUniformLocation(prog, "uClickTime"),
      scale: gl.getUniformLocation(prog, "uScale"),
      wind: gl.getUniformLocation(prog, "uWind"),
      tint: gl.getUniformLocation(prog, "uTint")
    };
    return true;
  }

  function getHost() {
    return document.querySelector("main") || document.body;
  }

  function resize() {
    if (!canvas || !gl || contextLost) return;
    const host = getHost();
    const w = Math.max(1, host.clientWidth || window.innerWidth);
    const h = Math.max(1, host.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const cw = Math.floor(w * dpr);
    const ch = Math.floor(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function isHiddenOrSite() {
    return (
      document.hidden ||
      document.body.classList.contains("klv-site-active") ||
      document.body.classList.contains("hasPage")
    );
  }

  function shouldRender() {
    return !!(cfg.enabled && activeCfg().enabled !== false && !contextLost && !isHiddenOrSite());
  }

  function stopLoop() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function syncCanvasVisibility() {
    if (!canvas) return;
    if (!shouldRender()) {
      canvas.style.opacity = "0";
      canvas.style.visibility = "hidden";
      stopLoop();
      return;
    }
    const sc = activeCfg();
    canvas.style.visibility = "visible";
    canvas.style.opacity = String(sc.opacity);
    ensureLoop();
  }

  function drawFrame() {
    if (!canvas || !gl || !prog || !shouldRender()) {
      syncCanvasVisibility();
      return;
    }
    const sc = activeCfg();
    canvas.style.visibility = "visible";
    canvas.style.opacity = String(sc.opacity);
    const t = ((performance.now() - startMs) / 1000) * sc.speed;
    const tint = (TINTS[sc.tint] || TINTS.arctic).rgb;
    if (locs.res) gl.uniform2f(locs.res, canvas.width, canvas.height);
    if (locs.time) gl.uniform1f(locs.time, t);
    if (locs.mouse) gl.uniform2f(locs.mouse, mouseX, mouseY);
    if (locs.click) gl.uniform2f(locs.click, clickX, clickY);
    if (locs.clickTime) gl.uniform1f(locs.clickTime, clickTime);
    if (locs.scale) gl.uniform1f(locs.scale, sc.scale);
    if (locs.wind) gl.uniform1f(locs.wind, sc.wind);
    if (locs.tint) gl.uniform3f(locs.tint, tint[0], tint[1], tint[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function loop() {
    raf = 0;
    if (!shouldRender()) {
      syncCanvasVisibility();
      return;
    }
    drawFrame();
    raf = requestAnimationFrame(loop);
  }

  function ensureLoop() {
    if (!raf && gl && prog && shouldRender()) {
      resize();
      raf = requestAnimationFrame(loop);
    }
  }

  function mountCanvasInMain() {
    const host = getHost();
    if (!canvas) return;
    if (canvas.parentElement !== host) {
      const shade = host.querySelector("#shade");
      if (shade && shade.nextSibling) host.insertBefore(canvas, shade.nextSibling);
      else host.prepend(canvas);
    }
  }

  function initGl() {
    if (canvas) {
      mountCanvasInMain();
      syncCanvasVisibility();
      return;
    }
    canvas = document.createElement("canvas");
    canvas.id = "klvShaderCanvas";
    canvas.setAttribute("aria-hidden", "true");
    // Critical fix: mount INSIDE <main> (above #wall/#shade at z-index:-1, below content).
    mountCanvasInMain();

    const opts = { antialias: false, alpha: true, premultipliedAlpha: false, powerPreference: "low-power" };
    gl = canvas.getContext("webgl2", opts) || canvas.getContext("webgl", opts) || canvas.getContext("experimental-webgl", opts);
    if (!gl) {
      console.warn("[Klever Shaders] WebGL context unavailable in this environment.");
      canvas.remove();
      canvas = null;
      return;
    }

    canvas.addEventListener("webglcontextlost", e => {
      e.preventDefault();
      contextLost = true;
      stopLoop();
    }, false);
    canvas.addEventListener("webglcontextrestored", () => {
      contextLost = false;
      quadBuf = null;
      prog = null;
      resize();
      loadProgram(cfg.preset);
      syncCanvasVisibility();
    }, false);

    resize();
    loadProgram(cfg.preset);

    let rRaf = 0;
    window.addEventListener("resize", () => {
      if (!rRaf) rRaf = requestAnimationFrame(() => { rRaf = 0; resize(); drawFrame(); });
    }, { passive: true });

    document.addEventListener("visibilitychange", () => syncCanvasVisibility());

    if (typeof MutationObserver === "function" && document.body) {
      new MutationObserver(() => syncCanvasVisibility()).observe(document.body, {
        attributes: true,
        attributeFilter: ["class"]
      });
    }

    document.addEventListener("pointermove", e => {
      if (!cfg.enabled || !activeCfg().interactive) return;
      const host = getHost();
      const rect = host.getBoundingClientRect();
      mouseX = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
      mouseY = Math.min(1, Math.max(0, 1.0 - (e.clientY - rect.top) / Math.max(1, rect.height)));
    }, { passive: true });

    document.addEventListener("pointerdown", e => {
      if (!cfg.enabled || !activeCfg().interactive) return;
      const host = getHost();
      const rect = host.getBoundingClientRect();
      clickX = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
      clickY = Math.min(1, Math.max(0, 1.0 - (e.clientY - rect.top) / Math.max(1, rect.height)));
      clickTime = ((performance.now() - startMs) / 1000) * activeCfg().speed;
    }, { passive: true });

    syncCanvasVisibility();
  }

  function buildControlsHtml(uid) {
    const sc = activeCfg();
    const curLabel = (PRESETS.find(([id]) => id === cfg.preset) || PRESETS[0])[1];
    return `
      <div class="ksh-head-row">
        <span class="ksh-subtitle">${curLabel}</span>
        <label class="ksh-switch-label" for="${uid}On">
          <span>Включено</span>
          <input type="checkbox" id="${uid}On" ${cfg.enabled ? "checked" : ""}>
        </label>
      </div>
      <div class="ksh-grid" role="group" aria-label="Выбор шейдера">
        ${PRESETS.map(([id, lbl]) =>
          `<button type="button" class="ksh-btn ${cfg.preset === id ? "active" : ""}" data-ksh-p="${id}">${lbl}</button>`
        ).join("")}
      </div>
      <div class="ksh-sliders">
        <div class="ksh-row">
          <label for="${uid}Op">Прозрачность</label>
          <input type="range" id="${uid}Op" min="0" max="1" step="0.02" value="${sc.opacity}">
          <span class="ksh-val" id="${uid}OpV">${Math.round(sc.opacity * 100)}%</span>
        </div>
        <div class="ksh-row">
          <label for="${uid}Sp">Скорость</label>
          <input type="range" id="${uid}Sp" min="0.1" max="2.5" step="0.05" value="${sc.speed}">
          <span class="ksh-val" id="${uid}SpV">${sc.speed.toFixed(2)}x</span>
        </div>
        <div class="ksh-row">
          <label for="${uid}Sc">Масштаб</label>
          <input type="range" id="${uid}Sc" min="0.5" max="2.0" step="0.05" value="${sc.scale}">
          <span class="ksh-val" id="${uid}ScV">${sc.scale.toFixed(2)}x</span>
        </div>
        <div class="ksh-row">
          <label for="${uid}Wi">Ветер / дрейф</label>
          <input type="range" id="${uid}Wi" min="-1" max="1" step="0.05" value="${sc.wind}">
          <span class="ksh-val" id="${uid}WiV">${sc.wind.toFixed(2)}</span>
        </div>
      </div>
      <label class="ksh-switch-label ksh-row-switch" for="${uid}Int">
        <span>Реакция на мышь</span>
        <input type="checkbox" id="${uid}Int" ${sc.interactive ? "checked" : ""}>
      </label>
      <div class="ksh-palettes" role="group" aria-label="Палитра шейдера">
        ${Object.entries(TINTS).map(([k, info]) =>
          `<button type="button" class="ksh-btn ksh-tint-btn ${sc.tint === k ? "active" : ""}" data-ksh-t="${k}">
            <span class="ksh-dot" style="background:${info.hex}"></span>
            <span>${info.label}</span>
          </button>`
        ).join("")}
      </div>
      <div class="ksh-actions">
        <button type="button" class="ksh-btn ksh-reset-btn" id="${uid}Reset">Сбросить этот шейдер</button>
      </div>
    `;
  }

  function wireControls(root, uid, rerender) {
    const on = root.querySelector("#" + uid + "On");
    const inter = root.querySelector("#" + uid + "Int");
    const op = root.querySelector("#" + uid + "Op");
    const sp = root.querySelector("#" + uid + "Sp");
    const sc = root.querySelector("#" + uid + "Sc");
    const wi = root.querySelector("#" + uid + "Wi");
    const rst = root.querySelector("#" + uid + "Reset");

    if (on) on.onchange = e => {
      cfg.enabled = e.target.checked;
      saveCfg();
      if (cfg.enabled) {
        if (!canvas) initGl();
        else if (!prog) loadProgram(cfg.preset);
      }
      syncCanvasVisibility();
    };
    if (inter) inter.onchange = e => {
      activeCfg().interactive = e.target.checked;
      saveCfg();
    };
    if (op) op.oninput = e => {
      const c = activeCfg();
      c.opacity = Number(e.target.value);
      const v = root.querySelector("#" + uid + "OpV");
      if (v) v.textContent = Math.round(c.opacity * 100) + "%";
      if (canvas && shouldRender()) canvas.style.opacity = String(c.opacity);
      saveCfg();
    };
    if (sp) sp.oninput = e => {
      const c = activeCfg();
      c.speed = Number(e.target.value);
      const v = root.querySelector("#" + uid + "SpV");
      if (v) v.textContent = c.speed.toFixed(2) + "x";
      saveCfg();
    };
    if (sc) sc.oninput = e => {
      const c = activeCfg();
      c.scale = Number(e.target.value);
      const v = root.querySelector("#" + uid + "ScV");
      if (v) v.textContent = c.scale.toFixed(2) + "x";
      saveCfg();
    };
    if (wi) wi.oninput = e => {
      const c = activeCfg();
      c.wind = Number(e.target.value);
      const v = root.querySelector("#" + uid + "WiV");
      if (v) v.textContent = c.wind.toFixed(2);
      saveCfg();
    };
    if (rst) rst.onclick = () => {
      cfg.perShader[cfg.preset] = defaultFor(cfg.preset);
      saveCfg();
      syncCanvasVisibility();
      rerender();
    };
    root.querySelectorAll("[data-ksh-p]").forEach(b => {
      b.onclick = () => {
        cfg.preset = b.dataset.kshP;
        saveCfg();
        if (gl) loadProgram(cfg.preset);
        syncCanvasVisibility();
        rerender();
      };
    });
    root.querySelectorAll("[data-ksh-t]").forEach(b => {
      b.onclick = () => {
        activeCfg().tint = b.dataset.kshT;
        saveCfg();
        rerender();
      };
    });
  }

  function mountInline(container) {
    if (!container) return;
    const render = () => {
      container.innerHTML = `<div class="ksh-inline">${buildControlsHtml("kshI")}</div>`;
      wireControls(container, "kshI", render);
    };
    render();
  }

  function openShaderStudio() {
    let modal = document.getElementById("klvShaderModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "klvShaderModal";
      modal.innerHTML = `<div id="klvShaderBox" class="klv-obs-modal"></div>`;
      modal.addEventListener("click", e => { if (e.target === modal) modal.hidden = true; });
      document.body.appendChild(modal);
    }
    const box = modal.firstElementChild;
    modal.hidden = false;
    const render = () => {
      box.innerHTML = `
        <div class="klv-modal-head">
          <h3>Шейдеры фона (WebGL)</h3>
          <button type="button" class="ksh-btn" id="kshClose">Закрыть</button>
        </div>
        ${buildControlsHtml("kshM")}
      `;
      box.querySelector("#kshClose").onclick = () => { modal.hidden = true; };
      wireControls(box, "kshM", render);
    };
    render();
  }

  function mountAllInline(container) {
    if (!container) return;
    const render = () => {
      container.innerHTML = `
        <div class="ksh-all-wrap">
          <div class="ksh-master-row">
            <div class="ksh-master-info">
              <strong>Шейдеры фона (WebGL)</strong>
              <span>8 интерактивных GPU-шейдеров с раздельными настройками</span>
            </div>
            <input type="checkbox" id="kshMasterOn" ${cfg.enabled ? "checked" : ""} aria-label="Включить WebGL-шейдеры">
          </div>
          <div class="ksh-card-list">
            ${PRESETS.map(([id, lbl]) => {
              const sc = cfg.perShader[id] || defaultFor(id);
              const isAct = cfg.preset === id;
              const isOn = cfg.enabled && isAct && sc.enabled !== false;
              const uid = "kshA_" + id;
              return `
                <details class="ksh-card ${isAct ? "is-active" : ""}" data-ksh-card="${id}" ${isAct ? "open" : ""}>
                  <summary class="ksh-card-head">
                    <span class="ksh-status-dot ${isOn ? "on" : ""}" aria-hidden="true"></span>
                    <span class="ksh-card-title">${lbl}</span>
                    <input type="checkbox" class="ksh-card-toggle" data-ksh-en="${id}" ${isAct && sc.enabled !== false && cfg.enabled ? "checked" : ""} aria-label="Включить ${lbl}">
                  </summary>
                  <div class="ksh-card-body">
                    <div class="ksh-sliders">
                      <div class="ksh-row">
                        <label for="${uid}Op">Прозрачность</label>
                        <input type="range" id="${uid}Op" data-ksh-f="opacity" data-ksh-id="${id}" min="0" max="1" step="0.02" value="${sc.opacity}">
                        <span class="ksh-val" id="${uid}OpV">${Math.round(sc.opacity * 100)}%</span>
                      </div>
                      <div class="ksh-row">
                        <label for="${uid}Sp">Скорость</label>
                        <input type="range" id="${uid}Sp" data-ksh-f="speed" data-ksh-id="${id}" min="0.1" max="2.5" step="0.05" value="${sc.speed}">
                        <span class="ksh-val" id="${uid}SpV">${sc.speed.toFixed(2)}x</span>
                      </div>
                      <div class="ksh-row">
                        <label for="${uid}Sc">Масштаб</label>
                        <input type="range" id="${uid}Sc" data-ksh-f="scale" data-ksh-id="${id}" min="0.5" max="2.0" step="0.05" value="${sc.scale}">
                        <span class="ksh-val" id="${uid}ScV">${sc.scale.toFixed(2)}x</span>
                      </div>
                      <div class="ksh-row">
                        <label for="${uid}Wi">Ветер / дрейф</label>
                        <input type="range" id="${uid}Wi" data-ksh-f="wind" data-ksh-id="${id}" min="-1" max="1" step="0.05" value="${sc.wind}">
                        <span class="ksh-val" id="${uid}WiV">${sc.wind.toFixed(2)}</span>
                      </div>
                    </div>
                    <label class="ksh-switch-label ksh-row-switch" for="${uid}Int">
                      <span>Реакция на мышь</span>
                      <input type="checkbox" id="${uid}Int" data-ksh-int="${id}" ${sc.interactive ? "checked" : ""}>
                    </label>
                    <div class="ksh-palettes" role="group" aria-label="Палитра ${lbl}">
                      ${Object.entries(TINTS).map(([k, info]) =>
                        `<button type="button" class="ksh-btn ksh-tint-btn ${sc.tint === k ? "active" : ""}" data-ksh-ct="${id}:${k}">
                          <span class="ksh-dot" style="background:${info.hex}"></span>
                          <span>${info.label}</span>
                        </button>`
                      ).join("")}
                    </div>
                    <div class="ksh-actions">
                      <button type="button" class="ksh-btn ksh-reset-btn" data-ksh-crst="${id}">Сбросить</button>
                    </div>
                  </div>
                </details>`;
            }).join("")}
          </div>
        </div>
      `;

      const master = container.querySelector("#kshMasterOn");
      if (master) master.onchange = e => {
        cfg.enabled = e.target.checked;
        if (cfg.enabled) activeCfg().enabled = true;
        saveCfg();
        if (cfg.enabled) {
          if (!canvas) initGl();
          else if (!prog) loadProgram(cfg.preset);
        }
        syncCanvasVisibility();
        render();
      };

      container.querySelectorAll("[data-ksh-en]").forEach(chk => {
        chk.addEventListener("click", e => e.stopPropagation());
        chk.onchange = e => {
          const id = chk.dataset.kshEn;
          const sc = cfg.perShader[id] || (cfg.perShader[id] = defaultFor(id));
          if (e.target.checked) {
            cfg.enabled = true;
            cfg.preset = id;
            sc.enabled = true;
            saveCfg();
            if (!canvas) initGl();
            else loadProgram(id);
          } else {
            sc.enabled = false;
            if (cfg.preset === id) cfg.enabled = false;
            saveCfg();
          }
          syncCanvasVisibility();
          render();
        };
      });

      container.querySelectorAll("[data-ksh-f]").forEach(inp => {
        inp.oninput = e => {
          const id = inp.dataset.kshId;
          const f = inp.dataset.kshF;
          const sc = cfg.perShader[id] || (cfg.perShader[id] = defaultFor(id));
          const val = Number(e.target.value);
          sc[f] = val;
          const uid = "kshA_" + id;
          if (f === "opacity") {
            const v = container.querySelector("#" + uid + "OpV");
            if (v) v.textContent = Math.round(val * 100) + "%";
            if (cfg.preset === id && canvas && shouldRender()) canvas.style.opacity = String(val);
          } else if (f === "speed") {
            const v = container.querySelector("#" + uid + "SpV");
            if (v) v.textContent = val.toFixed(2) + "x";
          } else if (f === "scale") {
            const v = container.querySelector("#" + uid + "ScV");
            if (v) v.textContent = val.toFixed(2) + "x";
          } else if (f === "wind") {
            const v = container.querySelector("#" + uid + "WiV");
            if (v) v.textContent = val.toFixed(2);
          }
          saveCfg();
        };
      });

      container.querySelectorAll("[data-ksh-int]").forEach(chk => {
        chk.onchange = e => {
          const id = chk.dataset.kshInt;
          const sc = cfg.perShader[id] || (cfg.perShader[id] = defaultFor(id));
          sc.interactive = e.target.checked;
          saveCfg();
        };
      });

      container.querySelectorAll("[data-ksh-ct]").forEach(btn => {
        btn.onclick = () => {
          const [id, tint] = btn.dataset.kshCt.split(":");
          const sc = cfg.perShader[id] || (cfg.perShader[id] = defaultFor(id));
          sc.tint = tint;
          if (cfg.preset !== id) {
            cfg.preset = id;
            if (gl) loadProgram(id);
          }
          saveCfg();
          syncCanvasVisibility();
          render();
        };
      });

      container.querySelectorAll("[data-ksh-crst]").forEach(btn => {
        btn.onclick = () => {
          const id = btn.dataset.kshCrst;
          cfg.perShader[id] = defaultFor(id);
          saveCfg();
          syncCanvasVisibility();
          render();
        };
      });
    };
    render();
  }

  function resetAll() {
    for (const [id] of PRESETS) cfg.perShader[id] = defaultFor(id);
    cfg.preset = "aurora";
    cfg.enabled = true;
    saveCfg();
    if (gl) loadProgram("aurora");
    syncCanvasVisibility();
  }

  function mountStudioInline(container) {
    if (!container) return;
    const render = () => {
      const id = cfg.preset;
      const sc = activeCfg();
      const curLabel = (PRESETS.find(([pid]) => pid === id) || PRESETS[0])[1];
      container.innerHTML = `
        <div class="ksh-studio-wrap">
          <div class="ksh-master-row">
            <div class="ksh-master-info">
              <strong>Шейдеры фона (WebGL)</strong>
              <span>Активен: ${curLabel}${cfg.enabled && sc.enabled !== false ? "" : " (выкл)"}</span>
            </div>
            <input type="checkbox" id="kshStMaster" ${cfg.enabled ? "checked" : ""} aria-label="Включить WebGL-шейдеры">
          </div>
          <div class="ksh-studio-grid" role="group" aria-label="Список шейдеров">
            ${PRESETS.map(([pid, lbl]) => {
              const psc = cfg.perShader[pid] || defaultFor(pid);
              const isAct = cfg.preset === pid;
              const isOn = cfg.enabled && isAct && psc.enabled !== false;
              return `
                <div class="ksh-st-card ${isAct ? "is-active" : ""}" data-ksh-sel="${pid}" role="button" tabindex="0">
                  <span class="ksh-status-dot ${isOn ? "on" : ""}" aria-hidden="true"></span>
                  <span class="ksh-card-title">${lbl}</span>
                  <input type="checkbox" data-ksh-sen="${pid}" ${isOn ? "checked" : ""} aria-label="Включить ${lbl}">
                </div>`;
            }).join("")}
          </div>
          <div class="ksh-inspector">
            <div class="ksh-head-row">
              <span class="ksh-subtitle">Настройки: ${curLabel}</span>
              <button type="button" class="ksh-btn ksh-reset-btn" id="kshStReset">Сбросить</button>
            </div>
            <div class="ksh-sliders">
              <div class="ksh-row">
                <label for="kshStOp">Прозрачность</label>
                <input type="range" id="kshStOp" min="0" max="1" step="0.02" value="${sc.opacity}">
                <span class="ksh-val" id="kshStOpV">${Math.round(sc.opacity * 100)}%</span>
              </div>
              <div class="ksh-row">
                <label for="kshStSp">Скорость</label>
                <input type="range" id="kshStSp" min="0.1" max="2.5" step="0.05" value="${sc.speed}">
                <span class="ksh-val" id="kshStSpV">${sc.speed.toFixed(2)}x</span>
              </div>
              <div class="ksh-row">
                <label for="kshStSc">Масштаб</label>
                <input type="range" id="kshStSc" min="0.5" max="2.0" step="0.05" value="${sc.scale}">
                <span class="ksh-val" id="kshStScV">${sc.scale.toFixed(2)}x</span>
              </div>
              <div class="ksh-row">
                <label for="kshStWi">Ветер / дрейф</label>
                <input type="range" id="kshStWi" min="-1" max="1" step="0.05" value="${sc.wind}">
                <span class="ksh-val" id="kshStWiV">${sc.wind.toFixed(2)}</span>
              </div>
            </div>
            <label class="ksh-switch-label ksh-row-switch" for="kshStInt">
              <span>Реакция на мышь</span>
              <input type="checkbox" id="kshStInt" ${sc.interactive ? "checked" : ""}>
            </label>
            <div class="ksh-palettes" role="group" aria-label="Палитра ${curLabel}">
              ${Object.entries(TINTS).map(([k, info]) =>
                `<button type="button" class="ksh-btn ksh-tint-btn ${sc.tint === k ? "active" : ""}" data-ksh-st="${k}">
                  <span class="ksh-dot" style="background:${info.hex}"></span>
                  <span>${info.label}</span>
                </button>`
              ).join("")}
            </div>
          </div>
        </div>`;

      container.querySelector("#kshStMaster")?.addEventListener("change", e => {
        cfg.enabled = e.target.checked;
        if (cfg.enabled) activeCfg().enabled = true;
        saveCfg();
        if (cfg.enabled) { if (!canvas) initGl(); else if (!prog) loadProgram(cfg.preset); }
        syncCanvasVisibility();
        render();
      });

      container.querySelectorAll("[data-ksh-sel]").forEach(card => {
        const pick = () => {
          cfg.preset = card.dataset.kshSel;
          saveCfg();
          if (gl) loadProgram(cfg.preset);
          syncCanvasVisibility();
          render();
        };
        card.addEventListener("click", pick);
        card.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
      });

      container.querySelectorAll("[data-ksh-sen]").forEach(chk => {
        chk.addEventListener("click", e => e.stopPropagation());
        chk.addEventListener("change", e => {
          const pid = chk.dataset.kshSen;
          const psc = cfg.perShader[pid] || (cfg.perShader[pid] = defaultFor(pid));
          if (e.target.checked) {
            cfg.enabled = true;
            cfg.preset = pid;
            psc.enabled = true;
            saveCfg();
            if (!canvas) initGl(); else loadProgram(pid);
          } else {
            psc.enabled = false;
            if (cfg.preset === pid) cfg.enabled = false;
            saveCfg();
          }
          syncCanvasVisibility();
          render();
        });
      });

      const bindRange = (sel, field, outSel, fmt) => {
        container.querySelector(sel)?.addEventListener("input", e => {
          const val = Number(e.target.value);
          activeCfg()[field] = val;
          const out = container.querySelector(outSel);
          if (out) out.textContent = fmt(val);
          if (field === "opacity" && canvas && shouldRender()) canvas.style.opacity = String(val);
          saveCfg();
        });
      };
      bindRange("#kshStOp", "opacity", "#kshStOpV", v => Math.round(v * 100) + "%");
      bindRange("#kshStSp", "speed", "#kshStSpV", v => v.toFixed(2) + "x");
      bindRange("#kshStSc", "scale", "#kshStScV", v => v.toFixed(2) + "x");
      bindRange("#kshStWi", "wind", "#kshStWiV", v => v.toFixed(2));

      container.querySelector("#kshStInt")?.addEventListener("change", e => {
        activeCfg().interactive = e.target.checked;
        saveCfg();
      });
      container.querySelectorAll("[data-ksh-st]").forEach(btn => {
        btn.addEventListener("click", () => {
          activeCfg().tint = btn.dataset.kshSt;
          saveCfg();
          render();
        });
      });
      container.querySelector("#kshStReset")?.addEventListener("click", () => {
        cfg.perShader[cfg.preset] = defaultFor(cfg.preset);
        saveCfg();
        syncCanvasVisibility();
        render();
      });
    };
    render();
  }

  window.kleverShaders = {
    open: openShaderStudio,
    mountInline,
    mountAllInline,
    mountStudioInline,
    resetAll,
    setPreset(p) {
      if (FRAGS[p]) {
        cfg.preset = p;
        saveCfg();
        if (gl) loadProgram(p);
        syncCanvasVisibility();
      }
    },
    getPresetConfig(id) { return Object.assign({}, cfg.perShader[id || cfg.preset] || defaultFor(id || cfg.preset)); },
    presets: PRESETS,
    tints: TINTS
  };

  function boot() {
    initGl();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
