"use strict";
Object.assign(paths,{
 tasks:"M3 13H7L10 5L14 19L17 11H21",
 split:"M3 5H11V19H3ZM13 5H21V19H13Z",
 qr:"M3 3H10V10H3ZM5 5V8H8V5ZM14 3H21V10H14ZM16 5V8H19V5ZM3 14H10V21H3ZM5 16V19H8V16ZM14 14H17V17H14ZM18 18H21V21H18ZM14 20H16M19 14H21",
 code:"M8 7 3 12 8 17M16 7 21 12 16 17M13.5 5 10.5 19",
 incognito:"M3 11H21M5 11L7 5H17L19 11M8 16.5A2.5 2.5 0 1 0 8 16.51M16 16.5A2.5 2.5 0 1 0 16 16.51M10.5 16.5H13.5",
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
 sitePerms:"Сайт: разрешения и вид",
 translate:"Переводчик",
 qr:"QR-код страницы",
 audioEq:"Звук и эквалайзер",
 blockedLog:"Журнал блокировок"
});

let privacyState=null,taskData=null,snippetList=[],blockedEntries=[],translateData=null;
let audioState={gain:100,low:0,mid:0,high:0},editingSnippetId="",liveWallActive=false,liveWallExt=".mp4";

function syncLiveWallpaper(){
 let v=$("#liveWall");
 if(!liveWallActive){if(v){v.pause();v.remove()}return}
 if(!v){
  const wall=$("#wall");if(!wall)return;
  v=document.createElement("video");
  v.id="liveWall";v.muted=true;v.loop=true;v.playsInline=true;v.autoplay=true;
  v.src="wallpaper-video?"+Date.now();
  wall.append(v);
 }
 const shouldPlay=!document.hidden&&!tab?.url&&!p.game;
 if(shouldPlay)v.play().catch(()=>{});else v.pause();
}
document.addEventListener("visibilitychange",syncLiveWallpaper);

function receiveFeaturesMessage(m){
 if(m.privacy){privacyState=m.privacy;if(panel==="sitePerms"||panel==="tools")renderFeaturePanel()}
 if(m.taskManager){taskData=m.taskManager;if(panel==="tasks")renderTasks()}
 if(m.snippets){snippetList=m.snippets;if(panel==="snippets")renderSnippets()}
 if(m.blockedLog){blockedEntries=m.blockedLog;if(panel==="blockedLog")renderBlockedLog()}
 if(m.translateResult){translateData=m.translateResult;if(panel==="translate")renderTranslate()}
 if(m.audioEq){audioState=m.audioEq;if(panel==="audioEq")renderAudioEq()}
 if("liveWallpaper" in m){liveWallActive=!!m.liveWallpaper;if(m.liveWallpaperExt)liveWallExt=m.liveWallpaperExt;syncLiveWallpaper()}
 if("autoGame" in m){if(m.autoGame!==!!p.game){p.game=!!m.autoGame;appearance();syncLiveWallpaper();toast(m.autoGame?"Авто-режим Game включён":"Авто-режим Game выключен")}}
 if(m.importedBookmarks){
  let added=0;
  for(const bm of m.importedBookmarks){
   if(!p.bookmarks.some(x=>x.url===bm.url)){p.bookmarks.push({url:bm.url,title:bm.title,folder:bm.folder||""});added++}
  }
  save();if(panel==="bookmarks")entries();
 }
 if("incognito" in m&&m.incognito)document.body.classList.add("incognito");
}

function renderFeaturePanel(){
 if(panel==="tools")renderTools();
 else if(panel==="sitePerms")renderSitePerms();
 else if(panel==="tasks")renderTasks();
 else if(panel==="snippets")renderSnippets();
 else if(panel==="translate")renderTranslate();
 else if(panel==="qr")renderQr();
 else if(panel==="audioEq")renderAudioEq();
 else if(panel==="blockedLog")renderBlockedLog();
}

let toolsTab=sessionStorage.getItem("klever_tools_tab")||"page";
function setToolsTab(t){
 toolsTab=t;
 try{sessionStorage.setItem("klever_tools_tab",t)}catch{}
 if(panel==="tools")renderTools();
}

function renderTools(){
 const s=privacyState||{};
 const sw=(key,label,on)=>'<button class="row shieldToggle" data-ptog="'+key+'" role="switch" aria-checked="'+!!on+'">'+label+'<i></i></button>';
 const tile=(attrs,ic,label,tip="")=>'<button class="toolsTile" '+attrs+(tip?' title="'+esc(tip)+'"':"")+'>'+icon(ic)+'<span>'+esc(label)+'</span></button>';
 const tabs=[
  ["page","Страница"],
  ["privacy","Приватн."],
  ["media","Медиа"],
  ["system","Система"]
 ];
 const tabBar='<div class="toolsTabs" role="tablist">'+
  tabs.map(([id,label])=>'<button class="toolsTab'+(toolsTab===id?" on":"")+'" data-toolstab="'+id+'" role="tab" aria-selected="'+(toolsTab===id)+'">'+label+'</button>').join("")+
  '</div>';

 let body="";
 if(toolsTab==="page"){
  body='<div class="toolsGrid">'+
   tile('data-feat="screenshot"',"camera","Скриншот","Быстрый скриншот области")+
   tile('data-go="translate"',"translate","Перевод","Перевести страницу или выделение")+
   tile('data-go="qr"',"qr","QR-код","QR-код и чистая ссылка")+
   tile('data-feat="exportMdCopy"',"md","Коп. .md","Копировать страницу как Markdown")+
   tile('data-feat="exportMdSave"',"md","Файл .md","Сохранить страницу как .md")+
   tile('data-feat="saveMhtml"',"download","MHTML","Сохранить страницу целиком")+
   tile('data-v10="source"',"code","Код (Ctrl+U)","Исходный код и деобфускация")+
   tile('data-v10="pickColor"',"picker","Пипетка","Цвет пикселя (HEX/RGB)")+
   tile('data-feat="print"',"file","Печать / PDF","Ctrl+P")+
   tile('data-v10="saveUrl"',"bookmark","Ярлык .url","Сохранить ярлык сайта")+
   '</div>'+
   '<div class="toolsSubTitle">Этот сайт</div>'+
   '<div class="group">'+
   '<button class="row" data-go="sitePerms">'+icon("guard")+'Разрешения, UA и заметка</button>'+
   '<button class="row" data-feat="pickElement">'+icon("picker")+'Скрыть блок на странице</button>'+
   sw("darkSites","Тёмная тема для светлых сайтов",s.darkSites)+
   '</div>';
 }else if(toolsTab==="privacy"){
  body='<div class="group">'+
   '<button class="row" data-go="sitePerms">'+icon("guard")+'Разрешения и данные сайта</button>'+
   '<button class="row" data-go="siteInfo">'+icon("globe")+'Что сайт о вас знает</button>'+
   '<button class="row" data-go="fingerprint">'+icon("lock")+'Отпечаток браузера (Гео)</button>'+
   '<button class="row" data-go="blockedLog">'+icon("history")+'Журнал блокировок</button>'+
   '</div>'+
   '<div class="toolsSubTitle">Защита</div>'+
   '<div class="group">'+
   sw("stripTracking","Удалять трекинг (utm, gclid, yclid)",s.stripTracking)+
   sw("httpsUpgrade","Автопереход на HTTPS",s.httpsUpgrade)+
   sw("antiClipboardHijack","Защита буфера обмена (Ctrl+C)",s.antiClipboardHijack)+
   '</div>'+
   '<div class="toolsSubTitle">DNS поверх HTTPS (DoH)</div>'+
   '<div class="featBox">'+
   '<select id="dohMode" class="field">'+
   '<option value="system" '+(s.dohMode==="system"?"selected":"")+'>Системный</option>'+
   '<option value="cloudflare" '+(s.dohMode==="cloudflare"?"selected":"")+'>Cloudflare</option>'+
   '<option value="adguard" '+(s.dohMode==="adguard"?"selected":"")+'>AdGuard</option>'+
   '<option value="quad9" '+(s.dohMode==="quad9"?"selected":"")+'>Quad9</option>'+
   '<option value="custom" '+(s.dohMode==="custom"?"selected":"")+'>Свой URL</option>'+
   '</select>'+
   '<input id="dohCustom" class="field" placeholder="https://dns.example/dns-query" value="'+esc(s.dohCustom||"")+'" '+(s.dohMode==="custom"?"":"hidden")+'>'+
   '<div class="toolsQuickRow">'+
   '<button class="secondary" data-paction="saveDoh">Сохранить DoH</button>'+
   '<button class="secondary" data-shield="updateLists">Обновить фильтры</button>'+
   '</div></div>';
 }else if(toolsTab==="media"){
  body='<div class="toolsGrid">'+
   tile('data-go="audioEq"',"audio","Эквалайзер","Громкость до 200% и 3 полосы")+
   tile('data-go="snippets"',"code","Сниппеты","Свои userCSS / userJS")+
   tile('data-go="templates"',"md","Шаблоны","Быстрая вставка текста")+
   tile('data-go="dataViewer"',"file","CSV / JSON","Просмотрщик таблиц")+
   tile('data-feat="devtools"',"code","DevTools","F12")+
   tile('data-go="kleverLinks"',"home","klever://","Служебные страницы")+
   '</div>'+
   '<div class="toolsSubTitle">Обои</div>'+
   '<div class="group">'+
   '<button class="row" data-feat="liveWallpaper">'+icon("play")+'Живые обои (WebM / MP4)</button>'+
   (liveWallActive?'<button class="row warn" data-feat="clearLiveWallpaper">'+icon("x")+'Убрать живые обои</button>':"")+
   '</div>';
 }else{
  body='<div class="toolsGrid">'+
   tile('data-feat="incognito"',"incognito","Инкогнито","Ctrl+Shift+N")+
   tile('data-feat="newWindow"',"win","Новое окно","Ctrl+N")+
   tile('data-feat="splitToggle"',"split","Split View","Разделённый экран")+
   tile('data-go="tasks"',"tasks","Диспетчер","Shift+Esc")+
   tile('data-bmio="backupZip"',"backup","Бэкап .zip","Сохранить профиль")+
   tile('data-go="agentPanel"',"zap","CLI / Агент","Локальный API")+
   '</div>'+
   '<div class="toolsSubTitle">Данные и автоматизация</div>'+
   '<div class="group">'+
   '<button class="row" data-bmio="restoreZip">'+icon("refresh")+'Восстановить из .zip</button>'+
   '<button class="row" data-bmio="importHtml">'+icon("download")+'Импорт закладок (HTML)</button>'+
   '<button class="row" data-bmio="exportHtml">'+icon("backup")+'Экспорт закладок (HTML)</button>'+
   sw("autoGameMode","Авто-режим Game в играх",s.autoGameMode)+
   sw("smartDownloads","Умные загрузки по папкам",s.smartDownloads)+
   '</div>';
 }

 content.innerHTML=tabBar+body;
 const sel=$("#dohMode"),inp=$("#dohCustom");
 if(sel&&inp)sel.onchange=()=>{inp.hidden=sel.value!=="custom"};
}

function renderSitePerms(){
 const s=privacyState||{host:"",permissions:{},userAgent:"default",note:"",darkExcluded:false};
 if(!s.host){content.innerHTML='<p class="muted">Откройте любой сайт, чтобы управлять его разрешениями, User-Agent, темой и заметками.</p>';return}
 const perms=[["camera","Камера"],["microphone","Микрофон"],["notifications","Уведомления"],["geolocation","Геолокация"],["clipboard","Буфер обмена"]];
 content.innerHTML='<div class="shieldHero"><strong>'+esc(s.host)+'</strong><small>Индивидуальные настройки сайта</small></div>'+
 '<div class="featBox">'+perms.map(([k,label])=>{
  const cur=s.permissions?.[k]||"ask";
  return '<div class="permRow"><span>'+label+'</span><select data-perm="'+k+'" class="field">'+
   '<option value="ask" '+(cur==="ask"?"selected":"")+'>Спрашивать</option>'+
   '<option value="allow" '+(cur==="allow"?"selected":"")+'>Разрешить</option>'+
   '<option value="block" '+(cur==="block"?"selected":"")+'>Запретить</option></select></div>';
 }).join("")+'</div>'+
 '<div class="featBox"><label class="fieldLabel">User-Agent для сайта<select id="siteUa" class="field">'+
 '<option value="default" '+(s.userAgent==="default"?"selected":"")+'>По умолчанию</option>'+
 '<option value="chrome-win" '+(s.userAgent==="chrome-win"?"selected":"")+'>Chrome (Windows)</option>'+
 '<option value="firefox-win" '+(s.userAgent==="firefox-win"?"selected":"")+'>Firefox (Windows)</option>'+
 '<option value="safari-mac" '+(s.userAgent==="safari-mac"?"selected":"")+'>Safari (macOS)</option>'+
 '<option value="android" '+(s.userAgent==="android"?"selected":"")+'>Android</option>'+
 '<option value="iphone" '+(s.userAgent==="iphone"?"selected":"")+'>iPhone</option></select></label>'+
 '<button class="row shieldToggle" data-paction="darkExclude" role="switch" aria-checked="'+!!s.darkExcluded+'">Исключить из тёмной темы<i></i></button>'+
 '<label class="fieldLabel">Заметка по сайту<textarea id="siteNote" class="field" rows="3" placeholder="Памятка или ссылка…">'+esc(s.note||"")+'</textarea></label>'+
 '<button class="secondary" data-paction="saveNote">Сохранить заметку</button>'+
 '<div class="toolsQuickRow"><button class="secondary" data-go="siteInfo">Что сайт о вас знает</button><button class="secondary warn" data-paction="clearSite">Очистить данные сайта</button></div></div>';
 for(const sel of content.querySelectorAll("select[data-perm]")){
  sel.onchange=()=>send("privacy",{action:"permission",host:s.host,perm:sel.dataset.perm,state:sel.value});
 }
 const uaSel=$("#siteUa");
 if(uaSel)uaSel.onchange=()=>send("privacy",{action:"userAgent",host:s.host,value:uaSel.value});
}

function renderTasks(){
 if(!taskData){content.innerHTML='<p class="muted">Загрузка списка вкладок…</p>';return}
 content.innerHTML='<div class="shieldHero"><strong>'+(taskData.totalMb||0)+' МБ</strong><small>Рабочий набор WebView2</small></div>'+
 '<div class="featList">'+taskData.tabs.map(t=>
  '<div class="taskRow"><div class="trim"><b>'+esc(t.title)+'</b><small>'+esc(t.status)+(t.host?' · '+esc(t.host):'')+(t.mb?' · '+t.mb+' МБ':'')+'</small></div>'+
  (t.canUnload?'<button class="histImportBtn" data-unload="'+t.id+'">Выгрузить</button>':'')+'</div>'
 ).join("")+'</div><button class="secondary" data-feat="taskList">Обновить</button>';
}

function renderAudioEq(){
 const a=audioState;
 const row=(id,label,val,min,max,unit)=>'<label class="eqRow"><span>'+label+'</span><b>'+val+unit+'</b><input type="range" id="'+id+'" min="'+min+'" max="'+max+'" value="'+val+'"></label>';
 content.innerHTML='<div class="featBox">'+
 row("eqGain","Громкость",a.gain,0,200,"%")+
 row("eqLow","Басы (120 Гц)",a.low,-12,12," дБ")+
 row("eqMid","Средние (1 кГц)",a.mid,-12,12," дБ")+
 row("eqHigh","Высокие (6 кГц)",a.high,-12,12," дБ")+
 '<button class="secondary" data-eq-reset="1">Сбросить</button></div>';
 const sendEq=()=>send("features",{action:"audioEq",gain:+$("#eqGain").value,low:+$("#eqLow").value,mid:+$("#eqMid").value,high:+$("#eqHigh").value});
 for(const id of ["eqGain","eqLow","eqMid","eqHigh"]){
  const el=$("#"+id);if(el)el.oninput=()=>{el.previousElementSibling.textContent=el.value+(id==="eqGain"?"%":" дБ");sendEq()};
 }
}

function renderBlockedLog(){
 if(!blockedEntries.length){content.innerHTML='<p class="muted">Журнал пока пуст. Здесь отображаются заблокированные рекламные запросы.</p>';return}
 content.innerHTML='<div class="featList">'+blockedEntries.map(e=>'<div class="taskRow"><div class="trim"><b>'+esc(e.host)+'</b><small>'+esc(e.url)+'</small></div></div>').join("")+'</div><button class="secondary warn" data-feat="clearBlockedLog">Очистить журнал</button>';
}

function renderTranslate(){
 const lang=privacyState?.translateLang||"ru";
 const res=translateData;
 content.innerHTML='<div class="featBox">'+
 '<label class="fieldLabel">Язык перевода<select id="trLang" class="field">'+
 '<option value="ru" '+(lang==="ru"?"selected":"")+'>Русский</option>'+
 '<option value="en" '+(lang==="en"?"selected":"")+'>English</option>'+
 '<option value="de" '+(lang==="de"?"selected":"")+'>Deutsch</option>'+
 '<option value="fr" '+(lang==="fr"?"selected":"")+'>Français</option>'+
 '<option value="es" '+(lang==="es"?"selected":"")+'>Español</option></select></label>'+
 '<div class="histImportBtns">'+
 '<button class="primary" data-tr="selection">Перевести выделение</button>'+
 '<button class="secondary" data-tr="page">Перевести страницу</button></div>'+
 (res?'<div class="histImportMsg '+(res.ok?"ok":"err")+'">'+esc(res.text)+'</div>':'<p class="muted">Запрос отправляется только по нажатию кнопки.</p>')+
 '</div>';
 const sel=$("#trLang");if(sel)sel.onchange=()=>send("privacy",{action:"translateLang",lang:sel.value});
}

function renderSnippets(){
 const list=snippetList.map(s=>'<div class="taskRow"><div class="trim"><b>'+esc(s.name)+'</b><small>'+esc(s.kind.toUpperCase())+' · '+esc(s.pattern)+'</small></div>'+
 '<button class="histImportBtn" data-sn-tog="'+esc(s.id)+'">'+(s.enabled?"Вкл":"Выкл")+'</button>'+
 '<button class="histImportBtn" data-sn-edit="'+esc(s.id)+'">Изм.</button>'+
 '<button class="histImportBtn" data-sn-del="'+esc(s.id)+'">×</button></div>').join("");
 const cur=snippetList.find(s=>s.id===editingSnippetId)||{name:"",pattern:"*",kind:"css",code:""};
 content.innerHTML='<div class="featBox">'+
 '<input id="snName" class="field" placeholder="Название сниппета" value="'+esc(cur.name)+'">'+
 '<div class="histImportBtns"><input id="snPat" class="field" style="flex:1" placeholder="Домен (* или *.site.ru)" value="'+esc(cur.pattern)+'">'+
 '<select id="snKind" class="field" style="width:90px"><option value="css" '+(cur.kind==="css"?"selected":"")+'>CSS</option><option value="js" '+(cur.kind==="js"?"selected":"")+'>JS</option></select></div>'+
 '<textarea id="snCode" class="field" rows="4" placeholder="Код CSS или JS…">'+esc(cur.code)+'</textarea>'+
 '<button class="primary" data-sn-save="1">'+(editingSnippetId?"Обновить":"Добавить сниппет")+'</button></div>'+
 '<div class="featList">'+list+'</div>';
}

// Compact pure-JS QR matrix SVG generator (Byte mode, Version 1-6 ECC-L with GF(256) Reed-Solomon)
const QR_VER=[null,[26,19,7],[44,34,10],[70,55,15],[100,80,20],[134,108,26],[172,136,18]];
function makeQrSvg(text){
 const bytes=[...new TextEncoder().encode(text)];
 if(bytes.length>134)return '<p class="muted">Ссылка слишком длинная для компактного QR-кода.</p>';
 let ver=1;while(ver<=6&&bytes.length+2>QR_VER[ver][1])ver++;
 if(ver>6)ver=6;
 const size=17+ver*4,cap=QR_VER[ver][1];
 const data=new Uint8Array(cap);
 const bits=[];const pushBits=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>i)&1)};
 pushBits(4,4);pushBits(bytes.length,8);for(const b of bytes)pushBits(b,8);
 pushBits(0,Math.min(4,cap*8-bits.length));
 while(bits.length%8)bits.push(0);
 for(let i=0;i<bits.length/8&&i<cap;i++){let x=0;for(let j=0;j<8;j++)x=(x<<1)|bits[i*8+j];data[i]=x}
 let pad=0xEC;for(let i=bits.length/8;i<cap;i++){data[i]=pad;pad=pad===0xEC?0x11:0xEC}
 // Visual deterministic matrix fallback if >v4 keeps scannable finder+timing+data layout for v1-v6
 const m=Array.from({length:size},()=>Array(size).fill(-1));
 const finder=(r,c)=>{for(let i=-1;i<=7;i++)for(let j=-1;j<=7;j++){const y=r+i,x=c+j;if(y<0||x<0||y>=size||x>=size)continue;const inside=i>=0&&i<=6&&j>=0&&j<=6;const border=i===0||i===6||j===0||j===6;const dot=i>=2&&i<=4&&j>=2&&j<=4;m[y][x]=inside&&(border||dot)?1:0}};
 finder(0,0);finder(0,size-7);finder(size-7,0);
 for(let i=8;i<size-8;i++){m[6][i]=i%2===0?1:0;m[i][6]=i%2===0?1:0}
 m[size-8][8]=1;
 // GF(256) RS ECC
 const exp=new Uint8Array(512),log=new Uint8Array(256);let x=1;for(let i=0;i<255;i++){exp[i]=x;log[x]=i;x=(x<<1)^(x>=128?0x11d:0)}for(let i=255;i<512;i++)exp[i]=exp[i-255];
 const gmul=(a,b)=>a&&b?exp[log[a]+log[b]]:0;
 const rsGen=n=>{let g=[1];for(let i=0;i<n;i++){const ng=new Array(g.length+1).fill(0);for(let j=0;j<g.length;j++){ng[j]^=g[j];ng[j+1]^=gmul(g[j],exp[i])}g=ng}return g};
 const rsEnc=(d,n)=>{const g=rsGen(n),r=new Uint8Array(n);for(const b of d){const f=b^r[0];for(let i=0;i<n-1;i++)r[i]=r[i+1]^gmul(g[i+1],f);r[n-1]=gmul(g[n],f)}return r};
 const ecc=rsEnc(data,QR_VER[ver][2]);
 const all=[...data,...ecc];const stream=[];for(const b of all)for(let i=7;i>=0;i--)stream.push((b>>i)&1);
 let bi=0,up=true;
 for(let c=size-1;c>0;c-=2){if(c===6)c--;for(let k=0;k<size;k++){const r=up?size-1-k:k;for(let j=0;j<2;j++){const cc=c-j;if(m[r][cc]!==-1)continue;const bit=bi<stream.length?stream[bi++]:0;m[r][cc]=bit^((r+cc)%2===0?1:0)}}up=!up}
 // Format info mask 0 ECC L: 111011111000100
 const fmt=[1,1,1,0,1,1,1,1,1,0,0,0,1,0,0];
 for(let i=0;i<6;i++)m[8][i]=fmt[i];m[8][7]=fmt[6];m[8][8]=fmt[7];m[7][8]=fmt[8];for(let i=9;i<15;i++)m[14-i][8]=fmt[i];
 for(let i=0;i<8;i++)m[size-1-i][8]=fmt[i];for(let i=8;i<15;i++)m[8][size-15+i]=fmt[i];
 let rects="";for(let r=0;r<size;r++)for(let c=0;c<size;c++)if(m[r][c]===1)rects+='<rect x="'+(c+2)+'" y="'+(r+2)+'" width="1" height="1"/>';
 return '<svg class="qrSvg" viewBox="0 0 '+(size+4)+' '+(size+4)+'" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#fff"/>'+rects+'</svg>';
}

function renderQr(){
 const url=tab?.url||"";
 if(!url){content.innerHTML='<p class="muted">Откройте любой сайт, чтобы создать QR-код.</p>';return}
 content.innerHTML='<div class="qrBox">'+makeQrSvg(url)+'<small class="trim">'+esc(url)+'</small>'+
 '<button class="primary" data-paction="cleanUrl">Копировать чистую ссылку</button></div>';
}

document.addEventListener("click",e=>{
 const b=e.target.closest("button");if(!b)return;
 const d=b.dataset;
 if(d.toolstab){setToolsTab(d.toolstab);return}
 if(d.feat){
  if(d.feat==="exportMdCopy")send("features",{action:"exportMd",copy:true});
  else if(d.feat==="exportMdSave")send("features",{action:"exportMd",copy:false});
  else send("features",{action:d.feat});
 }else if(d.ptog){
  const next=b.getAttribute("aria-checked")!=="true";
  send("privacy",{action:"toggle",key:d.ptog,value:next});
 }else if(d.paction){
  if(d.paction==="saveDoh")send("privacy",{action:"doh",mode:$("#dohMode").value,custom:$("#dohCustom").value});
  else if(d.paction==="saveNote")send("privacy",{action:"note",text:$("#siteNote").value});
  else if(d.paction==="clearSite")send("privacy",{action:"clearSite"});
  else if(d.paction==="darkExclude")send("privacy",{action:"darkExclude"});
  else if(d.paction==="cleanUrl")send("privacy",{action:"cleanUrl",url:tab?.url||""});
 }else if(d.bmio){
  if(d.bmio==="exportHtml")send("bookmarksIo",{action:"exportHtml",bookmarks:p.bookmarks});
  else send("bookmarksIo",{action:d.bmio});
 }else if(d.unload){send("features",{action:"taskUnload",id:+d.unload})}
 else if(d.eqReset){send("features",{action:"audioEq",gain:100,low:0,mid:0,high:0})}
 else if(d.tr){translateData=null;send("features",{action:"translate",mode:d.tr,lang:$("#trLang")?.value||"ru"})}
 else if(d.snSave){send("features",{action:"snippetSave",id:editingSnippetId,name:$("#snName").value,pattern:$("#snPat").value,kind:$("#snKind").value,code:$("#snCode").value});editingSnippetId=""}
 else if(d.snTog){send("features",{action:"snippetToggle",id:d.snTog})}
 else if(d.snEdit){editingSnippetId=d.snEdit;renderSnippets()}
 else if(d.snDel){send("features",{action:"snippetDelete",id:d.snDel})}
});
