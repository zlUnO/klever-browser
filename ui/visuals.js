// Klever v2.1.0: Deep Visual Customization Engine (Scale, Radius, Blur, Opacity, Density, Font, Ambient Glow)
(function(){
 const KEY = "klever.visuals";
 const DEFAULTS = {
  scale: 100,
  radius: 12,
  blur: 14,
  opacity: 86,
  density: "comfortable",
  accent: "#8774e1",
  font: "manrope",
  ambientGlow: false
 };
 const FONTS = {
  manrope: '"Manrope", "Segoe UI", system-ui, sans-serif',
  system: 'system-ui, "Segoe UI", sans-serif',
  segoe: '"Segoe UI", Tahoma, sans-serif',
  mono: '"JetBrains Mono", "Cascadia Code", Consolas, monospace'
 };

 let cfg = load();

 function load(){
  try{ return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY) || "{}")); }
  catch{ return Object.assign({}, DEFAULTS); }
 }
 function save(){
  try{ localStorage.setItem(KEY, JSON.stringify(cfg)); }catch{}
 }
 function apply(){
  const r = document.documentElement.style;
  r.setProperty("--k-ui-scale", String((cfg.scale || 100) / 100));
  r.setProperty("--k-radius", (cfg.radius ?? 12) + "px");
  r.setProperty("--k-blur", (cfg.blur ?? 14) + "px");
  r.setProperty("--k-glass-alpha", String((cfg.opacity ?? 86) / 100));
  r.setProperty("--k-font", FONTS[cfg.font] || FONTS.manrope);
  if(cfg.accent) r.setProperty("--accent", cfg.accent);
  document.body.dataset.density = cfg.density || "comfortable";
  document.body.dataset.ambientGlow = cfg.ambientGlow ? "1" : "0";
 }

 function openVisualsModal(){
  let bg = document.getElementById("visualsModalBackdrop");
  if(!bg){
   bg = document.createElement("div");
   bg.id = "visualsModalBackdrop";
   bg.className = "v30-modal-bg";
   bg.innerHTML = `<div class="syncModal" role="dialog" aria-modal="true">
    <div class="syncHead">
     <h2>Визуал и анимации</h2>
     <button type="button" class="syncClose" data-vis="close" aria-label="Закрыть">×</button>
    </div>
    <div id="visBody"></div>
   </div>`;
   document.body.appendChild(bg);
   bg.addEventListener("click", e => { if(e.target === bg) closeVisualsModal(); });
  }
  bg.hidden = false;
  render();
 }
 function closeVisualsModal(){
  const bg = document.getElementById("visualsModalBackdrop");
  if(bg) bg.hidden = true;
 }
 function render(){
  const body = document.getElementById("visBody");
  if(!body) return;
  body.innerHTML = `
   <div class="visGrid">
    <label class="visField">Масштаб интерфейса: <b id="visScaleVal">${cfg.scale}%</b>
     <input type="range" min="85" max="125" step="5" id="visScale" value="${cfg.scale}">
    </label>
    <label class="visField">Скругление углов: <b id="visRadiusVal">${cfg.radius}px</b>
     <input type="range" min="0" max="20" step="1" id="visRadius" value="${cfg.radius}">
    </label>
    <label class="visField">Размытие стекла: <b id="visBlurVal">${cfg.blur}px</b>
     <input type="range" min="0" max="32" step="2" id="visBlur" value="${cfg.blur}">
    </label>
    <label class="visField">Непрозрачность: <b id="visOpVal">${cfg.opacity}%</b>
     <input type="range" min="50" max="100" step="2" id="visOpacity" value="${cfg.opacity}">
    </label>
    <label class="visField">Плотность интерфейса
     <select id="visDensity">
      <option value="compact"${cfg.density==="compact"?" selected":""}>Компактная</option>
      <option value="comfortable"${cfg.density==="comfortable"?" selected":""}>Комфортная</option>
      <option value="spacious"${cfg.density==="spacious"?" selected":""}>Просторная</option>
     </select>
    </label>
    <label class="visField">Шрифт
     <select id="visFont">
      <option value="manrope"${cfg.font==="manrope"?" selected":""}>Manrope</option>
      <option value="system"${cfg.font==="system"?" selected":""}>System UI</option>
      <option value="segoe"${cfg.font==="segoe"?" selected":""}>Segoe UI</option>
      <option value="mono"${cfg.font==="mono"?" selected":""}>JetBrains Mono</option>
     </select>
    </label>
    <label class="visField">Акцентный цвет
     <input type="color" id="visAccent" value="${cfg.accent}">
    </label>
    <label class="visToggle" style="align-self:end;padding-bottom:6px">
     <input type="checkbox" id="visGlow"${cfg.ambientGlow?" checked":""}>
     <span>Анимированное фоновое свечение</span>
    </label>
   </div>
   <div class="animSectionTitle">Анимации и зимние эффекты</div>
   <div class="animGrid" id="visAnimPanel"></div>
   <div class="syncActions" style="margin-top:10px">
    <button type="button" class="syncBtn ghost" data-vis="reset">Сбросить</button>
    <button type="button" class="syncBtn primary" data-vis="close">Готово</button>
   </div>
  `;
 }

 document.addEventListener("input", e => {
  const id = e.target.id;
  if(id === "visScale"){ cfg.scale = Number(e.target.value); document.getElementById("visScaleVal").textContent = cfg.scale + "%"; }
  else if(id === "visRadius"){ cfg.radius = Number(e.target.value); document.getElementById("visRadiusVal").textContent = cfg.radius + "px"; }
  else if(id === "visBlur"){ cfg.blur = Number(e.target.value); document.getElementById("visBlurVal").textContent = cfg.blur + "px"; }
  else if(id === "visOpacity"){ cfg.opacity = Number(e.target.value); document.getElementById("visOpVal").textContent = cfg.opacity + "%"; }
  else if(id === "visAccent"){ cfg.accent = e.target.value; }
  else return;
  save(); apply();
 });
 document.addEventListener("change", e => {
  const id = e.target.id;
  if(id === "visDensity"){ cfg.density = e.target.value; }
  else if(id === "visFont"){ cfg.font = e.target.value; }
  else if(id === "visGlow"){ cfg.ambientGlow = !!e.target.checked; }
  else return;
  save(); apply();
 });
 document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-vis]");
  if(!b) return;
  if(b.dataset.vis === "open") openVisualsModal();
  else if(b.dataset.vis === "close") closeVisualsModal();
  else if(b.dataset.vis === "reset"){ cfg = Object.assign({}, DEFAULTS); save(); apply(); render(); }
 });

 document.addEventListener("DOMContentLoaded", apply);
 window.openVisualsModal = openVisualsModal;
 window.closeVisualsModal = closeVisualsModal;
})();

// Klever v2.2.0: Adaptive Theme live palette receiver
(function(){
 const bridge = window.chrome?.webview;
 if(!bridge) return;
 const KEYS = ["--k-ad-bg","--k-ad-surface","--k-ad-border","--k-ad-accent","--k-ad-accent2","--k-ad-glow"];
 function reset(){
  const s = document.body.style;
  for(const k of KEYS) s.removeProperty(k);
 }
 bridge.addEventListener("message", e => {
  const ad = e.data?.adaptiveTheme;
  if(!ad) return;
  if(ad.reset){ reset(); return; }
  if(ad.ok){
   const s = document.body.style;
   s.setProperty("--k-ad-bg", ad.bg);
   s.setProperty("--k-ad-surface", ad.surface);
   s.setProperty("--k-ad-border", ad.border);
   s.setProperty("--k-ad-accent", ad.accent);
   s.setProperty("--k-ad-accent2", ad.accent2);
   s.setProperty("--k-ad-glow", ad.glow);
  }
 });
})();

// Klever v2.2.0: Animation & Winter settings panel controller
(function(){
 function renderAnim(){
  const host = document.getElementById("visAnimPanel");
  if(!host || !window.kleverAnim) return;
  const ac = window.kleverAnim.getConfig();
  const wSound = localStorage.getItem("klever.winterSound") === "1";
  const items = [
   ["master", "Все анимации (мастер)"],
   ["tabFlip", "Переворот вкладок"],
   ["leafTyping", "Падающие буквы-листья"],
   ["particleErase", "Частицы при удалении"],
   ["clickRipple", "Круг от клика"],
   ["iceSelection", "Ледяная обводка выделения"],
   ["microAnim", "Микро-анимации UI"]
  ];
  host.innerHTML = items.map(([k, lbl]) =>
   `<label><input type="checkbox" data-anim-k="${k}"${ac[k]?" checked":""}><span>${lbl}</span></label>`
  ).join("") +
  `<label><input type="checkbox" id="visWinterSound"${wSound?" checked":""}><span>Зимние звуки (тихо)</span></label><label><input type="checkbox" id="visWinterSites"${localStorage.getItem("klever.winterSites")!=="0"?" checked":""}><span>Зимняя тёмная тема сайтов</span></label>` +
  `<label><input type="checkbox" id="visWinterGarland"${localStorage.getItem("klever.winterGarland")!=="0"?" checked":""}><span>Сайт: гирлянда и морозные углы</span></label>` +
  `<label><input type="checkbox" id="visWinterSleigh"${localStorage.getItem("klever.winterSleigh")!=="0"?" checked":""}><span>Сайт: пролёт саней Санты</span></label>` +
  `<label class="visField" style="grid-column:1/-1;margin-top:4px">Сайт: сила снега
    <select id="visSiteSnow" style="margin-left:8px">
      <option value="0"${(localStorage.getItem("klever.winterSiteSnow")||"50")==="0"?" selected":""}>Выкл (0)</option>
      <option value="25"${(localStorage.getItem("klever.winterSiteSnow")||"50")==="25"?" selected":""}>Лёгкий (25)</option>
      <option value="50"${(localStorage.getItem("klever.winterSiteSnow")||"50")==="50"?" selected":""}>Средний (50)</option>
      <option value="90"${(localStorage.getItem("klever.winterSiteSnow")||"50")==="90"?" selected":""}>Метель (90)</option>
    </select>
   </label>` +
  `<label class="visField" style="grid-column:1/-1;margin-top:4px">Сайт: новогодний акцент
    <select id="visSiteAccent" style="margin-left:8px">
      <option value="cyan"${(localStorage.getItem("klever.winterSiteAccent")||"cyan")==="cyan"?" selected":""}>Арктика (Cyan)</option>
      <option value="gold"${(localStorage.getItem("klever.winterSiteAccent")||"cyan")==="gold"?" selected":""}>Золотая гирлянда (Gold)</option>
      <option value="emerald"${(localStorage.getItem("klever.winterSiteAccent")||"cyan")==="emerald"?" selected":""}>Еловый (Emerald)</option>
      <option value="rose"${(localStorage.getItem("klever.winterSiteAccent")||"cyan")==="rose"?" selected":""}>Клюква (Candy Rose)</option>
    </select>
   </label>` +
  `<div style="grid-column:1/-1;display:flex;gap:8px;align-items:center;margin-top:4px;flex-wrap:wrap">
     <button type="button" id="visSiteExcludeBtn" style="padding:5px 10px;border-radius:8px;cursor:pointer">Отключить зимний вид на этом сайте</button>
     <span id="visSiteExcludeList" style="font-size:11px;opacity:0.75"></span>
   </div>` +
  `<label class="visField" style="grid-column:1/-1;margin-top:4px">Интенсивность снега (Новая вкладка): <b id="visSnowVal">${ac.snowIntensity}%</b>
    <input type="range" min="10" max="100" step="5" id="visSnowRange" value="${ac.snowIntensity}">
   </label>`;
 }
 let _visObsT = 0;
 const obs = new MutationObserver(() => {
  if(document.hidden || _visObsT) return;
  _visObsT = setTimeout(() => {
   _visObsT = 0;
   const p = document.getElementById("visAnimPanel");
   if(p && !p.children.length) renderAnim();
  }, 300);
 });
 obs.observe(document.body, { childList: true, subtree: true });
 document.addEventListener("change", e => {
  const k = e.target.dataset?.animK;
  if(k && window.kleverAnim){ window.kleverAnim.setConfig({ [k]: e.target.checked }); if(typeof send === "function") send("siteAnim", window.kleverAnim.getConfig()); return; }
  if(e.target.id === "visWinterSound"){
   localStorage.setItem("klever.winterSound", e.target.checked ? "1" : "0");
   window.kleverWinter?.setSound?.(e.target.checked);
  }else if(e.target.id === "visWinterSites"){
   localStorage.setItem("klever.winterSites", e.target.checked ? "1" : "0");
   if(typeof send === "function") send("winterSiteTheme", { enabled: e.target.checked });
  }else if(e.target.id === "visWinterGarland"){
   localStorage.setItem("klever.winterGarland", e.target.checked ? "1" : "0");
   if(typeof send === "function") send("winterSiteTheme", { garland: e.target.checked });
  }else if(e.target.id === "visWinterSleigh"){
   localStorage.setItem("klever.winterSleigh", e.target.checked ? "1" : "0");
   if(typeof send === "function") send("winterSiteTheme", { sleigh: e.target.checked });
  }else if(e.target.id === "visSiteSnow"){
   localStorage.setItem("klever.winterSiteSnow", e.target.value);
   if(typeof send === "function") send("winterSiteTheme", { snow: Number(e.target.value) });
  }else if(e.target.id === "visSiteAccent"){
   localStorage.setItem("klever.winterSiteAccent", e.target.value);
   if(typeof send === "function") send("winterSiteTheme", { accent: e.target.value });
  }
 });
 document.addEventListener("input", e => {
  if(e.target.id === "visSnowRange"){
   const v = Number(e.target.value);
   const lb = document.getElementById("visSnowVal");
   if(lb) lb.textContent = v + "%";
   window.kleverAnim?.setConfig?.({ snowIntensity: v });
  }
 });
 document.addEventListener("click", e => {
  if(e.target && e.target.id === "visSiteExcludeBtn"){
   if(typeof send === "function") send("winterSiteTheme", { toggleCurrentHost: true });
  }
 });
 if(window.kleverAnim && typeof send === "function"){ try{ send("siteAnim", window.kleverAnim.getConfig()); }catch{} }
 if(localStorage.getItem("klever.winterSound") === "1"){
  window.kleverWinter?.setSound?.(true);
 }
})();
