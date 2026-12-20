// Focus Mode + Pomodoro Site Blocker UI (Klever v1.0.37)
(function(){
 let focusState = {
  active: false, isBreak: false, remainSec: 0,
  workMinutes: 25, breakMinutes: 5, soundEnabled: true,
  blockedDomains: ["youtube.com", "vk.com", "t.me", "discord.com", "twitch.tv", "reddit.com"]
 };
 let tickTimer = 0;

 function fmt(sec){
  const s = Math.max(0, Math.floor(sec));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
 }

 function playChime(){
  if(!focusState.soundEnabled) return;
  try{
   const ctx = new (window.AudioContext || window.webkitAudioContext)();
   const osc = ctx.createOscillator();
   const gain = ctx.createGain();
   osc.type = "sine";
   osc.frequency.value = 528;
   gain.gain.setValueAtTime(0.08, ctx.currentTime);
   gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.65);
   osc.connect(gain); gain.connect(ctx.destination);
   osc.start(); osc.stop(ctx.currentTime + 0.7);
  }catch{}
 }

 function openFocusModal(){
  let bg = document.getElementById("focusModalBackdrop");
  if(!bg){
   bg = document.createElement("div");
   bg.id = "focusModalBackdrop";
   bg.className = "v30-modal-bg";
   bg.innerHTML = `<div class="syncModal" role="dialog" aria-modal="true">
    <div class="syncHead">
     <h2>Режим фокуса и Pomodoro</h2>
     <button type="button" class="syncClose" data-focus="close" aria-label="Закрыть">×</button>
    </div>
    <div id="focusBody"></div>
   </div>`;
   document.body.appendChild(bg);
   bg.addEventListener("click", e => { if(e.target === bg) closeFocusModal(); });
  }
  bg.hidden = false;
  renderFocusModal();
  try{ send("focusMode", { action: "get" }); }catch{}
 }

 function closeFocusModal(){
  const bg = document.getElementById("focusModalBackdrop");
  if(bg) bg.hidden = true;
 }

 function renderFocusModal(){
  const body = document.getElementById("focusBody");
  if(!body) return;
  const f = focusState;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  body.innerHTML = `
   <div class="focusTimerBox">
    <div class="focusPhase">${f.active ? (f.isBreak ? "Перерыв" : "Фокус-спринт") : "Готов к работе"}</div>
    <div class="focusClock" id="focusClock">${f.active ? fmt(f.remainSec) : fmt(f.workMinutes * 60)}</div>
    <div class="focusPresets">
     <button type="button" class="syncBtn" data-focus-preset="25,5">25 / 5</button>
     <button type="button" class="syncBtn" data-focus-preset="50,10">50 / 10</button>
     <button type="button" class="syncBtn" data-focus-preset="15,3">15 / 3</button>
    </div>
    <div class="syncActions" style="justify-content:center">
     ${f.active
      ? `<button type="button" class="syncBtn" data-focus="pause5">Пауза 5 мин</button>
         <button type="button" class="syncBtn" data-focus="skip">Пропустить</button>
         <button type="button" class="syncBtn ghost" data-focus="stop">Стоп</button>`
      : `<button type="button" class="syncBtn primary" data-focus="start">Начать фокус</button>`}
    </div>
   </div>
   <div class="focusDomainHead">Заблокированные сайты</div>
   <div class="focusDomains">
    ${(f.blockedDomains || []).map(d => `<span class="focusChip">${esc(d)} <button type="button" data-focus-rm="${esc(d)}">×</button></span>`).join("")}
   </div>
   <div class="ctrAddRow">
    <input id="focusNewDomain" class="syncInput" placeholder="например, tiktok.com">
    <button type="button" class="syncBtn primary" data-focus="addDomain">Добавить</button>
   </div>
  `;
 }

 function startTick(){
  if(tickTimer) return;
  tickTimer = setInterval(() => {
   if(!focusState.active){ clearInterval(tickTimer); tickTimer = 0; return; }
   if(focusState.remainSec > 0){
    focusState.remainSec--;
    const clk = document.getElementById("focusClock");
    if(clk) clk.textContent = fmt(focusState.remainSec);
    if(focusState.remainSec === 0){ playChime(); try{ send("focusMode", { action: "skip" }); }catch{} }
   }
  }, 1000);
 }

 document.addEventListener("click", e => {
  const pr = e.target.closest?.("[data-focus-preset]");
  if(pr){
   const [w, b] = pr.dataset.focusPreset.split(",").map(Number);
   try{ send("focusMode", { action: "start", workMinutes: w, breakMinutes: b }); }catch{}
   return;
  }
  const rm = e.target.closest?.("[data-focus-rm]");
  if(rm){
   try{ send("focusMode", { action: "removeDomain", domain: rm.dataset.focusRm }); }catch{}
   return;
  }
  const b = e.target.closest?.("[data-focus]");
  if(!b) return;
  const act = b.dataset.focus;
  if(act === "open") openFocusModal();
  else if(act === "close") closeFocusModal();
  else if(act === "addDomain"){
   const d = document.getElementById("focusNewDomain")?.value?.trim();
   if(!d) return;
   try{ send("focusMode", { action: "addDomain", domain: d }); }catch{}
   document.getElementById("focusNewDomain").value = "";
  }
  else try{ send("focusMode", { action: act }); }catch{}
 });

 window.receiveFocusMessage = function(m){
  if(!m || !m.focus) return;
  focusState = Object.assign({}, focusState, m.focus);
  if(focusState.active) startTick();
  const bg = document.getElementById("focusModalBackdrop");
  if(bg && !bg.hidden) renderFocusModal();
 };
 window.openFocusModal = openFocusModal;
 window.closeFocusModal = closeFocusModal;
})();
