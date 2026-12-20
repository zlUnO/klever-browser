"use strict";
// Klever 2026 UX polish: Ctrl+K Command Palette, Compact Mode, Draggable Clock, Spotlight Glow & VPN Paste

// 1. Compact Mode
function setCompactMode(on){
 document.body.classList.toggle("compact",!!on);
 try{localStorage.setItem("klever_compact",on?"1":"0")}catch{}
}
try{if(localStorage.getItem("klever_compact")==="1")document.body.classList.add("compact")}catch{}

// 2. Delegated rAF-throttled Spotlight Glow (disabled in Game mode)
let spotRaf=0,spotX=0,spotY=0,spotEl=null;
document.addEventListener("pointermove",e=>{
 if(document.body.classList.contains("game"))return;
 const card=e.target.closest?.(".extCard,.vpnSub,.featBox,.themeCard");
 if(!card)return;
 spotEl=card;spotX=e.clientX;spotY=e.clientY;
 if(spotRaf)return;
 spotRaf=requestAnimationFrame(()=>{
  spotRaf=0;
  if(!spotEl)return;
  const r=spotEl.getBoundingClientRect();
  spotEl.style.setProperty("--sx",(spotX-r.left)+"px");
  spotEl.style.setProperty("--sy",(spotY-r.top)+"px");
 });
},{passive:true});

// 3. Draggable New Tab Clock (persisted in localStorage)
function initDraggableClock(){
 const clk=document.getElementById("clock");
 if(!clk||clk.dataset.dragReady)return;
 clk.dataset.dragReady="1";
 try{
  const saved=JSON.parse(localStorage.getItem("klever_clock_pos")||"null");
  if(saved&&Number.isFinite(saved.x)&&Number.isFinite(saved.y)){
   clk.classList.add("moved");
   clk.style.left=Math.max(8,Math.min(window.innerWidth-120,saved.x))+"px";
   clk.style.top=Math.max(8,Math.min(window.innerHeight-60,saved.y))+"px";
  }
 }catch{}
 let dragging=false,ox=0,oy=0,moved=false;
 clk.addEventListener("pointerdown",e=>{
  if(e.button!==0)return;
  dragging=true;moved=false;
  const r=clk.getBoundingClientRect();
  ox=e.clientX-r.left;oy=e.clientY-r.top;
  clk.setPointerCapture?.(e.pointerId);
 });
 clk.addEventListener("pointermove",e=>{
  if(!dragging)return;
  moved=true;
  clk.classList.add("moved");
  clk.style.left=Math.max(8,Math.min(window.innerWidth-120,e.clientX-ox))+"px";
  clk.style.top=Math.max(8,Math.min(window.innerHeight-60,e.clientY-oy))+"px";
 });
 clk.addEventListener("pointerup",()=>{
  if(!dragging)return;
  dragging=false;
  if(moved){
   const r=clk.getBoundingClientRect();
   try{localStorage.setItem("klever_clock_pos",JSON.stringify({x:Math.round(r.left),y:Math.round(r.top)}))}catch{}
  }
 });
}
setTimeout(initDraggableClock,400);

// 4. Contextual wallpaper color tint (optional, sampled once on 16x16 canvas)
function sampleWallpaperAccent(img){
 try{
  if(!img||!img.complete||!img.naturalWidth)return;
  const c=document.createElement("canvas");c.width=16;c.height=16;
  const ctx=c.getContext("2d");if(!ctx)return;
  ctx.drawImage(img,0,0,16,16);
  const d=ctx.getImageData(0,0,16,16).data;
  let r=0,g=0,b=0,n=0;
  for(let i=0;i<d.length;i+=4){
   const lum=(d[i]+d[i+1]+d[i+2])/3;
   if(lum<35||lum>225)continue;
   r+=d[i];g+=d[i+1];b+=d[i+2];n++;
  }
  if(!n)return;
  const avg=`rgb(${Math.round(r/n)},${Math.round(g/n)},${Math.round(b/n)})`;
  document.documentElement.style.setProperty("--wp-dominant",avg);
 }catch{}
}
const wallObs=new MutationObserver(()=>{
 const img=document.querySelector("#wall img");
 if(img&&!img.dataset.sampled){
  img.dataset.sampled="1";
  if(img.complete)sampleWallpaperAccent(img);
  else img.addEventListener("load",()=>sampleWallpaperAccent(img),{once:true});
  wallObs.disconnect();
 }
});
try{
 const wallEl=document.getElementById("wall");
 if(wallEl)wallObs.observe(wallEl,{childList:true,subtree:true});
 else wallObs.observe(document.body,{childList:true});
}catch{}

// 5. Downloads overflow menu & VPN paste-from-clipboard button
document.addEventListener("click",async e=>{
 const moreBtn=e.target.closest?.("button[data-dl-more]");
 if(moreBtn){
  e.stopPropagation();
  const wrap=moreBtn.closest(".dlMoreWrap");
  const menu=wrap?.querySelector(".dlMoreMenu");
  if(!menu)return;
  const willOpen=menu.hidden;
  document.querySelectorAll(".dlMoreMenu").forEach(m=>{m.hidden=true});
  menu.hidden=!willOpen;
  return;
 }
 if(!e.target.closest?.(".dlMoreMenu")){
  document.querySelectorAll(".dlMoreMenu").forEach(m=>{m.hidden=true});
 }
 const pasteBtn=e.target.closest?.("button[data-vpn-paste]");
 if(pasteBtn){
  try{
   const txt=(await navigator.clipboard.readText()||"").trim();
   const inp=document.getElementById("vpnSubUrl");
   if(!txt){toast("Буфер обмена пуст");return}
   if(inp){inp.value=txt;inp.focus()}
   const addBtn=document.querySelector("button[data-vpn-add-sub]");
   if(addBtn&&/^https?:\/\//i.test(txt))addBtn.click();
  }catch{toast("Нет доступа к буферу обмена — вставьте Ctrl+V")}
 }
 const cmpBtn=e.target.closest?.("button[data-compact-toggle]");
 if(cmpBtn){
  setCompactMode(!document.body.classList.contains("compact"));
 }
});

// 6. Command Palette (Ctrl+K / Cmd+K)
let cmdIdx=0,cmdItems=[];
function buildCmdBackdrop(){
 let bd=document.getElementById("cmdPaletteBackdrop");
 if(bd)return bd;
 bd=document.createElement("div");
 bd.id="cmdPaletteBackdrop";bd.hidden=true;
 bd.innerHTML='<div id="cmdPalette" role="dialog" aria-label="Палитра команд">'+
  '<input id="cmdInput" placeholder="Поиск вкладки, команды, темы или адреса…" autocomplete="off" spellcheck="false">'+
  '<div id="cmdList"></div>'+
  '<div class="cmdFoot"><span>↑↓ выбор · Enter запуск</span><span>Esc закрыть</span></div></div>';
 bd.addEventListener("mousedown",e=>{if(e.target===bd)closeCmdPalette()});
 document.body.append(bd);
 const inp=bd.querySelector("#cmdInput");
 inp.addEventListener("input",()=>{cmdIdx=0;renderCmdList(inp.value)});
 inp.addEventListener("keydown",e=>{
  if(e.key==="Escape"){e.preventDefault();closeCmdPalette()}
  else if(e.key==="ArrowDown"){e.preventDefault();cmdIdx=Math.min(cmdItems.length-1,cmdIdx+1);highlightCmd()}
  else if(e.key==="ArrowUp"){e.preventDefault();cmdIdx=Math.max(0,cmdIdx-1);highlightCmd()}
  else if(e.key==="Enter"){e.preventDefault();if(cmdItems[cmdIdx])cmdItems[cmdIdx].run()}
 });
 return bd;
}
function getCmdCandidates(q){
 const needle=q.trim().toLowerCase();
 const list=[];
 const add=(title,meta,run)=>{
  if(!needle||title.toLowerCase().includes(needle)||meta.toLowerCase().includes(needle))
   list.push({title,meta,run});
 };
 add("VPN вкл / выкл","VPN",()=>{send("vpn",{action:"toggle"});closeCmdPalette()});
 add("Щит (блокировка рекламы)","Защита",()=>{show("shield");closeCmdPalette()});
 add("Окно Инкогнито","Ctrl+Shift+N",()=>{send("features",{action:"incognito"});closeCmdPalette()});
 add("Компактный режим","Вид",()=>{setCompactMode(!document.body.classList.contains("compact"));closeCmdPalette()});
 add("Разделённый экран (Split View)","Вкладки",()=>{send("features",{action:"splitToggle"});closeCmdPalette()});
 add("Настройки","Ctrl+,",()=>{show("settings");closeCmdPalette()});
 add("Расширения","Меню",()=>{show("extensions");closeCmdPalette()});
 add("Пароли и автозаполнение","Хранилище",()=>{vaultTab="logins";show("vault");closeCmdPalette()});
 add("Банковские карты","Хранилище",()=>{vaultTab="cards";show("vault");closeCmdPalette()});
 add("Сессии аккаунтов","Хранилище",()=>{vaultTab="sessions";show("vault");closeCmdPalette()});
 add("Сохранить сессию сайта","Хранилище",()=>{vaultTab="sessions";show("vault");send("vault",{action:"sessionCapture"});closeCmdPalette()});
 add("Вход по токену","Хранилище",()=>{vaultTab="sessions";vaultSesSub="token";show("vault");closeCmdPalette()});
 add("Тема: Матовый (тёмный)","Оформление",()=>{const i=themes.findIndex(t=>t[1]==="tgweb");if(i>=0){p.theme=i;p.customColors=false;p.scene="auto";appearance();save();if(panel==="theme")renderStyle()}closeCmdPalette()});
 add("Тема: Матовый (светлый)","Оформление",()=>{const i=themes.findIndex(t=>t[1]==="tgweb-light");if(i>=0){p.theme=i;p.customColors=false;p.scene="auto";appearance();save();if(panel==="theme")renderStyle()}closeCmdPalette()});
 add("Сгенерировать пароль","Хранилище",()=>{vaultTab="gen";show("vault");closeCmdPalette()});
 add("Заблокировать хранилище","Хранилище",()=>{send("vault",{action:"lock"});closeCmdPalette()});
 add("Загрузки","Ctrl+J",()=>{show("downloads");closeCmdPalette()});
 add("История","Ctrl+H",()=>{show("history");closeCmdPalette()});
 add("Диспетчер задач","Shift+Esc",()=>{show("tasks");closeCmdPalette()});
 add("Быстрый скриншот области","Страница",()=>{send("features",{action:"screenshot"});closeCmdPalette()});
 add("Отпечаток браузера (Гео)","Приватность",()=>{show("fingerprint");closeCmdPalette()});
 add("Эквалайзер и усиление (200%)","Звук",()=>{show("audioEq");closeCmdPalette()});
 add("Оформить / Темы","Оформление",()=>{show("theme");closeCmdPalette()});
 if(typeof state!=="undefined"&&Array.isArray(state.tabs)){
  for(const t of state.tabs){
   add(t.title||t.url||"Новая вкладка","Вкладка",()=>{send("select",t.id);closeCmdPalette()});
  }
 }
 if(needle&&!list.length){
  add("Открыть или найти: "+q.trim(),"Переход",()=>{
   const u=typeof urlOf==="function"?urlOf(q.trim()):q.trim();
   send("open",u);closeCmdPalette();
  });
 }
 return list.slice(0,18);
}
function highlightCmd(){
 document.querySelectorAll("#cmdList .cmdItem").forEach((el,i)=>el.classList.toggle("active",i===cmdIdx));
 document.querySelector("#cmdList .cmdItem.active")?.scrollIntoView({block:"nearest"});
}
function renderCmdList(q){
 cmdItems=getCmdCandidates(q);
 const box=document.getElementById("cmdList");if(!box)return;
 box.innerHTML=cmdItems.map((it,i)=>
  '<button type="button" class="cmdItem'+(i===cmdIdx?" active":"")+'" data-cmd-i="'+i+'">'+
  '<span class="trim">'+esc(it.title)+'</span><small>'+esc(it.meta)+'</small></button>'
 ).join("");
 box.querySelectorAll(".cmdItem").forEach(btn=>{
  btn.onclick=()=>{const i=+btn.dataset.cmdI;if(cmdItems[i])cmdItems[i].run()};
 });
}
function openCmdPalette(){
 const bd=buildCmdBackdrop();
 bd.hidden=false;cmdIdx=0;
 const inp=bd.querySelector("#cmdInput");
 inp.value="";renderCmdList("");inp.focus();
}
function closeCmdPalette(){
 const bd=document.getElementById("cmdPaletteBackdrop");
 if(bd)bd.hidden=true;
}
document.addEventListener("keydown",e=>{
 if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==="k"){
  e.preventDefault();
  const bd=document.getElementById("cmdPaletteBackdrop");
  if(bd&&!bd.hidden)closeCmdPalette();else openCmdPalette();
 }
});

// === Klever v16: Game RAM/CPU Monitor, Web Audio Tactile SFX & Morph Pill ===

// 7. Compact Game-mode RAM/CPU monitor (polls ONLY when Game mode is on & visible)
let gameMetricsTimer=0;
function updateGameMetrics(m){
 let chip=document.getElementById("gameMetricsChip");
 if(!chip){
  chip=document.createElement("div");
  chip.id="gameMetricsChip";
  document.body.append(chip);
 }
 if(!document.body.classList.contains("game")){chip.classList.remove("visible");return}
 chip.classList.add("visible");
 chip.textContent="RAM "+m.ramMb+" МБ · CPU "+m.cpuPct+"%";
}
function syncGameMetricsPolling(){
 const active=document.body.classList.contains("game")&&!document.hidden;
 if(active&&!gameMetricsTimer){
  send("features",{action:"gameMetrics"});
  gameMetricsTimer=setInterval(()=>{
   if(!document.body.classList.contains("game")||document.hidden){syncGameMetricsPolling();return}
   send("features",{action:"gameMetrics"});
  },2500);
 }else if(!active&&gameMetricsTimer){
  clearInterval(gameMetricsTimer);gameMetricsTimer=0;
  document.getElementById("gameMetricsChip")?.classList.remove("visible");
 }
}
new MutationObserver(syncGameMetricsPolling).observe(document.body,{attributes:true,attributeFilter:["class"]});
document.addEventListener("visibilitychange",syncGameMetricsPolling);
setTimeout(syncGameMetricsPolling,800);

// 8. Optional subtle tactile UI sounds (Web Audio API, zero external files)
let sfxCtx=null;
function playSfx(kind){
 try{
  if(typeof p==="undefined"||!p.sfx)return;
  if(!sfxCtx){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;sfxCtx=new AC()}
  if(sfxCtx.state==="suspended")sfxCtx.resume().catch(()=>{});
  const now=sfxCtx.currentTime;
  const osc=sfxCtx.createOscillator();
  const gain=sfxCtx.createGain();
  osc.connect(gain);gain.connect(sfxCtx.destination);
  if(kind==="toggle"){
   osc.type="sine";osc.frequency.setValueAtTime(520,now);osc.frequency.exponentialRampToValueAtTime(760,now+0.045);
   gain.gain.setValueAtTime(0.032,now);gain.gain.exponentialRampToValueAtTime(0.0001,now+0.065);
   osc.start(now);osc.stop(now+0.07);
  }else if(kind==="tab"){
   osc.type="triangle";osc.frequency.setValueAtTime(340,now);osc.frequency.exponentialRampToValueAtTime(420,now+0.03);
   gain.gain.setValueAtTime(0.022,now);gain.gain.exponentialRampToValueAtTime(0.0001,now+0.045);
   osc.start(now);osc.stop(now+0.05);
  }else if(kind==="game"){
   osc.type="sine";osc.frequency.setValueAtTime(440,now);osc.frequency.exponentialRampToValueAtTime(660,now+0.09);
   gain.gain.setValueAtTime(0.04,now);gain.gain.exponentialRampToValueAtTime(0.0001,now+0.14);
   osc.start(now);osc.stop(now+0.15);
  }else{
   osc.type="sine";osc.frequency.setValueAtTime(620,now);osc.frequency.exponentialRampToValueAtTime(480,now+0.028);
   gain.gain.setValueAtTime(0.02,now);gain.gain.exponentialRampToValueAtTime(0.0001,now+0.038);
   osc.start(now);osc.stop(now+0.04);
  }
 }catch{}
}
document.addEventListener("click",e=>{
 const b=e.target.closest?.("button");if(!b)return;
 if(b.dataset.go==="game")playSfx("game");
 else if(b.getAttribute("role")==="switch"||b.dataset.ptog||b.dataset.shield)playSfx("toggle");
 else if(b.closest?.(".tab")||b.dataset.section)playSfx("tab");
 else playSfx("click");
},{passive:true});

// 9. Morphing active pill indicator for Appearance .sections bar
function syncSectionsPill(){
 const bar=document.querySelector(".sections");
 if(!bar)return;
 const active=bar.querySelector('[aria-pressed="true"]');
 if(!active)return;
 let pill=bar.querySelector(".morphPill");
 if(!pill){pill=document.createElement("span");pill.className="morphPill";bar.prepend(pill)}
 pill.style.width=active.offsetWidth+"px";
 pill.style.transform="translateX("+active.offsetLeft+"px)";
}
let secRaf=0;
const secObs=new MutationObserver(muts=>{
 if(secRaf)return;
 const bar=document.querySelector(".sections");
 if(!bar)return;
 const relevant=muts.some(m=>bar.contains(m.target)||(m.target.id==="content")||(m.target.id==="panel"));
 if(!relevant)return;
 secRaf=requestAnimationFrame(()=>{secRaf=0;syncSectionsPill()});
});
try{
 const pnl=document.getElementById("panel")||document.body;
 secObs.observe(pnl,{childList:true,subtree:true,attributes:true,attributeFilter:["aria-pressed"]});
}catch{}


// === Klever v25: GitHub Releases Auto-Updater UI ===
let updState={currentVersion:"1.0.33",repo:"zlUnO/klever-browser",autoCheck:true,skippedVersion:"",checking:false,downloading:false,status:"",statusKind:"idle",release:null};
let updProgress={percent:0,downloadedMb:0,totalMb:0};

function receiveUpdaterMessage(m){
 if(m.updater){
  updState=Object.assign({},updState,m.updater);
  if(panel==="settings")renderUpdaterSettings();
  const modalOpen=!document.getElementById("updateModalBackdrop")?.hidden;
  if(m.updater.openModal&&updState.release)openUpdateModal();
  else if(modalOpen&&updState.release)renderUpdateModalBody();
  else if(modalOpen&&!updState.release)closeUpdateModal();
 }
 if(m.updateProgress){
  updProgress=m.updateProgress;
  const bar=document.getElementById("updProgFill");
  const txt=document.getElementById("updProgText");
  if(bar)bar.style.width=(updProgress.percent||0)+"%";
  if(txt){
   txt.textContent=updProgress.totalMb>0
    ?`${updProgress.downloadedMb} / ${updProgress.totalMb} МБ (${updProgress.percent}%)`
    :`${updProgress.downloadedMb} МБ…`;
  }
 }
}

function renderUpdaterSettings(){
 const box=document.getElementById("updaterSettingsBox");
 if(!box)return;
 const s=updState;
 const stClass=s.statusKind==="error"?"err":s.statusKind==="uptodate"?"ok":s.statusKind==="available"?"avail":"";
 const curVer=s.currentVersion||"1.0.33";
 const curRepo=s.repo||"zlUnO/klever-browser";
 const stText=s.status||("Текущая версия: v"+curVer);
 box.innerHTML=
  '<div class="updVerRow"><span>Текущая версия</span><b>v'+esc(curVer)+'</b></div>'+
  '<label class="fieldLabel">Репозиторий GitHub (owner/repo)'+
  '<div class="updRepoRow"><input id="updRepoInput" class="field" placeholder="zlUnO/klever-browser" value="'+esc(curRepo)+'">'+
  '<button type="button" class="secondary" data-upd-save="1">Сохранить</button></div>'+
  '<div class="muted" style="font-size:11px;margin-top:3px">По умолчанию: zlUnO/klever-browser</div></label>'+
  '<button type="button" class="row shieldToggle" data-upd-auto="1" role="switch" aria-checked="'+(!!s.autoCheck)+'">Проверять обновления при запуске<i></i></button>'+
  '<div class="updActionsRow">'+
  '<button type="button" class="primary" data-upd-check="1" '+(s.checking||s.downloading?"disabled":"")+'>'+icon("refresh")+(s.checking?"Проверяем…":"Проверить сейчас")+'</button>'+
  (s.release?'<button type="button" class="secondary" data-upd-open-modal="1">Показать релиз</button>':"")+
  '</div>'+
  '<div class="updStatus '+stClass+'">'+esc(stText)+'</div>';
}

function ensureUpdateModal(){
 let bd=document.getElementById("updateModalBackdrop");
 if(bd)return bd;
 bd=document.createElement("div");
 bd.id="updateModalBackdrop";
 bd.hidden=true;
 bd.innerHTML='<div id="updateModal" role="dialog" aria-modal="true" aria-label="Доступно обновление"></div>';
 bd.addEventListener("click",e=>{if(e.target===bd&&!updState.downloading)closeUpdateModal()});
 document.body.append(bd);
 return bd;
}

function openUpdateModal(){
 const bd=ensureUpdateModal();
 renderUpdateModalBody();
 bd.hidden=false;
}

function closeUpdateModal(){
 const bd=document.getElementById("updateModalBackdrop");
 if(bd)bd.hidden=true;
}

function renderUpdateModalBody(){
 const modal=document.getElementById("updateModal");
 if(!modal||!updState.release)return;
 const r=updState.release;
 const notes=String(r.body||"Без описания изменений.").split(/\r?\n/).slice(0,18).map(l=>esc(l)).join("<br>");
 const sizeLabel=r.assetSize>0?` (${(r.assetSize/1048576).toFixed(1)} МБ)`:"";
 const dlBlock=updState.downloading
  ?'<div class="updProgWrap"><div class="updProgTrack"><div id="updProgFill" class="updProgFill" style="width:'+(updProgress.percent||0)+'%"></div></div><div id="updProgText" class="updProgText">'+(updProgress.totalMb>0?`${updProgress.downloadedMb} / ${updProgress.totalMb} МБ (${updProgress.percent}%)`:"Подготовка…")+'</div></div>'
  :"";
 const errBlock=updState.statusKind==="error"&&updState.status
  ?'<div class="updStatus err">'+esc(updState.status)+'</div>'
  :"";
 modal.innerHTML=
  '<div class="updHead"><div class="updHeadIcon">'+icon("download")+'</div><div><h3>Доступно обновление Клевера</h3><div class="updBadges"><span class="updBadge">v'+esc(updState.currentVersion)+'</span><span class="updArrow">→</span><span class="updBadge next">v'+esc(r.version)+'</span></div></div>'+
  (updState.downloading?"":'<button type="button" class="updCloseBtn" data-upd-later="1" title="Закрыть">'+icon("x")+'</button>')+'</div>'+
  '<div class="updTitle">'+esc(r.name||r.tagName)+esc(sizeLabel)+(r.hasHash?' <span class="updHashOk" title="Будет проверена контрольная сумма SHA-256">SHA-256</span>':"")+'</div>'+
  '<div class="updNotes">'+notes+'</div>'+
  dlBlock+errBlock+
  '<div class="updBtns">'+
  (updState.downloading
   ?'<button type="button" class="secondary" data-upd-cancel="1">Отменить</button>'
   :'<button type="button" class="primary" data-upd-install="1">'+icon("download")+'Обновить сейчас</button>'+
    '<button type="button" class="secondary" data-upd-release="1">Открыть релиз</button>'+
    '<button type="button" class="secondary" data-upd-later="1">Позже</button>'+
    '<button type="button" class="updSkipBtn" data-upd-skip="1">Пропустить эту версию</button>')+
  '</div>';
}

document.addEventListener("click",e=>{
 const b=e.target.closest?.("button");
 if(!b)return;
 if(b.dataset.updSave){
  const repo=(document.getElementById("updRepoInput")?.value||"").trim();
  send("updater",{action:"save",repo,autoCheck:updState.autoCheck});
 }else if(b.dataset.updAuto){
  const next=!updState.autoCheck;
  updState.autoCheck=next;
  b.setAttribute("aria-checked",next);
  send("updater",{action:"save",repo:updState.repo,autoCheck:next});
 }else if(b.dataset.updCheck){
  send("updater",{action:"check"});
 }else if(b.dataset.updOpenModal){
  if(updState.release)openUpdateModal();
 }else if(b.dataset.updInstall){
  send("updater",{action:"install"});
 }else if(b.dataset.updCancel){
  send("updater",{action:"cancel"});
 }else if(b.dataset.updRelease){
  send("updater",{action:"openRelease"});
 }else if(b.dataset.updLater){
  closeUpdateModal();
 }else if(b.dataset.updSkip){
  send("updater",{action:"skip"});
  closeUpdateModal();
 }
});
document.addEventListener("keydown",e=>{
 if(e.key==="Escape"){
  const bd=document.getElementById("updateModalBackdrop");
  if(bd&&!bd.hidden&&!updState.downloading)closeUpdateModal();
 }
});
