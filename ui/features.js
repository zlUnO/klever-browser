"use strict";

Object.assign(paths,{
 tasks:"M3 13H7L10 5L14 19L17 11H21",
 split:"M3 5H11V19H3ZM13 5H21V19H13Z",
 qr:"M3 3H10V10H3ZM5 5V8H8V5ZM14 3H21V10H14ZM16 5V8H19V5ZM3 14H10V21H3ZM5 16V19H8V16ZM14 14H17V17H14ZM18 18H21V21H18ZM14 20H16M19 14H21",
 code:"M8 7 3 12 8 17M16 7 21 12 16 17M13.5 5 10.5 19",
 incognito:"M3 11H21M5 11L7 5H17L19 11M10.5 16.5A2.5 2.5 0 1 1 5.5 16.5A2.5 2.5 0 1 1 10.5 16.5M18.5 16.5A2.5 2.5 0 1 1 13.5 16.5A2.5 2.5 0 1 1 18.5 16.5M10.5 16.5H13.5",
 win:"M3 5H21V19H3ZM3 9H21",
 audio:"M4 10V14H8L13 18V6L8 10ZM16.5 8.5A5 5 0 0 1 16.5 15.5M19 6A8.5 8.5 0 0 1 19 18",
 translate:"M4 6H14M9 4V6M6 6C6 10 8.5 13.5 12 15.5M12 6C11 10 8.5 13.5 5 15.5M14 20L17.5 11L21 20M15.2 17H19.8",
 md:"M4 6H20V18H4ZM7 14V10L9 12L11 10V14M15 10V14M13.5 12.5L15 14L16.5 12.5",
 picker:"M4 4L10 20L12.5 12.5L20 10Z",
 camera:"M4 7H8L10 5H14L16 7H20V19H4ZM12 16A3 3 0 1 0 12 10A3 3 0 0 0 12 16",
 backup:"M12 3V14M8 10L12 14L16 10M4 18H20"
});

Object.assign(titles,{
 tasks:"Диспетчер задач",
 tools:"Инструменты и приватность",
 snippets:"Сниппеты CSS / JS",
 sitePerms:"Настройки сайта",
 translate:"Переводчик",
 qr:"QR-код страницы",
 audioEq:"Звук и эквалайзер",
 blockedLog:"Журнал блокировок"
});

/* Состояние */

let privacyState=null;
let taskData=null;
let snippetList=[];
let blockedEntries=[];
let translateData=null;

let audioState={gain:100,low:0,mid:0,high:0};

let editingSnippetId="";
let liveWallActive=false;
let liveWallExt=".mp4";

let taskSearch="";
let taskSort="memory";
let blockSearch="";
let blockLimit=60;

let eqFrame=0;
let eqEditing=false;
let translatePending=false;
let snippetDraft=null;
let noteDraft=null;
let dohDraft=null;

const featEsc=value=>String(value??"")
 .replace(/&/g,"&amp;")
 .replace(/</g,"&lt;")
 .replace(/>/g,"&gt;")
 .replace(/"/g,"&quot;")
 .replace(/'/g,"&#39;");

const featNum=(value,fallback=0)=>{
 const n=Number(value);
 return Number.isFinite(n)?n:fallback;
};

const featClamp=(value,min,max,fallback=0)=>
 Math.max(min,Math.min(max,featNum(value,fallback)));

const featText=value=>String(value??"")
 .toLowerCase()
 .replace(/ё/g,"е")
 .trim();

const featArray=value=>Array.isArray(value)?value:[];

function featOptions(values,current){
 return Object.entries(values).map(([key,label])=>
  `<option value="${featEsc(key)}" ${key===current?"selected":""}>
   ${featEsc(label)}
  </option>`
 ).join("");
}

function featEmpty(glyph,title,note){
 return `<div class="empty">
  ${icon(glyph)}
  <strong>${featEsc(title)}</strong>
  <p>${featEsc(note)}</p>
 </div>`;
}

function featSearch(id,placeholder,value){
 return `<label class="find">
  ${icon("search")}
  <input type="search"
   id="${id}"
   value="${featEsc(value)}"
   placeholder="${featEsc(placeholder)}"
   aria-label="${featEsc(placeholder)}"
   autocomplete="off"
   spellcheck="false">
 </label>`;
}

async function featCopy(text){
 if(!text)return;

 try{
  await navigator.clipboard.writeText(String(text));
  toast("Скопировано в буфер обмена");
 }catch{
  toast("Не удалось скопировать текст");
 }
}


/* Живые обои */

function syncLiveWallpaper(){
 let video=$("#liveWall");

 if(!liveWallActive){
  if(video){
   video.pause();
   video.removeAttribute("src");
   video.load();
   video.remove();
  }

  return;
 }

 const shouldPlay=
  !document.hidden&&
  !tab?.url&&
  !p.game&&
  !p.eco;

 if(!video){
  if(!shouldPlay)return;

  const wall=$("#wall");
  if(!wall)return;

  video=document.createElement("video");

  video.id="liveWall";
  video.muted=true;
  video.defaultMuted=true;
  video.loop=true;
  video.playsInline=true;
  video.preload="metadata";
  video.disablePictureInPicture=true;

  video.setAttribute("aria-hidden","true");

  video.src="wallpaper-video?"+Date.now();

  video.addEventListener("error",()=>{
   if(video.isConnected&&liveWallActive){
    video.hidden=true;
   }
  });

  video.addEventListener("loadeddata",()=>{
   video.hidden=false;
  });

  wall.append(video);
 }

 if(shouldPlay){
  if(video.paused){
   video.play().catch(()=>{});
  }
 }else if(!video.paused){
  video.pause();
 }
}

document.addEventListener("visibilitychange",syncLiveWallpaper);

window.addEventListener("pageshow",syncLiveWallpaper);

window.addEventListener("pagehide",()=>{
 $("#liveWall")?.pause();
});


/* Сообщения WebView2 */

function receiveFeaturesMessage(m){
 if(!m||typeof m!=="object")return;

 if(m.privacy){
  privacyState=m.privacy;

  if(panel==="sitePerms"||panel==="tools"){
   renderFeaturePanel();
  }
 }

 if(m.taskManager){
  taskData=m.taskManager;

  if(panel==="tasks")renderTasks();
 }

 if(Array.isArray(m.snippets)){
  snippetList=m.snippets.filter(Boolean);

  if(panel==="snippets")renderSnippets();
 }

 if(Array.isArray(m.blockedLog)){
  blockedEntries=m.blockedLog.filter(Boolean);

  if(panel==="blockedLog")renderBlockedLog();
 }

 if(m.translateResult){
  translateData=m.translateResult;
  translatePending=false;

  if(panel==="translate")renderTranslate();
 }

 if(m.audioEq&&!eqEditing&&!eqFrame){
  audioState=normalizeAudio(m.audioEq);

  if(panel==="audioEq"){
   if($("#eqGain"))updateEqControls();
   else renderAudioEq();
  }
 }

 if("liveWallpaper" in m){
  const old=liveWallActive;

  liveWallActive=!!m.liveWallpaper;

  if(m.liveWallpaperExt){
   liveWallExt=String(m.liveWallpaperExt);
  }

  if(old&&liveWallActive&&m.liveWallpaperExt){
   const video=$("#liveWall");

   if(video){
    video.pause();
    video.src="wallpaper-video?"+Date.now();
    video.load();
   }
  }

  syncLiveWallpaper();

  if(panel==="tools"&&toolsTab==="media"){
   renderTools();
  }
 }

 if("autoGame" in m){
  const next=!!m.autoGame;

  if(next!==!!p.game){
   p.game=next;

   appearance();
   syncLiveWallpaper();

   toast(next
    ?"Авто-режим Game включён"
    :"Авто-режим Game выключен"
   );
  }
 }

 if(Array.isArray(m.importedBookmarks)){
  if(!Array.isArray(p.bookmarks))p.bookmarks=[];

  const existing=new Set(
   p.bookmarks.map(item=>item.url)
  );

  let added=0;

  for(const item of m.importedBookmarks){
   if(!item||typeof item.url!=="string")continue;

   const url=item.url.trim();

   if(!url||existing.has(url))continue;

   existing.add(url);

   p.bookmarks.push({
    url,
    title:String(item.title||url),
    folder:String(item.folder||"")
   });

   added++;
  }

  if(added){
   save();

   if(panel==="bookmarks")entries();
  }

  toast(added
   ?`Добавлено закладок: ${added}`
   :"Новых закладок нет"
  );
 }

 if("incognito" in m){
  document.body.classList.toggle(
   "incognito",
   !!m.incognito
  );
 }
}

function renderFeaturePanel(){
 const renderers={
  tools:renderTools,
  sitePerms:renderSitePerms,
  tasks:renderTasks,
  snippets:renderSnippets,
  translate:renderTranslate,
  qr:renderQr,
  audioEq:renderAudioEq,
  blockedLog:renderBlockedLog
 };

 renderers[panel]?.();
}


/* Панель инструментов */

const featureTabs={
 page:"Страница",
 privacy:"Приватн.",
 media:"Медиа",
 system:"Система"
};

let toolsTab="page";

try{
 const saved=sessionStorage.getItem("klever_tools_tab");

 if(Object.hasOwn(featureTabs,saved)){
  toolsTab=saved;
 }
}catch{}

function setToolsTab(value){
 if(!Object.hasOwn(featureTabs,value))return;

 toolsTab=value;

 try{
  sessionStorage.setItem("klever_tools_tab",value);
 }catch{}

 if(panel==="tools")renderTools();
}

function renderTools(){
 const s=privacyState||{};

 const sw=(key,label,on)=>`
  <button type="button" class="row shieldToggle"
   data-ptog="${key}"
   role="switch"
   aria-checked="${!!on}">
   ${label}<i></i>
  </button>`;

 const tile=(attrs,glyph,label,tip="")=>`
  <button type="button" class="toolsTile"
   ${attrs} title="${featEsc(tip||label)}">
   ${icon(glyph)}
   <span>${featEsc(label)}</span>
  </button>`;

 const row=(attrs,glyph,label)=>`
  <button type="button" class="row" ${attrs}>
   ${icon(glyph)}${label}
  </button>`;

 const tabs=Object.entries(featureTabs).map(([id,label])=>`
  <button type="button"
   class="toolsTab${toolsTab===id?" on":""}"
   data-toolstab="${id}"
   role="tab"
   tabindex="${toolsTab===id?0:-1}"
   aria-selected="${toolsTab===id}">
   ${label}
  </button>`
 ).join("");

 let body="";

 if(toolsTab==="page"){
  body=`
   <div class="toolsGrid">
    ${tile('data-feat="screenshot"',"camera","Скриншот","Снимок области")}
    ${tile('data-go="translate"',"translate","Перевод","Перевести текст или страницу")}
    ${tile('data-go="qr"',"qr","QR-код","Поделиться страницей")}
    ${tile('data-feat="exportMdCopy"',"md","Копировать MD","Скопировать Markdown")}
    ${tile('data-feat="exportMdSave"',"md","Сохранить MD","Сохранить Markdown")}
    ${tile('data-feat="saveMhtml"',"download","Сохранить MHTML")}
    ${tile('data-v10="source"',"code","Код страницы","Ctrl+U")}
    ${tile('data-v10="pickColor"',"picker","Пипетка","Получить цвет пикселя")}
    ${tile('data-feat="print"',"file","Печать / PDF","Ctrl+P")}
    ${tile('data-v10="saveUrl"',"bookmark","Ярлык сайта")}
   </div>

   <div class="toolsSubTitle">Этот сайт</div>

   <div class="group">
    ${row('data-go="sitePerms"',"guard","Разрешения и настройки")}
    ${row('data-feat="pickElement"',"picker","Скрыть элемент страницы")}
    ${sw("darkSites","Тёмная тема сайтов",s.darkSites)}
   </div>`;
 }

 if(toolsTab==="privacy"){
  const mode=dohDraft?.mode||s.dohMode||"system";
  const custom=dohDraft?.custom??s.dohCustom??"";

  body=`
   <div class="group">
    ${row('data-go="sitePerms"',"guard","Разрешения сайта")}
    ${row('data-go="siteInfo"',"globe","Что сайт о вас знает")}
    ${row('data-go="fingerprint"',"lock","Отпечаток браузера")}
    ${row('data-go="blockedLog"',"history","Журнал блокировок")}
   </div>

   <div class="toolsSubTitle">Защита</div>

   <div class="group">
    ${sw("stripTracking","Удалять метки отслеживания",s.stripTracking)}
    ${sw("httpsUpgrade","Автопереход на HTTPS",s.httpsUpgrade)}
    ${sw("antiClipboardHijack","Защита буфера обмена",s.antiClipboardHijack)}
   </div>

   <div class="toolsSubTitle">Безопасный DNS</div>

   <div class="featBox">
    <label class="fieldLabel">
     DNS поверх HTTPS
     <select id="dohMode" class="field">
      ${featOptions({
       system:"Системный",
       cloudflare:"Cloudflare",
       adguard:"AdGuard",
       quad9:"Quad9",
       custom:"Свой сервер"
      },mode)}
     </select>
    </label>

    <input id="dohCustom"
     class="field"
     type="url"
     aria-label="Адрес DNS-сервера"
     placeholder="https://dns.example/dns-query"
     value="${featEsc(custom)}"
     ${mode==="custom"?"":"hidden"}>

    <div class="toolsQuickRow">
     <button class="secondary" data-paction="saveDoh">
      Сохранить DNS
     </button>
     <button class="secondary" data-shield="updateLists">
      Обновить фильтры
     </button>
    </div>
   </div>`;
 }

 if(toolsTab==="media"){
  body=`
   <div class="toolsGrid">
    ${tile('data-go="audioEq"',"audio","Эквалайзер","Громкость до 200%")}
    ${tile('data-go="snippets"',"code","Сниппеты","Пользовательские CSS и JS")}
    ${tile('data-go="templates"',"md","Шаблоны")}
    ${tile('data-go="dataViewer"',"file","CSV / JSON")}
    ${tile('data-feat="devtools"',"code","DevTools","F12")}
    ${tile('data-go="kleverLinks"',"home","klever://")}
   </div>

   <div class="toolsSubTitle">Оформление</div>

   <div class="group">
    ${row('data-feat="liveWallpaper"',"play",
     liveWallActive?"Изменить живые обои":"Установить живые обои")}

    ${liveWallActive?`
     <button class="row warn" data-feat="clearLiveWallpaper">
      ${icon("x")}Убрать живые обои
     </button>`:""}
   </div>

   ${liveWallActive?`
    <p class="muted">
     Живые обои приостанавливаются при просмотре сайтов,
     в Game-режиме и при энергосбережении.
    </p>`:""}`;
 }

 if(toolsTab==="system"){
  body=`
   <div class="toolsGrid">
    ${tile('data-feat="incognito"',"incognito","Инкогнито","Ctrl+Shift+N")}
    ${tile('data-feat="newWindow"',"win","Новое окно","Ctrl+N")}
    ${tile('data-feat="splitToggle"',"split","Разделить экран")}
    ${tile('data-go="tasks"',"tasks","Диспетчер задач","Shift+Esc")}
    ${tile('data-bmio="backupZip"',"backup","Резервная копия")}
    ${tile('data-go="agentPanel"',"zap","CLI / Агент","Локальный API")}
   </div>

   <div class="toolsSubTitle">Данные и автоматизация</div>

   <div class="group">
    ${row('data-bmio="restoreZip"',"refresh","Восстановить из ZIP")}
    ${row('data-bmio="importHtml"',"download","Импорт закладок")}
    ${row('data-bmio="exportHtml"',"backup","Экспорт закладок")}
    ${sw("autoGameMode","Автоматический Game-режим",s.autoGameMode)}
    ${sw("smartDownloads","Умные загрузки по папкам",s.smartDownloads)}
   </div>`;
 }

 content.innerHTML=`
  <div class="toolsTabs" role="tablist"
   aria-label="Разделы инструментов">${tabs}</div>
  <div role="tabpanel">${body}</div>`;

 const select=$("#dohMode");
 const input=$("#dohCustom");

 if(select&&input){
  const draft=()=>{
   dohDraft={
    mode:select.value,
    custom:input.value
   };

   input.hidden=select.value!=="custom";
  };

  select.onchange=draft;
  input.oninput=draft;
 }
}

document.addEventListener("keydown",event=>{
 const button=event.target.closest?.("[data-toolstab]");

 if(!button||panel!=="tools")return;

 const keys=Object.keys(featureTabs);
 const index=keys.indexOf(button.dataset.toolstab);

 let next=index;

 if(event.key==="ArrowRight")next=(index+1)%keys.length;
 else if(event.key==="ArrowLeft")next=(index+keys.length-1)%keys.length;
 else if(event.key==="Home")next=0;
 else if(event.key==="End")next=keys.length-1;
 else return;

 event.preventDefault();

 setToolsTab(keys[next]);

 $(`[data-toolstab="${keys[next]}"]`)?.focus();
});


/* Разрешения сайта */

function renderSitePerms(){
 const s=privacyState||{};

 if(!s.host){
  content.innerHTML=featEmpty(
   "guard",
   "Сайт не открыт",
   "Откройте сайт, чтобы изменить разрешения и настройки."
  );

  return;
 }

 const perms={
  camera:"Камера",
  microphone:"Микрофон",
  notifications:"Уведомления",
  geolocation:"Геолокация",
  clipboard:"Буфер обмена"
 };

 const permissionOptions={
  ask:"Спрашивать",
  allow:"Разрешить",
  block:"Запретить"
 };

 const note=noteDraft?.host===s.host
  ?noteDraft.text
  :s.note||"";

 content.innerHTML=`
  <div class="shieldHero">
   <strong>${featEsc(s.host)}</strong>
   <small>Индивидуальные настройки сайта</small>
  </div>

  <div class="toolsSubTitle">Разрешения</div>

  <div class="featBox">
   ${Object.entries(perms).map(([key,label])=>`
    <label class="permRow">
     <span>${label}</span>

     <select data-perm="${key}" class="field">
      ${featOptions(
       permissionOptions,
       s.permissions?.[key]||"ask"
      )}
     </select>
    </label>`
   ).join("")}
  </div>

  <div class="featBox">
   <label class="fieldLabel">
    User-Agent для сайта

    <select id="siteUa" class="field">
     ${featOptions({
      default:"По умолчанию",
      "chrome-win":"Chrome (Windows)",
      "firefox-win":"Firefox (Windows)",
      "safari-mac":"Safari (macOS)",
      android:"Android",
      iphone:"iPhone"
     },s.userAgent||"default")}
    </select>
   </label>

   <button class="row shieldToggle"
    data-paction="darkExclude"
    role="switch"
    aria-checked="${!!s.darkExcluded}">
    Исключить из тёмной темы<i></i>
   </button>
  </div>

  <div class="featBox">
   <label class="fieldLabel">
    Заметка по сайту

    <textarea id="siteNote" class="field" rows="4"
     placeholder="Памятка или ссылка…">${featEsc(note)}</textarea>
   </label>

   <button class="secondary" data-paction="saveNote">
    Сохранить заметку
   </button>
  </div>

  <div class="toolsQuickRow">
   <button class="secondary" data-go="siteInfo">
    Данные сайта
   </button>

   <button class="secondary warn" data-paction="clearSite">
    Очистить данные
   </button>
  </div>`;

 for(const select of content.querySelectorAll("[data-perm]")){
  select.onchange=()=>send("privacy",{
   action:"permission",
   host:s.host,
   perm:select.dataset.perm,
   state:select.value
  });
 }

 $("#siteUa").onchange=event=>send("privacy",{
  action:"userAgent",
  host:s.host,
  value:event.target.value
 });

 $("#siteNote").oninput=event=>{
  noteDraft={
   host:s.host,
   text:event.target.value
  };
 };
}


/* Диспетчер задач */

const taskNumber=new Intl.NumberFormat("ru-RU",{
 maximumFractionDigits:1
});

function renderTaskRows(){
 const list=$("#featureTaskList");

 if(!list)return;

 const query=featText(taskSearch);

 const tabs=featArray(taskData?.tabs)
  .filter(Boolean)
  .filter(item=>featText(
   `${item.title||""} ${item.host||""} ${item.status||""}`
  ).includes(query));

 if(taskSort==="memory"){
  tabs.sort((a,b)=>featNum(b.mb)-featNum(a.mb));
 }else if(taskSort==="name"){
  tabs.sort((a,b)=>
   String(a.title||"").localeCompare(String(b.title||""),"ru")
  );
 }

 list.innerHTML=tabs.length?tabs.map(item=>{
  const memory=Math.max(0,featNum(item.mb));

  const info=[
   item.status,
   item.host,
   item.mb!=null?`${taskNumber.format(memory)} МБ`:""
  ].filter(Boolean).join(" · ");

  return `
   <div class="taskRow">
    <div class="trim">
     <b title="${featEsc(item.title)}">
      ${featEsc(item.title||item.host||"Новая вкладка")}
     </b>

     <small title="${featEsc(info)}">
      ${featEsc(info)}
     </small>
    </div>

    ${item.canUnload?`
     <button class="histImportBtn"
      data-unload="${featEsc(item.id)}"
      title="Выгрузить вкладку из памяти">
      Выгрузить
     </button>`:""}
   </div>`;
 }).join(""):featEmpty(
  "tasks",
  "Вкладки не найдены",
  query?"Измените поисковый запрос.":"Нет доступных вкладок."
 );
}

function renderTasks(){
 if(!taskData){
  content.innerHTML='<p class="muted">Загрузка списка вкладок…</p>';
  return;
 }

 const tabs=featArray(taskData.tabs);

 const total=Math.max(0,featNum(taskData.totalMb));

 const memory=total>=1024
  ?`${taskNumber.format(total/1024)} ГБ`
  :`${taskNumber.format(total)} МБ`;

 const active=tabs.filter(item=>item?.canUnload).length;

 const input=$("#featureTaskSearch");

 if(!input){
  content.innerHTML=`
   <div class="shieldHero">
    <strong id="taskMemory"></strong>
    <small id="taskSummary"></small>
   </div>

   ${featSearch("featureTaskSearch","Поиск вкладок",taskSearch)}

   <div class="featBox">
    <label class="fieldLabel">
     Сортировка

     <select class="field" id="featureTaskSort">
      ${featOptions({
       memory:"По использованию памяти",
       name:"По названию",
       original:"По порядку вкладок"
      },taskSort)}
     </select>
    </label>
   </div>

   <div class="featList" id="featureTaskList"></div>

   <button class="secondary" data-feat="taskList">
    ${icon("refresh")} Обновить
   </button>`;

  $("#featureTaskSearch").oninput=event=>{
   taskSearch=event.target.value;
   renderTaskRows();
  };

  $("#featureTaskSort").onchange=event=>{
   taskSort=event.target.value;
   renderTaskRows();
  };
 }

 $("#taskMemory").textContent=memory;

 $("#taskSummary").textContent=
  `WebView2 · Вкладок: ${tabs.length} · Можно выгрузить: ${active}`;

 renderTaskRows();
}


/* Эквалайзер */

const eqPresets={
 normal:["Стандарт",0,0,0],
 bass:["Басы",7,1,-1],
 music:["Музыка",4,1,4],
 voice:["Голос",-3,5,2],
 cinema:["Кино",5,3,2],
 gaming:["Игры",3,4,5]
};

const eqFields=[
 ["eqGain","gain","Громкость",0,200,"%"],
 ["eqLow","low","Басы · 120 Гц",-12,12," дБ"],
 ["eqMid","mid","Средние · 1 кГц",-12,12," дБ"],
 ["eqHigh","high","Высокие · 6 кГц",-12,12," дБ"]
];

function normalizeAudio(data){
 return {
  gain:featClamp(data?.gain,0,200,100),
  low:featClamp(data?.low,-12,12),
  mid:featClamp(data?.mid,-12,12),
  high:featClamp(data?.high,-12,12)
 };
}

function sendAudioEq(){
 if(eqFrame)return;

 eqFrame=requestAnimationFrame(()=>{
  eqFrame=0;

  send("features",{
   action:"audioEq",
   ...audioState
  });
 });
}

function updateEqControls(){
 for(const [id,key,,, ,unit] of eqFields){
  const field=$("#"+id);
  if(!field)continue;

  const value=audioState[key];

  if(Number(field.value)!==value){
   field.value=value;
  }

  const prefix=key!=="gain"&&value>0?"+":"";

  field.previousElementSibling.textContent=
   prefix+value+unit;

  field.setAttribute(
   "aria-valuetext",
   prefix+value+unit
  );
 }

 const preset=$("#eqPreset");

 if(preset){
  const match=Object.entries(eqPresets).find(([,values])=>
   values[1]===audioState.low&&
   values[2]===audioState.mid&&
   values[3]===audioState.high
  );

  preset.value=match?.[0]||"custom";
 }

 const warning=$("#eqWarning");

 if(warning){
  warning.hidden=audioState.gain<=100;
 }
}

function renderAudioEq(){
 content.innerHTML=`
  <div class="shieldHero">
   ${icon("audio")}
   <strong>Эквалайзер</strong>
   <small>Три полосы частот · Громкость до 200%</small>
  </div>

  <div class="featBox">
   <label class="fieldLabel">
    Звуковой профиль

    <select class="field" id="eqPreset">
     ${featOptions({
      ...Object.fromEntries(
       Object.entries(eqPresets).map(([key,value])=>[key,value[0]])
      ),
      custom:"Пользовательский"
     },"custom")}
    </select>
   </label>
  </div>

  <div class="featBox">
   ${eqFields.map(([id,key,label,min,max])=>`
    <label class="eqRow">
     <span>${label}</span>
     <b></b>
     <input type="range"
      id="${id}"
      min="${min}"
      max="${max}"
      step="1"
      value="${audioState[key]}">
    </label>`
   ).join("")}
  </div>

  <div id="eqWarning" class="histImportMsg" hidden>
   Усиление выше 100% может вызывать искажения звука.
  </div>

  <div class="toolsQuickRow">
   <button class="secondary" data-eq-reset="1">
    ${icon("refresh")} Сбросить
   </button>
  </div>`;

 $("#eqPreset").onchange=event=>{
  const preset=eqPresets[event.target.value];

  if(!preset)return;

  audioState={
   gain:audioState.gain,
   low:preset[1],
   mid:preset[2],
   high:preset[3]
  };

  updateEqControls();
  sendAudioEq();
 };

 for(const [id,key] of eqFields){
  const field=$("#"+id);

  field.onpointerdown=()=>{eqEditing=true};

  field.oninput=()=>{
   audioState[key]=Number(field.value);

   updateEqControls();
   sendAudioEq();
  };

  field.onchange=()=>{
   eqEditing=false;
   sendAudioEq();
  };

  field.onblur=()=>{eqEditing=false};
 }

 updateEqControls();
}

document.addEventListener("pointerup",()=>{
 eqEditing=false;
});

document.addEventListener("pointercancel",()=>{
 eqEditing=false;
});


/* Журнал блокировок */

function renderBlockedRows(){
 const box=$("#featureBlockedRows");

 if(!box)return;

 const query=featText(blockSearch);

 const rows=query
  ?blockedEntries.filter(item=>
    featText(`${item.host||""} ${item.url||""}`).includes(query)
   )
  :blockedEntries;

 const count=$("#featureBlockedCount");

 if(count){
  count.textContent=query
   ?`Найдено: ${rows.length}`
   :`Заблокировано: ${rows.length}`;
 }

 box.innerHTML=rows.slice(0,blockLimit).map(item=>`
  <div class="taskRow">
   ${icon("guard")}

   <div class="trim">
    <b>${featEsc(item.host||"Неизвестный источник")}</b>
    <small title="${featEsc(item.url)}">
     ${featEsc(item.url)}
    </small>
   </div>
  </div>`
 ).join("");

 if(!rows.length){
  box.innerHTML=featEmpty(
   "guard",
   query?"Ничего не найдено":"Журнал пуст",
   query
    ?"Измените поисковый запрос."
    :"Здесь появятся заблокированные запросы."
  );
 }

 if(rows.length>blockLimit){
  box.insertAdjacentHTML("beforeend",`
   <button class="secondary" data-block-more="1">
    Показать ещё
   </button>`);
 }
}

function renderBlockedLog(){
 if(!$("#featureBlockedRows")){
  content.innerHTML=`
   <div class="shieldHero">
    <strong id="featureBlockedCount"></strong>
    <small>Журнал защиты Клевера</small>
   </div>

   ${featSearch("featureBlockedSearch","Поиск по домену или адресу",blockSearch)}

   <div class="featList" id="featureBlockedRows"></div>

   <button class="secondary warn" data-feat="clearBlockedLog">
    Очистить журнал
   </button>`;

  $("#featureBlockedSearch").oninput=event=>{
   blockSearch=event.target.value;
   blockLimit=60;

   renderBlockedRows();
  };
 }

 renderBlockedRows();

 const clear=content.querySelector('[data-feat="clearBlockedLog"]');

 if(clear)clear.hidden=!blockedEntries.length;
}


/* Переводчик */

const featureLanguages={
 ru:"Русский",
 en:"English",
 de:"Deutsch",
 fr:"Français",
 es:"Español",
 it:"Italiano",
 pt:"Português",
 uk:"Українська",
 pl:"Polski",
 tr:"Türkçe",
 ja:"日本語",
 ko:"한국어",
 zh:"中文"
};

let featureLanguage="";

function renderTranslate(){
 const lang=featureLanguage||privacyState?.translateLang||"ru";
 const result=translateData;

 content.innerHTML=`
  <div class="featBox">
   <label class="fieldLabel">
    Язык перевода

    <select id="trLang" class="field">
     ${featOptions(featureLanguages,lang)}
    </select>
   </label>

   <button class="primary" data-tr="selection"
    ${translatePending?"disabled":""}>
    ${icon("translate")} Перевести выделение
   </button>

   <button class="secondary" data-tr="page"
    ${translatePending?"disabled":""}>
    Перевести страницу
   </button>
  </div>

  ${translatePending?`
   <div class="histImportMsg" role="status">
    Выполняется перевод…
   </div>`
   :result?`
    <div class="featBox">
     <div class="histImportMsg ${result.ok?"ok":"err"}"
      style="white-space:pre-wrap;user-select:text;overflow-wrap:anywhere"
      role="status">${featEsc(result.text||result.error)}</div>

     ${result.ok&&result.text?`
      <button class="secondary" data-tr-copy="1">
       Копировать перевод
      </button>`:""}
    </div>`
   :`<p class="muted">
      Текст отправляется на перевод только после нажатия кнопки.
     </p>`}`;

 $("#trLang").onchange=event=>{
  featureLanguage=event.target.value;

  send("privacy",{
   action:"translateLang",
   lang:featureLanguage
  });
 };
}


/* Сниппеты */

function renderSnippets(){
 const current=snippetList.find(
  item=>String(item.id)===String(editingSnippetId)
 );

 const cur=snippetDraft||current||{
  name:"",
  pattern:"*",
  kind:"css",
  code:""
 };

 const list=snippetList.map(item=>`
  <div class="taskRow">
   <div class="trim">
    <b>${featEsc(item.name||"Без названия")}</b>

    <small>
     ${featEsc(String(item.kind||"css").toUpperCase())}
     · ${featEsc(item.pattern)}
    </small>
   </div>

   <button class="histImportBtn"
    data-sn-tog="${featEsc(item.id)}"
    aria-pressed="${!!item.enabled}">
    ${item.enabled?"Вкл":"Выкл"}
   </button>

   <button class="histImportBtn"
    data-sn-edit="${featEsc(item.id)}"
    title="Редактировать">
    Изм.
   </button>

   <button class="histImportBtn warn"
    data-sn-del="${featEsc(item.id)}"
    title="Удалить"
    aria-label="Удалить сниппет">
    ×
   </button>
  </div>`
 ).join("");

 content.innerHTML=`
  <div class="featBox">
   <label class="fieldLabel">
    Название
    <input id="snName"
     class="field"
     placeholder="Мой сниппет"
     value="${featEsc(cur.name)}">
   </label>

   <label class="fieldLabel">
    Домен
    <input id="snPat"
     class="field"
     placeholder="* или *.site.ru"
     value="${featEsc(cur.pattern)}">
   </label>

   <label class="fieldLabel">
    Тип

    <select id="snKind" class="field">
     ${featOptions({css:"CSS",js:"JavaScript"},cur.kind)}
    </select>
   </label>

   <textarea id="snCode"
    class="field"
    rows="7"
    spellcheck="false"
    aria-label="Код сниппета"
    style="font-family:Consolas,monospace;tab-size:2;resize:vertical"
    placeholder="Код CSS или JS…">${featEsc(cur.code)}</textarea>

   <div class="toolsQuickRow">
    <button class="primary" data-sn-save="1">
     ${editingSnippetId?"Сохранить":"Добавить"}
    </button>

    ${editingSnippetId?`
     <button class="secondary" data-sn-cancel="1">
      Отмена
     </button>`:""}
   </div>
  </div>

  <p class="muted">
   Используйте только проверенный код.
   Маска * применяется ко всем сайтам.
  </p>

  <div class="toolsSubTitle">
   Сниппеты · ${snippetList.length}
  </div>

  <div class="featList">
   ${list||featEmpty(
    "code",
    "Сниппетов пока нет",
    "Добавьте собственные стили или сценарии."
   )}
  </div>`;

 for(const id of ["snName","snPat","snKind","snCode"]){
  $("#"+id).oninput=()=>{
   snippetDraft=readSnippet();
  };
 }
}

function readSnippet(){
 return {
  name:$("#snName")?.value||"",
  pattern:$("#snPat")?.value||"",
  kind:$("#snKind")?.value||"css",
  code:$("#snCode")?.value||""
 };
}

function saveSnippet(){
 const data=readSnippet();

 data.name=data.name.trim();
 data.pattern=data.pattern.trim();

 if(!data.name){
  toast("Введите название сниппета");
  $("#snName")?.focus();
  return;
 }

 if(!data.pattern){
  toast("Укажите домен или маску");
  $("#snPat")?.focus();
  return;
 }

 if(!data.code.trim()){
  toast("Введите код сниппета");
  $("#snCode")?.focus();
  return;
 }

 send("features",{
  action:"snippetSave",
  id:editingSnippetId,
  ...data
 });

 editingSnippetId="";
 snippetDraft=null;
}


/* QR-коды: Byte Mode, ECC-L, версии 1–10 */

const QR_VER=[
 null,
 [19,7,1],
 [34,10,1],
 [55,15,1],
 [80,20,1],
 [108,26,1],
 [136,18,2],
 [156,20,2],
 [194,24,2],
 [232,30,2],
 [274,18,4]
];

const featureQrExp=new Uint8Array(512);
const featureQrLog=new Uint8Array(256);

{
 let value=1;

 for(let i=0;i<255;i++){
  featureQrExp[i]=value;
  featureQrLog[value]=i;

  value<<=1;

  if(value&256)value^=0x11d;
 }

 for(let i=255;i<512;i++){
  featureQrExp[i]=featureQrExp[i-255];
 }
}

function featureQrMultiply(a,b){
 return a&&b
  ?featureQrExp[featureQrLog[a]+featureQrLog[b]]
  :0;
}

const featureQrGenerators=new Map();

function featureQrEcc(data,count){
 let generator=featureQrGenerators.get(count);

 if(!generator){
  generator=[1];

  for(let i=0;i<count;i++){
   const next=new Array(generator.length+1).fill(0);

   for(let j=0;j<generator.length;j++){
    next[j]^=generator[j];

    next[j+1]^=featureQrMultiply(
     generator[j],
     featureQrExp[i]
    );
   }

   generator=next;
  }

  featureQrGenerators.set(count,generator);
 }

 const result=new Uint8Array(count);

 for(const byte of data){
  const factor=byte^result[0];

  for(let i=0;i<count;i++){
   result[i]=(result[i+1]||0)^
    featureQrMultiply(generator[i+1],factor);
  }
 }

 return result;
}

function makeQrSvg(text){
 const bytes=new TextEncoder().encode(String(text));

 let version=1;

 while(version<=10){
  const capacity=QR_VER[version][0]*8;
  const needed=4+(version<10?8:16)+bytes.length*8;

  if(needed<=capacity)break;

  version++;
 }

 if(version>10){
  return `<p class="muted">
   Ссылка слишком длинная для QR-кода.
   Максимальный размер — 271 байт.
  </p>`;
 }

 const [capacity,eccCount,blockCount]=QR_VER[version];

 const size=17+version*4;
 const bits=[];

 function push(value,count){
  for(let i=count-1;i>=0;i--){
   bits.push((value>>>i)&1);
  }
 }

 push(4,4);
 push(bytes.length,version<10?8:16);

 for(const byte of bytes)push(byte,8);

 push(0,Math.min(4,capacity*8-bits.length));

 while(bits.length%8)bits.push(0);

 const data=[];

 for(let i=0;i<bits.length;i+=8){
  let value=0;

  for(let j=0;j<8;j++){
   value=(value<<1)|bits[i+j];
  }

  data.push(value);
 }

 let pad=0xec;

 while(data.length<capacity){
  data.push(pad);
  pad=pad===0xec?0x11:0xec;
 }

 const blocks=[];
 const ecc=[];

 const shortSize=Math.floor(capacity/blockCount);
 const longCount=capacity%blockCount;

 let offset=0;

 for(let i=0;i<blockCount;i++){
  const len=shortSize+
   (i>=blockCount-longCount?1:0);

  const block=data.slice(offset,offset+len);

  blocks.push(block);
  ecc.push(featureQrEcc(block,eccCount));

  offset+=len;
 }

 const stream=[];

 for(let i=0;i<=shortSize;i++){
  for(const block of blocks){
   if(i<block.length)stream.push(block[i]);
  }
 }

 for(let i=0;i<eccCount;i++){
  for(const block of ecc)stream.push(block[i]);
 }

 const matrix=Array.from(
  {length:size},
  ()=>new Int8Array(size).fill(-1)
 );

 function set(x,y,value){
  if(x>=0&&y>=0&&x<size&&y<size){
   matrix[y][x]=value?1:0;
  }
 }

 function finder(cx,cy){
  for(let dy=-4;dy<=4;dy++){
   for(let dx=-4;dx<=4;dx++){
    const dist=Math.max(Math.abs(dx),Math.abs(dy));

    set(cx+dx,cy+dy,dist!==2&&dist!==4);
   }
  }
 }

 finder(3,3);
 finder(size-4,3);
 finder(3,size-4);

 for(let i=8;i<size-8;i++){
  set(6,i,i%2===0);
  set(i,6,i%2===0);
 }

 if(version>=2){
  const positions=version<7
   ?[6,size-7]
   :[6,version*2+8,size-7];

  for(const y of positions){
   for(const x of positions){
    if(
     (x===6&&y===6)||
     (x===6&&y===size-7)||
     (y===6&&x===size-7)
    )continue;

    for(let dy=-2;dy<=2;dy++){
     for(let dx=-2;dx<=2;dx++){
      set(
       x+dx,
       y+dy,
       Math.max(Math.abs(dx),Math.abs(dy))!==1
      );
     }
    }
   }
  }
 }

 if(version>=7){
  let remainder=version;

  for(let i=0;i<12;i++){
   remainder=(remainder<<1)^
    ((remainder>>>11)*0x1f25);
  }

  const value=(version<<12)|remainder;

  for(let i=0;i<18;i++){
   const bit=(value>>>i)&1;
   const x=size-11+i%3;
   const y=Math.floor(i/3);

   set(x,y,bit);
   set(y,x,bit);
  }
 }

 /* Служебная информация ECC-L, маска 0 */

 const format=0x77c4;

 const formatBit=i=>(format>>>i)&1;

 for(let i=0;i<=5;i++){
  set(8,i,formatBit(i));
 }

 set(8,7,formatBit(6));
 set(8,8,formatBit(7));
 set(7,8,formatBit(8));

 for(let i=9;i<15;i++){
  set(14-i,8,formatBit(i));
 }

 for(let i=0;i<8;i++){
  set(size-1-i,8,formatBit(i));
 }

 for(let i=8;i<15;i++){
  set(8,size-15+i,formatBit(i));
 }

 set(8,size-8,1);

 let index=0;
 let upward=true;

 for(let right=size-1;right>0;right-=2){
  if(right===6)right--;

  for(let i=0;i<size;i++){
   const y=upward?size-1-i:i;

   for(let j=0;j<2;j++){
    const x=right-j;

    if(matrix[y][x]!==-1)continue;

    const byte=stream[index>>>3]||0;
    const bit=(byte>>>(7-(index&7)))&1;

    index++;

    set(x,y,bit^Number((x+y)%2===0));
   }
  }

  upward=!upward;
 }

 /* Объединяем соседние модули в один SVG path */

 const quiet=4;
 const dimension=size+quiet*2;

 let path="";

 for(let y=0;y<size;y++){
  for(let x=0;x<size;){
   if(matrix[y][x]!==1){
    x++;
    continue;
   }

   const start=x;

   while(x<size&&matrix[y][x]===1)x++;

   path+=`M${start+quiet} ${y+quiet}h${x-start}v1h-${x-start}Z`;
  }
 }

 return `<svg
  class="qrSvg"
  viewBox="0 0 ${dimension} ${dimension}"
  xmlns="http://www.w3.org/2000/svg"
  shape-rendering="crispEdges"
  role="img"
  aria-label="QR-код страницы"
  style="stroke:none;fill:#000">

  <rect width="100%" height="100%" fill="#fff" stroke="none"/>
  <path d="${path}" fill="#000" stroke="none"/>

 </svg>`;
}

function renderQr(){
 const url=tab?.url||"";

 if(!url){
  content.innerHTML=featEmpty(
   "qr",
   "Сайт не открыт",
   "Откройте страницу, чтобы создать QR-код."
  );

  return;
 }

 content.innerHTML=`
  <div class="qrBox">
   ${makeQrSvg(url)}

   <small class="trim" title="${featEsc(url)}">
    ${featEsc(url)}
   </small>

   <button class="primary" data-paction="cleanUrl">
    Копировать чистую ссылку
   </button>

   <button class="secondary" data-feature-copy-url="1">
    Копировать оригинал
   </button>
  </div>`;
}


/* Подтверждение действий */

function featConfirm(button,label,callback){
 if(button.dataset.featureConfirm==="1"){
  clearTimeout(button._featureConfirmTimer);

  delete button.dataset.featureConfirm;

  button.innerHTML=button._featureOriginal;

  callback();
  return;
 }

 button._featureOriginal=button.innerHTML;
 button.dataset.featureConfirm="1";
 button.textContent=label;

 button._featureConfirmTimer=setTimeout(()=>{
  if(!button.isConnected)return;

  button.innerHTML=button._featureOriginal;
  delete button.dataset.featureConfirm;
 },4000);
}


/* Обработка кнопок */

document.addEventListener("click",event=>{
 const button=event.target.closest?.("button");

 if(!button||button.disabled)return;

 const d=button.dataset;

 if(d.toolstab){
  setToolsTab(d.toolstab);
  return;
 }

 if(d.feat){
  if(d.feat==="exportMdCopy"||d.feat==="exportMdSave"){
   send("features",{
    action:"exportMd",
    copy:d.feat==="exportMdCopy"
   });

  }else if(d.feat==="clearBlockedLog"){
   featConfirm(button,"Подтвердить очистку?",()=>{
    send("features",{action:"clearBlockedLog"});
   });

  }else{
   send("features",{action:d.feat});
  }

  return;
 }

 if(d.ptog){
  const next=button.getAttribute("aria-checked")!=="true";

  send("privacy",{
   action:"toggle",
   key:d.ptog,
   value:next
  });

  return;
 }

 if(d.paction){
  switch(d.paction){
   case "saveDoh":{
    const mode=$("#dohMode")?.value||"system";
    const custom=$("#dohCustom")?.value.trim()||"";

    if(mode==="custom"){
     try{
      const url=new URL(custom);

      if(
       url.protocol!=="https:"||
       url.username||
       url.password
      ){
       throw new Error();
      }
     }catch{
      toast("Введите корректный HTTPS-адрес DNS-сервера");
      $("#dohCustom")?.focus();
      return;
     }
    }

    send("privacy",{action:"doh",mode,custom});

    dohDraft=null;
    break;
   }

   case "saveNote":{
    const text=$("#siteNote")?.value||"";

    send("privacy",{action:"note",text});

    noteDraft=null;
    break;
   }

   case "clearSite":
    featConfirm(button,"Подтвердить очистку?",()=>{
     send("privacy",{action:"clearSite"});
    });
    break;

   case "darkExclude":
    send("privacy",{action:"darkExclude"});
    break;

   case "cleanUrl":
    send("privacy",{
     action:"cleanUrl",
     url:tab?.url||""
    });
    break;
  }

  return;
 }

 if(d.bmio){
  if(d.bmio==="exportHtml"){
   send("bookmarksIo",{
    action:"exportHtml",
    bookmarks:p.bookmarks
   });
  }else{
   send("bookmarksIo",{action:d.bmio});
  }

  return;
 }

 if(d.unload!=null){
  const id=Number(d.unload);

  if(Number.isFinite(id)){
   send("features",{action:"taskUnload",id});
  }

  return;
 }

 if(d.eqReset){
  audioState={
   gain:100,
   low:0,
   mid:0,
   high:0
  };

  updateEqControls();
  sendAudioEq();

  return;
 }

 if(d.blockMore){
  blockLimit+=60;
  renderBlockedRows();
  return;
 }

 if(d.tr){
  if(translatePending)return;

  featureLanguage=$("#trLang")?.value||"ru";

  translateData=null;
  translatePending=true;

  renderTranslate();

  send("features",{
   action:"translate",
   mode:d.tr,
   lang:featureLanguage
  });

  return;
 }

 if(d.trCopy){
  featCopy(translateData?.text);
  return;
 }

 if(d.featureCopyUrl){
  featCopy(tab?.url);
  return;
 }

 if(d.snSave){
  saveSnippet();
  return;
 }

 if(d.snCancel){
  editingSnippetId="";
  snippetDraft=null;

  renderSnippets();
  return;
 }

 if(d.snTog!=null){
  send("features",{
   action:"snippetToggle",
   id:d.snTog
  });

  return;
 }

 if(d.snEdit!=null){
  editingSnippetId=d.snEdit;
  snippetDraft=null;

  renderSnippets();

  $("#snName")?.focus();

  return;
 }

 if(d.snDel!=null){
  featConfirm(button,"Удалить?",()=>{
   if(editingSnippetId===d.snDel){
    editingSnippetId="";
    snippetDraft=null;
   }

   send("features",{
    action:"snippetDelete",
    id:d.snDel
   });
  });
 }
});