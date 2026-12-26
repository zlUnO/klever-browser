// Klever v2.2.0 — Deluxe "Зимняя сказка" (winter) Interactive Engine
(function () {
 let canvas = null, ctx = null, raf = 0;
 let flakes = [], bursts = [], trail = [], stars = [];
 let intensity = 70;
 let soundEnabled = false;
 let gust = 0, gustTarget = 0, lastGust = 0, blizzardUntil = 0;
 let lastTrail = 0, lastTheme = "";
 let sleighTimer = 0, starTimer = 0;
 let audioCtx = null;

 const WISHES = [
  "Пусть зима будет тёплой и уютной! ❄",
  "С наступающим Новым годом! Пусть всё задуманное сбудется ✨",
  "Самого доброго и волшебного настроения! 🎄",
  "Время горячего чая, пледа и отличных идей ☕"
 ];

 const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
 const isWinter = () => document.body?.dataset?.theme === "winter";

 function playChime(freq, dur, vol) {
  if (!soundEnabled || reduced()) return;
  try {
   if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
   const osc = audioCtx.createOscillator();
   const gain = audioCtx.createGain();
   osc.type = "sine";
   osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
   osc.frequency.exponentialRampToValueAtTime(freq * 1.18, audioCtx.currentTime + dur);
   gain.gain.setValueAtTime(vol || 0.04, audioCtx.currentTime);
   gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
   osc.connect(gain); gain.connect(audioCtx.destination);
   osc.start(); osc.stop(audioCtx.currentTime + dur);
  } catch {}
 }

 function ensureScene() {
  if (!document.getElementById("klvFrostWipe")) {
   const fw = document.createElement("div");
   fw.id = "klvFrostWipe";
   fw.setAttribute("aria-hidden", "true");
   document.body.appendChild(fw);
  }
  if (!canvas) {
   canvas = document.createElement("canvas");
   canvas.id = "klvSnowCanvas";
   canvas.setAttribute("aria-hidden", "true");
   document.body.appendChild(canvas);
   ctx = canvas.getContext("2d");
   resize();
   window.addEventListener("resize", resize);
  }
  if (!document.getElementById("klvGarland")) {
   const g = document.createElement("div");
   g.id = "klvGarland";
   g.setAttribute("aria-hidden", "true");
   const ornColors = ["red", "gold", "ice"];
   for (let i = 0; i < 18; i++) {
    const b = document.createElement("span");
    b.className = "klv-bulb " + (i % 2 === 0 ? "gold" : "ice");
    b.style.animationDelay = (i * 0.18 % 2.4).toFixed(2) + "s";
    g.appendChild(b);
    if (i === 2 || i === 7 || i === 12 || i === 15) {
     const orn = document.createElement("div");
     orn.className = "klv-orn";
     orn.innerHTML = `<span class="klv-orn-wire"></span><span class="klv-orn-ball ${ornColors[i % 3]}"></span>`;
     orn.addEventListener("mouseenter", () => {
      orn.classList.remove("swing");
      void orn.offsetWidth;
      orn.classList.add("swing");
      playChime(1180 + (i % 3) * 140, 0.28, 0.025);
     });
     g.appendChild(orn);
    }
   }
   document.body.appendChild(g);
  }
  if (!document.querySelector(".klv-frost.left")) {
   const fl = document.createElement("div");
   fl.className = "klv-frost left";
   fl.setAttribute("aria-hidden", "true");
   const fr = document.createElement("div");
   fr.className = "klv-frost right";
   fr.setAttribute("aria-hidden", "true");
   document.body.append(fl, fr);
  }
  if (!document.getElementById("klvHorizon")) {
   const h = document.createElement("div");
   h.id = "klvHorizon";
   h.setAttribute("aria-hidden", "true");
   h.innerHTML = `
    <svg viewBox="0 0 1440 132" preserveAspectRatio="none" width="100%" height="100%">
     <path d="M0,132 L0,96 Q180,68 380,92 T820,84 T1240,94 L1440,86 L1440,132 Z" fill="#0d1e36" opacity="0.82"/>
     <g fill="#081324">
      <polygon points="120,118 136,68 152,118"/>
      <polygon points="155,120 176,56 197,120"/>
      <polygon points="195,120 212,74 229,120"/>
      <polygon points="1180,122 1200,62 1220,122"/>
      <polygon points="1220,120 1244,50 1268,120"/>
      <polygon points="1265,122 1284,72 1303,122"/>
      <polygon points="1320,122 1344,58 1368,122"/>
     </g>
     <!-- Cozy cabin silhouette with glowing windows & chimney smoke -->
     <g transform="translate(1040,66)">
      <rect x="44" y="-8" width="10" height="22" fill="#0b1526"/>
      <circle class="smoke" cx="49" cy="-12" r="5" fill="rgba(244,249,255,0.45)"/>
      <circle class="smoke s2" cx="53" cy="-18" r="6" fill="rgba(244,249,255,0.36)"/>
      <circle class="smoke s3" cx="56" cy="-24" r="7" fill="rgba(244,249,255,0.26)"/>
      <polygon points="0,24 34,0 68,24" fill="#081324"/>
      <path d="M0,24 L34,0 L68,24" fill="none" stroke="#e6f4ff" stroke-width="3" stroke-linecap="round"/>
      <rect x="6" y="23" width="56" height="36" fill="#091526"/>
      <rect x="16" y="32" width="12" height="12" rx="1.5" fill="#ffd875"/>
      <rect x="40" y="32" width="12" height="12" rx="1.5" fill="#ffcf5c"/>
     </g>
     <path d="M0,132 L0,114 Q260,104 540,116 T1080,112 T1440,116 L1440,132 Z" fill="#07101f"/>
    </svg>`;
   document.body.appendChild(h);
  }
  if (!document.getElementById("klvSleigh")) {
   const sl = document.createElement("div");
   sl.id = "klvSleigh";
   sl.setAttribute("aria-hidden", "true");
   sl.innerHTML = `
    <svg viewBox="0 0 176 48" width="100%" height="100%">
     <g fill="rgba(235,247,255,0.82)">
      <ellipse cx="32" cy="30" rx="16" ry="7"/>
      <rect x="14" y="34" width="38" height="3" rx="1.5"/>
      <circle cx="28" cy="19" r="5"/>
      <line x1="48" y1="28" x2="108" y2="24" stroke="rgba(255,216,117,0.65)" stroke-width="1"/>
      <ellipse cx="98" cy="24" rx="10" ry="5"/>
      <circle cx="109" cy="18" r="3"/>
      <ellipse cx="130" cy="22" rx="10" ry="5"/>
      <circle cx="141" cy="16" r="3"/>
      <circle cx="144" cy="16" r="1.6" fill="#ff6b6b"/>
     </g>
    </svg>`;
   document.body.appendChild(sl);
  }
  if (!document.getElementById("klvSnowman")) {
   const sm = document.createElement("div");
   sm.id = "klvSnowman";
   sm.title = "Нажмите, чтобы стряхнуть снег!";
   sm.innerHTML = `
    <svg viewBox="0 0 100 124" width="100%" height="100%" aria-hidden="true">
     <ellipse cx="50" cy="116" rx="28" ry="6" fill="rgba(0,0,0,0.28)"/>
     <circle cx="50" cy="92" r="24" fill="#f4f9ff"/>
     <circle cx="50" cy="60" r="18" fill="#eef6ff"/>
     <circle cx="50" cy="34" r="14" fill="#f8fcff"/>
     <circle cx="50" cy="84" r="2.6" fill="#1e293b"/>
     <circle cx="50" cy="94" r="2.6" fill="#1e293b"/>
     <rect x="36" y="45" width="28" height="7" rx="3.5" fill="#e11d48"/>
     <g class="scarf-tail"><rect x="52" y="48" width="9" height="22" rx="3.5" fill="#f43f5e"/></g>
     <rect x="38" y="10" width="24" height="14" rx="2" fill="#1e293b"/>
     <rect x="33" y="21" width="34" height="4" rx="2" fill="#0f172a"/>
     <rect x="38" y="18" width="24" height="3" fill="#ffd875"/>
     <circle class="sm-eye" cx="45" cy="33" r="2" fill="#0f172a"/>
     <circle class="sm-eye" cx="55" cy="33" r="2" fill="#0f172a"/>
     <polygon points="50,36 62,38 50,41" fill="#fb923c"/>
     <circle class="sm-breath" cx="61" cy="39" r="4" fill="rgba(255,255,255,0.65)"/>
    </svg>`;
   sm.addEventListener("click", e => {
    sm.classList.remove("shake");
    void sm.offsetWidth;
    sm.classList.add("shake");
    const r = sm.getBoundingClientRect();
    spawnSnowBurst(r.left + r.width / 2, r.top + r.height * 0.42, 18);
    playChime(987, 0.35, 0.035);
    e.stopPropagation();
   });
   document.body.appendChild(sm);
  }
  if (!document.getElementById("klvGift")) {
   const gf = document.createElement("div");
   gf.id = "klvGift";
   gf.title = "Открыть новогодний подарок!";
   gf.innerHTML = `
    <svg viewBox="0 0 56 56" width="100%" height="100%" aria-hidden="true">
     <rect x="8" y="22" width="40" height="28" rx="4" fill="#e11d48"/>
     <rect x="25" y="22" width="6" height="28" fill="#ffd875"/>
     <g class="gift-lid">
      <rect x="5" y="15" width="46" height="9" rx="3" fill="#f43f5e"/>
      <rect x="25" y="15" width="6" height="9" fill="#ffd875"/>
      <path d="M28,15 C22,6 15,9 20,15 M28,15 C34,6 41,9 36,15" fill="none" stroke="#ffd875" stroke-width="3" stroke-linecap="round"/>
     </g>
    </svg>`;
   gf.addEventListener("click", e => {
    gf.classList.add("open");
    const r = gf.getBoundingClientRect();
    spawnConfettiBurst(r.left + r.width / 2, r.top + 10);
    playChime(660, 0.22, 0.045);
    setTimeout(() => playChime(880, 0.3, 0.035), 90);
    const wish = WISHES[Math.floor(Math.random() * WISHES.length)];
    if (typeof toast === "function") toast(wish);
    setTimeout(() => gf.classList.remove("open"), 1600);
    e.stopPropagation();
   });
   document.body.appendChild(gf);
  }
  if (!document.getElementById("klvBlizzardBtn")) {
   const bb = document.createElement("button");
   bb.type = "button";
   bb.id = "klvBlizzardBtn";
   bb.innerHTML = "❄ Встряхнуть метель";
   bb.addEventListener("click", () => {
    blizzardUntil = performance.now() + 3600;
    gustTarget = (Math.random() > 0.5 ? 1 : -1) * 4.2;
    spawnSnowBurst(window.innerWidth * 0.5, window.innerHeight * 0.25, 28);
    playChime(1320, 0.45, 0.03);
   });
   document.body.appendChild(bb);
  }
  let ny = document.getElementById("klvNyCountdown");
  if (!ny) {
   ny = document.createElement("div");
   ny.id = "klvNyCountdown";
   ny.setAttribute("aria-hidden", "true");
  }
  const centerHost = document.getElementById("center");
  if (centerHost && ny.parentElement !== centerHost) {
   centerHost.appendChild(ny);
  } else if (!ny.parentElement) {
   document.body.appendChild(ny);
  }
  updateCountdown();
 }

 function pluralDays(n) {
  const m100 = n % 100, m10 = n % 10;
  if (m100 >= 11 && m100 <= 14) return "дней";
  if (m10 === 1) return "день";
  if (m10 >= 2 && m10 <= 4) return "дня";
  return "дней";
 }

 function updateCountdown() {
  const ny = document.getElementById("klvNyCountdown");
  if (!ny) return;
  const now = new Date();
  const month = now.getMonth(), date = now.getDate();
  if (month === 0 && date >= 1 && date <= 7) {
   ny.textContent = "🎄 С Новым годом!";
   return;
  }
  const today = new Date(now.getFullYear(), month, date);
  const next = new Date(now.getFullYear() + 1, 0, 1);
  const days = Math.max(0, Math.round((next - today) / 86400000));
  if (days === 0) ny.textContent = "🎄 С Новым годом!";
  else if (days === 1) ny.textContent = "🎄 До Нового года: завтра!";
  else ny.textContent = `🎄 До Нового года: ${days} ${pluralDays(days)}`;
 }

 function resize() {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = window.innerWidth + "px";
  canvas.style.height = window.innerHeight + "px";
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  syncFlakes();
 }

 function syncFlakes() {
  const target = isWinter() && !reduced() ? Math.round((intensity / 100) * 120) : 0;
  const w = window.innerWidth, h = window.innerHeight;
  while (flakes.length < target) {
   const far = Math.random() < 0.6;
   flakes.push({
    x: Math.random() * w,
    y: Math.random() * h,
    r: far ? 1.2 + Math.random() * 1.8 : 2.5 + Math.random() * 2.8,
    vy: far ? 0.35 + Math.random() * 0.55 : 0.9 + Math.random() * 1.2,
    vx: (Math.random() - 0.5) * 0.4,
    phase: Math.random() * Math.PI * 2,
    alpha: far ? 0.3 + Math.random() * 0.3 : 0.68 + Math.random() * 0.3
   });
  }
  if (flakes.length > target) flakes.length = target;
 }

 function spawnSnowBurst(x, y, count) {
  if (!isWinter() || reduced()) return;
  const n = count || (5 + Math.floor(Math.random() * 5));
  for (let i = 0; i < n; i++) {
   const ang = -Math.PI * 0.9 + Math.random() * Math.PI * 1.8;
   const spd = 1.2 + Math.random() * 2.4;
   bursts.push({
    x, y,
    vx: Math.cos(ang) * spd,
    vy: Math.sin(ang) * spd - 0.8,
    r: 1.8 + Math.random() * 2.8,
    t: 0,
    dur: 680 + Math.random() * 340,
    color: "#f4f9ff"
   });
  }
  if (!raf) raf = requestAnimationFrame(tick);
 }

 function spawnConfettiBurst(x, y) {
  if (!isWinter() || reduced()) return;
  const colors = ["#f4f9ff", "#ffd875", "#8ae8ff", "#f43f5e", "#34d399"];
  for (let i = 0; i < 22; i++) {
   const ang = -Math.PI + Math.random() * Math.PI;
   const spd = 1.8 + Math.random() * 3.4;
   bursts.push({
    x, y,
    vx: Math.cos(ang) * spd,
    vy: Math.sin(ang) * spd - 2.2,
    r: 2.2 + Math.random() * 2.4,
    t: 0,
    dur: 850 + Math.random() * 420,
    color: colors[i % colors.length]
   });
  }
  if (!raf) raf = requestAnimationFrame(tick);
 }

 function triggerSleigh() {
  const sl = document.getElementById("klvSleigh");
  if (!sl || !isWinter() || reduced()) return;
  sl.classList.remove("fly");
  void sl.offsetWidth;
  sl.classList.add("fly");
  sleighTimer = setTimeout(triggerSleigh, 26000 + Math.random() * 14000);
 }

 function triggerShootingStar() {
  if (!isWinter() || reduced()) return;
  stars.push({
   x: Math.random() * window.innerWidth * 0.7,
   y: 85 + Math.random() * 120,
   vx: 9 + Math.random() * 4,
   vy: 4 + Math.random() * 2,
   t: 0,
   dur: 650
  });
  if (!raf) raf = requestAnimationFrame(tick);
  starTimer = setTimeout(triggerShootingStar, 12000 + Math.random() * 8000);
 }

 function updateVisibility() {
  ensureScene();
  const curTheme = document.body?.dataset?.theme || "";
  if (lastTheme && lastTheme !== curTheme && (curTheme === "winter" || lastTheme === "winter")) {
   const fw = document.getElementById("klvFrostWipe");
   if (fw && !reduced()) {
    fw.classList.add("active");
    setTimeout(() => fw.classList.remove("active"), 420);
   }
  }
  lastTheme = curTheme;

  const show = isWinter() && !reduced();
  for (const id of ["klvGarland", "klvHorizon", "klvSleigh", "klvSnowman", "klvGift", "klvBlizzardBtn", "klvNyCountdown"]) {
   document.getElementById(id)?.classList.toggle("show", show);
  }
  document.querySelectorAll(".klv-frost").forEach(el => el.classList.toggle("show", show));
  syncFlakes();
  clearTimeout(sleighTimer);
  clearTimeout(starTimer);
  if (show) {
   updateCountdown();
   sleighTimer = setTimeout(triggerSleigh, 6000);
   starTimer = setTimeout(triggerShootingStar, 4000);
   if (!raf) raf = requestAnimationFrame(tick);
  }
 }

 function tick(now) {
  if (!ctx || !canvas || document.hidden) { raf = 0; return; }
  const w = window.innerWidth, h = window.innerHeight;
  ctx.clearRect(0, 0, w, h);

  const blizzard = now < blizzardUntil;
  if (now - lastGust > (blizzard ? 900 : 3800)) {
   gustTarget = blizzard ? (Math.random() > 0.5 ? 4.5 : -4.5) : (Math.random() - 0.5) * 1.1;
   lastGust = now;
  }
  gust += (gustTarget - gust) * (blizzard ? 0.08 : 0.02);

  for (const f of flakes) {
   f.phase += blizzard ? 0.06 : 0.015;
   f.y += f.vy * (blizzard ? 2.4 : 1);
   f.x += f.vx + gust + Math.sin(f.phase) * (blizzard ? 1.4 : 0.35);
   if (f.y > h + 8) { f.y = -8; f.x = Math.random() * w; }
   if (f.x > w + 8) f.x = -8;
   if (f.x < -8) f.x = w + 8;
   ctx.save();
   ctx.globalAlpha = f.alpha;
   ctx.fillStyle = "#f4f9ff";
   ctx.beginPath();
   ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
   ctx.fill();
   ctx.restore();
  }

  // Shooting stars
  stars = stars.filter(st => {
   st.t += 16.6;
   const p = Math.min(1, st.t / st.dur);
   st.x += st.vx;
   st.y += st.vy;
   ctx.save();
   ctx.globalAlpha = 1 - p;
   const grad = ctx.createLinearGradient(st.x, st.y, st.x - st.vx * 8, st.y - st.vy * 8);
   grad.addColorStop(0, "#ffffff");
   grad.addColorStop(1, "transparent");
   ctx.strokeStyle = grad;
   ctx.lineWidth = 2;
   ctx.beginPath();
   ctx.moveTo(st.x, st.y);
   ctx.lineTo(st.x - st.vx * 8, st.y - st.vy * 8);
   ctx.stroke();
   ctx.restore();
   return p < 1;
  });

  // Cursor frost sparkle trail
  trail = trail.filter(tr => {
   tr.t += 16.6;
   const p = Math.min(1, tr.t / tr.dur);
   ctx.save();
   ctx.globalAlpha = (1 - p) * 0.8;
   ctx.fillStyle = "#cfefff";
   ctx.beginPath();
   ctx.arc(tr.x, tr.y, tr.r * (1 - p * 0.5), 0, Math.PI * 2);
   ctx.fill();
   ctx.restore();
   return p < 1;
  });

  // Snow & confetti bursts
  bursts = bursts.filter(b => {
   b.t += 16.6;
   const p = Math.min(1, b.t / b.dur);
   b.x += b.vx;
   b.y += b.vy;
   b.vy += 0.06;
   ctx.save();
   ctx.globalAlpha = (1 - p) * 0.94;
   ctx.fillStyle = b.color || "#f4f9ff";
   ctx.beginPath();
   ctx.arc(b.x, b.y, b.r * (1 - p * 0.3), 0, Math.PI * 2);
   ctx.fill();
   ctx.restore();
   return p < 1;
  });

  if ((isWinter() && !reduced() && flakes.length) || bursts.length || trail.length || stars.length) {
   raf = requestAnimationFrame(tick);
  } else {
   raf = 0;
  }
 }

 // Throttled cursor frost sparkle trail
 document.addEventListener("pointermove", e => {
  if (!isWinter() || reduced()) return;
  const now = performance.now();
  if (now - lastTrail < 48) return;
  lastTrail = now;
  trail.push({ x: e.clientX, y: e.clientY, r: 1.5 + Math.random() * 1.4, t: 0, dur: 420 });
  if (!raf) raf = requestAnimationFrame(tick);
 }, { passive: true });

 // Click snowburst on EVERY UI element + tiny sleigh bell on tab switch
 document.addEventListener("pointerdown", e => {
  if (!isWinter()) return;
  if (e.target.closest?.(".tab")) playChime(1480, 0.16, 0.02);
  if (e.target.closest?.("button, .tab, .tile, a, [role='switch'], #rail > *")) {
   spawnSnowBurst(e.clientX, e.clientY);
  }
 }, { passive: true });

 const mo = new MutationObserver(updateVisibility);
 if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ["data-theme"] });

 window.kleverWinter = {
  setIntensity(val) {
   intensity = Math.max(0, Math.min(100, Number(val) || 0));
   syncFlakes();
  },
  setSound(on) { soundEnabled = !!on; },
  burst: spawnSnowBurst,
  refresh: updateVisibility
 };

 if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
   mo.observe(document.body, { attributes: true, attributeFilter: ["data-theme"] });
   updateVisibility();
  });
 } else {
  updateVisibility();
 }
})();

document.addEventListener('visibilitychange', () => { if (!document.hidden && window.kleverWinter) window.kleverWinter.refresh(); });

// Klever v2.2.4: Hide New-Tab-only winter chrome layers when a website tab is active (event-driven, zero idle polling)
(function(){
 let lastOnSite = null;
 let pending = 0;
 function syncSiteState(){
  pending = 0;
  const body = document.body;
  if (!body) return;
  const onSite = (typeof tab !== "undefined" && !!tab && !!tab.url) || body.classList.contains("hasPage");
  if (onSite === lastOnSite) return;
  lastOnSite = onSite;
  body.classList.toggle("klv-site-active", onSite);
 }
 function scheduleSync(){
  if (!pending) pending = requestAnimationFrame(syncSiteState);
 }
 if (document.body) {
  new MutationObserver(scheduleSync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
 }
 if (window.chrome?.webview?.addEventListener) {
  window.chrome.webview.addEventListener("message", scheduleSync);
 }
 document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleSync(); });
 document.addEventListener("pointerdown", () => setTimeout(scheduleSync, 60), { passive: true });
 syncSiteState();
})();
