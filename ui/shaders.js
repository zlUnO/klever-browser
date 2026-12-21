// Klever v3.1.0 — Real-time WebGL Fragment Shaders Studio (8 interactive GPU shaders)
(function () {
  "use strict";

  const KEY = "klever.shaders.v310";
  const DEFAULTS = {
    enabled: true,
    preset: "aurora",
    speed: 1.0,
    opacity: 0.72,
    scale: 1.0,
    wind: 0.25,
    interactive: true,
    tint: "arctic"
  };

  const TINTS = {
    arctic:  [0.24, 0.84, 1.00],
    emerald: [0.20, 0.90, 0.62],
    violet:  [0.68, 0.50, 1.00],
    gold:    [1.00, 0.76, 0.34],
    rose:    [1.00, 0.48, 0.72]
  };

  const PRESETS = [
    ["aurora", "Северное сияние"],
    ["blizzard", "Метель"],
    ["frost", "Морозные узоры"],
    ["starlight", "Туманность"],
    ["caustics", "Ледяные каустики"],
    ["hearth", "Угли камина"],
    ["moonmist", "Лунный туман"],
    ["prism", "Арктик-призма"]
  ];

  let cfg = Object.assign({}, DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved && typeof saved === "object") cfg = Object.assign(cfg, saved);
  } catch {}
  function saveCfg() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {} }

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
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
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
      vec3 col=sky+uTint*band1*0.65+vec3(0.45,0.32,0.95)*band2*0.42+vec3(stars*0.85)+uTint*ripple(uv)*0.6;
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
      float crystal=pow(1.0-abs(n2*2.0-1.0),3.0);
      vec3 col=vec3(0.03,0.06,0.12)+uTint*crystal*0.58+vec3(0.85,0.95,1.0)*smoothstep(0.75,1.0,crystal)*0.45+uTint*ripple(uv)*0.5;
      gl_FragColor=vec4(col,1.0);
    }`,
    starlight: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 p=(uv-0.5+(uMouse-0.5)*0.15)*vec2(uRes.x/uRes.y,1.0)*2.6*uScale;
      float t=uTime*0.12;
      float neb=fbm(p+vec2(t*uWind,t));
      float neb2=fbm(p*1.8-neb*1.5-t*0.5);
      float s=smoothstep(0.994,1.0,hash(floor(gl_FragCoord.xy/1.5)))*(0.45+0.55*sin(uTime*1.8+neb*18.0));
      vec3 col=vec3(0.02,0.03,0.09)+uTint*pow(neb,1.8)*0.42+vec3(0.65,0.38,0.95)*pow(neb2,2.2)*0.42+vec3(s)+uTint*ripple(uv)*0.5;
      gl_FragColor=vec4(col,1.0);
    }`,
    caustics: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 p=uv*vec2(uRes.x/uRes.y,1.0)*4.2*uScale+(uMouse-0.5)*0.8;
      float t=uTime*0.45;
      float c=sin(p.x+sin(p.y+t))+cos(p.y+cos(p.x-t*0.8+uWind*t));
      float k=pow(abs(sin(c*1.4)),5.0);
      vec3 col=vec3(0.02,0.07,0.14)+uTint*k*0.62+uTint*ripple(uv)*0.5;
      gl_FragColor=vec4(col,1.0);
    }`,
    hearth: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 p=(uv-vec2(0.5,0.0))*vec2(uRes.x/uRes.y,1.0)*3.0*uScale;
      float t=uTime*0.55;
      float glow=exp(-length(p-vec2((uMouse.x-0.5)*0.6,0.12))*1.6);
      float n=fbm(vec2(p.x*1.8+sin(t+p.y)*0.25,p.y*1.4-t));
      vec3 col=vec3(0.05,0.03,0.04)+vec3(1.0,0.44,0.12)*glow*0.65+vec3(1.0,0.72,0.28)*pow(n*glow,1.6)*0.75+uTint*ripple(uv)*0.35;
      gl_FragColor=vec4(col,1.0);
    }`,
    moonmist: COMMON + `void main(){
      vec2 uv=gl_FragCoord.xy/uRes;
      vec2 p=uv*vec2(uRes.x/uRes.y,1.0)*2.2*uScale;
      float t=uTime*0.2;
      float moon=exp(-length(uv-vec2(0.76,0.76)+(uMouse-0.5)*0.05)*6.5);
      float fog=fbm(vec2(p.x+t*uWind,p.y*1.3-t*0.1))*smoothstep(0.72,0.0,uv.y);
      vec3 col=mix(vec3(0.03,0.05,0.11),vec3(0.06,0.11,0.19),1.0-uv.y)+vec3(0.85,0.93,1.0)*moon*0.7+uTint*fog*0.42+uTint*ripple(uv)*0.45;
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
      vec3 col=vec3(0.03,0.05,0.1)+mix(uTint,rainbow,0.55)*wave*exp(-r*1.1)*0.6+uTint*ripple(uv)*0.55;
      gl_FragColor=vec4(col,1.0);
    }`
  };

  let canvas = null, gl = null, prog = null, locs = {}, raf = 0;
  let mouseX = 0.5, mouseY = 0.5, clickX = 0.5, clickY = 0.5, clickTime = -10;
  let startMs = performance.now();

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function loadProgram(name) {
    if (!gl) return;
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGS[name] || FRAGS.aurora);
    if (!vs || !fs) return;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    if (prog) gl.deleteProgram(prog);
    prog = p;
    gl.useProgram(prog);
    const pos = gl.getAttribLocation(prog, "aPos");
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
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
  }

  function resize() {
    if (!canvas || !gl) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
    canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function initGl() {
    if (canvas) return;
    canvas = document.createElement("canvas");
    canvas.id = "klvShaderCanvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.prepend(canvas);
    gl = canvas.getContext("webgl", { antialias: false, alpha: true, powerPreference: "low-power" });
    if (!gl) { canvas.remove(); canvas = null; return; }
    resize();
    loadProgram(cfg.preset);
    let rRaf = 0;
    window.addEventListener("resize", () => { if (!rRaf) rRaf = requestAnimationFrame(() => { rRaf = 0; resize(); }); }, { passive: true });
    document.addEventListener("pointermove", e => {
      if (!cfg.interactive) return;
      mouseX = e.clientX / Math.max(1, window.innerWidth);
      mouseY = 1.0 - e.clientY / Math.max(1, window.innerHeight);
    }, { passive: true });
    document.addEventListener("pointerdown", e => {
      if (!cfg.interactive) return;
      clickX = e.clientX / Math.max(1, window.innerWidth);
      clickY = 1.0 - e.clientY / Math.max(1, window.innerHeight);
      clickTime = ((performance.now() - startMs) / 1000) * cfg.speed;
    }, { passive: true });
    loop();
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    if (!canvas || !gl || !prog || !cfg.enabled || document.hidden || document.body.classList.contains("klv-site-active")) {
      if (canvas) canvas.style.opacity = "0";
      return;
    }
    canvas.style.opacity = String(cfg.opacity);
    const t = ((performance.now() - startMs) / 1000) * cfg.speed;
    const tint = TINTS[cfg.tint] || TINTS.arctic;
    gl.uniform2f(locs.res, canvas.width, canvas.height);
    gl.uniform1f(locs.time, t);
    gl.uniform2f(locs.mouse, mouseX, mouseY);
    gl.uniform2f(locs.click, clickX, clickY);
    gl.uniform1f(locs.clickTime, clickTime);
    gl.uniform1f(locs.scale, cfg.scale);
    gl.uniform1f(locs.wind, cfg.wind);
    gl.uniform3f(locs.tint, tint[0], tint[1], tint[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function openShaderStudio() {
    let modal = document.getElementById("klvShaderModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "klvShaderModal";
      modal.innerHTML = `<div id="klvShaderBox"></div>`;
      modal.addEventListener("click", e => { if (e.target === modal) modal.hidden = true; });
      document.body.appendChild(modal);
    }
    const box = modal.firstElementChild;
    modal.hidden = false;
    box.innerHTML = `
      <div class="ksh-row">
        <strong style="font-size:16px">Шейдеры фона (WebGL)</strong>
        <div style="display:flex;gap:8px;align-items:center">
          <label style="min-width:auto;display:flex;align-items:center;gap:6px;cursor:pointer">
            <input type="checkbox" id="kshOn" ${cfg.enabled ? "checked" : ""}> Включено
          </label>
          <button class="ksh-btn" id="kshClose">Закрыть</button>
        </div>
      </div>
      <div class="ksh-grid">${PRESETS.map(([id, lbl]) => `<button class="ksh-btn ${cfg.preset === id ? "active" : ""}" data-ksh-p="${id}">${lbl}</button>`).join("")}</div>
      <div class="ksh-row"><label>Прозрачность</label><input type="range" id="kshOp" min="0" max="1" step="0.02" value="${cfg.opacity}"><span class="ksh-val" id="kshOpV">${Math.round(cfg.opacity * 100)}%</span></div>
      <div class="ksh-row"><label>Скорость</label><input type="range" id="kshSp" min="0.1" max="2.5" step="0.05" value="${cfg.speed}"><span class="ksh-val" id="kshSpV">${cfg.speed.toFixed(2)}x</span></div>
      <div class="ksh-row"><label>Масштаб</label><input type="range" id="kshSc" min="0.5" max="2.0" step="0.05" value="${cfg.scale}"><span class="ksh-val" id="kshScV">${cfg.scale.toFixed(2)}x</span></div>
      <div class="ksh-row"><label>Ветер / дрейф</label><input type="range" id="kshWi" min="-1" max="1" step="0.05" value="${cfg.wind}"><span class="ksh-val" id="kshWiV">${cfg.wind.toFixed(2)}</span></div>
      <div class="ksh-row"><label>Реакция на мышь</label><input type="checkbox" id="kshInt" ${cfg.interactive ? "checked" : ""}></div>
      <div class="ksh-grid">${Object.keys(TINTS).map(k => `<button class="ksh-btn ${cfg.tint === k ? "active" : ""}" data-ksh-t="${k}">${k}</button>`).join("")}</div>
    `;
    box.querySelector("#kshClose").onclick = () => { modal.hidden = true; };
    box.querySelector("#kshOn").onchange = e => { cfg.enabled = e.target.checked; saveCfg(); };
    box.querySelector("#kshInt").onchange = e => { cfg.interactive = e.target.checked; saveCfg(); };
    box.querySelector("#kshOp").oninput = e => { cfg.opacity = Number(e.target.value); box.querySelector("#kshOpV").textContent = Math.round(cfg.opacity * 100) + "%"; saveCfg(); };
    box.querySelector("#kshSp").oninput = e => { cfg.speed = Number(e.target.value); box.querySelector("#kshSpV").textContent = cfg.speed.toFixed(2) + "x"; saveCfg(); };
    box.querySelector("#kshSc").oninput = e => { cfg.scale = Number(e.target.value); box.querySelector("#kshScV").textContent = cfg.scale.toFixed(2) + "x"; saveCfg(); };
    box.querySelector("#kshWi").oninput = e => { cfg.wind = Number(e.target.value); box.querySelector("#kshWiV").textContent = cfg.wind.toFixed(2); saveCfg(); };
    box.querySelectorAll("[data-ksh-p]").forEach(b => b.onclick = () => { cfg.preset = b.dataset.kshP; saveCfg(); loadProgram(cfg.preset); openShaderStudio(); });
    box.querySelectorAll("[data-ksh-t]").forEach(b => b.onclick = () => { cfg.tint = b.dataset.kshT; saveCfg(); openShaderStudio(); });
  }

  window.kleverShaders = { open: openShaderStudio, setPreset(p) { if (FRAGS[p]) { cfg.preset = p; saveCfg(); loadProgram(p); } }, presets: PRESETS };

  function boot() {
    initGl();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
