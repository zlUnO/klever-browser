"use strict";
Object.assign(titles,{extensions:"Расширения"});

let extState={items:[],status:"",error:"",busy:false};
let storePrompt=null;
let cookieImportStatus="";

function updateStorePrompt(){
 let bar=$("#storePrompt");
 if(!storePrompt||!tab.url){
  if(bar)bar.hidden=true;
  return;
 }
 if(!bar){
  bar=document.createElement("div");
  bar.id="storePrompt";
  $("header").append(bar);
 }
 const isFx=storePrompt.store==="firefox"||storePrompt.store==="firefox-xpi";
 const label=isFx?"Найдено дополнение Firefox (.xpi — бета)":"Найдено расширение Chrome Web Store";
 bar.innerHTML=icon("puzzle")+'<span class="trim">'+esc(label)+'</span><button type="button" class="primary" data-ext-install-current="1">Установить</button><button type="button" class="sys" data-ext-dismiss="1" title="Скрыть">'+icon("x")+'</button>';
 bar.hidden=false;
 layout();
}

function renderPinnedExtensions(){
 const bar=$("#pinnedExts");
 if(!bar)return;
 const pinned=(extState.items||[]).filter(e=>e.enabled&&e.pinned);
 if(!pinned.length){
  bar.innerHTML="";
  bar.hidden=true;
  return;
 }
 bar.innerHTML=pinned.map(e=>{
  const glyph=e.icon?'<img alt="" src="'+esc(e.icon)+'">':icon("puzzle");
  const hint=e.hasPopup?e.name+" — открыть":e.hasOptions?e.name+" — настройки":e.name;
  return '<button type="button" class="extPinBtn" data-ext-pinned-click="'+esc(e.id)+'" title="'+esc(hint)+'" aria-label="'+esc(e.name)+'">'+glyph+'</button>';
 }).join("");
 bar.hidden=false;
}

function receiveExtensions(data){
 const keepItems=data?.busy&&extState.items?.length?extState.items:(data?.items||[]);
 extState={items:keepItems,status:data?.status||"",error:data?.error||"",busy:!!data?.busy};
 renderPinnedExtensions();
 if(panel==="extensions")renderExtensions();
}

function receiveCookieImport(data){
 cookieImportStatus=data?.message||"";
 if(panel==="settings"||panel==="extensions"){
  const note=$("#cookieImportStatus");
  if(note)note.textContent=cookieImportStatus;
 }
}

function renderExtensions(){
 const items=extState.items||[];
 const busy=!!extState.busy;
 const srcLabel={chrome:"Chrome",firefox:"Firefox (.xpi)",local:"Локальное"};
 const listHtml=items.length?items.map(e=>{
  const notes=(e.notes||[]).map(n=>'<li>'+esc(n)+'</li>').join("");
  const badge=e.compatibility==="warning"
   ?'<span class="extBadge warn">Бета</span>'
   :'<span class="extBadge ok">Совместимо</span>';
  const ver=e.version?' <span class="extVer">v'+esc(e.version)+'</span>':"";
  const glyph=e.icon?'<img alt="" src="'+esc(e.icon)+'">':icon("puzzle");

  const actions=[];
  if(e.enabled&&e.hasPopup)
   actions.push('<button type="button" class="extActionBtn primaryish" data-ext-popup="'+esc(e.id)+'" title="Открыть окно расширения">'+icon("puzzle")+'<span>Открыть</span></button>');
  if(e.enabled&&e.hasOptions)
   actions.push('<button type="button" class="extActionBtn" data-ext-options="'+esc(e.id)+'" title="Открыть настройки расширения">'+icon("settings")+'<span>Настройки</span></button>');
  actions.push('<button type="button" class="extActionBtn'+(e.pinned?' active':'')+'" data-ext-pin="'+esc(e.id)+'" title="'+(e.pinned?'Убрать с панели адреса':'Закрепить на панели адреса')+'">'+icon("pin")+'<span>'+(e.pinned?'Открепить':'Закрепить')+'</span></button>');

  const perms=(e.permissions||[]).filter(Boolean);
  const hasDetails=!!(e.description||e.manifestVersion||perms.length);
  const detailsHtml=hasDetails
   ?'<details class="extDetails"><summary>Подробнее</summary><div class="extDetailsBody">'
    +(e.description?'<p class="extDesc">'+esc(e.description)+'</p>':'')
    +(e.manifestVersion?'<div class="extMetaRow"><span>Manifest</span><b>v'+esc(String(e.manifestVersion))+'</b></div>':'')
    +(perms.length?'<div class="extPermWrap"><span class="extPermTitle">Разрешения ('+perms.length+')</span><div class="extPermList">'+perms.map(pm=>'<span class="extPermTag">'+esc(pm)+'</span>').join("")+'</div></div>':'')
    +'</div></details>'
   :"";

  return '<div class="extCard">'
   +'<div class="extTop"><i>'+glyph+'</i>'
   +'<div class="trim"><b>'+esc(e.name)+'</b><small>'+esc(srcLabel[e.source]||"Локальное")+ver+' · '+badge+'</small></div>'
   +'<button class="extSwitch" role="switch" aria-checked="'+(e.enabled?"true":"false")+'" data-ext-toggle="'+esc(e.id)+'" title="'+(e.enabled?"Выключить":"Включить")+'"><i></i></button>'
   +'<button class="extDel" data-ext-remove="'+esc(e.id)+'" title="Удалить" aria-label="Удалить расширение">'+icon("x")+'</button>'
   +'</div>'
   +'<div class="extActionBar">'+actions.join("")+'</div>'
   +detailsHtml
   +(notes?'<ul class="extNotes">'+notes+'</ul>':"")
   +'</div>';
 }).join(""):'<div class="empty">'+icon("puzzle")+'<strong>Нет расширений</strong><p>Вставьте ссылку из Chrome Web Store или выберите пакет с диска.</p></div>';

 content.innerHTML=
  '<div class="extHero">'+icon("puzzle")+'<strong class="extCountNum">'+items.length+'</strong><span class="extCountLabel">'+(items.length%10===1&&items.length%100!==11?"расширение установлено":items.length%10>=2&&items.length%10<=4&&(items.length%100<10||items.length%100>=20)?"расширения установлено":"расширений установлено")+'</span><small>Для стабильной работы используйте Chrome Web Store. Импорт Firefox .xpi — в бета-режиме.</small></div>'
  +'<label>Ссылка на расширение<input id="extUrl" class="field" placeholder="https://chromewebstore.google.com/detail/..." value="'+esc(storePrompt?.url||"")+'" '+(busy?"disabled":"")+'></label>'
  +'<div class="extActions">'
  +'<button class="primary" data-ext-install-url="1" '+(busy?"disabled":"")+'>'+(busy?'<span class="spin">'+icon("refresh")+'</span>Скачивание…':icon("download")+'Установить по ссылке')+'</button>'
  +'<div class="extRow2">'
  +'<button class="secondary" data-ext-install-file="0" '+(busy?"disabled":"")+'>'+icon("file")+'Файл .crx / .xpi</button>'
  +'<button class="secondary" data-ext-install-file="1" '+(busy?"disabled":"")+'>'+icon("folder")+'Из папки</button>'
  +'</div></div>'
  +(extState.status?'<p class="extStatus">'+(busy?'<span class="spin">'+icon("refresh")+'</span>':icon("check"))+'<span>'+esc(extState.status)+'</span></p>':"")
  +(extState.error?'<p class="extStatus warn">'+icon("x")+'<span>'+esc(extState.error)+'</span></p>':"")
  +'<h3>Установленные ('+items.length+')</h3>'
  +listHtml
  +'<h3>Каталоги</h3>'
  +'<div class="extRow2">'
  +'<button class="secondary" data-ext-open="https://chromewebstore.google.com/">Chrome Web Store</button>'
  +'<button class="secondary" data-ext-open="https://addons.mozilla.org/en-US/firefox/" title="Экспериментально: не все дополнения Firefox совместимы с Chromium">Firefox .xpi (бета)</button>'
  +'</div>';
}

function handlePinnedExtClick(id){
 const item=(extState.items||[]).find(x=>x.id===id);
 if(!item){show("extensions");return}
 if(item.enabled&&item.hasPopup)send("extensions",{action:"openPopup",id});
 else if(item.enabled&&item.hasOptions)send("extensions",{action:"openOptions",id});
 else show("extensions");
}

function extensionsClick(b){
 const d=b.dataset;
 if(d.extPinnedClick){
  handlePinnedExtClick(d.extPinnedClick);
  return true;
 }
 if(d.extPopup){
  send("extensions",{action:"openPopup",id:d.extPopup});
  return true;
 }
 if(d.extOptions){
  send("extensions",{action:"openOptions",id:d.extOptions});
  return true;
 }
 if(d.extPin){
  send("extensions",{action:"pin",id:d.extPin});
  return true;
 }
 if(d.extInstallCurrent){
  if(storePrompt?.url)send("extensions",{action:"installUrl",url:storePrompt.url});
  show("extensions");
  return true;
 }
 if(d.extDismiss){
  storePrompt=null;updateStorePrompt();return true;
 }
 if(d.extInstallUrl){
  const url=($("#extUrl")?.value||"").trim();
  if(!url){toast("Вставьте ссылку на расширение");return true}
  send("extensions",{action:"installUrl",url});
  return true;
 }
 if(d.extInstallFile!=null){
  send("extensions",{action:"installFile",folder:d.extInstallFile==="1"});
  return true;
 }
 if(d.extToggle){
  send("extensions",{action:"toggle",id:d.extToggle});
  return true;
 }
 if(d.extRemove){
  send("extensions",{action:"remove",id:d.extRemove});
  return true;
 }
 if(d.extOpen){
  openUrl(d.extOpen);
  return true;
 }
 if(d.cookieImport){
  send("importCookies");
  return true;
 }
 return false;
}

document.addEventListener("click",ev=>{
 const btn=ev.target.closest?.("#pinnedExts [data-ext-pinned-click]");
 if(!btn)return;
 ev.preventDefault();
 handlePinnedExtClick(btn.dataset.extPinnedClick);
});
