"use strict";
// Klever v1.0.30: Customizable Sidebar, Slide-Over Web Panels, Screenshot Annotator,
// Per-tab Audio EQ Presets, Clipboard History & Quick Snippets, Custom Keyboard Shortcuts Editor

let sbState={hiddenBuiltins:[],customItems:[],panelWidth:420};
let activeWpId="",wpMuted=false;
let qSnipState={trackClipboard:true,items:[]};
let clipHistory=[];
let tabEqMap={};
let hkCustom={};
let hkRecording="";

const BUILTIN_SIDEBAR=[
 {key:"home",label:"Главная"},
 {key:"bookmarks",label:"Закладки"},
 {key:"history",label:"История"},
 {key:"downloads",label:"Загрузки"},
 {key:"extensions",label:"Расширения"},
 {key:"shield",label:"Shield / Блокировщик"},
 {key:"vault",label:"Пароли и сессии"},
 {key:"ai",label:"AI-помощник"},
 {key:"game",label:"Режим Game"},
 {key:"theme",label:"Оформление"}
];

const WP_PRESETS=[
 {title:"Telegram Web",url:"https://web.telegram.org",icon:"globe",color:"#2aabee"},
 {title:"Discord",url:"https://discord.com/app",icon:"globe",color:"#5865f2"},
 {title:"Spotify",url:"https://open.spotify.com",icon:"audio",color:"#1db954"},
 {title:"YouTube Music",url:"https://music.youtube.com",icon:"play",color:"#ff0033"},
 {title:"VK",url:"https://vk.com",icon:"globe",color:"#0077ff"}
];

const EQ_PRESETS=[
 {id:"flat",label:"Обычный"},
 {id:"voice",label:"Голос"},
 {id:"music",label:"Музыка"},
 {id:"bass",label:"Бас"},
 {id:"night",label:"Ночь"},
 {id:"game",label:"Игры"}
];

const DEFAULT_HOTKEYS=[
 {cmd:"newTab",label:"Новая вкладка",def:"Ctrl+T"},
 {cmd:"closeTab",label:"Закрыть вкладку",def:"Ctrl+W"},
 {cmd:"reopenTab",label:"Вернуть закрытую",def:"Ctrl+Shift+T"},
 {cmd:"cmdPalette",label:"Палитра команд",def:"Ctrl+K"},
 {cmd:"reader",label:"Режим чтения",def:"Ctrl+Alt+R"},
 {cmd:"gameMode",label:"Режим Game",def:"Ctrl+Shift+G"},
 {cmd:"vtabs",label:"Вертикальные вкладки",def:"Ctrl+Alt+V"},
 {cmd:"vault",label:"Пароли и сессии",def:"Ctrl+Shift+P"},
 {cmd:"downloads",label:"Загрузки",def:"Ctrl+J"},
 {cmd:"history",label:"История",def:"Ctrl+H"},
 {cmd:"bookmarks",label:"Закладки",def:"Ctrl+Shift+B"},
 {cmd:"screenshot",label:"Скриншот области",def:"Ctrl+Shift+S"},
 {cmd:"reload",label:"Обновить",def:"Ctrl+R"},
 {cmd:"find",label:"Поиск по странице",def:"Ctrl+F"}
];

if(typeof titles==="object"){
 titles.sidebarCfg="Настроить панель";
 titles.quickSnippets="Буфер и сниппеты";
}

function receiveV30Message(m){
 if(m.sidebar){
  sbState=m.sidebar;
  activeWpId=m.activeWebPanelId||"";
  wpMuted=!!m.webPanelMuted;
  applySidebarVisibility();
  renderSidebarCustom();
  syncWebPanelHeader();
  if(panel==="sidebarCfg")renderSidebarCfgPanel();
 }
 if(m.quickSnippets){
  qSnipState=m.quickSnippets;
  if(panel==="quickSnippets")renderQuickSnippetsPanel();
 }
 if(m.hotkeys){
  hkCustom=m.hotkeys;
  if(panel==="settings")renderHotkeysEditor();
 }
 if(m.openAnnotator&&m.openAnnotator.dataUrl){
  openScreenshotAnnotator(m.openAnnotator.dataUrl);
 }
}

// === 1. Customizable Left Sidebar ===
function applySidebarVisibility(){
 const rail=document.getElementById("rail");
 if(!rail)return;
 const hidden=new Set(sbState.hiddenBuiltins||[]);
 for(const b of BUILTIN_SIDEBAR){
  const el=rail.querySelector(`[data-go="${b.key}"]`)||(b.key==="ai"?document.getElementById("aiRailBtn"):null);
  if(el)el.classList.toggle("sbHidden",hidden.has(b.key));
 }
}

function renderSidebarCustom(){
 const rail=document.getElementById("rail");
 if(!rail)return;
 let wrap=document.getElementById("railCustom");
 if(!wrap){
  wrap=document.createElement("div");
  wrap.id="railCustom";
  const sett=rail.querySelector('[data-go="settings"]');
  if(sett)rail.insertBefore(wrap,sett);
  else rail.append(wrap);
 }
 const items=sbState.customItems||[];
 wrap.innerHTML=items.map(it=>{
  const act=it.id===activeWpId?" active":"";
  return `<button type="button" class="sbCustomBtn${act}" data-sb-id="${esc(it.id)}" data-sb-mode="${esc(it.mode)}" data-sb-url="${esc(it.url)}" title="${esc(it.title)}" style="--sb-c:${esc(it.color||"#8774e1")}">${icon(it.icon||"globe")}<span class="sbDot"></span></button>`;
 }).join("")+`<button type="button" class="sbCustomBtn" data-go="sidebarCfg" title="Добавить панель / настроить сайдбар">${icon("plus")}</button>`;
}

function renderSidebarCfgPanel(){
 const hidden=new Set(sbState.hiddenBuiltins||[]);
 const builtinsHtml=BUILTIN_SIDEBAR.map(b=>
  `<button type="button" class="row shieldToggle" data-sb-toggle="${esc(b.key)}" role="switch" aria-checked="${!hidden.has(b.key)}">${esc(b.label)}<i></i></button>`
 ).join("");
 const presetsHtml=WP_PRESETS.map((pr,i)=>
  `<button type="button" data-sb-preset="${i}">${esc(pr.title)}</button>`
 ).join("");
 const customHtml=(sbState.customItems||[]).map((it,i,arr)=>
  `<div class="sbItemRow"><span class="wsMgrDot" style="background:${esc(it.color||"#8774e1")}"></span><span class="trim" title="${esc(it.url)}">${esc(it.title)}</span>`+
  `<button type="button" data-sb-move="${esc(it.id)}" data-dir="-1" ${i===0?"disabled":""} title="Вверх">↑</button>`+
  `<button type="button" data-sb-move="${esc(it.id)}" data-dir="1" ${i===arr.length-1?"disabled":""} title="Вниз">↓</button>`+
  `<button type="button" data-sb-del="${esc(it.id)}" title="Удалить">${icon("x")}</button></div>`
 ).join("")||`<div class="muted" style="font-size:12px">Пока нет своих пунктов. Добавьте пресет выше или URL ниже.</div>`;
 content.innerHTML=
  `<h3>Быстрые веб-панели (1 клик)</h3><div class="sbPresetGrid">${presetsHtml}</div>`+
  `<h3>Ваши пункты и панели</h3>${customHtml}`+
  `<h3>Добавить свой пункт</h3><div class="featBox">`+
  `<label class="fieldLabel">Название<input id="sbAddTitle" class="field" placeholder="Например: Notion"></label>`+
  `<label class="fieldLabel">Адрес (https://...)<input id="sbAddUrl" class="field" placeholder="https://www.notion.so"></label>`+
  `<label class="fieldLabel">Открывать как<select id="sbAddMode" class="field"><option value="panel">Боковая веб-панель</option><option value="tab">Обычная вкладка</option></select></label>`+
  `<button type="button" class="primary" data-sb-add="1">Добавить</button></div>`+
  `<h3>Видимые разделы</h3><div class="featBox">${builtinsHtml}</div>`;
}

// === 2. Slide-Over Web Panel Header & Resize Handle ===
function syncWebPanelHeader(){
 let hdr=document.getElementById("wpHeader");
 let res=document.getElementById("wpResize");
 if(!activeWpId){
  if(hdr)hdr.hidden=true;
  if(res)res.hidden=true;
  return;
 }
 const item=(sbState.customItems||[]).find(x=>x.id===activeWpId);
 if(!item){if(hdr)hdr.hidden=true;if(res)res.hidden=true;return}
 if(!hdr){
  hdr=document.createElement("div");
  hdr.id="wpHeader";
  document.body.append(hdr);
 }
 if(!res){
  res=document.createElement("div");
  res.id="wpResize";
  let dragging=false;
  res.addEventListener("pointerdown",e=>{dragging=true;res.setPointerCapture?.(e.pointerId)});
  res.addEventListener("pointermove",e=>{
   if(!dragging)return;
   const w=Math.max(340,Math.min(620,Math.round(e.clientX-50)));
   hdr.style.width=w+"px";
   res.style.left=(50+w-3)+"px";
   sbState.panelWidth=w;
  });
  res.addEventListener("pointerup",()=>{
   if(!dragging)return;
   dragging=false;
   send("v30",{action:"wpResize",width:sbState.panelWidth});
  });
  document.body.append(res);
 }
 const w=Math.max(340,Math.min(620,sbState.panelWidth||420));
 hdr.style.width=w+"px";
 hdr.hidden=false;
 res.style.left=(50+w-3)+"px";
 res.hidden=false;
 hdr.innerHTML=
  `<button type="button" data-wp="back" title="Назад">${icon("back")}</button>`+
  `<button type="button" data-wp="reload" title="Обновить">${icon("refresh")}</button>`+
  `<span class="wpTitle">${esc(item.title)}</span>`+
  `<button type="button" data-wp="mute" title="${wpMuted?"Включить звук":"Без звука"}">${icon(wpMuted?"mute":"audio")}</button>`+
  `<button type="button" data-wp="openTab" title="Открыть во вкладке">${icon("arrow")}</button>`+
  `<button type="button" data-wp="close" title="Закрыть (Esc)">${icon("x")}</button>`;
}

// === 3. Full Screenshot Annotator (HTML5 Canvas) ===
let annotState={tool:"arrow",color:"#f43f5e",width:4,undo:[],redo:[],baseImg:null,drawing:false,sx:0,sy:0};

function ensureAnnotModal(){
 let bd=document.getElementById("annotBackdrop");
 if(bd)return bd;
 bd=document.createElement("div");
 bd.id="annotBackdrop";
 bd.hidden=true;
 const colors=["#f43f5e","#f59e0b","#10b981","#3b82f6","#a78bfa","#ffffff","#111827"];
 bd.innerHTML=
  `<div class="annotBar">`+
  `<button type="button" data-an-tool="blur" title="Блюр / пикселизация">Блюр</button>`+
  `<button type="button" data-an-tool="arrow" class="active" title="Стрелка">Стрелка</button>`+
  `<button type="button" data-an-tool="rect" title="Рамка">Рамка</button>`+
  `<button type="button" data-an-tool="pen" title="Кисть">Кисть</button>`+
  `<button type="button" data-an-tool="text" title="Текст">Текст</button>`+
  colors.map((c,i)=>`<button type="button" class="annotSwatch${i===0?" active":""}" data-an-color="${c}" style="background:${c}"></button>`).join("")+
  `<input id="annotSize" type="range" min="2" max="14" value="4" style="width:74px" title="Толщина">`+
  `<button type="button" data-an-act="undo" title="Отменить (Ctrl+Z)">↶</button>`+
  `<button type="button" data-an-act="redo" title="Повторить (Ctrl+Y)">↷</button>`+
  `<button type="button" data-an-act="reset" title="Сбросить">Сброс</button>`+
  `<button type="button" class="primary" data-an-act="copy">Копировать</button>`+
  `<button type="button" data-an-act="save">Сохранить PNG</button>`+
  `<button type="button" data-an-act="close" title="Закрыть (Esc)">${icon("x")}</button>`+
  `</div><div class="annotStage"><canvas id="annotCanvas"></canvas></div>`;
 document.body.append(bd);
 bindAnnotCanvas(bd.querySelector("#annotCanvas"));
 return bd;
}

function openScreenshotAnnotator(dataUrl){
 const bd=ensureAnnotModal();
 const canvas=bd.querySelector("#annotCanvas");
 const img=new Image();
 img.onload=()=>{
  canvas.width=img.naturalWidth;
  canvas.height=img.naturalHeight;
  const ctx=canvas.getContext("2d");
  ctx.drawImage(img,0,0);
  annotState.baseImg=img;
  annotState.undo=[ctx.getImageData(0,0,canvas.width,canvas.height)];
  annotState.redo=[];
  bd.hidden=false;
 };
 img.src=dataUrl;
}

function drawArrow(ctx,x1,y1,x2,y2,w,color){
 const head=Math.max(10,w*3.2);
 const ang=Math.atan2(y2-y1,x2-x1);
 ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=w;ctx.lineCap="round";
 ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
 ctx.beginPath();ctx.moveTo(x2,y2);
 ctx.lineTo(x2-head*Math.cos(ang-Math.PI/6),y2-head*Math.sin(ang-Math.PI/6));
 ctx.lineTo(x2-head*Math.cos(ang+Math.PI/6),y2-head*Math.sin(ang+Math.PI/6));
 ctx.closePath();ctx.fill();
}

function pixelateRect(ctx,x,y,w,h,block=12){
 const rx=Math.round(Math.min(x,x+w)),ry=Math.round(Math.min(y,y+h));
 const rw=Math.max(1,Math.round(Math.abs(w))),rh=Math.max(1,Math.round(Math.abs(h)));
 const data=ctx.getImageData(rx,ry,rw,rh);
 for(let yy=0;yy<rh;yy+=block){
  for(let xx=0;xx<rw;xx+=block){
   const idx=(yy*rw+xx)*4;
   const r=data.data[idx],g=data.data[idx+1],b=data.data[idx+2];
   ctx.fillStyle=`rgb(${r},${g},${b})`;
   ctx.fillRect(rx+xx,ry+yy,Math.min(block,rw-xx),Math.min(block,rh-yy));
  }
 }
}

function bindAnnotCanvas(canvas){
 const ctx=canvas.getContext("2d");
 let snap=null;
 const pt=e=>{
  const r=canvas.getBoundingClientRect();
  return {x:(e.clientX-r.left)*(canvas.width/r.width),y:(e.clientY-r.top)*(canvas.height/r.height)};
 };
 canvas.addEventListener("pointerdown",e=>{
  const p=pt(e);
  annotState.drawing=true;annotState.sx=p.x;annotState.sy=p.y;
  if(annotState.tool==="text"){
   annotState.drawing=false;
   const txt=prompt("Введите подпись:");
   if(!txt)return;
   ctx.font=`bold ${Math.max(16,annotState.width*4)}px Manrope, sans-serif`;
   ctx.fillStyle=annotState.color;
   ctx.fillText(txt,p.x,p.y);
   annotState.undo.push(ctx.getImageData(0,0,canvas.width,canvas.height));
   annotState.redo=[];
   return;
  }
  snap=ctx.getImageData(0,0,canvas.width,canvas.height);
  if(annotState.tool==="pen"){
   ctx.strokeStyle=annotState.color;ctx.lineWidth=annotState.width;ctx.lineCap="round";ctx.lineJoin="round";
   ctx.beginPath();ctx.moveTo(p.x,p.y);
  }
 });
 canvas.addEventListener("pointermove",e=>{
  if(!annotState.drawing)return;
  const p=pt(e);
  if(annotState.tool==="pen"){ctx.lineTo(p.x,p.y);ctx.stroke();return}
  if(snap)ctx.putImageData(snap,0,0);
  if(annotState.tool==="arrow")drawArrow(ctx,annotState.sx,annotState.sy,p.x,p.y,annotState.width,annotState.color);
  else if(annotState.tool==="rect"){
   ctx.strokeStyle=annotState.color;ctx.lineWidth=annotState.width;
   ctx.strokeRect(annotState.sx,annotState.sy,p.x-annotState.sx,p.y-annotState.sy);
  }else if(annotState.tool==="blur"){
   ctx.strokeStyle="rgba(255,255,255,.7)";ctx.lineWidth=1;ctx.setLineDash([4,4]);
   ctx.strokeRect(annotState.sx,annotState.sy,p.x-annotState.sx,p.y-annotState.sy);
   ctx.setLineDash([]);
  }
 });
 canvas.addEventListener("pointerup",e=>{
  if(!annotState.drawing)return;
  annotState.drawing=false;
  const p=pt(e);
  if(annotState.tool==="blur"&&snap){
   ctx.putImageData(snap,0,0);
   pixelateRect(ctx,annotState.sx,annotState.sy,p.x-annotState.sx,p.y-annotState.sy,12);
  }
  annotState.undo.push(ctx.getImageData(0,0,canvas.width,canvas.height));
  if(annotState.undo.length>30)annotState.undo.shift();
  annotState.redo=[];
 });
}

function annotUndo(){
 const c=document.getElementById("annotCanvas");if(!c||annotState.undo.length<=1)return;
 const ctx=c.getContext("2d");
 annotState.redo.push(annotState.undo.pop());
 ctx.putImageData(annotState.undo[annotState.undo.length-1],0,0);
}
function annotRedo(){
 const c=document.getElementById("annotCanvas");if(!c||!annotState.redo.length)return;
 const ctx=c.getContext("2d");
 const nxt=annotState.redo.pop();
 annotState.undo.push(nxt);
 ctx.putImageData(nxt,0,0);
}

// === 4. Per-tab Audio EQ Presets injected into v27 Media Mini-Player ===
const _origSyncMedia=typeof syncMediaMiniPlayer==="function"?syncMediaMiniPlayer:null;
if(_origSyncMedia){
 syncMediaMiniPlayer=function(){
  _origSyncMedia();
  const mini=document.getElementById("mediaMini");
  if(!mini||mini.hidden||mini.querySelector(".mmEqRow"))return;
  const tid=Number(mini.dataset.tabId||0);
  const cur=tabEqMap[tid]||"flat";
  const row=document.createElement("div");
  row.className="mmEqRow";
  row.innerHTML=EQ_PRESETS.map(eq=>`<button type="button" class="mmEqPill${eq.id===cur?" active":""}" data-eq="${eq.id}">${eq.label}</button>`).join("");
  mini.append(row);
 };
}

// === 5. Clipboard History & Quick Snippets ===
function looksSecret(txt){
 if(!txt||txt.length<12)return false;
 return /^(sk-|ghp_|gho_|AIza|AKIA|eyJ[A-Za-z0-9_-]{10,})/.test(txt);
}
document.addEventListener("copy",()=>{
 if(!qSnipState.trackClipboard)return;
 const sel=(window.getSelection()?.toString()||"").trim();
 if(!sel||sel.length>500||looksSecret(sel))return;
 clipHistory=[sel,...clipHistory.filter(x=>x!==sel)].slice(0,25);
});
function renderQuickSnippetsPanel(){
 const snips=(qSnipState.items||[]).map(s=>
  `<div class="sbItemRow"><span class="trim" title="${esc(s.text)}"><b>${esc(s.label)}</b></span>`+
  `<button type="button" data-snip-copy="${esc(s.text)}" title="Копировать">${icon("copy")}</button>`+
  `<button type="button" data-snip-del="${esc(s.id)}" title="Удалить">${icon("x")}</button></div>`
 ).join("")||`<div class="muted" style="font-size:12px">Нет сохранённых сниппетов.</div>`;
 const clips=clipHistory.map(c=>
  `<div class="sbItemRow"><span class="trim" title="${esc(c)}">${esc(c)}</span><button type="button" data-snip-copy="${esc(c)}" title="Копировать">${icon("copy")}</button></div>`
 ).join("")||`<div class="muted" style="font-size:12px">История буфера пуста (записывается при копировании).</div>`;
 content.innerHTML=
  `<h3>Быстрые сниппеты</h3>${snips}`+
  `<div class="featBox" style="margin-top:8px"><label class="fieldLabel">Название<input id="qsLabel" class="field" placeholder="Email / команда"></label>`+
  `<label class="fieldLabel">Текст<input id="qsText" class="field" placeholder="Текст сниппета"></label>`+
  `<button type="button" class="primary" data-snip-add="1">Сохранить сниппет</button></div>`+
  `<h3>История буфера</h3>`+
  `<button type="button" class="row shieldToggle" data-snip-track="1" role="switch" aria-checked="${!!qSnipState.trackClipboard}">Запоминать копирования<i></i></button>`+
  clips+(clipHistory.length?`<button type="button" class="secondary" data-snip-clear="1" style="margin-top:8px">Очистить историю</button>`:"");
}

// === 6. Custom Keyboard Shortcuts Editor in Settings ===
function renderHotkeysEditor(){
 const box=document.getElementById("hotkeysEditorBox");
 if(!box)return;
 box.innerHTML=DEFAULT_HOTKEYS.map(h=>{
  const cur=hkCustom[h.cmd]||h.def;
  const rec=hkRecording===h.cmd;
  return `<div class="hkRow"><span class="hkLbl">${esc(h.label)}</span>`+
   `<button type="button" class="hkKeyBtn${rec?" rec":""}" data-hk-rec="${esc(h.cmd)}">${rec?"Нажмите…":esc(cur)}</button>`+
   (hkCustom[h.cmd]?`<button type="button" class="secondary" style="width:auto!important;padding:2px 7px;font-size:11px" data-hk-reset="${esc(h.cmd)}" title="Сброс">↺</button>`:"")+
   `</div>`;
 }).join("")+`<button type="button" class="secondary" data-hk-resetall="1" style="margin-top:6px">Сбросить все</button>`;
}

// Hook render() for v30 panels & Settings Hotkeys box
const _prevRenderV27=typeof render==="function"?render:null;
if(_prevRenderV27){
 render=function(){
  if(panel==="sidebarCfg"){$("h2").textContent=titles.sidebarCfg;renderSidebarCfgPanel();return}
  if(panel==="quickSnippets"){$("h2").textContent=titles.quickSnippets;renderQuickSnippetsPanel();return}
  _prevRenderV27();
  if(panel==="settings"&&!document.getElementById("hotkeysEditorBox")){
   const hdr=document.createElement("h3");hdr.textContent="Горячие клавиши";
   const box=document.createElement("div");box.id="hotkeysEditorBox";box.className="featBox";
   content.append(hdr,box);
   renderHotkeysEditor();
   send("v30",{action:"get"});
  }
 };
}

// Right-click menu on left sidebar
document.addEventListener("contextmenu",e=>{
 const rail=e.target.closest?.("#rail");
 if(!rail)return;
 e.preventDefault();
 let menu=document.getElementById("sbMenu");
 if(!menu){
  menu=document.createElement("div");menu.id="sbMenu";
  menu.innerHTML=`<button type="button" data-sb-menu="cfg">${icon("settings")}Настроить панель</button><button type="button" data-sb-menu="snips">${icon("copy")}Буфер и сниппеты</button><button type="button" data-sb-menu="shot">${icon("image")}Скриншот области</button>`;
  document.body.append(menu);
 }
 menu.style.left=Math.min(window.innerWidth-200,e.clientX+4)+"px";
 menu.style.top=Math.min(window.innerHeight-130,e.clientY+4)+"px";
 menu.hidden=false;
});
document.addEventListener("click",e=>{
 const menu=document.getElementById("sbMenu");
 if(menu&&!e.target.closest?.("#sbMenu"))menu.hidden=true;
 const b=e.target.closest?.("button");
 if(!b)return;
 if(b.dataset.sbMenu==="cfg"){show("sidebarCfg");if(menu)menu.hidden=true}
 else if(b.dataset.sbMenu==="snips"){show("quickSnippets");if(menu)menu.hidden=true}
 else if(b.dataset.sbMenu==="shot"){send("features",{action:"screenshot"});if(menu)menu.hidden=true}
 else if(b.dataset.sbId){
  if(b.dataset.sbMode==="tab")send("newUrl",b.dataset.sbUrl);
  else send("v30",{action:"wpToggle",id:b.dataset.sbId});
 }else if(b.dataset.sbToggle){send("v30",{action:"sidebarToggleBuiltin",key:b.dataset.sbToggle})}
 else if(b.dataset.sbPreset!=null){
  const pr=WP_PRESETS[Number(b.dataset.sbPreset)];
  if(pr)send("v30",{action:"sidebarSaveItem",title:pr.title,url:pr.url,icon:pr.icon,color:pr.color,mode:"panel"});
 }else if(b.dataset.sbAdd){
  send("v30",{action:"sidebarSaveItem",title:document.getElementById("sbAddTitle")?.value||"",url:document.getElementById("sbAddUrl")?.value||"",mode:document.getElementById("sbAddMode")?.value||"panel"});
 }else if(b.dataset.sbMove){send("v30",{action:"sidebarMoveItem",id:b.dataset.sbMove,dir:Number(b.dataset.dir)})}
 else if(b.dataset.sbDel){send("v30",{action:"sidebarDeleteItem",id:b.dataset.sbDel})}
 else if(b.dataset.wp){send("v30",{action:"wp"+b.dataset.wp[0].toUpperCase()+b.dataset.wp.slice(1)})}
 else if(b.dataset.eq){
  const mini=document.getElementById("mediaMini");
  const tid=Number(mini?.dataset.tabId||0);
  tabEqMap[tid]=b.dataset.eq;
  mini.querySelectorAll(".mmEqPill").forEach(x=>x.classList.toggle("active",x===b));
  send("v30",{action:"eqPreset",tabId:tid,preset:b.dataset.eq});
 }else if(b.dataset.anTool){
  annotState.tool=b.dataset.anTool;
  document.querySelectorAll("[data-an-tool]").forEach(x=>x.classList.toggle("active",x===b));
 }else if(b.dataset.anColor){
  annotState.color=b.dataset.anColor;
  document.querySelectorAll("[data-an-color]").forEach(x=>x.classList.toggle("active",x===b));
 }else if(b.dataset.anAct){
  const bd=document.getElementById("annotBackdrop");
  const c=document.getElementById("annotCanvas");
  if(b.dataset.anAct==="close"&&bd)bd.hidden=true;
  if(b.dataset.anAct==="undo")annotUndo();
  if(b.dataset.anAct==="redo")annotRedo();
  if(b.dataset.anAct==="reset"&&c&&annotState.baseImg){
   const ctx=c.getContext("2d");ctx.drawImage(annotState.baseImg,0,0);
   annotState.undo=[ctx.getImageData(0,0,c.width,c.height)];annotState.redo=[];
  }
  if(b.dataset.anAct==="copy"&&c){send("v30",{action:"annotCopy",dataUrl:c.toDataURL("image/png")});if(bd)bd.hidden=true}
  if(b.dataset.anAct==="save"&&c){send("v30",{action:"annotSave",dataUrl:c.toDataURL("image/png")})}
 }else if(b.dataset.snipAdd){
  send("v30",{action:"snippetSave",label:document.getElementById("qsLabel")?.value||"",text:document.getElementById("qsText")?.value||""});
 }else if(b.dataset.snipDel){send("v30",{action:"snippetDelete",id:b.dataset.snipDel})}
 else if(b.dataset.snipCopy){send("v30",{action:"copyText",text:b.dataset.snipCopy})}
 else if(b.dataset.snipTrack){send("v30",{action:"snippetTrack",enabled:!qSnipState.trackClipboard})}
 else if(b.dataset.snipClear){clipHistory=[];renderQuickSnippetsPanel()}
 else if(b.dataset.hkRec){hkRecording=hkRecording===b.dataset.hkRec?"":b.dataset.hkRec;renderHotkeysEditor()}
 else if(b.dataset.hkReset){send("v30",{action:"hotkeySet",cmd:b.dataset.hkReset,keys:""})}
 else if(b.dataset.hkResetall){send("v30",{action:"hotkeyResetAll"})}
});
document.addEventListener("input",e=>{
 if(e.target?.id==="annotSize")annotState.width=Number(e.target.value)||4;
});
document.addEventListener("keydown",e=>{
 if(hkRecording){
  e.preventDefault();e.stopPropagation();
  if(e.key==="Escape"){hkRecording="";renderHotkeysEditor();return}
  if(["Control","Shift","Alt","Meta"].includes(e.key))return;
  const combo=[e.ctrlKey?"Ctrl":"",e.shiftKey?"Shift":"",e.altKey?"Alt":"",e.key.length===1?e.key.toUpperCase():e.key].filter(Boolean).join("+");
  const conflict=DEFAULT_HOTKEYS.find(h=>h.cmd!==hkRecording&&(hkCustom[h.cmd]||h.def).toLowerCase()===combo.toLowerCase());
  if(conflict){toast("Конфликт: уже используется для «"+conflict.label+"»");}
  send("v30",{action:"hotkeySet",cmd:hkRecording,keys:combo});
  hkRecording="";renderHotkeysEditor();return;
 }
 const abd=document.getElementById("annotBackdrop");
 if(abd&&!abd.hidden){
  if(e.key==="Escape"){abd.hidden=true;return}
  if(e.ctrlKey&&e.key.toLowerCase()==="z"){e.preventDefault();annotUndo();return}
  if(e.ctrlKey&&e.key.toLowerCase()==="y"){e.preventDefault();annotRedo();return}
 }
 if(e.key==="Escape"&&activeWpId){send("v30",{action:"wpClose"})}
});

setTimeout(()=>{send("v30",{action:"get"})},320);
