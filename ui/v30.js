"use strict";

// Klever — Sidebar, Web Panels, Screenshot Editor, EQ, Snippets, Hotkeys

let sbState = {hiddenBuiltins:[],customItems:[],panelWidth:420};
let activeWpId = "", wpMuted = false;
let qSnipState = {trackClipboard:false,items:[]};
let clipHistory = [];
let tabEqMap = Object.create(null);
let hkCustom = Object.create(null);
let hkRecording = "";

const BUILTIN_SIDEBAR = [
 {key:"home",label:"Главная"},
 {key:"bookmarks",label:"Закладки"},
 {key:"history",label:"История"},
 {key:"downloads",label:"Загрузки"},
 {key:"extensions",label:"Расширения"},
 {key:"vpn",label:"VPN"},
 {key:"shield",label:"Блокировщик рекламы"},
 {key:"vault",label:"Пароли и сессии"},
 {key:"ai",label:"AI-помощник"},
 {key:"game",label:"Режим Game"},
 {key:"theme",label:"Оформление"},
 {key:"settings",label:"Настройки"}
];

const SB_ICONS = [
 ["globe","Глобус"],["audio","Музыка"],["play","Видео"],["code","Код"],
 ["star","Избранное"],["bookmark","Закладка"],["folder","Папка"],["zap","Молния"],
 ["sparkles","AI"],["image","Медиа"],["bookOpen","Чтение"],["briefcase","Работа"],
 ["game","Игры"],["shieldCheck","Защита"],["key","Ключ"],["layers","Слои"],["tools","Инструменты"]
];
let sbEditingId = "";

const WP_PRESETS = [
 {title:"Telegram Web",url:"https://web.telegram.org",icon:"globe",color:"#2aabee"},
 {title:"Discord",url:"https://discord.com/app",icon:"globe",color:"#5865f2"},
 {title:"Spotify",url:"https://open.spotify.com",icon:"audio",color:"#1db954"},
 {title:"YouTube Music",url:"https://music.youtube.com",icon:"play",color:"#ff0033"},
 {title:"VK",url:"https://vk.com",icon:"globe",color:"#0077ff"},
 {title:"WhatsApp",url:"https://web.whatsapp.com",icon:"globe",color:"#25d366"},
 {title:"GitHub",url:"https://github.com",icon:"globe",color:"#9299a5"},
 {title:"Notion",url:"https://www.notion.so",icon:"globe",color:"#a1a1aa"},
 {title:"Яндекс Музыка",url:"https://music.yandex.ru",icon:"audio",color:"#ffbb00"},
 {title:"Twitch",url:"https://www.twitch.tv",icon:"play",color:"#9146ff"}
];

const EQ_PRESETS = [
 {id:"flat",label:"Обычный"},
 {id:"voice",label:"Голос"},
 {id:"music",label:"Музыка"},
 {id:"bass",label:"Бас"},
 {id:"night",label:"Ночь"},
 {id:"game",label:"Игры"}
];

const DEFAULT_HOTKEYS = [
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

Object.assign(titles,{
 sidebarCfg:"Боковая панель",
 quickSnippets:"Буфер и сниппеты"
});

const v30Id = id => document.getElementById(id);
const v30Clamp = (n,min,max) => Math.max(min,Math.min(max,n));
const v30Str = value => String(value ?? "");
const v30Send = (action,data={}) => send("v30",{action,...data}) !== false;

function v30Color(value){
 return /^#[a-f\d]{6}$/i.test(value || "") ? value : "#8774e1";
}

function v30Url(value){
 let text = v30Str(value).trim();

 if(!text || text.length>4096 || /[\x00-\x1f\x7f]/.test(text)){
  return "";
 }

 if(!/^https?:\/\//i.test(text)){
  if(/^[a-z][a-z\d+.-]*:/i.test(text) &&
     !/^[\w.-]+:\d+(?:\/|$)/.test(text)){
   return "";
  }

  text = "https://" + text;
 }

 try{
  const u = new URL(text);

  if(!["http:","https:"].includes(u.protocol) ||
     u.username || u.password || !u.hostname){
   return "";
  }

  return u.href;
 }catch{
  return "";
 }
}

function v30Private(){
 return document.body.classList.contains("incognito") ||
  !!state?.incognito;
}

function v30Confirm(button,label="Точно?"){
 if(!button) return false;

 if(button.dataset.v30Confirm){
  clearTimeout(button._v30Timer);
  button.innerHTML = button._v30Original;
  delete button.dataset.v30Confirm;
  return true;
 }

 button._v30Original = button.innerHTML;
 button.dataset.v30Confirm = "1";
 button.textContent = label;

 button._v30Timer = setTimeout(()=>{
  if(!button.isConnected) return;

  button.innerHTML = button._v30Original;
  delete button.dataset.v30Confirm;
 },4000);

 return false;
}

function v30Button(attr,label,title="",classes=""){
 return `<button type="button" ${attr}
  ${classes?`class="${classes}"`:""}
  ${title?`title="${esc(title)}" aria-label="${esc(title)}"`:""}>
  ${label}</button>`;
}

// Получение состояния от C#

function receiveV30Message(m){
 if(!m || typeof m!=="object") return;

 if(m.sidebar){
  const data = m.sidebar;
  const ids = new Set();

  sbState = {
   ...data,
   hiddenBuiltins:Array.isArray(data.hiddenBuiltins)
    ? data.hiddenBuiltins.map(String) : [],
   panelWidth:v30Clamp(Math.round(Number(data.panelWidth)||420),340,620),
   customItems:(Array.isArray(data.customItems)?data.customItems:[])
    .filter(item=>{
     if(item?.id==null) return false;

     const id = String(item.id);

     if(!id || ids.has(id)) return false;

     ids.add(id);
     return true;
    })
    .map(item=>({
     ...item,
     id:String(item.id),
     title:v30Str(item.title).trim().slice(0,100)||"Веб-панель",
     url:v30Str(item.url),
     mode:item.mode==="tab"?"tab":"panel",
     icon:v30Str(item.icon)||"globe",
     color:v30Color(item.color)
    }))
  };

  activeWpId = String(m.activeWebPanelId ?? "");
  wpMuted = !!m.webPanelMuted;

  applySidebarVisibility();
  renderSidebarCustom();
  syncWebPanelHeader();

  if(panel==="sidebarCfg") renderSidebarCfgPanel();
 }else if("activeWebPanelId" in m || "webPanelMuted" in m){
  if("activeWebPanelId" in m){
   activeWpId = String(m.activeWebPanelId ?? "");
  }

  if("webPanelMuted" in m){
   wpMuted = !!m.webPanelMuted;
  }

  renderSidebarCustom();
  syncWebPanelHeader();
 }

 if(m.quickSnippets){
  const data = m.quickSnippets;

  qSnipState = {
   trackClipboard:!!data.trackClipboard,
   items:(Array.isArray(data.items)?data.items:[])
    .filter(Boolean)
    .map(item=>({
     id:v30Str(item.id),
     label:v30Str(item.label),
     text:v30Str(item.text)
    }))
  };

  if(!qSnipState.trackClipboard) clipHistory = [];

  if(panel==="quickSnippets") v30UpdateSnippets();
 }

 if(m.hotkeys && typeof m.hotkeys==="object"){
  hkCustom = Object.create(null);

  for(const item of DEFAULT_HOTKEYS){
   const value = m.hotkeys[item.cmd];

   if(typeof value==="string" && value.trim()){
    hkCustom[item.cmd] = value.trim().slice(0,100);
   }
  }

  if(panel==="settings") renderHotkeysEditor();
 }

 if(m.openAnnotator?.dataUrl){
  openScreenshotAnnotator(m.openAnnotator.dataUrl);
 }

 if(Array.isArray(m.tabs)){
  const ids = new Set(m.tabs.map(t=>String(t.id)));

  for(const id of Object.keys(tabEqMap)){
   if(!ids.has(id)) delete tabEqMap[id];
  }

  v30ScheduleEq();
 }

 if("incognito" in m){
  if(m.incognito) clipHistory = [];

  if(panel==="quickSnippets"){
   requestAnimationFrame(v30UpdateSnippets);
  }
 }

 if("full" in m) syncWebPanelHeader();

 if(m.init){
  requestAnimationFrame(()=>{
   applySidebarVisibility();
   renderSidebarCustom();
   syncWebPanelHeader();
  });
 }
}

// Боковая панель

function v30Builtin(key){
 const rail = v30Id("rail");

 if(!rail) return null;

 return rail.querySelector(`[data-go="${key}"]`) ||
  (key==="ai"?v30Id("aiRailBtn"):null);
}

function applySidebarVisibility(){
 const hidden = new Set(sbState.hiddenBuiltins);

 for(const item of BUILTIN_SIDEBAR){
  v30Builtin(item.key)?.classList.toggle(
   "sbHidden",hidden.has(item.key)
  );
 }
}

function renderSidebarCustom(){
 const rail = v30Id("rail");

 if(!rail) return;

 let wrap = v30Id("railCustom");

 if(!wrap){
  wrap = document.createElement("div");
  wrap.id = "railCustom";
  wrap.setAttribute("aria-label","Мои веб-панели");
  wrap.setAttribute("role","group");

  const settings = rail.querySelector('[data-go="settings"]');

  if(settings?.parentElement===rail){
   rail.insertBefore(wrap,settings);
  }else{
   rail.append(wrap);
  }
 }

 const html = sbState.customItems.filter(item=>!item.hidden).map(item=>{
  const active = item.id===activeWpId;
  const valid = !!v30Url(item.url);

  return `<button type="button"
   class="sbCustomBtn${active?" active":""}"
   data-sb-id="${esc(item.id)}"
   data-sb-mode="${item.mode}"
   data-sb-url="${esc(item.url)}"
   style="--sb-c:${item.color}"
   aria-label="${esc(item.title)}"
   aria-pressed="${active}"
   title="${esc(item.title)}${valid?"":" · Неверный адрес"}"
   ${valid?"":"disabled"}>
   ${icon(item.icon)}
   <span class="sbDot"></span>
  </button>`;
 }).join("") + v30Button(
  'data-go="sidebarCfg"',
  icon("plus"),
  "Добавить веб-панель",
  "sbCustomBtn"
 );

 if(wrap._v30Html===html) return;

 const scroll = wrap.scrollTop;
 const focused = document.activeElement?.dataset?.sbId;

 wrap.innerHTML = html;
 wrap._v30Html = html;
 wrap.scrollTop = scroll;

 if(focused){
  [...wrap.querySelectorAll("[data-sb-id]")]
   .find(b=>b.dataset.sbId===focused)
   ?.focus({preventScroll:true});
 }
}

function v30Duplicate(url,mode){
 const normalized = v30Url(url);

 return sbState.customItems.some(item=>
  item.mode===mode && v30Url(item.url)===normalized
 );
}

function v30IconOptions(selected){
 return SB_ICONS.map(([k,lbl])=>`<option value="${k}"${k===selected?" selected":""}>${esc(lbl)}</option>`).join("");
}

function renderSidebarCfgPanel(){
 const hidden = new Set(sbState.hiddenBuiltins);

 if(!v30Id("sbCfgRoot")){
  content.innerHTML = `
   <div id="sbCfgRoot">
    <h3>Популярные сайты</h3>
    <div class="sbPresetGrid" id="sbPresets"></div>

    <div class="sbSectionHead">
     <h3 id="sbItemsTitle">Мои панели</h3>
     <button type="button" class="secondary sbMiniBtn" data-sb-focus-add="1">+ Добавить пункт</button>
    </div>
    <div class="featBox" id="sbItems"></div>

    <h3 id="sbAddHeading">Добавить сайт / веб-панель</h3>
    <div class="featBox" id="sbAddBox">
     <button type="button" class="secondary" data-sb-current="1">
      Использовать текущую страницу
     </button>

     <label class="fieldLabel">Адрес сайта
      <input class="field" id="sbAddUrl"
       maxlength="4096" autocomplete="off"
       spellcheck="false" placeholder="example.com">
     </label>

     <label class="fieldLabel">Название
      <input class="field" id="sbAddTitle"
       maxlength="60" autocomplete="off"
       placeholder="Определить автоматически">
     </label>

     <div class="sbFormRow2">
      <label class="fieldLabel">Открывать как
       <select class="field" id="sbAddMode">
        <option value="panel">Боковая веб-панель</option>
        <option value="tab">Обычная вкладка</option>
       </select>
      </label>
      <label class="fieldLabel">Иконка
       <select class="field" id="sbAddIcon">${v30IconOptions("globe")}</select>
      </label>
     </div>

     <div class="sbItemRow">
      <span class="trim">Цвет индикатора</span>
      <input type="color" id="sbAddColor"
       value="#8774e1" aria-label="Цвет индикатора">
     </div>

     <button type="button" class="primary" data-sb-add="1">
      + Добавить пункт
     </button>
    </div>

    <h3>Видимые разделы</h3>
    <div class="featBox" id="sbBuiltins"></div>
    <p class="sbSafeNote">Настройки всегда доступны через <b>Ctrl+K</b> или меню браузера, даже если скрыть иконку.</p>

    <div class="featBox sbActionsBox">
     <button type="button" class="row" data-go="quickSnippets">
      ${icon("copy")} Буфер и сниппеты
     </button>
     <button type="button" class="secondary sbResetBtn" data-sb-reset="1">
      Сбросить панель по умолчанию
     </button>
    </div>
   </div>`;
 }

 v30Id("sbPresets").innerHTML = WP_PRESETS.map((item,index)=>{
  const added = v30Duplicate(item.url,"panel");

  return `<button type="button" data-sb-preset="${index}"
   class="${added?"active":""}"
   aria-pressed="${added}"
   title="${esc(added?"Уже добавлено":item.url)}"
   ${added?"disabled":""}>
   ${added?"✓ ":""}${esc(item.title)}
  </button>`;
 }).join("");

 v30Id("sbItemsTitle").textContent =
  `Мои панели · ${sbState.customItems.length}`;

 v30Id("sbItems").innerHTML =
  sbState.customItems.map((item,index,list)=>{
   const id = esc(item.id);
   const visible = !item.hidden;
   let domain = "Неверный адрес";

   try{
    domain = new URL(v30Url(item.url)).hostname;
   }catch{}

   if(sbEditingId===item.id){
    return `<div class="sbEditForm" data-sb-edit-row="${id}">
     <label class="fieldLabel">Название
      <input class="field" id="sbEditTitle" maxlength="60" value="${esc(item.title)}">
     </label>
     <label class="fieldLabel">Адрес сайта
      <input class="field" id="sbEditUrl" maxlength="4096" spellcheck="false" value="${esc(item.url)}">
     </label>
     <div class="sbFormRow2">
      <label class="fieldLabel">Режим
       <select class="field" id="sbEditMode">
        <option value="panel"${item.mode!=="tab"?" selected":""}>Боковая веб-панель</option>
        <option value="tab"${item.mode==="tab"?" selected":""}>Обычная вкладка</option>
       </select>
      </label>
      <label class="fieldLabel">Иконка
       <select class="field" id="sbEditIcon">${v30IconOptions(item.icon||"globe")}</select>
      </label>
     </div>
     <div class="sbItemRow">
      <span class="trim">Цвет индикатора</span>
      <input type="color" id="sbEditColor" value="${v30Color(item.color)}">
     </div>
     <div class="sbEditBtns">
      <button type="button" class="primary" data-sb-edit-save="${id}">Сохранить</button>
      <button type="button" class="secondary" data-sb-edit-cancel="1">Отмена</button>
     </div>
    </div>`;
   }

   return `<div class="sbItemRow${visible?"":" isHiddenItem"}">
    <label class="sbCheckWrap" title="${visible?"Показано в панели":"Скрыто из панели"}">
     <input type="checkbox" class="sbCheck" data-sb-item-toggle="${id}"${visible?" checked":""}>
    </label>
    <span class="wsMgrDot"
     style="background:${v30Color(item.color)};flex-shrink:0"></span>

    <span class="trim" title="${esc(item.url)}">
     <b>${esc(item.title)}</b>
     <small style="display:block">
      ${item.mode==="tab"?"Вкладка":"Панель"} · ${esc(domain)}
     </small>
    </span>

    ${v30Button(`data-sb-edit="${id}"`,icon("edit"),"Редактировать")}
    ${v30Button(
     `data-sb-move="${id}" data-dir="-1" ${index===0?"disabled":""}`,
     "↑","Выше"
    )}
    ${v30Button(
     `data-sb-move="${id}" data-dir="1" ${index===list.length-1?"disabled":""}`,
     "↓","Ниже"
    )}
    ${v30Button(`data-sb-del="${id}"`,icon("x"),"Удалить","danger")}
   </div>`;
  }).join("") ||
  `<div class="muted" style="font-size:12px;line-height:1.6">
    Здесь появятся добавленные сайты. Выберите пресет выше или добавьте свой адрес.
   </div>`;

 v30Id("sbBuiltins").innerHTML = BUILTIN_SIDEBAR
  .filter(item=>v30Builtin(item.key))
  .map(item=>{
   const checked = !hidden.has(item.key);
   return `<label class="sbBuiltinCheckRow${checked?"":" isHiddenItem"}">
    <input type="checkbox" class="sbCheck" data-sb-toggle="${item.key}"${checked?" checked":""}>
    <span class="trim">${esc(item.label)}</span>
   </label>`;
  }).join("");
}

function v30SaveSidebarItem(preset=null){
 const url = v30Url(preset?.url ?? v30Id("sbAddUrl")?.value);

 if(!url){
  toast("Введите корректный адрес сайта");
  v30Id("sbAddUrl")?.focus();
  return;
 }

 const mode = preset
  ? "panel"
  : v30Id("sbAddMode")?.value==="tab"?"tab":"panel";

 if(v30Duplicate(url,mode)){
  toast("Этот сайт уже добавлен");
  return;
 }

 const title = (
  preset?.title ||
  v30Id("sbAddTitle")?.value.trim() ||
  new URL(url).hostname.replace(/^www\./,"")
 ).slice(0,60);

 if(v30Send("sidebarSaveItem",{
  title,
  url,
  mode,
  icon:preset?.icon||v30Id("sbAddIcon")?.value||"globe",
  color:v30Color(preset?.color ?? v30Id("sbAddColor")?.value)
 })){
  if(!preset){
   v30Id("sbAddTitle").value = "";
   v30Id("sbAddUrl").value = "";
  }
 }else{
  toast("Не удалось отправить команду");
 }
}

function v30SaveEditedSidebarItem(id){
 const url = v30Url(v30Id("sbEditUrl")?.value);
 if(!url){
  toast("Введите корректный адрес сайта");
  v30Id("sbEditUrl")?.focus();
  return;
 }
 const title = (v30Id("sbEditTitle")?.value.trim() || new URL(url).hostname.replace(/^www\./,"")).slice(0,60);
 const mode = v30Id("sbEditMode")?.value==="tab"?"tab":"panel";
 const ic = v30Id("sbEditIcon")?.value||"globe";
 const color = v30Color(v30Id("sbEditColor")?.value);
 if(v30Send("sidebarSaveItem",{id,title,url,mode,icon:ic,color})){
  sbEditingId = "";
  renderSidebarCfgPanel();
 }else{
  toast("Не удалось сохранить изменения");
 }
}

function v30OpenSidebarItem(id,newTab=false){
 const item = sbState.customItems.find(x=>x.id===id);

 if(!item) return;

 const url = v30Url(item.url);

 if(!url){
  toast("Некорректный адрес сайта");
  return;
 }

 if(newTab || item.mode==="tab"){
  send("newUrl",url);
 }else{
  v30Send("wpToggle",{id:item.id});
 }
}

// Заголовок и размер веб-панели

let v30WpDrag = null;

function v30SetWpWidth(value,commit=false){
 const header = v30Id("wpHeader");
 const resize = v30Id("wpResize");

 if(!header || !resize) return;

 const width = v30Clamp(Math.round(Number(value)||420),340,620);
 const left = header.getBoundingClientRect().left;

 header.style.width = width+"px";
 resize.style.left = left+width-3+"px";

 resize.setAttribute("aria-valuenow",String(width));
 resize.setAttribute("aria-valuetext",width+" пикселей");

 if(commit && sbState.panelWidth!==width){
  if(v30Send("wpResize",{width})){
   sbState.panelWidth = width;
  }
 }
}

function v30BindWpResize(resize){
 resize.tabIndex = 0;
 resize.setAttribute("role","separator");
 resize.setAttribute("aria-label","Ширина веб-панели");
 resize.setAttribute("aria-orientation","vertical");
 resize.setAttribute("aria-valuemin","340");
 resize.setAttribute("aria-valuemax","620");
 resize.title = "Изменить ширину · Двойной клик для сброса";

 resize.addEventListener("pointerdown",e=>{
  if(e.button!==0 || !e.isPrimary || v30WpDrag) return;

  e.preventDefault();

  v30WpDrag = {
   pointer:e.pointerId,
   x:e.clientX,
   start:sbState.panelWidth,
   width:sbState.panelWidth
  };

  resize.classList.add("dragging");

  try{resize.setPointerCapture(e.pointerId)}catch{}
 });

 resize.addEventListener("pointermove",e=>{
  const drag = v30WpDrag;

  if(!drag || drag.pointer!==e.pointerId) return;

  const width = v30Clamp(
   Math.round(drag.start+e.clientX-drag.x),340,620
  );

  if(width===drag.width) return;

  drag.width = width;
  v30SetWpWidth(width);
 });

 function finish(e,commit){
  const drag = v30WpDrag;

  if(!drag || drag.pointer!==e.pointerId) return;

  v30WpDrag = null;
  resize.classList.remove("dragging");

  v30SetWpWidth(commit?drag.width:drag.start,commit);
 }

 resize.addEventListener("pointerup",e=>finish(e,true));
 resize.addEventListener("pointercancel",e=>finish(e,false));
 resize.addEventListener("lostpointercapture",e=>finish(e,false));

 resize.addEventListener("dblclick",()=>v30SetWpWidth(420,true));

 resize.addEventListener("keydown",e=>{
  let width = sbState.panelWidth;
  const step = e.shiftKey?40:10;

  if(e.key==="ArrowLeft") width-=step;
  else if(e.key==="ArrowRight") width+=step;
  else if(e.key==="Home") width=340;
  else if(e.key==="End") width=620;
  else return;

  e.preventDefault();
  e.stopPropagation();

  v30SetWpWidth(width,true);
 });
}

function syncWebPanelHeader(){
 let header = v30Id("wpHeader");
 let resize = v30Id("wpResize");

 const item = sbState.customItems.find(x=>x.id===activeWpId);

 if(!item || !activeWpId || document.body.classList.contains("full")){
  if(header) header.hidden = true;

  if(resize){
   resize.hidden = true;
   resize.classList.remove("dragging");
  }

  v30WpDrag = null;
  return;
 }

 if(!header){
  header = document.createElement("div");
  header.id = "wpHeader";
  header.setAttribute("role","toolbar");
  document.body.append(header);
 }

 if(!resize){
  resize = document.createElement("div");
  resize.id = "wpResize";

  v30BindWpResize(resize);
  document.body.append(resize);
 }

 header.hidden = false;
 resize.hidden = false;

 const key = JSON.stringify([item.id,item.title,item.url,wpMuted]);

 if(header._v30Key!==key){
  header._v30Key = key;
  header.setAttribute("aria-label",item.title);

  header.innerHTML =
   v30Button('data-wp="back"',icon("back"),"Назад")+
   v30Button('data-wp="reload"',icon("refresh"),"Обновить")+
   `<span class="wpTitle" title="${esc(item.url)}">${esc(item.title)}</span>`+
   v30Button(
    `data-wp="mute" aria-pressed="${wpMuted}"`,
    icon(wpMuted?"mute":"audio"),
    wpMuted?"Включить звук":"Выключить звук",
    wpMuted?"active":""
   )+
   v30Button('data-wp="openTab"',icon("arrow"),"Открыть во вкладке")+
   v30Button('data-wp="close"',icon("x"),"Закрыть (Esc)");
 }

 v30SetWpWidth(v30WpDrag?.width ?? sbState.panelWidth);
}

// Редактор скриншотов

let annotState = {
 tool:"arrow",
 color:"#f43f5e",
 width:4,
 undo:[],
 redo:[],
 baseImg:null,
 buffer:null,
 current:null,
 drawing:false,
 pointer:null,
 zoom:0,
 exporting:false,
 focus:null,
 sx:0,
 sy:0
};

const v30AnnotTools = [
 ["arrow","Стрелка"],
 ["rect","Рамка"],
 ["pen","Кисть"],
 ["marker","Маркер"],
 ["text","Текст"],
 ["blur","Пиксели"],
 ["cover","Скрыть"]
];

const v30AnnotColors = [
 "#f43f5e","#f59e0b","#fde047","#10b981",
 "#3b82f6","#a78bfa","#ffffff","#111827"
];

let v30AnnotRequest = 0;
let v30AnnotFrame = 0;

function v30AnnotOpen(){
 const bd = v30Id("annotBackdrop");
 return !!bd && !bd.hidden;
}

function ensureAnnotModal(){
 let bd = v30Id("annotBackdrop");

 if(bd) return bd;

 // ui.js отслеживает #v30ShotOverlay для WebView2.
 const overlay = document.createElement("div");

 overlay.id = "v30ShotOverlay";
 overlay.hidden = true;
 overlay.style.cssText = "position:fixed;inset:0;z-index:1050";

 bd = document.createElement("div");
 bd.id = "annotBackdrop";
 bd.hidden = true;
 bd.tabIndex = -1;

 bd.setAttribute("role","dialog");
 bd.setAttribute("aria-modal","true");
 bd.setAttribute("aria-label","Редактор скриншота");

 const action = (key,label,title="",cls="") =>
  v30Button(`data-an-act="${key}"`,label,title,cls);

 bd.innerHTML = `
  <div class="annotBar">
   ${v30AnnotTools.map(([id,label])=>
    v30Button(`data-an-tool="${id}"`,label,label)
   ).join("")}

   ${v30AnnotColors.map(color=>`
    <button type="button" class="annotSwatch"
     data-an-color="${color}"
     aria-label="Цвет ${color}"
     title="${color}"
     style="background:${color}">
    </button>`).join("")}

   <input type="color" id="annotColor"
    value="${annotState.color}" title="Свой цвет">

   <input type="range" id="annotSize"
    min="1" max="24" value="4"
    style="width:76px" aria-label="Толщина линии">

   <small id="annotSizeValue">4px</small>

   ${action("undo","↶","Отменить · Ctrl+Z")}
   ${action("redo","↷","Повторить · Ctrl+Y")}
   ${action("reset","Сброс","Сбросить изменения")}
   ${action("zoomOut","−","Уменьшить")}
   ${action("fit","Вписать","Вписать в окно")}
   ${action("zoomIn","+","Увеличить")}
   ${action("actual","1:1","Исходный размер")}
   ${action("copy","Копировать","Ctrl+C","primary")}
   ${action("save","Сохранить PNG","Ctrl+S")}
   ${action("close",icon("x"),"Закрыть · Esc")}
  </div>

  <div id="annotTextBox" class="annotBar" hidden>
   <input id="annotText" class="field"
    maxlength="500" autocomplete="off"
    placeholder="Введите подпись"
    style="width:min(420px,60vw)">

   ${action("applyText","Добавить","Enter","primary")}
   ${action("cancelText","Отмена")}
  </div>

  <div class="annotStage">
   <canvas id="annotCanvas"
    aria-label="Редактируемое изображение"></canvas>
  </div>

  <div id="annotInfo" aria-live="polite"
   style="font-size:12px;color:#ddd;padding:5px;text-align:center">
  </div>`;

 overlay.append(bd);
 document.body.append(overlay);

 bindAnnotCanvas(v30Id("annotCanvas"));

 return bd;
}

function openScreenshotAnnotator(dataUrl){
 if(typeof dataUrl!=="string" ||
    !/^data:image\/(?:png|jpe?g|webp|bmp);base64,/i.test(dataUrl) ||
    dataUrl.length>100000000){
  toast("Не удалось открыть изображение");
  return;
 }

 if(v30AnnotOpen() && annotState.undo.length){
  toast("Сначала закройте текущий скриншот");
  return;
 }

 const request = ++v30AnnotRequest;
 const img = new Image();

 img.onerror = ()=>{
  if(request===v30AnnotRequest){
   toast("Ошибка загрузки скриншота");
  }
 };

 img.onload = ()=>{
  if(request!==v30AnnotRequest) return;

  const w = img.naturalWidth;
  const h = img.naturalHeight;

  if(!w || !h || w>16384 || h>16384 || w*h>32000000){
   toast("Слишком большое изображение");
   return;
  }

  const bd = ensureAnnotModal();
  const canvas = v30Id("annotCanvas");
  const buffer = document.createElement("canvas");

  canvas.width = buffer.width = w;
  canvas.height = buffer.height = h;

  const ctx = buffer.getContext("2d");

  if(!ctx || !canvas.getContext("2d")){
   toast("Не удалось создать холст");
   return;
  }

  ctx.drawImage(img,0,0);

  if(!v30AnnotOpen()){
   annotState.focus = document.activeElement;
  }

  Object.assign(annotState,{
   baseImg:img,
   buffer,
   undo:[],
   redo:[],
   current:null,
   pointer:null,
   drawing:false,
   exporting:false,
   zoom:0
  });

  v30Id("annotTextBox").hidden = true;
  v30Id("annotText").value = "";
  v30Id("v30ShotOverlay").hidden = false;

  bd.hidden = false;

  const stage = bd.querySelector(".annotStage");

  stage.scrollTop = 0;
  stage.scrollLeft = 0;

  v30AnnotPresent();
  v30AnnotControls();

  requestAnimationFrame(()=>{
   if(request!==v30AnnotRequest) return;

   v30ResizeAnnot();
   bd.focus({preventScroll:true});
  });
 };

 img.src = dataUrl;
}

function v30CloseAnnot(){
 if(!v30AnnotOpen()) return;

 ++v30AnnotRequest;

 cancelAnimationFrame(v30AnnotFrame);
 v30AnnotFrame = 0;

 const canvas = v30Id("annotCanvas");
 const focus = annotState.focus;

 v30Id("annotBackdrop").hidden = true;
 v30Id("v30ShotOverlay").hidden = true;
 v30Id("annotTextBox").hidden = true;
 v30Id("annotText").value = "";

 canvas.width = canvas.height = 1;
 canvas.style.width = canvas.style.height = "";

 if(annotState.buffer){
  annotState.buffer.width = annotState.buffer.height = 1;
 }

 Object.assign(annotState,{
  baseImg:null,
  buffer:null,
  current:null,
  pointer:null,
  drawing:false,
  undo:[],
  redo:[],
  exporting:false,
  focus:null
 });

 if(focus?.isConnected){
  focus.focus?.({preventScroll:true});
 }
}

function v30ResizeAnnot(){
 if(!v30AnnotOpen()) return;

 const canvas = v30Id("annotCanvas");
 const bd = v30Id("annotBackdrop");
 const stage = bd.querySelector(".annotStage");

 const bars = [...bd.querySelectorAll(".annotBar")]
  .reduce((height,bar)=>height+(bar.hidden?0:bar.offsetHeight),0);

 const maxW = Math.max(120,innerWidth-48);
 const maxH = Math.max(100,innerHeight-bars-88);

 const fit = Math.min(1,maxW/canvas.width,maxH/canvas.height);
 const zoom = annotState.zoom || fit;

 canvas.style.width = Math.max(1,Math.round(canvas.width*zoom))+"px";
 canvas.style.height = Math.max(1,Math.round(canvas.height*zoom))+"px";

 stage.style.maxWidth = maxW+"px";
 stage.style.maxHeight = maxH+"px";

 bd.querySelector('[data-an-act="fit"]').textContent =
  Math.round(zoom*100)+"%";
}

function v30ZoomAnnot(direction){
 const canvas = v30Id("annotCanvas");

 if(!canvas || annotState.drawing) return;

 const scale = canvas.getBoundingClientRect().width/canvas.width;

 annotState.zoom = v30Clamp(
  scale*(direction>0?1.25:0.8),0.03,4
 );

 v30ResizeAnnot();
}

function drawArrow(ctx,x1,y1,x2,y2,w,color){
 const length = Math.hypot(x2-x1,y2-y1);

 if(length<1) return;

 const angle = Math.atan2(y2-y1,x2-x1);
 const head = Math.min(length*.65,Math.max(12,w*3.8));

 ctx.strokeStyle = ctx.fillStyle = color;
 ctx.lineWidth = w;
 ctx.lineCap = "round";

 ctx.beginPath();
 ctx.moveTo(x1,y1);

 ctx.lineTo(
  x2-Math.cos(angle)*head*.65,
  y2-Math.sin(angle)*head*.65
 );

 ctx.stroke();

 ctx.beginPath();
 ctx.moveTo(x2,y2);

 for(const offset of [-Math.PI/6,Math.PI/6]){
  ctx.lineTo(
   x2-head*Math.cos(angle+offset),
   y2-head*Math.sin(angle+offset)
  );
 }

 ctx.closePath();
 ctx.fill();
}

function pixelateRect(ctx,x,y,w,h,block=12){
 const c = ctx.canvas;

 const left = v30Clamp(Math.floor(Math.min(x,x+w)),0,c.width);
 const top = v30Clamp(Math.floor(Math.min(y,y+h)),0,c.height);

 const width = v30Clamp(
  Math.ceil(Math.max(x,x+w)),0,c.width
 )-left;

 const height = v30Clamp(
  Math.ceil(Math.max(y,y+h)),0,c.height
 )-top;

 if(width<1 || height<1) return;

 const temp = document.createElement("canvas");

 temp.width = Math.max(1,Math.ceil(width/block));
 temp.height = Math.max(1,Math.ceil(height/block));

 temp.getContext("2d").drawImage(
  c,left,top,width,height,
  0,0,temp.width,temp.height
 );

 ctx.save();
 ctx.imageSmoothingEnabled = false;

 ctx.drawImage(
  temp,0,0,temp.width,temp.height,
  left,top,width,height
 );

 ctx.restore();

 temp.width = temp.height = 1;
}

function v30DrawOperation(ctx,op,preview=false){
 if(!op) return;

 const {tool,color,width,x1,y1,x2,y2} = op;
 const w = x2-x1;
 const h = y2-y1;

 ctx.save();

 ctx.strokeStyle = color;
 ctx.fillStyle = color;
 ctx.lineWidth = width;
 ctx.lineCap = "round";
 ctx.lineJoin = "round";

 switch(tool){
  case "arrow":
   drawArrow(ctx,x1,y1,x2,y2,width,color);
   break;

  case "rect":
   ctx.strokeRect(x1,y1,w,h);
   break;

  case "cover":
   ctx.fillRect(
    Math.floor(Math.min(x1,x2)),
    Math.floor(Math.min(y1,y2)),
    Math.ceil(Math.abs(w))+1,
    Math.ceil(Math.abs(h))+1
   );
   break;

  case "blur":
   if(preview){
    ctx.fillStyle = "rgba(140,150,175,.35)";
    ctx.fillRect(x1,y1,w,h);

    ctx.setLineDash([5,5]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#fff";
    ctx.strokeRect(x1,y1,w,h);
   }else{
    pixelateRect(ctx,x1,y1,w,h,Math.max(10,width*3));
   }
   break;

  case "marker":
  case "pen":{
   const points = op.points;

   if(!points?.length) break;

   if(tool==="marker"){
    ctx.globalAlpha = .35;
    ctx.lineWidth = Math.max(10,width*4);
   }

   ctx.beginPath();

   if(points.length===1){
    ctx.arc(
     points[0].x,points[0].y,
     ctx.lineWidth/2,0,Math.PI*2
    );

    ctx.fill();
   }else{
    ctx.moveTo(points[0].x,points[0].y);

    for(let i=1;i<points.length;i++){
     ctx.lineTo(points[i].x,points[i].y);
    }

    ctx.stroke();
   }

   break;
  }

  case "text":{
   const size = Math.max(16,width*4);

   ctx.font = `700 ${size}px Manrope, sans-serif`;
   ctx.textBaseline = "top";
   ctx.shadowColor = "rgba(0,0,0,.5)";
   ctx.shadowBlur = 3;

   const y = Math.max(0,Math.min(y1,ctx.canvas.height-size));

   ctx.fillText(
    op.text,x1,y,
    Math.max(1,ctx.canvas.width-x1)
   );

   break;
  }
 }

 ctx.restore();
}

// На каждом кадре показываем готовый буфер и текущую фигуру.
// Полный пересчёт истории нужен только для отмены и сброса.

function v30AnnotPresent(){
 const buffer = annotState.buffer;

 if(!buffer) return;

 const ctx = v30Id("annotCanvas").getContext("2d");

 ctx.clearRect(0,0,buffer.width,buffer.height);
 ctx.drawImage(buffer,0,0);

 if(annotState.current && annotState.drawing){
  v30DrawOperation(ctx,annotState.current,true);
 }
}

function v30AnnotSchedule(){
 if(v30AnnotFrame) return;

 v30AnnotFrame = requestAnimationFrame(()=>{
  v30AnnotFrame = 0;
  v30AnnotPresent();
 });
}

function v30AnnotRebuild(){
 const buffer = annotState.buffer;

 if(!buffer || !annotState.baseImg) return;

 const ctx = buffer.getContext("2d");

 ctx.clearRect(0,0,buffer.width,buffer.height);
 ctx.drawImage(annotState.baseImg,0,0);

 for(const operation of annotState.undo){
  v30DrawOperation(ctx,operation);
 }

 v30AnnotPresent();
 v30AnnotControls();
}

function v30AnnotControls(){
 const bd = v30Id("annotBackdrop");

 if(!bd) return;

 const canvas = v30Id("annotCanvas");

 canvas.dataset.tool = annotState.tool;

 for(const button of bd.querySelectorAll("[data-an-tool],[data-an-color]")){
  const active = button.dataset.anTool===annotState.tool ||
   button.dataset.anColor===annotState.color;

  button.classList.toggle("active",active);
  button.setAttribute("aria-pressed",String(active));
 }

 v30Id("annotColor").value = annotState.color;
 v30Id("annotSize").value = annotState.width;
 v30Id("annotSizeValue").textContent = annotState.width+"px";

 const disabled = {
  undo:!annotState.undo.length,
  redo:!annotState.redo.length,
  reset:!annotState.undo.length,
  save:annotState.exporting,
  copy:annotState.exporting
 };

 for(const [key,value] of Object.entries(disabled)){
  bd.querySelector(`[data-an-act="${key}"]`).disabled = value;
 }

 const hint =
  annotState.tool==="blur"
   ?"Для личных данных используйте сплошное скрытие."
   :annotState.tool==="text"
    ?"Нажмите на изображение, чтобы разместить текст."
    :"Ctrl+Z — отменить · Ctrl+Y — повторить · Ctrl+S — сохранить";

 v30Id("annotInfo").textContent =
  `${canvas.width} × ${canvas.height} · ${hint}`;
}

function v30CommitOperation(operation){
 if(!operation || !annotState.buffer) return false;

 if(annotState.undo.length>=300){
  toast("Достигнут лимит операций редактора");
  v30AnnotPresent();
  return false;
 }

 const ctx = annotState.buffer.getContext("2d");

 v30DrawOperation(ctx,operation);

 annotState.undo.push(operation);
 annotState.redo = [];

 v30AnnotPresent();
 v30AnnotControls();

 return true;
}

function v30CancelDrawing(){
 annotState.current = null;
 annotState.drawing = false;
 annotState.pointer = null;

 v30AnnotSchedule();
}

function bindAnnotCanvas(canvas){
 function point(e){
  const r = canvas.getBoundingClientRect();

  return {
   x:v30Clamp(
    (e.clientX-r.left)*canvas.width/Math.max(1,r.width),
    0,canvas.width
   ),
   y:v30Clamp(
    (e.clientY-r.top)*canvas.height/Math.max(1,r.height),
    0,canvas.height
   )
  };
 }

 function extend(e){
  const op = annotState.current;

  if(!op) return;

  const p = point(e);

  op.x2 = p.x;
  op.y2 = p.y;

  if(op.points){
   const last = op.points[op.points.length-1];

   if(op.points.length<12000 &&
      Math.hypot(p.x-last.x,p.y-last.y)>.75){
    op.points.push(p);
   }
  }
 }

 canvas.addEventListener("pointerdown",e=>{
  if(!annotState.baseImg ||
     annotState.drawing ||
     annotState.exporting ||
     !e.isPrimary ||
     e.button!==0){
   return;
  }

  e.preventDefault();

  const p = point(e);

  annotState.sx = p.x;
  annotState.sy = p.y;

  if(annotState.tool==="text"){
   v30Id("annotTextBox").hidden = false;
   v30Id("annotText").focus();

   v30ResizeAnnot();
   return;
  }

  annotState.current = {
   tool:annotState.tool,
   color:annotState.color,
   width:annotState.width,
   x1:p.x,y1:p.y,
   x2:p.x,y2:p.y
  };

  if(["pen","marker"].includes(annotState.tool)){
   annotState.current.points = [p];
  }

  annotState.pointer = e.pointerId;
  annotState.drawing = true;

  try{canvas.setPointerCapture(e.pointerId)}catch{}

  v30AnnotSchedule();
 });

 canvas.addEventListener("pointermove",e=>{
  if(!annotState.drawing || annotState.pointer!==e.pointerId){
   return;
  }

  if(annotState.current?.points && e.getCoalescedEvents){
   for(const event of e.getCoalescedEvents()){
    extend(event);
   }
  }

  extend(e);
  v30AnnotSchedule();
 });

 canvas.addEventListener("pointerup",e=>{
  if(!annotState.drawing || annotState.pointer!==e.pointerId){
   return;
  }

  extend(e);

  const op = annotState.current;

  annotState.current = null;
  annotState.drawing = false;
  annotState.pointer = null;

  const dx = Math.abs(op.x2-op.x1);
  const dy = Math.abs(op.y2-op.y1);

  if(!op.points &&
     (op.tool==="arrow"?Math.hypot(dx,dy)<2:dx<1 || dy<1)){
   v30AnnotPresent();
   return;
  }

  v30CommitOperation(op);
 });

 function cancel(e){
  if(e.pointerId===annotState.pointer){
   v30CancelDrawing();
  }
 }

 canvas.addEventListener("pointercancel",cancel);
 canvas.addEventListener("lostpointercapture",cancel);
 canvas.addEventListener("contextmenu",e=>e.preventDefault());

 canvas.addEventListener("wheel",e=>{
  if(!e.ctrlKey) return;

  e.preventDefault();
  e.stopPropagation();

  v30ZoomAnnot(e.deltaY<0?1:-1);
 },{passive:false});
}

function annotUndo(){
 if(!annotState.undo.length || annotState.drawing) return;

 annotState.redo.push(annotState.undo.pop());

 v30AnnotRebuild();
}

function annotRedo(){
 if(!annotState.redo.length || annotState.drawing) return;

 const operation = annotState.redo.pop();

 annotState.undo.push(operation);

 v30DrawOperation(
  annotState.buffer.getContext("2d"),operation
 );

 v30AnnotPresent();
 v30AnnotControls();
}

function v30ApplyText(){
 const input = v30Id("annotText");
 const text = input.value.trim();

 if(!text){
  input.focus();
  return false;
 }

 const success = v30CommitOperation({
  tool:"text",
  color:annotState.color,
  width:annotState.width,
  x1:annotState.sx,
  y1:annotState.sy,
  x2:annotState.sx,
  y2:annotState.sy,
  text
 });

 if(!success) return false;

 input.value = "";
 v30Id("annotTextBox").hidden = true;

 v30ResizeAnnot();
 v30Id("annotBackdrop").focus({preventScroll:true});

 return true;
}

function v30ExportAnnot(action){
 if(!annotState.buffer || annotState.exporting || annotState.drawing){
  return;
 }

 if(!v30Id("annotTextBox").hidden &&
    v30Id("annotText").value.trim() &&
    !v30ApplyText()){
  return;
 }

 const request = v30AnnotRequest;
 const buffer = annotState.buffer;

 annotState.exporting = true;
 v30AnnotControls();

 function finish(error=""){
  if(request!==v30AnnotRequest) return;

  annotState.exporting = false;
  v30AnnotControls();

  if(error) toast(error);
 }

 try{
  buffer.toBlob(blob=>{
   if(request!==v30AnnotRequest) return;

   if(!blob){
    finish("Не удалось подготовить PNG");
    return;
   }

   const reader = new FileReader();

   reader.onerror = ()=>finish("Ошибка чтения изображения");

   reader.onload = ()=>{
    if(request!==v30AnnotRequest) return;

    const ok = v30Send(
     action==="copy"?"annotCopy":"annotSave",
     {dataUrl:reader.result}
    );

    finish(ok?"":"Не удалось отправить изображение");
   };

   reader.readAsDataURL(blob);
  },"image/png");
 }catch{
  finish("Ошибка экспорта скриншота");
 }
}

function v30AnnotAction(action,button=null){
 switch(action){
  case "undo":
   annotUndo();
   break;

  case "redo":
   annotRedo();
   break;

  case "reset":
   if(button && !v30Confirm(button,"Сбросить?")) return;

   v30CancelDrawing();
   annotState.undo = [];
   annotState.redo = [];

   v30AnnotRebuild();
   break;

  case "copy":
  case "save":
   v30ExportAnnot(action);
   break;

  case "zoomIn":
   v30ZoomAnnot(1);
   break;

  case "zoomOut":
   v30ZoomAnnot(-1);
   break;

  case "actual":
  case "fit":
   annotState.zoom = action==="actual"?1:0;
   v30ResizeAnnot();
   break;

  case "applyText":
   v30ApplyText();
   break;

  case "cancelText":
   v30Id("annotTextBox").hidden = true;
   v30Id("annotText").value = "";
   v30ResizeAnnot();
   v30Id("annotBackdrop").focus();
   break;

  case "close":{
   const close = button ||
    v30Id("annotBackdrop").querySelector('[data-an-act="close"]');

   if(annotState.exporting){
    toast("Дождитесь подготовки изображения");
    return;
   }

   if((annotState.undo.length || v30Id("annotText").value.trim()) &&
      !v30Confirm(close,"Закрыть?")){
    return;
   }

   v30CloseAnnot();
   break;
  }
 }
}

// Эквалайзер отдельных вкладок

let v30EqFrame = 0;

function v30SyncEq(){
 const mini = v30Id("mediaMini");

 if(!mini || mini.hidden) return;

 const tabId = Number(mini.dataset.tabId);

 if(!Number.isSafeInteger(tabId) || tabId<=0){
  mini.querySelector(".mmEqRow")?.remove();
  return;
 }

 let row = mini.querySelector(".mmEqRow");

 if(!row){
  row = document.createElement("div");
  row.className = "mmEqRow";

  row.setAttribute("role","group");
  row.setAttribute("aria-label","Пресеты эквалайзера");

  row.innerHTML = EQ_PRESETS.map(item=>
   v30Button(
    `data-eq="${item.id}"`,
    esc(item.label),
    item.label,
    "mmEqPill"
   )
  ).join("");

  mini.append(row);
 }

 const preset = tabEqMap[tabId] || "flat";
 const signature = tabId+":"+preset;

 if(row.dataset.eqState===signature) return;

 row.dataset.eqState = signature;

 row.querySelectorAll("[data-eq]").forEach(button=>{
  const active = button.dataset.eq===preset;

  button.classList.toggle("active",active);
  button.setAttribute("aria-pressed",String(active));
 });
}

function v30ScheduleEq(){
 if(v30EqFrame) return;

 v30EqFrame = requestAnimationFrame(()=>{
  v30EqFrame = 0;
  v30SyncEq();
 });
}

const v30OriginalMedia =
 typeof syncMediaMiniPlayer==="function"?syncMediaMiniPlayer:null;

if(v30OriginalMedia){
 syncMediaMiniPlayer = function(...args){
  const result = v30OriginalMedia.apply(this,args);

  v30SyncEq();

  return result;
 };
}

function v30SelectEq(button){
 const mini = button.closest("#mediaMini");
 const tabId = Number(mini?.dataset.tabId);
 const preset = button.dataset.eq;

 if(!Number.isSafeInteger(tabId) ||
    tabId<=0 ||
    !EQ_PRESETS.some(item=>item.id===preset)){
  return;
 }

 if(v30Send("eqPreset",{tabId,preset})){
  tabEqMap[tabId] = preset;
  try { send("mediaPopup", { action: "eq", tabId, preset }); } catch {}
  v30SyncEq();
 }
}

// История копирования и быстрые сниппеты

function looksSecret(value){
 const text = v30Str(value).trim();

 if(!text) return true;

 return (
  /(?:sk-|gh[pousr]_|github_pat_|AIza|AKIA|ASIA|xox[baprs]-)[\w-]{8,}/i.test(text) ||
  /\beyJ[\w-]{8,}\.[\w-]+\.[\w-]+\b/.test(text) ||
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text) ||
  /\b(?:password|passwd|token|api[_-]?key|secret|authorization)\s*[:=]/i.test(text) ||
  /(?:пароль|секретный ключ)\s*[:=]/i.test(text) ||
  /\bbearer\s+\S+/i.test(text) ||
  /^\d{4,8}$/.test(text) ||
  /^(?:\d[ -]?){13,19}$/.test(text) ||
  /^[a-f\d]{32,}$/i.test(text) ||
  /^[A-Za-z0-9+/_=-]{40,}$/.test(text)
 );
}

document.addEventListener("copy",e=>{
 if(!e.isTrusted ||
    e.defaultPrevented ||
    !qSnipState.trackClipboard ||
    v30Private() ||
    panel==="vault" ||
    v30AnnotOpen()){
  return;
 }

 const target = document.activeElement;

 if(target?.closest?.(
  '#vaultModal,#vaultPanel,[data-sensitive],'+
  '[type="password"],[autocomplete="one-time-code"],'+
  '#aiKey,#qsText,#annotText'
 )){
  return;
 }

 let text = "";

 if(target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement){
  if(target instanceof HTMLInputElement &&
     !["text","search","url"].includes(target.type)){
   return;
  }

  if(target.selectionStart==null) return;

  text = target.value.slice(target.selectionStart,target.selectionEnd);
 }else{
  text = window.getSelection()?.toString() || "";
 }

 if(!text.trim() || text.length>500 || looksSecret(text)) return;

 clipHistory = [
  text,
  ...clipHistory.filter(item=>item!==text)
 ].slice(0,25);

 if(panel==="quickSnippets") v30UpdateSnippets();
});

function renderQuickSnippetsPanel(){
 content.innerHTML = `
  <input id="qsSearch" class="field" type="search"
   autocomplete="off" placeholder="Поиск по тексту и названию…">

  <h3 id="qsTitle">Сохранённые сниппеты</h3>
  <div id="qsItems" class="featBox"></div>

  <h3>Новый сниппет</h3>
  <div class="featBox">
   <label class="fieldLabel">Название
    <input id="qsLabel" class="field"
     maxlength="80" placeholder="Например: Рабочая почта">
   </label>

   <label class="fieldLabel">Текст
    <textarea id="qsText" class="field"
     maxlength="10000" rows="4" spellcheck="false"
     placeholder="Текст, команда или заметка"
     style="resize:vertical;min-height:88px;max-height:300px"></textarea>
   </label>

   <div class="muted" style="font-size:11px;text-align:right"
    id="qsCounter">0 / 10 000</div>

   <button type="button" class="primary" data-snip-add="1">
    Сохранить сниппет
   </button>

   <small class="muted">Ctrl+Enter — сохранить</small>
  </div>

  <h3 id="qsHistoryTitle">История копирования</h3>

  <div class="featBox">
   <button type="button" class="row shieldToggle"
    data-snip-track="1" role="switch">
    Запоминать копирования<i></i>
   </button>

   <div class="muted" style="font-size:12px;line-height:1.6">
    До 25 записей из интерфейса браузера.
    История хранится только в оперативной памяти.
    Не используйте её для паролей.
   </div>

   <div id="qsClips"></div>

   <button type="button" class="secondary"
    data-snip-clear="1">
    Очистить историю
   </button>
  </div>`;

 v30UpdateSnippets();
}

function v30UpdateSnippets(){
 const items = v30Id("qsItems");
 const clips = v30Id("qsClips");

 if(!items || !clips) return;

 const words = v30Id("qsSearch").value
  .trim().toLowerCase().split(/\s+/).filter(Boolean);

 const matches = text=>{
  const lower = text.toLowerCase();
  return words.every(word=>lower.includes(word));
 };

 const snippets = qSnipState.items
  .map((item,index)=>({item,index}))
  .filter(({item})=>matches(item.label+" "+item.text));

 v30Id("qsTitle").textContent =
  `Сохранённые сниппеты · ${snippets.length}`;

 items.innerHTML = snippets.map(({item,index})=>`
  <div class="sbItemRow">
   <span class="trim">
    <b>${esc(item.label||"Без названия")}</b>
    <small style="display:block">
     ${esc(item.text.replace(/\s+/g," ").slice(0,90))}
    </small>
   </span>

   ${v30Button(`data-snip-copy="${index}"`,icon("copy"),"Копировать")}

   ${v30Button(
    `data-snip-del="${esc(item.id)}"`,
    icon("x"),"Удалить","danger"
   )}
  </div>`).join("") ||
  `<div class="muted" style="font-size:12px">
   ${words.length?"Ничего не найдено":"Здесь появятся сохранённые сниппеты."}
  </div>`;

 const enabled = qSnipState.trackClipboard && !v30Private();
 const track = content.querySelector("[data-snip-track]");

 track.setAttribute("aria-checked",String(enabled));
 track.disabled = v30Private();

 const history = enabled
  ? clipHistory.map((text,index)=>({text,index}))
    .filter(({text})=>matches(text))
  : [];

 v30Id("qsHistoryTitle").textContent =
  `История копирования · ${history.length}`;

 clips.innerHTML = history.map(({text,index})=>`
  <div class="sbItemRow">
   <span class="trim" title="${esc(text)}">
    ${esc(text.replace(/\s+/g," "))}
   </span>

   ${v30Button(`data-clip-copy="${index}"`,icon("copy"),"Копировать")}
   ${v30Button(`data-clip-save="${index}"`,icon("plus"),"Создать сниппет")}
   ${v30Button(`data-clip-del="${index}"`,icon("x"),"Удалить","danger")}
  </div>`).join("") ||
  `<div class="muted" style="font-size:12px;padding:8px 0">
   ${v30Private()
    ?"В приватном режиме история отключена."
    :!enabled
     ?"История копирования выключена."
     :words.length?"Ничего не найдено.":"История пока пуста."}
  </div>`;

 content.querySelector("[data-snip-clear]").hidden =
  !enabled || !clipHistory.length;
}

function v30SaveSnippet(){
 const labelField = v30Id("qsLabel");
 const textField = v30Id("qsText");

 if(!labelField || !textField) return;

 const label = labelField.value.trim();
 const text = textField.value;

 if(!label){
  toast("Введите название");
  labelField.focus();
  return;
 }

 if(!text.trim()){
  toast("Введите текст сниппета");
  textField.focus();
  return;
 }

 if(looksSecret(text)){
  toast("Текст похож на конфиденциальные данные");
  return;
 }

 if(qSnipState.items.some(item=>
  item.label===label && item.text===text
 )){
  toast("Такой сниппет уже существует");
  return;
 }

 if(v30Send("snippetSave",{label,text})){
  labelField.value = "";
  textField.value = "";
  v30Id("qsCounter").textContent = "0 / 10 000";
 }
}

function v30CopyText(text){
 if(typeof text!=="string" || !text) return;

 if(!v30Send("copyText",{text})){
  toast("Не удалось отправить текст для копирования");
 }
}

// Редактор горячих клавиш

let v30HotkeyWarning = "";

function v30HotkeyValue(item){
 return hkCustom[item.cmd] || item.def;
}

function v30NormalizeCombo(combo){
 const parts = String(combo).toLowerCase()
  .split("+").map(s=>s.trim()).filter(Boolean);

 const modifiers = ["ctrl","shift","alt"];

 return [
  ...modifiers.filter(key=>parts.includes(key)),
  ...parts.filter(key=>!modifiers.includes(key))
 ].join("+");
}

function v30HotkeyConflict(command,combo){
 const normalized = v30NormalizeCombo(combo);

 return DEFAULT_HOTKEYS.find(item=>
  item.cmd!==command &&
  v30NormalizeCombo(v30HotkeyValue(item))===normalized
 );
}

function renderHotkeysEditor(){
 const box = v30Id("hotkeysEditorBox");

 if(!box) return;

 const focus = document.activeElement?.dataset?.hkRec;

 box.innerHTML = `
  <div class="muted" style="font-size:12px;line-height:1.6">
   Выберите сочетание и нажмите новые клавиши.
   Esc — отменить запись.
  </div>

  ${DEFAULT_HOTKEYS.map(item=>{
   const value = v30HotkeyValue(item);
   const recording = hkRecording===item.cmd;
   const changed = value!==item.def;

   return `<div class="hkRow">
    <span class="hkLbl">
     ${esc(item.label)}
     ${changed?`<small style="display:block">
      Стандартное: ${esc(item.def)}
     </small>`:""}
    </span>

    <button type="button"
     class="hkKeyBtn${recording?" rec":""}"
     data-hk-rec="${item.cmd}"
     aria-pressed="${recording}"
     title="Изменить сочетание">
     ${recording?"Нажмите…":esc(value)}
    </button>

    ${changed?`
     <button type="button" class="secondary"
      style="width:auto!important;padding:3px 8px"
      data-hk-reset="${item.cmd}"
      title="Сбросить сочетание">↺</button>`:""}
   </div>`;
  }).join("")}

  <div class="hkConflict" role="status">
   ${esc(v30HotkeyWarning)}
  </div>

  <button type="button" class="secondary"
   data-hk-resetall="1">
   Сбросить все сочетания
  </button>`;

 const key = hkRecording || focus;

 if(key){
  box.querySelector(`[data-hk-rec="${key}"]`)
   ?.focus({preventScroll:true});
 }
}

function v30StopRecording(){
 hkRecording = "";
 v30HotkeyWarning = "";
 renderHotkeysEditor();
}

function v30HotkeyError(message){
 v30HotkeyWarning = message;

 const warning = v30Id("hotkeysEditorBox")
  ?.querySelector(".hkConflict");

 if(warning) warning.textContent = message;
}

function v30KeyName(e){
 if(/^Key[A-Z]$/.test(e.code)) return e.code.slice(3);
 if(/^Digit\d$/.test(e.code)) return e.code.slice(5);
 if(/^F(?:[1-9]|1\d|2[0-4])$/.test(e.code)) return e.code;

 const keys = {
  Space:"Space",
  Enter:"Enter",
  Backspace:"Backspace",
  Delete:"Delete",
  Insert:"Insert",
  Home:"Home",
  End:"End",
  PageUp:"PageUp",
  PageDown:"PageDown",
  ArrowUp:"Up",
  ArrowDown:"Down",
  ArrowLeft:"Left",
  ArrowRight:"Right"
 };

 return keys[e.code] || "";
}

function v30RecordHotkey(e){
 if(e.key==="Escape"){
  v30StopRecording();
  return;
 }

 if(e.repeat || e.isComposing ||
    ["Control","Shift","Alt","Meta","AltGraph"].includes(e.key)){
  return;
 }

 if(e.metaKey || e.getModifierState?.("AltGraph")){
  v30HotkeyError("Системные сочетания не поддерживаются.");
  return;
 }

 const key = v30KeyName(e);

 if(!key){
  v30HotkeyError("Выберите букву, цифру или функциональную клавишу.");
  return;
 }

 if(!e.ctrlKey && !e.altKey && !/^F\d+$/.test(key)){
  v30HotkeyError("Добавьте Ctrl или Alt.");
  return;
 }

 const combo = [
  e.ctrlKey?"Ctrl":"",
  e.shiftKey?"Shift":"",
  e.altKey?"Alt":"",
  key
 ].filter(Boolean).join("+");

 if(["Alt+F4","Alt+Tab","Ctrl+Alt+Delete"].includes(combo)){
  v30HotkeyError("Это сочетание зарезервировано системой.");
  return;
 }

 const conflict = v30HotkeyConflict(hkRecording,combo);

 if(conflict){
  v30HotkeyError(`Уже используется: «${conflict.label}».`);
  return;
 }

 const cmd = hkRecording;

 if(v30Send("hotkeySet",{cmd,keys:combo})){
  hkCustom[cmd] = combo;
  v30StopRecording();
 }else{
  v30HotkeyError("Не удалось отправить сочетание.");
 }
}

function v30ResetHotkey(cmd){
 const item = DEFAULT_HOTKEYS.find(h=>h.cmd===cmd);

 if(!item) return;

 const conflict = v30HotkeyConflict(cmd,item.def);

 if(conflict){
  v30HotkeyError(`Стандартное сочетание занято: «${conflict.label}».`);
  return;
 }

 if(v30Send("hotkeySet",{cmd,keys:""})){
  delete hkCustom[cmd];
  v30StopRecording();
 }
}

// Регистрация панелей в общей системе интерфейса

const v30PreviousRender = typeof render==="function"?render:null;

if(v30PreviousRender){
 render = function(...args){
  if(panel!=="settings"){
   hkRecording = "";
   v30HotkeyWarning = "";
  }

  if(panel==="sidebarCfg" || panel==="quickSnippets"){
   const title = v30Id("panelTitle");

   if(title) title.textContent = titles[panel];

   if(panel==="sidebarCfg"){
    renderSidebarCfgPanel();
   }else{
    renderQuickSnippetsPanel();
   }

   v30Send("get");
   return;
  }

  const result = v30PreviousRender.apply(this,args);

  if(panel==="settings" && !v30Id("v30SettingsBox")){
   const section = document.createElement("section");

   section.id = "v30SettingsBox";
   section.className = "uiSettingsGroup";

   section.dataset.search =
    "боковая панель веб панели сниппеты буфер история копирования горячие клавиши сочетания hotkeys";

   section.innerHTML = `
    <h3>Быстрый доступ</h3>

    <div class="featBox">
     <button type="button" class="row" data-go="sidebarCfg">
      ${icon("settings")} Настроить боковую панель
     </button>

     <button type="button" class="row" data-go="quickSnippets">
      ${icon("copy")} Буфер и сниппеты
     </button>
    </div>

    <h3>Горячие клавиши</h3>
    <div class="featBox" id="hotkeysEditorBox"></div>`;

   content.append(section);

   renderHotkeysEditor();

   if(typeof uiFilterSettings==="function" &&
      v30Id("uiSettingsSearch")?.value){
    uiFilterSettings();
   }

   v30Send("get");
  }

  return result;
 };
}

// Контекстное меню

let v30MenuTarget = "";
let v30MenuFocus = null;

function v30CloseMenu(restore=false){
 const menu = v30Id("sbMenu");

 if(!menu || menu.hidden) return;

 menu.hidden = true;

 if(restore && v30MenuFocus?.isConnected){
  v30MenuFocus.focus?.({preventScroll:true});
 }

 v30MenuTarget = "";
 v30MenuFocus = null;
}

function receiveSbMenuAction(msg){
 if(!msg||!msg.action)return;
 const act=msg.action,id=msg.id||"";
 if(act==="openGo"&&id){
  const btn=document.querySelector(`#rail [data-go="${CSS.escape(id)}"]`);
  if(btn)btn.click();else show(id);
 }
 else if(act==="openWp"&&id){v30Send("wpToggle",{id});}
 else if(act==="openWpTab"&&id){send("newUrl",id);}
 else if(act==="editWp"&&id){sbEditingId=id;show("sidebarCfg");}
 else if(act==="hideWp"&&id){v30Send("sidebarToggleItem",{id});}
 else if(act==="delWp"&&id){v30Send("sidebarDeleteItem",{id});}
 else if(act==="hideBuiltin"&&id){v30Send("sidebarToggleBuiltin",{key:id});}
 else if(act==="cfg"){show("sidebarCfg");}
 else if(act==="snips"){show("quickSnippets");}
 else if(act==="shot"){send("features",{action:"screenshot"});}
 else if(act==="studio"){if(typeof openStudio==="function")openStudio();else send("studio",{action:"get"});}
 else if(act==="cmd"){if(typeof openCmdPalette==="function")openCmdPalette();else document.dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true,bubbles:true}));}
}

document.addEventListener("contextmenu",e=>{
 if(e.defaultPrevented ||
    !e.target.closest?.("#rail") ||
    v30AnnotOpen() ||
    (typeof uiModalOpen==="function" && uiModalOpen())){
  return;
 }
 e.preventDefault();
 const btn = e.target.closest?.("button");
 const light = document.body.dataset.theme==="tgweb-light";
 const items = [];
 if(btn){
  const label=(btn.getAttribute("title")||btn.getAttribute("aria-label")||btn.textContent||"").trim().replace(/\s+/g," ");
  const go=btn.dataset.go||"";
  const sbId=btn.dataset.sbId||"";
  const sbUrl=btn.dataset.sbUrl||"";
  if(sbId){
   items.push({action:"openWp",id:sbId,label:"Открыть в панели"});
   if(sbUrl)items.push({action:"openWpTab",id:sbUrl,label:"Открыть в новой вкладке"});
   items.push({action:"editWp",id:sbId,label:"Изменить пункт..."});
   items.push({action:"hideWp",id:sbId,label:"Скрыть с панели"});
   items.push({action:"delWp",id:sbId,label:"Удалить с панели"});
   items.push({sep:true});
  }else if(go && go!=="sidebarCfg"){
   if(label)items.push({action:"openGo",id:go,label:`Открыть: ${label}`});
   if(BUILTIN_SIDEBAR.some(b=>b.key===go)){
    items.push({action:"hideBuiltin",id:go,label:"Скрыть иконку с панели"});
   }
   items.push({sep:true});
  }
 }
 items.push({action:"cfg",label:"Настроить панель"});
 items.push({action:"snips",label:"Буфер и сниппеты"});
 items.push({action:"shot",label:"Скриншот области"});
 items.push({action:"studio",label:"Студия кастомизации"});
 items.push({sep:true});
 items.push({action:"cmd",label:"Палитра команд",shortcut:"Ctrl+K"});
 send("rail-context-menu",{light,items});
});

document.addEventListener("pointerdown",e=>{
 if(!e.target.closest?.("#sbMenu")) v30CloseMenu();

 if(hkRecording && !e.target.closest?.("#hotkeysEditorBox")){
  v30StopRecording();
 }
},true);

function v30MenuAction(action,button){
 const id = v30MenuTarget;

 if(action==="remove"){
  if(!v30Confirm(button,"Подтвердить удаление")) return;

  if(id) v30Send("sidebarDeleteItem",{id});
 }

 v30CloseMenu();

 if(action==="cfg") show("sidebarCfg");
 else if(action==="snips") show("quickSnippets");
 else if(action==="shot") send("features",{action:"screenshot"});
 else if(action==="open") v30OpenSidebarItem(id,true);
}

// Обработчики кнопок

document.addEventListener("click",e=>{
 if(e.defaultPrevented) return;

 const button = e.target.closest?.("button");

 if(!button || button.disabled) return;

 const d = button.dataset;

 if(d.sbMenu){
  v30MenuAction(d.sbMenu,button);
 }else if(d.sbId){
  v30OpenSidebarItem(d.sbId,e.ctrlKey || e.metaKey);
 }else if(d.sbFocusAdd){
  v30Id("sbAddHeading")?.scrollIntoView({behavior:"smooth",block:"start"});
  v30Id("sbAddUrl")?.focus();
 }else if(d.sbEdit){
  sbEditingId = d.sbEdit;
  renderSidebarCfgPanel();
 }else if(d.sbEditCancel){
  sbEditingId = "";
  renderSidebarCfgPanel();
 }else if(d.sbEditSave){
  v30SaveEditedSidebarItem(d.sbEditSave);
 }else if(d.sbReset){
  if(v30Confirm(button,"Сбросить?")){
   sbEditingId = "";
   v30Send("sidebarReset");
  }
 }else if(d.sbToggle && button.tagName!=="INPUT"){
  v30Send("sidebarToggleBuiltin",{key:d.sbToggle});
 }else if(d.sbPreset!=null){
  const preset = WP_PRESETS[Number(d.sbPreset)];

  if(preset) v30SaveSidebarItem(preset);
 }else if(d.sbCurrent){
  const url = v30Url(tab?.url);

  if(!url){
   toast("Сначала откройте сайт");
   return;
  }

  v30Id("sbAddUrl").value = url;
  v30Id("sbAddTitle").value = (
   tab.title || new URL(url).hostname
  ).slice(0,60);

  v30Id("sbAddTitle").focus();
 }else if(d.sbAdd){
  v30SaveSidebarItem();
 }else if(d.sbMove){
  v30Send("sidebarMoveItem",{
   id:d.sbMove,
   dir:Number(d.dir)===-1?-1:1
  });
 }else if(d.sbDel){
  if(v30Confirm(button,"Да?")){
   v30Send("sidebarDeleteItem",{id:d.sbDel});
  }
 }else if(d.wp){
  const actions = {
   back:"wpBack",
   reload:"wpReload",
   mute:"wpMute",
   openTab:"wpOpenTab",
   close:"wpClose"
  };

  if(Object.hasOwn(actions,d.wp)){
   v30Send(actions[d.wp]);
  }
 }else if(d.eq && button.closest("#mediaMini")){
  v30SelectEq(button);
 }else if(d.anTool){
  if(!v30AnnotTools.some(([id])=>id===d.anTool)) return;

  annotState.tool = d.anTool;

  if(d.anTool!=="text"){
   v30Id("annotTextBox").hidden = true;
  }

  v30AnnotControls();
  v30ResizeAnnot();
 }else if(d.anColor){
  annotState.color = v30Color(d.anColor);
  v30AnnotControls();
 }else if(d.anAct){
  v30AnnotAction(d.anAct,button);
 }else if(d.snipAdd){
  v30SaveSnippet();
 }else if(d.snipDel){
  if(v30Confirm(button,"Да?")){
   v30Send("snippetDelete",{id:d.snipDel});
  }
 }else if(d.snipCopy!=null){
  v30CopyText(qSnipState.items[Number(d.snipCopy)]?.text);
 }else if(d.clipCopy!=null){
  v30CopyText(clipHistory[Number(d.clipCopy)]);
 }else if(d.clipSave!=null){
  const text = clipHistory[Number(d.clipSave)];

  if(!text) return;

  v30Id("qsText").value = text;
  v30Id("qsCounter").textContent =
   text.length.toLocaleString("ru")+" / 10 000";

  v30Id("qsLabel").focus();
 }else if(d.clipDel!=null){
  const index = Number(d.clipDel);

  if(Number.isInteger(index) && index>=0 && index<clipHistory.length){
   clipHistory.splice(index,1);
   v30UpdateSnippets();
  }
 }else if(d.snipTrack){
  if(v30Private()) return;

  const enabled = !qSnipState.trackClipboard;

  if(v30Send("snippetTrack",{enabled})){
   qSnipState.trackClipboard = enabled;

   if(!enabled) clipHistory = [];

   v30UpdateSnippets();
  }
 }else if(d.snipClear){
  clipHistory = [];
  v30UpdateSnippets();
  toast("История очищена");
 }else if(d.hkRec){
  hkRecording = hkRecording===d.hkRec?"":d.hkRec;
  v30HotkeyWarning = "";
  renderHotkeysEditor();
 }else if(d.hkReset){
  v30ResetHotkey(d.hkReset);
 }else if(d.hkResetall){
  if(!v30Confirm(button,"Сбросить все сочетания?")) return;

  if(v30Send("hotkeyResetAll")){
   hkCustom = Object.create(null);
   v30StopRecording();
  }
 }
});

document.addEventListener("auxclick",e=>{
 if(e.button!==1) return;

 const button = e.target.closest?.("[data-sb-id]");

 if(!button) return;

 e.preventDefault();
 v30OpenSidebarItem(button.dataset.sbId,true);
});

document.addEventListener("input",e=>{
 const target = e.target;

 switch(target?.id){
  case "annotSize":
   annotState.width = v30Clamp(Number(target.value)||4,1,24);
   v30AnnotControls();
   break;

  case "annotColor":
   annotState.color = v30Color(target.value);
   v30AnnotControls();
   break;

  case "qsSearch":
   v30UpdateSnippets();
   break;

  case "qsText":
   v30Id("qsCounter").textContent =
    target.value.length.toLocaleString("ru")+" / 10 000";
   break;
 }
});

// Клавиатура

function v30Consume(e){
 e.preventDefault();
 e.stopImmediatePropagation();
}

function v30TrapFocus(e,root){
 const elements = [...root.querySelectorAll(
  "button:not(:disabled),input:not(:disabled),"+
  "textarea:not(:disabled),select:not(:disabled)"
 )].filter(el=>el.getClientRects().length && !el.closest("[hidden]"));

 if(!elements.length){
  e.preventDefault();
  root.focus();
  return;
 }

 const first = elements[0];
 const last = elements[elements.length-1];
 const active = document.activeElement;

 if(!elements.includes(active)){
  e.preventDefault();
  (e.shiftKey?last:first).focus();
 }else if(e.shiftKey && active===first){
  e.preventDefault();
  last.focus();
 }else if(!e.shiftKey && active===last){
  e.preventDefault();
  first.focus();
 }
}

function v30AnnotKey(e){
 const typing = e.target?.id==="annotText";

 e.stopImmediatePropagation();

 if(e.key==="Escape"){
  e.preventDefault();

  if(e.repeat) return;

  if(annotState.drawing){
   v30CancelDrawing();
  }else if(!v30Id("annotTextBox").hidden){
   v30AnnotAction("cancelText");
  }else{
   v30AnnotAction("close");
  }

  return;
 }

 if(e.key==="Tab"){
  v30TrapFocus(e,v30Id("annotBackdrop"));
  return;
 }

 if(typing){
  if(e.key==="Enter" && !e.isComposing){
   e.preventDefault();
   v30ApplyText();
  }

  return;
 }

 if(e.ctrlKey || e.metaKey){
  e.preventDefault();

  switch(e.code){
   case "KeyZ":
    e.shiftKey?annotRedo():annotUndo();
    break;

   case "KeyY":
    annotRedo();
    break;

   case "KeyS":
    if(!e.repeat) v30ExportAnnot("save");
    break;

   case "KeyC":
    if(!e.repeat) v30ExportAnnot("copy");
    break;

   case "Equal":
   case "NumpadAdd":
    v30ZoomAnnot(1);
    break;

   case "Minus":
   case "NumpadSubtract":
    v30ZoomAnnot(-1);
    break;

   case "Digit0":
    v30AnnotAction("fit");
    break;
  }
 }

 if(e.key==="F5") e.preventDefault();
}

window.addEventListener("keydown",e=>{
 if(e.defaultPrevented) return;

 const updater = v30Id("updateModalBackdrop");

 if(updater && !updater.hidden && updater.getClientRects().length){
  return;
 }

 if(v30AnnotOpen()){
  v30AnnotKey(e);
  return;
 }

 if(hkRecording){
  if(panel!=="settings" ||
     !v30Id("hotkeysEditorBox") ||
     (typeof uiModalOpen==="function" && uiModalOpen())){
   v30StopRecording();
   return;
  }

  v30Consume(e);
  v30RecordHotkey(e);
  return;
 }

 const menu = v30Id("sbMenu");

 if(menu && !menu.hidden){
  if(e.key==="Escape"){
   v30Consume(e);
   v30CloseMenu(true);
   return;
  }

  if(["ArrowUp","ArrowDown","Home","End"].includes(e.key)){
   v30Consume(e);

   const buttons = [...menu.querySelectorAll("button:not(:disabled)")];

   if(!buttons.length) return;

   const index = buttons.indexOf(document.activeElement);

   const next =
    e.key==="Home"?0:
    e.key==="End"?buttons.length-1:
    e.key==="ArrowUp"
     ?(index-1+buttons.length)%buttons.length
     :(index+1)%buttons.length;

   buttons[next].focus();
   return;
  }

  if(e.key==="Tab") v30CloseMenu();
 }

 if(e.isComposing ||
    (typeof uiModalOpen==="function" && uiModalOpen())){
  return;
 }

 if(panel==="sidebarCfg" &&
    e.key==="Enter" &&
    ["sbAddTitle","sbAddUrl"].includes(e.target?.id)){
  v30Consume(e);

  if(!e.repeat) v30SaveSidebarItem();

  return;
 }

 if(panel==="quickSnippets" &&
    e.key==="Enter" && (e.ctrlKey || e.metaKey) &&
    ["qsText","qsLabel"].includes(e.target?.id)){
  v30Consume(e);

  if(!e.repeat) v30SaveSnippet();

  return;
 }

 if(e.key==="Escape" &&
    activeWpId &&
    !panel &&
    !e.target?.closest?.("input,textarea,select,[contenteditable=true]") &&
    (!v30Id("findBar") || v30Id("findBar").hidden)){
  v30Consume(e);

  if(!e.repeat) v30Send("wpClose");
 }
},true);

// Инициализация

let v30ResizeFrame = 0;
let v30Initialized = false;

function v30Init(){
 if(v30Initialized) return;

 v30Initialized = true;

 applySidebarVisibility();
 renderSidebarCustom();
 syncWebPanelHeader();
 v30ScheduleEq();

 setTimeout(()=>v30Send("get"),320);
}

window.addEventListener("resize",()=>{
 v30CloseMenu();

 if(v30ResizeFrame) return;

 v30ResizeFrame = requestAnimationFrame(()=>{
  v30ResizeFrame = 0;

  if(v30AnnotOpen()) v30ResizeAnnot();

  if(activeWpId && !v30WpDrag){
   v30SetWpWidth(sbState.panelWidth);
  }
 });
});

window.addEventListener("blur",()=>{
 v30CloseMenu();

 if(hkRecording) v30StopRecording();

 if(annotState.drawing) v30CancelDrawing();

 if(v30WpDrag){
  const width = v30WpDrag.start;

  v30WpDrag = null;

  v30Id("wpResize")?.classList.remove("dragging");
  v30SetWpWidth(width);
 }
});

window.addEventListener("pagehide",()=>{
 clipHistory = [];

 cancelAnimationFrame(v30ResizeFrame);
 cancelAnimationFrame(v30EqFrame);
 cancelAnimationFrame(v30AnnotFrame);

 v30ResizeFrame = 0;
 v30EqFrame = 0;
 v30AnnotFrame = 0;

 ++v30AnnotRequest;

 if(v30AnnotOpen()) v30CloseAnnot();
});

if(document.readyState==="loading"){
 document.addEventListener("DOMContentLoaded",v30Init,{once:true});
}else{
 v30Init();
}

document.addEventListener("change",e=>{
 const inp = e.target;
 if(!inp || inp.tagName!=="INPUT" || inp.type!=="checkbox") return;
 if(inp.dataset.sbToggle){
  v30Send("sidebarToggleBuiltin",{key:inp.dataset.sbToggle});
 }else if(inp.dataset.sbItemToggle){
  v30Send("sidebarToggleItem",{id:inp.dataset.sbItemToggle});
 }
});
