// Klever v2.2.0 — Modular Canvas2D + CSS Animation Engine
(function () {
 const KEY = "klever.anim";
 const DEFAULTS = {
  master: true,
  tabFlip: true,
  leafTyping: true,
  particleErase: true,
  clickRipple: true,
  iceSelection: true,
  microAnim: true,
  snowIntensity: 70
 };

 const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
 let cfg = load();
 let canvas = null, ctx = null, raf = 0;
 let leaves = [], particles = [], ripples = [], sparkles = [];
 let selRects = [], selTime = 0;
 let lastTabIdx = -1;
 let lastInputText = "";

 function load() {
  try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY) || "{}")); }
  catch { return Object.assign({}, DEFAULTS); }
 }
 function save() {
  try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {}
 }
 function active(flag) {
  return cfg.master && !reduced() && (flag ? !!cfg[flag] : true);
 }

 function ensureCanvas() {
  if (canvas) return;
  canvas = document.createElement("canvas");
  canvas.id = "klvAnimCanvas";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  ctx = canvas.getContext("2d");
  resize();
  window.addEventListener("resize", resize);
 }
 function resize() {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = window.innerWidth + "px";
  canvas.style.height = window.innerHeight + "px";
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
 }
 function schedule() {
  if (raf || !active()) return;
  ensureCanvas();
  raf = requestAnimationFrame(tick);
 }
 function accentColor() {
  return getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#8774e1";
 }
 function isWinter() {
  return document.body?.dataset?.theme === "winter";
 }

 // Exact screen caret position inside an input/textarea via hidden mirror span
 function getCaretCoords(el) {
  const rect = el.getBoundingClientRect();
  if (el.isContentEditable) {
   const sel = window.getSelection();
   if (sel && sel.rangeCount) {
    const r = sel.getRangeAt(0).cloneRange();
    r.collapse(true);
    const cr = r.getBoundingClientRect();
    if (cr.width || cr.height) return { x: cr.left, y: cr.top + cr.height * 0.55 };
   }
  }
  const pos = el.selectionStart ?? el.value?.length ?? 0;
  const cs = getComputedStyle(el);
  const mirror = document.createElement("span");
  mirror.style.cssText = [
   "position:fixed", "visibility:hidden", "white-space:pre", "top:-9999px", "left:-9999px",
   "font:" + cs.font, "letter-spacing:" + cs.letterSpacing
  ].join(";");
  mirror.textContent = (el.value || "").slice(0, pos) || " ";
  document.body.appendChild(mirror);
  const w = mirror.getBoundingClientRect().width;
  mirror.remove();
  const padL = parseFloat(cs.paddingLeft) || 0;
  const x = Math.min(rect.right - 10, rect.left + padL + w - (el.scrollLeft || 0));
  const y = rect.top + rect.height * 0.52;
  return { x, y };
 }

 // 2. Falling-Leaf Typing Letters
 function spawnLeaf(ch, x, y) {
  if (!active("leafTyping") || !ch || ch.length > 2) return;
  const drop = 104 + Math.random() * 68;
  leaves.push({
   ch,
   tx: x,
   ty: y,
   sx: x + (Math.random() - 0.5) * 26,
   sy: y - drop,
   t: 0,
   dur: 1120 + Math.random() * 340,
   amp: 8 + Math.random() * 14,
   freq: 2.2 + Math.random() * 1.4,
   rot: (Math.random() - 0.5) * 0.9,
   color: isWinter() ? "#e8f8ff" : "#ffffff",
   glow: accentColor()
  });
  schedule();
 }

 // 3. Particle-Dissolve Erase (offscreen glyph sampling)
 function spawnEraseBurst(ch, x, y) {
  if (!active("particleErase") || !ch) return;
  const off = document.createElement("canvas");
  off.width = 24; off.height = 24;
  const octx = off.getContext("2d");
  octx.fillStyle = "#fff";
  octx.font = "bold 18px Manrope, Segoe UI, sans-serif";
  octx.textAlign = "center";
  octx.textBaseline = "middle";
  octx.fillText(ch[0], 12, 12);
  const pts = [];
  try {
   const img = octx.getImageData(0, 0, 24, 24).data;
   for (let py = 0; py < 24; py += 2) {
    for (let px = 0; px < 24; px += 2) {
     if (img[(py * 24 + px) * 4 + 3] > 110) pts.push([px - 12, py - 12]);
    }
   }
  } catch {}
  const count = Math.min(18, Math.max(10, pts.length || 12));
  const color = isWinter() ? "#8ae8ff" : accentColor();
  for (let i = 0; i < count; i++) {
   const p = pts.length ? pts[Math.floor(Math.random() * pts.length)] : [0, 0];
   const ang = Math.random() * Math.PI * 2;
   const spd = 0.8 + Math.random() * 2.4;
   particles.push({
    x: x + p[0],
    y: y + p[1],
    vx: Math.cos(ang) * spd,
    vy: Math.sin(ang) * spd - 0.6,
    sz: 1.8 + Math.random() * 2.2,
    life: 0,
    dur: 450 + Math.random() * 200,
    color
   });
  }
  schedule();
 }

 // 4. Click Ripple Ring
 function spawnRipple(x, y) {
  if (!active("clickRipple")) return;
  ripples.push({
   x, y, t: 0, dur: 460,
   color: isWinter() ? "#8ae8ff" : accentColor()
  });
  schedule();
 }

 // Sparkle trail for tab/sidebar dragging
 function spawnSparkle(x, y) {
  if (!active("microAnim")) return;
  sparkles.push({
   x: x + (Math.random() - 0.5) * 6,
   y: y + (Math.random() - 0.5) * 6,
   vx: (Math.random() - 0.5) * 0.8,
   vy: -0.4 - Math.random() * 0.9,
   sz: 2 + Math.random() * 2.5,
   t: 0,
   dur: 420,
   color: isWinter() ? "#ffd875" : accentColor()
  });
  schedule();
 }

 function tick(now) {
  if (!ctx || !canvas || document.hidden) { raf = 0; return; }
  const w = window.innerWidth, h = window.innerHeight;
  ctx.clearRect(0, 0, w, h);

  // Selection is rendered cleanly via #klvSelBox + #klvSelGlyphs (no square boxes)

  // Leaves
  leaves = leaves.filter(l => {
   l.t += 16.6;
   const p = Math.min(1, l.t / l.dur);
   const ease = 1 - Math.pow(1 - p, 3);
   const sway = Math.sin(p * Math.PI * l.freq) * l.amp * (1 - p);
   const x = l.sx + (l.tx - l.sx) * ease + sway;
   const y = l.sy + (l.ty - l.sy) * ease;
   const rot = l.rot * (1 - p) + Math.sin(p * Math.PI * 2) * 0.25 * (1 - p);
   const sx = 0.65 + 0.35 * Math.abs(Math.cos(p * Math.PI * 1.5));
   ctx.save();
   ctx.translate(x, y);
   ctx.rotate(rot);
   ctx.scale(sx, 1);
   ctx.globalAlpha = Math.min(1, p * 2.2) * (1 - (p > 0.88 ? (p - 0.88) / 0.12 : 0));
   ctx.font = "600 15px Manrope, Segoe UI, sans-serif";
   ctx.fillStyle = l.color;
   ctx.shadowColor = l.glow;
   ctx.shadowBlur = p > 0.78 ? 10 : 4;
   ctx.fillText(l.ch, -4, 5);
   ctx.restore();
   return p < 1;
  });

  // Erase particles
  particles = particles.filter(pt => {
   pt.life += 16.6;
   const p = Math.min(1, pt.life / pt.dur);
   pt.x += pt.vx;
   pt.y += pt.vy;
   pt.vx *= 0.96;
   pt.vy += 0.04;
   ctx.save();
   ctx.globalAlpha = 1 - p;
   ctx.fillStyle = pt.color;
   ctx.beginPath();
   ctx.arc(pt.x, pt.y, pt.sz * (1 - p * 0.5), 0, Math.PI * 2);
   ctx.fill();
   ctx.restore();
   return p < 1;
  });

  // Click ripples
  ripples = ripples.filter(rp => {
   rp.t += 16.6;
   const p = Math.min(1, rp.t / rp.dur);
   const ease = 1 - Math.pow(1 - p, 2.2);
   const rad = 6 + (64 - 6) * ease;
   ctx.save();
   ctx.globalAlpha = (1 - p) * 0.75;
   ctx.strokeStyle = rp.color;
   ctx.lineWidth = 1.5;
   ctx.beginPath();
   ctx.arc(rp.x, rp.y, rad, 0, Math.PI * 2);
   ctx.stroke();
   ctx.restore();
   return p < 1;
  });

  // Drag sparkles
  sparkles = sparkles.filter(sp => {
   sp.t += 16.6;
   const p = Math.min(1, sp.t / sp.dur);
   sp.x += sp.vx;
   sp.y += sp.vy;
   ctx.save();
   ctx.globalAlpha = 1 - p;
   ctx.fillStyle = sp.color;
   ctx.beginPath();
   ctx.arc(sp.x, sp.y, sp.sz * (1 - p * 0.6), 0, Math.PI * 2);
   ctx.fill();
   ctx.restore();
   return p < 1;
  });

  if (leaves.length || particles.length || ripples.length || sparkles.length) {
   raf = requestAnimationFrame(tick);
  } else {
   raf = 0;
  }
 }

 // 1. Directional Tab Page-Flip + gliding active pill
 function updateTabPill() {
  const tabsEl = document.getElementById("tabs");
  if (!tabsEl) return;
  let pill = document.getElementById("klvTabPill");
  if (!pill) {
   pill = document.createElement("div");
   pill.id = "klvTabPill";
   tabsEl.appendChild(pill);
  }
  const activeTab = tabsEl.querySelector(".tab.active, .active");
  if (!activeTab || !active("tabFlip")) {
   pill.style.opacity = "0";
   return;
  }
  const tr = tabsEl.getBoundingClientRect();
  const ar = activeTab.getBoundingClientRect();
  pill.style.width = Math.max(18, Math.round(ar.width - 16)) + "px";
  pill.style.transform = `translateX(${Math.round(ar.left - tr.left + 8)}px)`;
  pill.style.opacity = "1";
 }
 function onTabClick() {
  const tabsEl = document.getElementById("tabs");
  if (!tabsEl) return;
  const list = Array.from(tabsEl.querySelectorAll(".tab"));
  const idx = list.findIndex(el => el.classList.contains("active"));
  if (idx >= 0 && lastTabIdx >= 0 && idx !== lastTabIdx && active("tabFlip")) {
   const target = document.getElementById("start") || document.body;
   const cls = idx > lastTabIdx ? "klv-tab-flip-right" : "klv-tab-flip-left";
   target.classList.remove("klv-tab-flip-right", "klv-tab-flip-left");
   void target.offsetWidth;
   target.classList.add(cls);
   setTimeout(() => target.classList.remove(cls), 290);
  }
  if (idx >= 0) lastTabIdx = idx;
  updateTabPill();
 }

 // Global listeners
 document.addEventListener("pointerdown", e => {
  spawnRipple(e.clientX, e.clientY);
  setTimeout(onTabClick, 40);
 }, { passive: true });

 document.addEventListener("keydown", e => {
  const el = document.activeElement;
  if (!el || !(el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
  if (el.type === "password" || el.closest?.('pre,code,.monaco-editor,.cm-editor')) return;
  if (e.key === "Backspace" || e.key === "Delete") {
   const val = el.value || el.textContent || "";
   const pos = el.selectionStart ?? val.length;
   const delChar = e.key === "Backspace" ? val[pos - 1] : val[pos];
   if (delChar && delChar.trim()) {
    const c = getCaretCoords(el);
    spawnEraseBurst(delChar, c.x, c.y);
   }
  } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
   const c = getCaretCoords(el);
   spawnLeaf(e.key, c.x, c.y);
  }
 });

 let _selRaf = 0, _selBox = null, _selGlyphs = null;
 const SEL_GLYPH_CAP = 140;
 function ensureSelLayers() {
  if (!_selBox) {
   _selBox = document.createElement("div");
   _selBox.id = "klvSelBox";
   _selBox.setAttribute("aria-hidden", "true");
   document.body.appendChild(_selBox);
  }
  if (!_selGlyphs) {
   _selGlyphs = document.createElement("div");
   _selGlyphs.id = "klvSelGlyphs";
   _selGlyphs.setAttribute("aria-hidden", "true");
   document.body.appendChild(_selGlyphs);
  }
 }
 function hideSelLayers() {
  if (_selBox) _selBox.style.opacity = "0";
  if (_selGlyphs) { _selGlyphs.style.opacity = "0"; _selGlyphs.textContent = ""; }
  selRects = [];
 }
 function updateSelLayers() {
  _selRaf = 0;
  if (!active("iceSelection")) { hideSelLayers(); return; }
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) { hideSelLayers(); return; }
  const range = sel.getRangeAt(0);
  const host = range.commonAncestorContainer.nodeType === 1
   ? range.commonAncestorContainer
   : range.commonAncestorContainer.parentElement;
  if (host && host.closest && host.closest('pre,code,.monaco-editor,.cm-editor,[contenteditable="true"]')) {
   hideSelLayers(); return;
  }
  const boxes = [];
  for (const r of range.getClientRects()) {
   if (r.width > 0.5 && r.height > 0.5) boxes.push(r);
  }
  try {
   const imgs = host?.querySelectorAll ? host.querySelectorAll("img") : [];
   for (const img of imgs) {
    if (range.intersectsNode(img)) {
     const ir = img.getBoundingClientRect();
     if (ir.width > 2 && ir.height > 2) boxes.push(ir);
    }
   }
  } catch {}
  if (!boxes.length) { hideSelLayers(); return; }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of boxes) {
   if (b.left < minX) minX = b.left;
   if (b.top < minY) minY = b.top;
   if (b.right > maxX) maxX = b.right;
   if (b.bottom > maxY) maxY = b.bottom;
  }
  ensureSelLayers();
  const pad = 3;
  _selBox.style.transform = `translate3d(${(minX - pad).toFixed(1)}px, ${(minY - pad).toFixed(1)}px, 0)`;
  _selBox.style.width = `${Math.max(4, maxX - minX + pad * 2).toFixed(1)}px`;
  _selBox.style.height = `${Math.max(4, maxY - minY + pad * 2).toFixed(1)}px`;
  _selBox.style.opacity = "1";

  const text = sel.toString();
  _selGlyphs.textContent = "";
  if (text.length > 0 && text.length <= SEL_GLYPH_CAP) {
   const frag = document.createDocumentFragment();
   const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
   let cur = range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer : walker.nextNode();
   let rendered = 0;
   while (cur && rendered < SEL_GLYPH_CAP) {
    if (range.intersectsNode(cur) && cur.textContent) {
     const pEl = cur.parentElement;
     const cs = pEl ? getComputedStyle(pEl) : null;
     const start = cur === range.startContainer ? range.startOffset : 0;
     const end = cur === range.endContainer ? range.endOffset : cur.textContent.length;
     for (let i = start; i < end && rendered < SEL_GLYPH_CAP; i++) {
      const ch = cur.textContent[i];
      if (!ch || !ch.trim()) continue;
      try {
       const cr = document.createRange();
       cr.setStart(cur, i);
       cr.setEnd(cur, i + 1);
       const b = cr.getBoundingClientRect();
       if (b.width <= 0.5 || b.height <= 0.5) continue;
       const sp = document.createElement("span");
       sp.className = "klv-sel-glyph";
       sp.textContent = ch;
       sp.style.left = b.left.toFixed(1) + "px";
       sp.style.top = b.top.toFixed(1) + "px";
       sp.style.lineHeight = b.height.toFixed(1) + "px";
       if (cs) {
        sp.style.fontFamily = cs.fontFamily;
        sp.style.fontSize = cs.fontSize;
        sp.style.fontWeight = cs.fontWeight;
        sp.style.fontStyle = cs.fontStyle;
        sp.style.letterSpacing = cs.letterSpacing;
       }
       frag.appendChild(sp);
       rendered++;
      } catch {}
     }
    }
    if (cur === range.commonAncestorContainer) break;
    cur = walker.nextNode();
   }
   _selGlyphs.appendChild(frag);
   _selGlyphs.style.opacity = rendered ? "1" : "0";
  } else {
   _selGlyphs.style.opacity = "0";
  }
 }
 document.addEventListener("selectionchange", () => {
  if (_selRaf) return;
  _selRaf = requestAnimationFrame(updateSelLayers);
 }, { passive: true });
 window.addEventListener("scroll", () => {
  if (_selBox && _selBox.style.opacity === "1" && !_selRaf) _selRaf = requestAnimationFrame(updateSelLayers);
 }, { passive: true, capture: true });

 document.addEventListener("drag", e => {
  if (e.clientX || e.clientY) spawnSparkle(e.clientX, e.clientY);
 }, { passive: true });

 function applyFlags() {
  document.body.classList.toggle("klv-micro", active("microAnim"));
  updateTabPill();
 }

 window.kleverAnim = {
  getConfig: () => Object.assign({}, cfg),
  setConfig(patch) {
   cfg = Object.assign({}, cfg, patch);
   save();
   applyFlags();
   window.kleverWinter?.setIntensity?.(cfg.snowIntensity);
  },
  reset() {
   cfg = Object.assign({}, DEFAULTS);
   save();
   applyFlags();
   window.kleverWinter?.setIntensity?.(cfg.snowIntensity);
  },
  spawnSnowBurstAt: null
 };

 if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => { applyFlags(); setTimeout(onTabClick, 120); });
 } else {
  applyFlags();
  setTimeout(onTabClick, 120);
 }
})();
