"use strict";
// Klever v27: Workspaces, Media/PiP Mini-Player, Reader Mode, AI Panel, Vertical Tabs, Hover Preview, Auto Day/Night, Crash Recovery

let wsState={activeId:"default",items:[
 {id:"default",name:"Основное",color:"#8774e1",icon:"home"},
 {id:"study",name:"Учёба",color:"#3b82f6",icon:"bookOpen"},
 {id:"code",name:"Код",color:"#10b981",icon:"code"},
 {id:"games",name:"Игры",color:"#f43f5e",icon:"game"},
 {id:"personal",name:"Личное",color:"#f59e0b",icon:"briefcase"}
]};
let aiState={provider:"ollama",baseUrl:"http://localhost:11434",model:"llama3.2",hasKey:false,busy:false};
let aiChat=[];
let v27Reader={fontSize:18,font:"sans",width:700,theme:"light",data:null};
let crashedTabId=0;
let hoverTimer=0,hoverTabId=0;

// Persist lightweight UI prefs in localStorage
function v27LoadPref(k,def){try{const v=localStorage.getItem("klever_"+k);return v===null?def:JSON.parse(v)}catch{return def}}
function v27SavePref(k,v){try{localStorage.setItem("klever_"+k,JSON.stringify(v))}catch{}}

let vtabsOn=!!v27LoadPref("vtabs",false);
let themeSched=v27LoadPref("theme_sched",{enabled:false,dayStart:"07:00",nightStart:"20:00"});
v27Reader=Object.assign(v27Reader,v27LoadPref("reader_prefs",{}));

function setVerticalTabs(on){
 vtabsOn=!!on;
 document.body.classList.toggle("vtabs",vtabsOn);
 v27SavePref("vtabs",vtabsOn);
 if(typeof layout==="function")layout();
}
if(vtabsOn)document.body.classList.add("vtabs");

// Register v27 panel titles cleanly
if(typeof titles==="object"){
 titles.workspaces="Рабочие пространства";
 titles.ai="AI-помощник";
}

function receiveV27Message(m){
 if(m.workspaces){
  wsState=m.workspaces;
  renderWsBar();
  filterTabsByWorkspace();
  if(panel==="workspaces")renderWorkspacesPanel();
 }
 if(m.ai){
  aiState=Object.assign({},aiState,m.ai);
  if(m.ai.reply){aiChat.push({role:"bot",text:m.ai.reply})}
  else if(m.ai.error){aiChat.push({role:"err",text:m.ai.error})}
  if(panel==="ai")renderAiPanel();
 }
 if(m.reader){
  v27Reader.data=m.reader;
  openReaderOverlay(m.reader);
 }
 if(m.tabCrashed){
  showCrashCard(m.tabCrashed.tabId,m.tabCrashed.reason||"");
 }
 if(m.tabs){
  setTimeout(()=>{
   filterTabsByWorkspace();
   syncMediaMiniPlayer();
  },20);
 }
}

// === 1. Workspaces ===
function renderWsBar(){
 const rail=document.getElementById("rail");
 if(!rail)return;
 let bar=document.getElementById("wsBar");
 if(!bar){
  bar=document.createElement("div");
  bar.id="wsBar";
  const anchor=rail.querySelector('[data-go="downloads"]')||rail.firstElementChild;
  if(anchor&&anchor.parentNode===rail)rail.insertBefore(bar,anchor);
  else rail.prepend(bar);
 }
 bar.innerHTML=wsState.items.map(w=>{
  const act=w.id===wsState.activeId?" active":"";
  return `<button type="button" class="wsPill${act}" data-ws-switch="${esc(w.id)}" title="${esc(w.name)}" style="--ws-color:${esc(w.color)}">${icon(w.icon||"layers")}<span class="wsDot"></span></button>`;
 }).join("")+`<button type="button" class="wsPill" data-go="workspaces" title="Управление пространствами">${icon("plus")}</button>`;
}

function filterTabsByWorkspace(){
 if(!state||!Array.isArray(state.tabs))return;
 const cur=wsState.activeId||"default";
 for(const el of $$("#tabs .tab")){
  const tid=Number(el.dataset.id);
  const t=state.tabs.find(x=>x.id===tid);
  if(!t)continue;
  const tw=t.wsId||"default";
  el.classList.toggle("wsHidden",tw!==cur&&!t.pinned&&tid!==state.id);
  el.classList.toggle("asleep",!!t.asleep||!!t.parked);
 }
}

function renderWorkspacesPanel(){
 const rows=wsState.items.map(w=>{
  const isDef=w.id==="default";
  return `<div class="wsMgrRow"><span class="wsMgrDot" style="background:${esc(w.color)}"></span><span class="wsMgrName">${esc(w.name)}</span>`+
   `<button type="button" class="secondary" data-ws-switch="${esc(w.id)}">${w.id===wsState.activeId?"Активно":"Открыть"}</button>`+
   (isDef?"":`<button type="button" class="secondary" data-ws-del="${esc(w.id)}" title="Удалить">${icon("x")}</button>`)+
   `</div>`;
 }).join("");
 content.innerHTML=
  `<h3>Ваши пространства</h3>${rows}`+
  `<h3>Новое пространство</h3>`+
  `<div class="featBox"><label class="fieldLabel">Название<input id="wsNewName" class="field" placeholder="Например: Проект"></label>`+
  `<div class="updRepoRow"><input id="wsNewColor" type="color" value="#8774e1" style="width:44px;height:32px;padding:2px;border-radius:8px;border:0;background:transparent">`+
  `<button type="button" class="primary" data-ws-add="1" style="flex:1">Создать</button></div></div>`;
}

// === 2. Floating Video / Media Mini-Player ===
function syncMediaMiniPlayer(){
 let mini=document.getElementById("mediaMini");
 const tabs=state?.tabs||[];
 const mediaTab=tabs.find(t=>t.audio)||null;
 if(!mediaTab){
  if(mini)mini.hidden=true;
  return;
 }
 if(!mini){
  mini=document.createElement("div");
  mini.id="mediaMini";
  document.body.append(mini);
 }
 mini.hidden=false;
 mini.dataset.tabId=String(mediaTab.id);
 mini.innerHTML=
  `<div class="mmHead"><span class="mmDot"></span><span class="mmTitle">${esc(mediaTab.title||host(mediaTab.url)||"Медиа")}</span></div>`+
  `<div class="mmBtns">`+
  `<button type="button" data-mm="seekBack" title="-10 сек">${icon("skipBack")}</button>`+
  `<button type="button" data-mm="playPause" title="Пауза / Воспроизведение">${icon("play")}</button>`+
  `<button type="button" data-mm="seekFwd" title="+10 сек">${icon("skipFwd")}</button>`+
  `<button type="button" data-mm="mute" title="${mediaTab.muted?"Включить звук":"Выключить звук"}">${icon(mediaTab.muted?"mute":"audio")}</button>`+
  `<button type="button" data-mm="pip" title="Картинка в картинке (PiP)">${icon("pip")}</button>`+
  `</div>`;
}

// === 3. Reader Mode ===
function ensureReaderOverlay(){
 let ov=document.getElementById("readerOverlay");
 if(ov)return ov;
 ov=document.createElement("div");
 ov.id="readerOverlay";
 ov.hidden=true;
 document.body.append(ov);
 return ov;
}
function applyReaderStyle(ov){
 ov.dataset.rtheme=v27Reader.theme||"light";
 const fontMap={
  sans:"Manrope, system-ui, sans-serif",
  serif:"Georgia, 'Times New Roman', serif",
  mono:"ui-monospace, Consolas, monospace"
 };
 ov.style.setProperty("--rf",(v27Reader.fontSize||18)+"px");
 ov.style.setProperty("--rw",(v27Reader.width||700)+"px");
 ov.style.setProperty("--rfont",fontMap[v27Reader.font]||fontMap.sans);
}
function openReaderOverlay(data){
 const ov=ensureReaderOverlay();
 applyReaderStyle(ov);
 if(data.error){
  ov.innerHTML=`<div class="readerBar"><strong>Режим чтения</strong><button type="button" data-reader="close" style="margin-left:auto">${icon("x")} Закрыть</button></div><div class="readerScroll"><div class="readerCol"><p>${esc(data.error)}</p></div></div>`;
  ov.hidden=false;
  return;
 }
 const bodyHtml=(data.blocks||[]).map(b=>{
  if(b.t==="img")return /^https?:\/\//i.test(b.src||"")?`<img src="${esc(b.src)}" alt="${esc(b.alt||"")}" loading="lazy">`:"";
  if(b.t==="h2")return `<h2>${esc(b.text)}</h2>`;
  if(b.t==="h3")return `<h3>${esc(b.text)}</h3>`;
  if(b.t==="blockquote")return `<blockquote>${esc(b.text)}</blockquote>`;
  if(b.t==="pre")return `<pre>${esc(b.text)}</pre>`;
  if(b.t==="li")return `<p>• ${esc(b.text)}</p>`;
  return `<p>${esc(b.text)}</p>`;
 }).join("");
 ov.innerHTML=
  `<div class="readerBar">`+
  `<strong>${icon("bookOpen")} Режим чтения</strong>`+
  `<button type="button" data-reader="fdec" title="Меньше">A-</button>`+
  `<button type="button" data-reader="finc" title="Больше">A+</button>`+
  `<select data-reader-sel="font"><option value="sans" ${v27Reader.font==="sans"?"selected":""}>Sans</option><option value="serif" ${v27Reader.font==="serif"?"selected":""}>Serif</option><option value="mono" ${v27Reader.font==="mono"?"selected":""}>Mono</option></select>`+
  `<select data-reader-sel="width"><option value="580" ${v27Reader.width==580?"selected":""}>Узко</option><option value="700" ${v27Reader.width==700?"selected":""}>Средне</option><option value="880" ${v27Reader.width==880?"selected":""}>Широко</option></select>`+
  `<select data-reader-sel="theme"><option value="light" ${v27Reader.theme==="light"?"selected":""}>Светлая</option><option value="sepia" ${v27Reader.theme==="sepia"?"selected":""}>Сепия</option><option value="dark" ${v27Reader.theme==="dark"?"selected":""}>Тёмная</option><option value="frosted" ${v27Reader.theme==="frosted"?"selected":""}>Матовая</option></select>`+
  `<button type="button" data-reader="close" style="margin-left:auto">${icon("x")} Закрыть</button>`+
  `</div>`+
  `<div class="readerScroll"><div class="readerCol"><h1>${esc(data.title||"Статья")}</h1><div class="readerHost">${esc(data.host||"")}</div>${bodyHtml||"<p>Не удалось выделить текст статьи на этой странице.</p>"}</div></div>`;
 ov.hidden=false;
}
function triggerReaderMode(){
 const ov=document.getElementById("readerOverlay");
 if(ov&&!ov.hidden){ov.hidden=true;return}
 send("v27",{action:"readerExtract"});
}

// === 4. AI Assistant Side Panel ===
function renderAiPanel(){
 const logHtml=aiChat.length
  ?aiChat.slice(-24).map(m=>`<div class="aiMsg ${esc(m.role)}">${esc(m.text)}</div>`).join("")
  :`<div class="aiMsg bot">Подключите локальную Ollama (например, <b>llama3.2</b>) или любой OpenAI-совместимый API ниже. Запросы отправляются только по нажатию кнопки.</div>`;
 content.innerHTML=
  `<div class="aiQuick">`+
  `<button type="button" data-ai-ask="summary">${icon("sparkles")}Резюме</button>`+
  `<button type="button" data-ai-ask="translate">${icon("globe")}Перевести</button>`+
  `<button type="button" data-ai-ask="explain">${icon("bookOpen")}Проще</button>`+
  `</div>`+
  `<div class="aiLog" id="aiLog">${logHtml}${aiState.busy?'<div class="aiMsg bot">Думаем…</div>':""}</div>`+
  `<div class="aiComposer"><input id="aiInput" class="field" placeholder="Спросите о странице…"><button type="button" class="primary" data-ai-send="1" ${aiState.busy?"disabled":""}>→</button></div>`+
  `<details style="margin-top:12px"><summary style="cursor:pointer;font-size:12.5px;opacity:.8">Настройки подключения (${esc(aiState.provider==="openai"?"OpenAI API":"Ollama")})</summary>`+
  `<div class="featBox" style="margin-top:8px">`+
  `<label class="fieldLabel">Провайдер<select id="aiProv" class="field"><option value="ollama" ${aiState.provider==="ollama"?"selected":""}>Ollama (локально)</option><option value="openai" ${aiState.provider==="openai"?"selected":""}>OpenAI-совместимый API</option></select></label>`+
  `<label class="fieldLabel">Base URL<input id="aiUrl" class="field" value="${esc(aiState.baseUrl||"http://localhost:11434")}"></label>`+
  `<label class="fieldLabel">Модель<input id="aiModel" class="field" value="${esc(aiState.model||"llama3.2")}"></label>`+
  `<label class="fieldLabel">API-ключ (опционально)<input id="aiKey" type="password" class="field" placeholder="${aiState.hasKey?"Сохранён (оставьте пустым)":"sk-..."}"></label>`+
  `<button type="button" class="secondary" data-ai-save="1">Сохранить</button></div></details>`;
 const lg=document.getElementById("aiLog");
 if(lg)lg.scrollTop=lg.scrollHeight;
}

// === 5. Rich Tab Hover Preview Card ===
function ensureHoverCard(){
 let card=document.getElementById("tabHoverCard");
 if(card)return card;
 card=document.createElement("div");
 card.id="tabHoverCard";
 card.hidden=true;
 card.addEventListener("mouseleave",()=>card.hidden=true);
 document.body.append(card);
 return card;
}
function showHoverCardForTab(el){
 const tid=Number(el.dataset.id);
 const t=(state?.tabs||[]).find(x=>x.id===tid);
 if(!t)return;
 hoverTabId=tid;
 const card=ensureHoverCard();
 const ws=wsState.items.find(w=>w.id===(t.wsId||"default"))||wsState.items[0];
 const h=t.url?host(t.url):"Новая вкладка";
 card.innerHTML=
  `<div class="thTitle">${esc(t.title||h)}</div>`+
  `<div class="thHost">${esc(h)}</div>`+
  `<div class="thMeta">`+
  (ws?`<span class="thBadge ws" style="--ws-color:${esc(ws.color)}">${esc(ws.name)}</span>`:"")+
  (t.asleep||t.parked?`<span class="thBadge sleep">Спит</span>`:"")+
  (t.audio?`<span class="thBadge audio">${t.muted?"Без звука":"Звук"}</span>`:"")+
  `</div>`+
  `<div class="thActs">`+
  `<button type="button" data-th="mute">${icon(t.muted?"audio":"mute")}</button>`+
  `<button type="button" data-th="pin">${icon("star")}</button>`+
  `<button type="button" class="danger" data-th="close">${icon("x")}</button>`+
  `</div>`;
 const r=el.getBoundingClientRect();
 if(vtabsOn){
  card.style.left=Math.min(window.innerWidth-262,Math.round(r.right+8))+"px";
  card.style.top=Math.max(46,Math.min(window.innerHeight-150,Math.round(r.top)))+"px";
 }else{
  card.style.left=Math.max(8,Math.min(window.innerWidth-262,Math.round(r.left)))+"px";
  card.style.top=Math.round(r.bottom+6)+"px";
 }
 card.hidden=false;
}
document.addEventListener("pointerover",e=>{
 const tabEl=e.target.closest?.("#tabs .tab");
 if(!tabEl)return;
 clearTimeout(hoverTimer);
 hoverTimer=setTimeout(()=>showHoverCardForTab(tabEl),360);
},{passive:true});
document.addEventListener("pointerout",e=>{
 if(e.target.closest?.("#tabs .tab")){
  clearTimeout(hoverTimer);
  const rel=e.relatedTarget;
  if(rel&&rel.closest?.("#tabHoverCard"))return;
  const c=document.getElementById("tabHoverCard");
  if(c)setTimeout(()=>{if(!c.matches(":hover"))c.hidden=true},140);
 }
},{passive:true});

// === 6. Auto Day/Night Theme Schedule ===
function checkThemeSchedule(){
 if(!themeSched.enabled||typeof p==="undefined")return;
 const now=new Date();
 const cur=now.getHours()*60+now.getMinutes();
 const toMin=s=>{const [h,m]=(s||"07:00").split(":").map(Number);return (h||0)*60+(m||0)};
 const dStart=toMin(themeSched.dayStart);
 const nStart=toMin(themeSched.nightStart);
 const isDay=cur>=dStart&&cur<nStart;
 const want=isDay?"tgweb-light":"tgweb";
 if(p.theme!==want){
  p.theme=want;
  if(typeof save==="function")save();
  if(typeof appearance==="function")appearance();
 }
}
setInterval(checkThemeSchedule,60000);
setTimeout(checkThemeSchedule,1200);

// === 7. Crash Recovery Card ===
function showCrashCard(tabId,reason){
 crashedTabId=tabId;
 let card=document.getElementById("crashCard");
 if(!card){
  card=document.createElement("div");
  card.id="crashCard";
  document.body.append(card);
 }
 card.innerHTML=
  `<div class="crashBox">`+
  `<div class="crashIcon">${icon("shieldAlert")}</div>`+
  `<h3>Страница неожиданно остановилась</h3>`+
  `<p>Вкладка завершилась с ошибкой${reason?" ("+esc(reason)+")":""}. Остальные вкладки и данные в безопасности.</p>`+
  `<div class="crashBtns">`+
  `<button type="button" class="primary" data-crash="reload">${icon("refresh")}Перезагрузить вкладку</button>`+
  `<button type="button" class="secondary" data-crash="restore">Восстановить сессию</button>`+
  `<button type="button" class="secondary" data-crash="close">Закрыть</button>`+
  `</div></div>`;
 card.hidden=false;
}

// === Global v27 UI Event Delegation ===
function injectV27ChromeButtons(){
 // Reader button inside address bar
 const bar=document.getElementById("addressForm")||document.querySelector(".address");
 if(bar&&!document.getElementById("readerBtn")){
  const b=document.createElement("button");
  b.type="button";b.id="readerBtn";b.className="sys";
  b.title="Режим чтения · Ctrl+Alt+R";
  b.innerHTML=icon("bookOpen");
  b.onclick=triggerReaderMode;
  bar.append(b);
 }
 // AI & Vertical Tabs buttons in sidebar
 const rail=document.getElementById("rail");
 if(rail&&!document.getElementById("aiRailBtn")){
  const ai=document.createElement("button");
  ai.type="button";ai.id="aiRailBtn";ai.dataset.go="ai";
  ai.title="AI-помощник";ai.innerHTML=icon("sparkles");
  const vt=document.createElement("button");
  vt.type="button";vt.id="vtabsRailBtn";
  vt.title="Вертикальные вкладки";vt.innerHTML=icon("layoutSidebar");
  vt.onclick=()=>setVerticalTabs(!vtabsOn);
  const sett=rail.querySelector('[data-go="settings"]');
  if(sett){rail.insertBefore(ai,sett);rail.insertBefore(vt,sett)}
  else{rail.append(ai,vt)}
 }
 renderWsBar();
 send("v27",{action:"wsGet"});
}
setTimeout(injectV27ChromeButtons,250);

// Hook panel render for custom v27 panels
const _origRender=typeof render==="function"?render:null;
if(_origRender){
 render=function(){
  if(panel==="workspaces"){$("h2").textContent=titles.workspaces;renderWorkspacesPanel();return}
  if(panel==="ai"){$("h2").textContent=titles.ai;renderAiPanel();send("ai",{action:"get"});return}
  _origRender();
  if(panel==="settings"&&!document.getElementById("v27SettingsBox")){
   const box=document.createElement("div");
   box.id="v27SettingsBox";
   box.innerHTML=
    `<h3>Рабочие пространства и вид</h3>`+
    `<div class="featBox">`+
    `<button type="button" class="row shieldToggle" data-v27-vtabs="1" role="switch" aria-checked="${vtabsOn}">Вертикальные вкладки<i></i></button>`+
    `<button type="button" class="row shieldToggle" data-v27-sched="1" role="switch" aria-checked="${!!themeSched.enabled}">Авто: Матовый светлый днём / тёмный вечером<i></i></button>`+
    `<div class="schedRow"><span>День</span><input id="schedDay" type="time" value="${esc(themeSched.dayStart)}"><span>Ночь</span><input id="schedNight" type="time" value="${esc(themeSched.nightStart)}"><button type="button" class="secondary" data-v27-sched-save="1">OK</button></div>`+
    `</div>`;
   content.prepend(box);
  }
 };
}

document.addEventListener("click",e=>{
 const b=e.target.closest?.("button");
 if(!b)return;
 if(b.dataset.wsSwitch){send("v27",{action:"wsSwitch",id:b.dataset.wsSwitch})}
 else if(b.dataset.wsAdd){
  const name=(document.getElementById("wsNewName")?.value||"").trim();
  const color=document.getElementById("wsNewColor")?.value||"#8774e1";
  if(name)send("v27",{action:"wsAdd",name,color,icon:"layers"});
 }else if(b.dataset.wsDel){send("v27",{action:"wsDelete",id:b.dataset.wsDel})}
 else if(b.dataset.mm){
  const mini=document.getElementById("mediaMini");
  const tabId=Number(mini?.dataset.tabId||0);
  send("v27",{action:"media",op:b.dataset.mm,tabId});
 }else if(b.dataset.reader){
  const ov=document.getElementById("readerOverlay");
  if(b.dataset.reader==="close"&&ov)ov.hidden=true;
  if(b.dataset.reader==="finc"){v27Reader.fontSize=Math.min(30,(v27Reader.fontSize||18)+2);v27SavePref("reader_prefs",v27Reader);if(ov)applyReaderStyle(ov)}
  if(b.dataset.reader==="fdec"){v27Reader.fontSize=Math.max(13,(v27Reader.fontSize||18)-2);v27SavePref("reader_prefs",v27Reader);if(ov)applyReaderStyle(ov)}
 }else if(b.dataset.aiAsk){
  const lbl={summary:"Резюме страницы",translate:"Перевести выделенное",explain:"Объяснить проще"}[b.dataset.aiAsk]||"Запрос";
  aiChat.push({role:"user",text:lbl});
  aiState.busy=true;renderAiPanel();
  send("ai",{action:"ask",mode:b.dataset.aiAsk});
 }else if(b.dataset.aiSend){
  const inp=document.getElementById("aiInput");
  const q=(inp?.value||"").trim();
  if(!q)return;
  aiChat.push({role:"user",text:q});
  aiState.busy=true;renderAiPanel();
  send("ai",{action:"ask",mode:"chat",question:q});
 }else if(b.dataset.aiSave){
  const provider=document.getElementById("aiProv")?.value||"ollama";
  const baseUrl=(document.getElementById("aiUrl")?.value||"").trim();
  const model=(document.getElementById("aiModel")?.value||"").trim();
  const keyRaw=(document.getElementById("aiKey")?.value||"").trim();
  send("ai",{action:"save",provider,baseUrl,model,apiKey:keyRaw||"__KEEP__"});
  toast("Настройки AI сохранены");
 }else if(b.dataset.th&&hoverTabId){
  if(b.dataset.th==="mute")send("mute",hoverTabId);
  if(b.dataset.th==="pin")send("pinTab",hoverTabId);
  if(b.dataset.th==="close")send("close",hoverTabId);
  const c=document.getElementById("tabHoverCard");if(c)c.hidden=true;
 }else if(b.dataset.crash){
  const c=document.getElementById("crashCard");if(c)c.hidden=true;
  if(b.dataset.crash==="reload"&&crashedTabId)send("v27",{action:"crashReload",tabId:crashedTabId});
  if(b.dataset.crash==="restore")send("v27",{action:"crashRestore"});
 }else if(b.dataset.v27Vtabs){
  setVerticalTabs(!vtabsOn);
  b.setAttribute("aria-checked",vtabsOn);
 }else if(b.dataset.v27Sched){
  themeSched.enabled=!themeSched.enabled;
  v27SavePref("theme_sched",themeSched);
  b.setAttribute("aria-checked",themeSched.enabled);
  if(themeSched.enabled)checkThemeSchedule();
 }else if(b.dataset.v27SchedSave){
  themeSched.dayStart=document.getElementById("schedDay")?.value||"07:00";
  themeSched.nightStart=document.getElementById("schedNight")?.value||"20:00";
  v27SavePref("theme_sched",themeSched);
  toast("Расписание темы сохранено");
  if(themeSched.enabled)checkThemeSchedule();
 }
});

document.addEventListener("change",e=>{
 const sel=e.target.closest?.("select[data-reader-sel]");
 if(!sel)return;
 const k=sel.dataset.readerSel;
 v27Reader[k]=k==="width"?Number(sel.value):sel.value;
 v27SavePref("reader_prefs",v27Reader);
 const ov=document.getElementById("readerOverlay");
 if(ov)applyReaderStyle(ov);
});

document.addEventListener("keydown",e=>{
 if(e.ctrlKey&&e.altKey&&e.key.toLowerCase()==="r"){e.preventDefault();triggerReaderMode()}
 if(e.key==="Enter"&&e.target?.id==="aiInput"){
  const btn=document.querySelector("button[data-ai-send]");if(btn)btn.click();
 }
});
