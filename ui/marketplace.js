// Shaders / Visual Mods & Shareable Marketplace via GitHub (Klever v1.0.36)
(function(){
 const SHADER_KEY = "klever.shader";
 const CATALOG_URL = "https://raw.githubusercontent.com/zlUnO/klever-browser/main/marketplace/catalog.json";
 const SHADERS = [
  ["none", "Выключен"],
  ["crt", "CRT Scanlines"],
  ["vignette", "Vignette Cinema"],
  ["grain", "Grain Film"],
  ["bloom", "Neon Bloom"],
  ["chromatic", "Chromatic Subtle"],
  ["paper", "Paper Warm"],
  ["eyecare", "Night Eye-Care"]
 ];
 const DEFAULT_CATALOG = [
  { id:"theme-midnight-glass", type:"theme", name:"Midnight Glass", author:"Klever Team", description:"Глубокий тёмный матовый стиль с неоновым фиолетовым акцентом.", accent:"#8774e1", accent2:"#a78bfa", shader:"vignette", intensity:30 },
  { id:"theme-cyber-crt", type:"shader", name:"Cyber CRT", author:"Klever Team", description:"Ретро-монитор с лёгкими сканлайнами и мягким свечением.", accent:"#00e5ff", accent2:"#7c3aed", shader:"crt", intensity:45 },
  { id:"theme-cinema-grain", type:"shader", name:"Cinema Grain", author:"Klever Team", description:"Тёплая плёночная текстура и кино-виньетка для вечернего просмотра.", accent:"#f59e0b", accent2:"#ef4444", shader:"grain", intensity:40 },
  { id:"theme-paper-warm", type:"theme", name:"Paper Warm", author:"Klever Team", description:"Мягкий тёплый фильтр для комфортного долгого чтения.", accent:"#d97706", accent2:"#fbbf24", shader:"paper", intensity:35 },
  { id:"theme-neon-bloom", type:"shader", name:"Neon Bloom", author:"Klever Team", description:"Лёгкий акцентный glow и минимальная хроматика в стиле sci-fi.", accent:"#ec4899", accent2:"#8b5cf6", shader:"bloom", intensity:50 },
  { id:"theme-night-eyecare", type:"shader", name:"Night Eye-Care", author:"Klever Team", description:"Снижение синего спектра для работы ночью без нагрузки на глаза.", accent:"#ea580c", accent2:"#facc15", shader:"eyecare", intensity:55 }
 ];

 let catalog = [...DEFAULT_CATALOG];
 let state = loadShaderState();

 function loadShaderState(){
  try{
   const raw = JSON.parse(localStorage.getItem(SHADER_KEY) || "{}");
   return { shader: raw.shader || "none", intensity: Number.isFinite(raw.intensity) ? raw.intensity : 40 };
  }catch{ return { shader: "none", intensity: 40 }; }
 }
 function saveShaderState(){
  try{ localStorage.setItem(SHADER_KEY, JSON.stringify(state)); }catch{}
 }

 function ensureLayer(){
  let el = document.getElementById("kleverShaderLayer");
  if(!el){
   el = document.createElement("div");
   el.id = "kleverShaderLayer";
   el.setAttribute("aria-hidden", "true");
   document.body.appendChild(el);
  }
  return el;
 }

 function applyShader(){
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const el = ensureLayer();
  if(reduced || state.shader === "none"){
   el.dataset.shader = "none";
   el.style.setProperty("--sh-int", "0");
   return;
  }
  el.dataset.shader = state.shader;
  el.style.setProperty("--sh-int", String(Math.max(0, Math.min(100, state.intensity)) / 100));
 }

 function encodeThemeShare(obj){
  const json = JSON.stringify(obj);
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return "klever-theme://" + b64;
 }

 function decodeThemeShare(input){
  const cleaned = String(input || "").trim().replace(/^klever-theme:\/\//i, "").replace(/^#theme=/i, "");
  const padded = cleaned.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((cleaned.length + 3) % 4);
  return JSON.parse(decodeURIComponent(escape(atob(padded))));
 }

 function applyPreset(item){
  if(!item) return;
  if(item.shader){ state.shader = item.shader; }
  if(Number.isFinite(item.intensity)){ state.intensity = item.intensity; }
  saveShaderState();
  applyShader();
  if(item.accent){
   document.documentElement.style.setProperty("--accent", item.accent);
  }
  if(item.accent2){
   document.documentElement.style.setProperty("--accent2", item.accent2);
  }
  if(typeof toast === "function") toast(`Применено: ${item.name || item.shader}`);
 }

 function openMarketplace(){
  let bg = document.getElementById("marketModalBackdrop");
  if(!bg){
   bg = document.createElement("div");
   bg.id = "marketModalBackdrop";
   bg.className = "v30-modal-bg";
   bg.innerHTML = `<div class="marketModal" role="dialog" aria-modal="true">
    <div class="marketHead">
     <h2>${window.t?.("market.title") || "Маркетплейс и шейдеры"}</h2>
     <button type="button" class="syncClose" data-mkt="close" aria-label="Закрыть">×</button>
    </div>
    <div id="marketBody"></div>
   </div>`;
   document.body.appendChild(bg);
   bg.addEventListener("click", e => { if(e.target === bg) closeMarketplace(); });
  }
  bg.hidden = false;
  renderMarketplace();
 }

 function closeMarketplace(){
  const bg = document.getElementById("marketModalBackdrop");
  if(bg) bg.hidden = true;
 }

 async function refreshCatalog(){
  try{
   const resp = await fetch(CATALOG_URL, { cache: "no-store" });
   if(!resp.ok) throw new Error("HTTP " + resp.status);
   const data = await resp.json();
   if(Array.isArray(data?.items) && data.items.length){
    catalog = data.items;
    renderMarketplace();
    if(typeof toast === "function") toast("Каталог обновлён с GitHub");
   }
  }catch{
   if(typeof toast === "function") toast("Офлайн: показан встроенный каталог");
  }
 }

 function renderMarketplace(){
  const body = document.getElementById("marketBody");
  if(!body) return;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  body.innerHTML = `
   <div class="mktControls">
    <label>Шейдер / мод
     <select id="mktShaderSel">${SHADERS.map(([k, lbl]) => `<option value="${k}"${state.shader === k ? " selected" : ""}>${esc(lbl)}</option>`).join("")}</select>
    </label>
    <label>Интенсивность: <b id="mktIntVal">${state.intensity}%</b>
     <input id="mktShaderInt" type="range" min="0" max="100" value="${state.intensity}">
    </label>
   </div>
   <div class="mktToolbar">
    <button type="button" class="syncBtn" data-mkt="refresh">Обновить с GitHub</button>
    <button type="button" class="syncBtn" data-mkt="share">Скопировать код темы</button>
    <button type="button" class="syncBtn" data-mkt="import">Импорт по коду</button>
    <button type="button" class="syncBtn" data-mkt="submit">Добавить свой мод (GitHub)</button>
    <button type="button" class="syncBtn ghost" data-mkt="reset">Выключить шейдер</button>
   </div>
   <div class="mktGrid">
    ${catalog.map((it, i) => `
     <div class="mktCard">
      <div class="mktSwatch" style="background:linear-gradient(120deg,${esc(it.accent || "#8774e1")},${esc(it.accent2 || "#a78bfa")})"></div>
      <div class="mktName">${esc(it.name)}</div>
      <div class="mktDesc">${esc(it.description)}</div>
      <button type="button" class="syncBtn primary" data-mkt-apply="${i}">Применить</button>
     </div>`).join("")}
   </div>
  `;
 }

 document.addEventListener("change", e => {
  if(e.target.id === "mktShaderSel"){
   state.shader = e.target.value;
   saveShaderState();
   applyShader();
  }
 });
 document.addEventListener("input", e => {
  if(e.target.id === "mktShaderInt"){
   state.intensity = Number(e.target.value) || 0;
   const lbl = document.getElementById("mktIntVal");
   if(lbl) lbl.textContent = state.intensity + "%";
   saveShaderState();
   applyShader();
  }
 });
 document.addEventListener("click", e => {
  const ap = e.target.closest?.("[data-mkt-apply]");
  if(ap){ applyPreset(catalog[Number(ap.dataset.mktApply)]); renderMarketplace(); return; }
  const b = e.target.closest?.("[data-mkt]");
  if(!b) return;
  const act = b.dataset.mkt;
  if(act === "open") openMarketplace();
  else if(act === "close") closeMarketplace();
  else if(act === "refresh") refreshCatalog();
  else if(act === "submit"){ const u = "https://github.com/zlUnO/klever-browser/issues/new?template=mod_submission.yml&labels=mod-submission"; try{ send("newUrl", u); }catch{ window.open(u, "_blank"); } }
  else if(act === "reset"){ state.shader = "none"; saveShaderState(); applyShader(); renderMarketplace(); }
  else if(act === "share"){
   const code = encodeThemeShare({
    name: "Custom Klever Theme",
    accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#8774e1",
    shader: state.shader,
    intensity: state.intensity
   });
   navigator.clipboard?.writeText(code).catch(()=>{});
   if(typeof toast === "function") toast("Код темы скопирован в буфер обмена");
  }
  else if(act === "import"){
   const code = prompt("Вставьте ссылку klever-theme://... или код темы:");
   if(!code) return;
   try{
    const preset = decodeThemeShare(code);
    applyPreset(preset);
    renderMarketplace();
   }catch{
    if(typeof toast === "function") toast("Некорректный код темы");
   }
  }
 });

 document.addEventListener("DOMContentLoaded", applyShader);
 window.openMarketplace = openMarketplace;
 window.closeMarketplace = closeMarketplace;
})();


// Official Klever Mod / Theme / Shader / Plugin API (klever.mod.v1)
window.klever = Object.freeze({
 apiVersion: "1.0",
 theme: {
  apply(opts){
   if(!opts || typeof opts !== "object") return;
   if(opts.accent) document.documentElement.style.setProperty("--accent", String(opts.accent));
   if(opts.accent2) document.documentElement.style.setProperty("--accent2", String(opts.accent2));
  }
 },
 shader: {
  apply(name, intensity = 40){
   const el = document.getElementById("kleverShaderLayer") || (() => {
    const d = document.createElement("div"); d.id = "kleverShaderLayer"; d.setAttribute("aria-hidden","true"); document.body.appendChild(d); return d;
   })();
   el.dataset.shader = String(name || "none");
   el.style.setProperty("--sh-int", String(Math.max(0, Math.min(100, Number(intensity)||0)) / 100));
  }
 },
 toast(msg){ if(typeof toast === "function") toast(String(msg || "")); },
 storage: {
  get(pluginId, key){
   try{ return JSON.parse(localStorage.getItem(`klever.mod.${pluginId}.${key}`)); }catch{ return null; }
  },
  set(pluginId, key, value){
   try{ localStorage.setItem(`klever.mod.${pluginId}.${key}`, JSON.stringify(value)); }catch{}
  }
 }
});
