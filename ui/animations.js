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
  let resizeRaf = 0;
  window.addEventListener("resize", () => {
   if (!resizeRaf) resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; resize(); });
  }, { passive: true });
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
 let _selRO = null, _selMO = null, _selObserved = null;
 const SEL_GLYPH_CAP = 750;
 const SEL_MAX_LINES = 24;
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
 function disconnectSelObservers() {
  if (_selRO) { try { _selRO.disconnect(); } catch {} _selRO = null; }
  if (_selMO) { try { _selMO.disconnect(); } catch {} _selMO = null; }
  _selObserved = null;
 }
 function hideSelLayers(keepFallback) {
  disconnectSelObservers();
  if (_selBox) { _selBox.style.opacity = "0"; _selBox.textContent = ""; }
  if (_selGlyphs) { _selGlyphs.style.opacity = "0"; _selGlyphs.textContent = ""; }
  if (!keepFallback) document.documentElement.classList.remove("klv-sel-fallback");
  selRects = [];
 }
 function isClippedHidden(cs) {
  const clip = cs.clip || "";
  if (/rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)/.test(clip)) return true;
  const cp = cs.clipPath || "";
  if (/inset\(\s*(?:50|100)%/.test(cp)) return true;
  return false;
 }
 function isElVisible(el) {
  let cur = el;
  let depth = 0;
  while (cur && cur.nodeType === 1 && depth < 40) {
   if (cur.getAttribute?.("aria-hidden") === "true") return false;
   if (cur.tagName === "DETAILS" && !cur.open && !el.closest("summary")) return false;
   const cls = typeof cur.className === "string" ? cur.className : "";
   if (/\b(sr-only|visually-hidden|screen-reader-text)\b/.test(cls)) return false;
   const cs = getComputedStyle(cur);
   if (cs.display === "none" || cs.visibility === "hidden" || cs.visibility === "collapse") return false;
   if (parseFloat(cs.opacity) <= 0.05) return false;
   if (isClippedHidden(cs)) return false;
   cur = cur.parentElement;
   depth++;
  }
  return true;
 }
 function getClipBounds(el, vw, vh) {
  let left = 0, top = 0, right = vw, bottom = vh;
  let cur = el;
  let depth = 0;
  while (cur && cur.nodeType === 1 && cur !== document.documentElement && depth < 40) {
   const cs = getComputedStyle(cur);
   const ovx = cs.overflowX, ovy = cs.overflowY;
   if (ovx === "hidden" || ovx === "clip" || ovx === "auto" || ovx === "scroll" ||
       ovy === "hidden" || ovy === "clip" || ovy === "auto" || ovy === "scroll") {
    const cr = cur.getBoundingClientRect();
    if (ovx === "hidden" || ovx === "clip" || ovx === "auto" || ovx === "scroll") {
     left = Math.max(left, cr.left);
     right = Math.min(right, cr.right);
    }
    if (ovy === "hidden" || ovy === "clip" || ovy === "auto" || ovy === "scroll") {
     top = Math.max(top, cr.top);
     bottom = Math.min(bottom, cr.bottom);
    }
    if (right <= left || bottom <= top) return null;
   }
   cur = cur.parentElement;
   depth++;
  }
  return { left, top, right, bottom };
 }
 function clipRect(r, cb) {
  if (!cb || (r.width <= 1 && r.height <= 1)) return null;
  const left = Math.max(r.left, cb.left);
  const top = Math.max(r.top, cb.top);
  const right = Math.min(r.right, cb.right);
  const bottom = Math.min(r.bottom, cb.bottom);
  if (right - left <= 2 || bottom - top <= 2) return null;
  return { left, top, right, bottom };
 }
 function observeHost(hostEl) {
  if (!hostEl || hostEl === _selObserved) return;
  disconnectSelObservers();
  _selObserved = hostEl;
  if (typeof ResizeObserver === "function") {
   try {
    _selRO = new ResizeObserver(scheduleSelUpdate);
    _selRO.observe(hostEl);
   } catch {}
  }
  if (typeof MutationObserver === "function") {
   try {
    _selMO = new MutationObserver(scheduleSelUpdate);
    _selMO.observe(hostEl, { childList: true, subtree: true, characterData: true });
   } catch {}
  }
 }
 function mergeLineRects(raw) {
  const sorted = raw
   .filter(r => (r.right - r.left) > 2 && (r.bottom - r.top) > 2)
   .sort((a, b) => Math.abs(a.top - b.top) < 6 ? a.left - b.left : a.top - b.top);
  const lines = [];
  for (const r of sorted) {
   const prev = lines[lines.length - 1];
   if (prev) {
    const overlapY = Math.min(prev.bottom, r.bottom) - Math.max(prev.top, r.top);
    const minH = Math.min(prev.bottom - prev.top, r.bottom - r.top);
    if (overlapY > minH * 0.45 && r.left <= prev.right + 18) {
     prev.left = Math.min(prev.left, r.left);
     prev.top = Math.min(prev.top, r.top);
     prev.right = Math.max(prev.right, r.right);
     prev.bottom = Math.max(prev.bottom, r.bottom);
     continue;
    }
   }
   lines.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  }
  return lines;
 }
 function updateSelLayers() {
  _selRaf = 0;
  if (document.hidden || !active("iceSelection")) { hideSelLayers(false); return; }
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) { hideSelLayers(false); return; }
  if (!sel.toString().trim()) { hideSelLayers(false); return; }
  const range = sel.getRangeAt(0);
  const host = range.commonAncestorContainer.nodeType === 1
   ? range.commonAncestorContainer
   : range.commonAncestorContainer.parentElement;
  if (host && host.closest && host.closest('pre,code,.monaco-editor,.cm-editor,[contenteditable="true"]')) {
   hideSelLayers(false); return;
  }
  const vw = window.innerWidth, vh = window.innerHeight;
  const rawRects = [];
  const textNodes = [];
  const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  let cur = range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer : walker.nextNode();
  let scanned = 0;
  while (cur && scanned < 2000) {
   scanned++;
   if (range.intersectsNode(cur) && cur.textContent && cur.textContent.trim().length > 0) {
    const pEl = cur.parentElement;
    if (pEl && isElVisible(pEl)) {
     const cb = getClipBounds(pEl, vw, vh);
     if (cb) {
      let anyVis = false;
      try {
       const sr = document.createRange();
       sr.setStart(cur, cur === range.startContainer ? range.startOffset : 0);
       sr.setEnd(cur, cur === range.endContainer ? range.endOffset : cur.textContent.length);
       for (const r of sr.getClientRects()) {
        const cr = clipRect(r, cb);
        if (cr) { rawRects.push(cr); anyVis = true; }
       }
      } catch {}
      if (anyVis) textNodes.push({ tn: cur, cb });
     }
    }
   }
   if (cur === range.commonAncestorContainer) break;
   cur = walker.nextNode();
  }
  try {
   const imgs = host?.querySelectorAll ? host.querySelectorAll("img") : [];
   for (const img of imgs) {
    if (range.intersectsNode(img) && isElVisible(img)) {
     const cb = getClipBounds(img, vw, vh);
     const cr = clipRect(img.getBoundingClientRect(), cb);
     if (cr && (cr.right - cr.left) > 4 && (cr.bottom - cr.top) > 4) rawRects.push(cr);
    }
   }
  } catch {}
  const lines = mergeLineRects(rawRects);
  if (!lines.length) { hideSelLayers(false); return; }

  if (lines.length > SEL_MAX_LINES) {
   ensureSelLayers();
   hideSelLayers(true);
   document.documentElement.classList.add("klv-sel-fallback");
   return;
  }

  observeHost(host);
  ensureSelLayers();
  const padX = 5, padY = 1.5;
  const boxNodes = _selBox.children;
  for (let i = 0; i < lines.length; i++) {
   const b = lines[i];
   let el = boxNodes[i];
   if (!el) {
    el = document.createElement("div");
    el.className = "klv-sel-line";
    _selBox.appendChild(el);
   }
   el.style.transform = `translate3d(${(b.left - padX).toFixed(1)}px, ${(b.top - padY).toFixed(1)}px, 0)`;
   el.style.width = `${Math.max(4, b.right - b.left + padX * 2).toFixed(1)}px`;
   el.style.height = `${Math.max(4, b.bottom - b.top + padY * 2).toFixed(1)}px`;
  }
  while (_selBox.children.length > lines.length) _selBox.lastElementChild.remove();
  _selBox.style.opacity = "1";

  const frag = document.createDocumentFragment();
  let rendered = 0, hitCap = false;
  for (const item of textNodes) {
   if (hitCap) break;
   const tn = item.tn, cb = item.cb;
   const pEl = tn.parentElement;
   const cs = pEl ? getComputedStyle(pEl) : null;
   const start = tn === range.startContainer ? range.startOffset : 0;
   const end = tn === range.endContainer ? range.endOffset : tn.textContent.length;
   for (let i = start; i < end; i++) {
    const ch = tn.textContent[i];
    if (!ch || !ch.trim()) continue;
    try {
     const cr = document.createRange();
     cr.setStart(tn, i);
     cr.setEnd(tn, i + 1);
     const b = cr.getBoundingClientRect();
     if (b.width <= 0.5 || b.height <= 0.5) continue;
     if (b.bottom < cb.top || b.top > cb.bottom || b.right < cb.left || b.left > cb.right) continue;
     if (rendered >= SEL_GLYPH_CAP) { hitCap = true; break; }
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
  _selGlyphs.textContent = "";
  if (hitCap) {
   hideSelLayers(true);
   document.documentElement.classList.add("klv-sel-fallback");
  } else {
   document.documentElement.classList.remove("klv-sel-fallback");
   _selGlyphs.appendChild(frag);
   _selGlyphs.style.opacity = rendered ? "1" : "0";
  }
 }
 function scheduleSelUpdate() {
  if (_selRaf) return;
  _selRaf = requestAnimationFrame(updateSelLayers);
 }
 document.addEventListener("selectionchange", scheduleSelUpdate, { passive: true });
 document.addEventListener("scroll", scheduleSelUpdate, { passive: true, capture: true });
 window.addEventListener("wheel", scheduleSelUpdate, { passive: true, capture: true });
 window.addEventListener("resize", scheduleSelUpdate, { passive: true });
 window.addEventListener("blur", () => hideSelLayers(false), { passive: true });
 window.addEventListener("pagehide", () => hideSelLayers(false), { passive: true });
 document.addEventListener("visibilitychange", () => { if (document.hidden) hideSelLayers(false); }, { passive: true });
 document.addEventListener("mousedown", () => { setTimeout(scheduleSelUpdate, 0); }, { passive: true, capture: true });
 document.addEventListener("pointerdown", () => { setTimeout(scheduleSelUpdate, 0); }, { passive: true, capture: true });
 document.addEventListener("keydown", e => { if (e.key === "Escape") hideSelLayers(false); }, { passive: true, capture: true });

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

/* v2.3.3: Pause animations when tab/window is hidden + 60 FPS search launch */
document.addEventListener("visibilitychange", () => {
 document.body.classList.toggle("klv-tab-hidden", document.hidden);
});
document.addEventListener("submit", (e) => {
 const form = e.target;
 if (form && form.id === "searchForm") {
  form.classList.remove("klv-launching");
  void form.offsetWidth;
  form.classList.add("klv-launching");
  setTimeout(() => form.classList.remove("klv-launching"), 380);
 }
}, true);
