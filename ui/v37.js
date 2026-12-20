// Klever v1.0.38: PDF Annotations & Signature Workspace + Live Captions
(function(){
 // ===== 1. PDF Annotations & Signature Overlay =====
 let pdfTool = "pen", drawing = false, lastX = 0, lastY = 0;
 let undoStack = [], redoStack = [], savedSig = "";

 function openPdfAnnot(){
  let bg = document.getElementById("pdfAnnotBackdrop");
  if(!bg){
   bg = document.createElement("div");
   bg.id = "pdfAnnotBackdrop";
   bg.className = "v30-modal-bg";
   bg.innerHTML = `<div class="pdfAnnotModal" role="dialog" aria-modal="true">
    <div class="syncHead">
     <h2>Подпись и разметка PDF</h2>
     <button type="button" class="syncClose" data-pdfa="close" aria-label="Закрыть">×</button>
    </div>
    <div class="pdfaBar">
     <button type="button" class="syncBtn primary" data-pdfa-tool="pen">Ручка</button>
     <button type="button" class="syncBtn" data-pdfa-tool="marker">Маркер</button>
     <button type="button" class="syncBtn" data-pdfa-tool="text">Текст</button>
     <button type="button" class="syncBtn" data-pdfa-tool="date">Дата</button>
     <button type="button" class="syncBtn" data-pdfa="sigPad">Подпись</button>
     <button type="button" class="syncBtn ghost" data-pdfa="undo">↩</button>
     <button type="button" class="syncBtn ghost" data-pdfa="redo">↪</button>
     <button type="button" class="syncBtn ghost" data-pdfa="clear">Очистить</button>
     <button type="button" class="syncBtn" data-pdfa="savePng">Сохранить PNG</button>
     <button type="button" class="syncBtn primary" data-pdfa="printPdf">Печать / PDF</button>
    </div>
    <div class="pdfaStage">
     <canvas id="pdfaCanvas" width="900" height="520"></canvas>
    </div>
   </div>`;
   document.body.appendChild(bg);
   bg.addEventListener("click", e => { if(e.target === bg) closePdfAnnot(); });
   initCanvas();
  }
  bg.hidden = false;
 }

 function closePdfAnnot(){
  const bg = document.getElementById("pdfAnnotBackdrop");
  if(bg) bg.hidden = true;
 }

 function snapshot(){
  const c = document.getElementById("pdfaCanvas");
  if(!c) return;
  undoStack.push(c.toDataURL("image/png"));
  if(undoStack.length > 25) undoStack.shift();
  redoStack = [];
 }

 function restoreDataUrl(url){
  const c = document.getElementById("pdfaCanvas");
  if(!c || !url) return;
  const ctx = c.getContext("2d");
  const img = new Image();
  img.onload = () => { ctx.clearRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0); };
  img.src = url;
 }

 function initCanvas(){
  const c = document.getElementById("pdfaCanvas");
  if(!c) return;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  snapshot();

  function pos(e){
   const r = c.getBoundingClientRect();
   return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
  }
  c.addEventListener("pointerdown", e => {
   const p = pos(e);
   if(pdfTool === "text"){
    const txt = prompt("Введите текст:");
    if(txt){ snapshot(); ctx.fillStyle = "#181d27"; ctx.font = "600 18px 'Segoe UI', sans-serif"; ctx.fillText(txt, p.x, p.y); }
    return;
   }
   if(pdfTool === "date"){
    snapshot(); ctx.fillStyle = "#181d27"; ctx.font = "600 16px 'Segoe UI', sans-serif";
    ctx.fillText(new Date().toLocaleDateString(), p.x, p.y);
    return;
   }
   if(pdfTool === "sig" && savedSig){
    snapshot();
    const img = new Image();
    img.onload = () => ctx.drawImage(img, p.x, p.y - 40, 180, 72);
    img.src = savedSig;
    return;
   }
   drawing = true; lastX = p.x; lastY = p.y;
   snapshot();
  });
  c.addEventListener("pointermove", e => {
   if(!drawing) return;
   const p = pos(e);
   ctx.save();
   ctx.lineCap = "round"; ctx.lineJoin = "round";
   if(pdfTool === "marker"){
    ctx.strokeStyle = "rgba(250, 204, 21, 0.35)"; ctx.lineWidth = 18;
   } else {
    ctx.strokeStyle = "#111827"; ctx.lineWidth = 2.6;
   }
   ctx.beginPath(); ctx.moveTo(lastX, lastY); ctx.lineTo(p.x, p.y); ctx.stroke();
   ctx.restore();
   lastX = p.x; lastY = p.y;
  });
  window.addEventListener("pointerup", () => { drawing = false; });
 }

 function openSignaturePad(){
  let m = document.getElementById("sigPadBox");
  if(!m){
   m = document.createElement("div");
   m.id = "sigPadBox";
   m.className = "sigPadOverlay";
   m.innerHTML = `<div class="sigPadCard">
    <div class="syncHead"><h3>Нарисуйте подпись</h3><button type="button" class="syncClose" data-sig="close">×</button></div>
    <canvas id="sigCanvas" width="420" height="150"></canvas>
    <div class="syncActions">
     <button type="button" class="syncBtn ghost" data-sig="clear">Очистить</button>
     <button type="button" class="syncBtn primary" data-sig="use">Использовать подпись</button>
    </div>
   </div>`;
   document.body.appendChild(m);
   const sc = document.getElementById("sigCanvas");
   const sctx = sc.getContext("2d");
   let d = false, lx = 0, ly = 0;
   sc.addEventListener("pointerdown", e => { const r = sc.getBoundingClientRect(); d = true; lx = e.clientX - r.left; ly = e.clientY - r.top; });
   sc.addEventListener("pointermove", e => {
    if(!d) return;
    const r = sc.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    sctx.strokeStyle = "#111827"; sctx.lineWidth = 2.6; sctx.lineCap = "round";
    sctx.beginPath(); sctx.moveTo(lx, ly); sctx.lineTo(x, y); sctx.stroke();
    lx = x; ly = y;
   });
   window.addEventListener("pointerup", () => { d = false; });
  }
  m.hidden = false;
 }

 // ===== 2. Live Captions (Web Speech API) =====
 let recog = null, capRunning = false, capLang = "ru-RU", capSize = 16;

 function ensureCaptionBar(){
  let bar = document.getElementById("liveCaptionsBar");
  if(!bar){
   bar = document.createElement("div");
   bar.id = "liveCaptionsBar";
   bar.hidden = true;
   bar.innerHTML = `
    <div class="capHead">
     <span>Живые субтитры</span>
     <select id="capLangSel">
      <option value="ru-RU">RU</option>
      <option value="en-US">EN</option>
     </select>
     <button type="button" class="syncBtn ghost" data-cap="size">A±</button>
     <button type="button" class="syncBtn ghost" data-cap="copy">Копировать</button>
     <button type="button" class="syncBtn ghost" data-cap="toggle" id="capToggleBtn">Старт</button>
     <button type="button" class="syncClose" data-cap="close">×</button>
    </div>
    <div id="capText" class="capText">Нажмите «Старт» для распознавания речи (Web Speech API).</div>
   `;
   document.body.appendChild(bar);
  }
  return bar;
 }

 function toggleRecognition(){
  const btn = document.getElementById("capToggleBtn");
  const txt = document.getElementById("capText");
  if(capRunning){
   capRunning = false;
   try{ recog?.stop(); }catch{}
   if(btn) btn.textContent = "Старт";
   return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if(!SR){
   if(txt) txt.textContent = "Web Speech API недоступен в текущей среде WebView2.";
   return;
  }
  recog = new SR();
  recog.lang = capLang;
  recog.continuous = true;
  recog.interimResults = true;
  recog.onresult = e => {
   let out = "";
   for(let i = Math.max(0, e.results.length - 4); i < e.results.length; i++){
    out += e.results[i][0].transcript + " ";
   }
   if(txt) txt.textContent = out.trim();
  };
  recog.onerror = () => { if(txt) txt.textContent = "Нет доступа к микрофону или ошибка распознавания."; capRunning = false; if(btn) btn.textContent = "Старт"; };
  recog.onend = () => { if(capRunning) try{ recog.start(); }catch{} };
  try{
   recog.start();
   capRunning = true;
   if(btn) btn.textContent = "Стоп";
  }catch{
   if(txt) txt.textContent = "Не удалось запустить распознавание речи.";
  }
 }

 document.addEventListener("change", e => {
  if(e.target.id === "capLangSel"){ capLang = e.target.value; }
 });

 document.addEventListener("click", e => {
  const tool = e.target.closest?.("[data-pdfa-tool]");
  if(tool){
   pdfTool = tool.dataset.pdfaTool;
   document.querySelectorAll("[data-pdfa-tool]").forEach(b => b.classList.toggle("primary", b === tool));
   return;
  }
  const pa = e.target.closest?.("[data-pdfa]");
  if(pa){
   const act = pa.dataset.pdfa;
   const c = document.getElementById("pdfaCanvas");
   if(act === "open") openPdfAnnot();
   else if(act === "close") closePdfAnnot();
   else if(act === "sigPad") openSignaturePad();
   else if(act === "undo" && undoStack.length > 1){ redoStack.push(undoStack.pop()); restoreDataUrl(undoStack[undoStack.length - 1]); }
   else if(act === "redo" && redoStack.length > 0){ const u = redoStack.pop(); undoStack.push(u); restoreDataUrl(u); }
   else if(act === "clear" && c){ snapshot(); const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
   else if(act === "savePng" && c){
    const a = document.createElement("a"); a.download = "klever-signed.png"; a.href = c.toDataURL("image/png"); a.click();
   }
   else if(act === "printPdf"){ try{ window.print(); }catch{} }
   return;
  }
  const sg = e.target.closest?.("[data-sig]");
  if(sg){
   const sc = document.getElementById("sigCanvas");
   const box = document.getElementById("sigPadBox");
   if(sg.dataset.sig === "close" && box) box.hidden = true;
   else if(sg.dataset.sig === "clear" && sc) sc.getContext("2d").clearRect(0, 0, sc.width, sc.height);
   else if(sg.dataset.sig === "use" && sc){
    savedSig = sc.toDataURL("image/png");
    pdfTool = "sig";
    if(box) box.hidden = true;
    if(typeof toast === "function") toast("Кликните на лист, чтобы поставить подпись");
   }
   return;
  }
  const cp = e.target.closest?.("[data-cap]");
  if(cp){
   const bar = ensureCaptionBar();
   const act = cp.dataset.cap;
   if(act === "open"){ bar.hidden = false; }
   else if(act === "close"){ bar.hidden = true; if(capRunning) toggleRecognition(); }
   else if(act === "toggle") toggleRecognition();
   else if(act === "size"){
    capSize = capSize >= 22 ? 14 : capSize + 2;
    const t = document.getElementById("capText"); if(t) t.style.fontSize = capSize + "px";
   }
   else if(act === "copy"){
    const t = document.getElementById("capText")?.textContent || "";
    navigator.clipboard?.writeText(t).catch(()=>{});
    if(typeof toast === "function") toast("Текст субтитров скопирован");
   }
  }
 });

 window.openPdfAnnot = openPdfAnnot;
 window.openLiveCaptions = () => { const b = ensureCaptionBar(); b.hidden = false; };
})();
