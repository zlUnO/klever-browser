"use strict";
// Klever v1.0.31: Customization Studio, Address-Bar Translator & Smart Search Autocomplete

let studioState={
 normalColors:{},gameColors:{},presets:[],
 animSpeed:1,easing:"smooth",glassBlur:28,panelOpacity:82,borderRadius:16,tabTransitions:true,ambientGlow:true,
 soundPack:"minimal",masterVolume:60,soundEvents:{click:true,tab:true,download:true,notify:true,game:true},customSounds:{},
 fontFamily:"Manrope",customFontName:"",customFontDataUrl:"",uiScale:100,brandTitle:"",searchPlaceholder:"",greetingSubtitle:"",
 wpBrightness:100,wpContrast:100,wpSaturate:100,wpBlur:0,wpVignette:0,customCss:""
};
let studioSoundUrls={};
let studioTab="colors";
let studioColorMode="normal";
let studioResetArmed=false;

const STUDIO_VARS=[
 ["--bg","Фон"],["--surface","Поверхность"],["--panel","Панель"],
 ["--text","Текст"],["--muted","Вторичный текст"],["--accent","Акцент 1"],
 ["--accent2","Акцент 2"],["--border","Рамка"],["--glow","Свечение"]
];

const TRANS_LANGS=[
 ["auto","Автоопределение"],["ru","Русский"],["en","English"],["uk","Українська"],
 ["de","Deutsch"],["fr","Français"],["es","Español"],["it","Italiano"],
 ["pt","Português"],["pl","Polski"],["tr","Türkçe"],["zh-CN","中文"],
 ["ja","日本語"],["ko","한국어"],["ar","العربية"],["kk","Қазақша"]
];
let transState={enabled:false,images:false,sl:"auto",tl:"ru",note:"",hasVisionAi:false};
let transHist=[];
let transDebounce=0;

let smartState={items:[],activeIdx:-1,target:"address",query:""};
let smartDebounce=0;

if(typeof titles==="object")titles.studio="Студия кастомизации";

function receiveV31Message(m){
  if(typeof window.__klvV31ExtraRecv==="function")window.__klvV31ExtraRecv(m);
 if(m.studio){
  studioState=Object.assign(studioState,m.studio);
  if(m.studioSoundUrls)studioSoundUrls=m.studioSoundUrls;
  applyStudioToDom();
  if(panel==="studio")renderStudioPanel();
 }
 if(m.translateStatus){
  transState=Object.assign(transState,m.translateStatus);
  updateTranslatorPopoverStatus();
 }
 if(m.translateQuick){
  const out=document.getElementById("trQuickOut");
  const det=document.getElementById("trDetected");
  const note=document.getElementById("trNote");
  if(m.translateQuick.ok){
   if(out)out.textContent=m.translateQuick.text;
   if(det)det.textContent="Определён: "+(m.translateQuick.detected||transState.sl);
   if(m.translateQuick.sameLang&&m.translateQuick.suggestTl&&note){
    const sTl=m.translateQuick.suggestTl;
    const sName=sTl==="en"?"English":"Русский";
    note.innerHTML=`${esc(m.translateQuick.note||"Текст уже на языке цели.")} <button type="button" class="secondary" style="width:auto!important;padding:2px 8px;font-size:10px;margin-left:6px" id="trSwitchSuggested">→ ${sName}</button>`;
    const sw=document.getElementById("trSwitchSuggested");
    if(sw)sw.onclick=()=>{
     const tlSel=document.getElementById("trTl");
     if(tlSel)tlSel.value=sTl;
     note.textContent="";
     const val=document.getElementById("trQuickIn")?.value.trim();
     if(val)send("translate",{action:"quick",text:val,sl:document.getElementById("trSl")?.value||"auto",tl:sTl});
    };
   }else{
    if(note&&m.translateQuick.note)note.textContent=m.translateQuick.note;
    const line=m.translateQuick.original+" → "+m.translateQuick.text;
    transHist=[line,...transHist.filter(x=>x!==line)].slice(0,15);
    renderTransHistory();
   }
  }else if(out){
   out.textContent=m.translateQuick.error||"Ошибка перевода.";
  }
 }
 if(m.smartResults){
  smartState.items=m.smartResults.items||[];
  smartState.target=m.smartResults.target||"address";
  smartState.query=m.smartResults.query||"";
  smartState.activeIdx=-1;
  renderSmartDropdown();
 }
}

// === 1. Customization Studio ===
function applyStudioToDom(){
 const root=document.documentElement;
 const isGame=document.body.classList.contains("game");
 const map=isGame?(studioState.gameColors||{}):(studioState.normalColors||{});
 for(const [k] of STUDIO_VARS){
  if(map[k])root.style.setProperty(k,map[k]);
 }
 root.style.setProperty("--wp-b",(studioState.wpBrightness||100)/100);
 root.style.setProperty("--wp-c",(studioState.wpContrast||100)/100);
 root.style.setProperty("--wp-s",(studioState.wpSaturate||100)/100);
 root.style.setProperty("--wp-bl",(studioState.wpBlur||0)+"px");
 root.style.setProperty("--wp-vig",(studioState.wpVignette||0)/100);

 // Custom font
 let ffStyle=document.getElementById("studioFontStyle");
 if(studioState.customFontDataUrl&&studioState.fontFamily==="CustomUserFont"){
  if(!ffStyle){ffStyle=document.createElement("style");ffStyle.id="studioFontStyle";document.head.append(ffStyle)}
  ffStyle.textContent=`@font-face{font-family:'CustomUserFont';src:url('${studioState.customFontDataUrl}');font-display:swap}`;
 }
 if(studioState.fontFamily&&studioState.fontFamily!=="Manrope"){
  document.body.style.fontFamily=`'${studioState.fontFamily}', Manrope, system-ui, sans-serif`;
 }else{
  document.body.style.fontFamily="";
 }
 document.body.style.zoom=(studioState.uiScale||100)!==100?((studioState.uiScale||100)/100):"";

 // Custom brand title & placeholder
 if(studioState.brandTitle){
  const bEl=document.querySelector(".brandName, #brandTitle");
  if(bEl)bEl.textContent=studioState.brandTitle;
 }
 if(studioState.searchPlaceholder){
  const sEl=document.getElementById("search");
  if(sEl)sEl.placeholder=studioState.searchPlaceholder;
 }

 // Live custom CSS
 let cssEl=document.getElementById("studioCustomCss");
 if(!cssEl){cssEl=document.createElement("style");cssEl.id="studioCustomCss";document.head.append(cssEl)}
 cssEl.textContent=studioState.customCss||"";
}

function renderStudioPanel(){
 const tabs=[
  ["colors","Цвета"],["glass","Стекло"],["sounds","Звуки"],["text","Текст"],["css","CSS и обои"]
 ];
 const tabBar=`<div class="stTabs">${tabs.map(([id,lbl])=>`<button type="button" class="stTab${studioTab===id?" active":""}" data-st-tab="${id}">${lbl}</button>`).join("")}</div>`;
 let body="";
 if(studioTab==="colors"){
  const curMap=studioColorMode==="game"?(studioState.gameColors||{}):(studioState.normalColors||{});
  body=
   `<div class="stTabs" style="margin-bottom:8px">`+
   `<button type="button" class="stTab${studioColorMode==="normal"?" active":""}" data-st-cmode="normal">Обычный режим</button>`+
   `<button type="button" class="stTab${studioColorMode==="game"?" active":""}" data-st-cmode="game">Game режим</button></div>`+
   `<div class="stColorGrid">`+
   STUDIO_VARS.map(([k,lbl])=>`<label class="stColorCell"><span>${lbl}</span><input type="color" data-st-var="${k}" value="${esc(curMap[k]||"#8774e1")}"></label>`).join("")+
   `</div>`+
   `<div class="updActionsRow"><button type="button" class="secondary" data-st-act="presetSave">Сохранить пресет</button>`+
   `<button type="button" class="secondary" data-st-act="presetImport">Импорт .klvtheme</button>`+
   `<button type="button" class="secondary" data-st-act="presetExport">Экспорт</button></div>`;
 }else if(studioTab==="glass"){
  const slider=(key,lbl,min,max,val,unit)=>`<label class="stSlider"><div class="stSliderHead"><span>${lbl}</span><b>${val}${unit}</b></div><input type="range" min="${min}" max="${max}" value="${val}" data-st-range="${key}"></label>`;
  body=
   slider("glassBlur","Размытие стекла",0,40,studioState.glassBlur,"px")+
   slider("panelOpacity","Непрозрачность панелей",35,100,studioState.panelOpacity,"%")+
   slider("borderRadius","Скругление углов",0,24,studioState.borderRadius,"px")+
   `<label class="fieldLabel">Скорость анимаций<select class="field" data-st-sel="animSpeed">`+
   [0,0.5,0.75,1,1.5,2].map(v=>`<option value="${v}" ${studioState.animSpeed==v?"selected":""}>${v===0?"Выкл (0x)":v+"x"}</option>`).join("")+
   `</select></label>`+
   `<label class="fieldLabel">Плавность (easing)<select class="field" data-st-sel="easing">`+
   [["smooth","Плавная"],["spring","Пружина"],["sharp","Резкая"],["linear","Линейная"]].map(([k,n])=>`<option value="${k}" ${studioState.easing===k?"selected":""}>${n}</option>`).join("")+
   `</select></label>`;
 }else if(studioTab==="sounds"){
  const evs=[["click","Клик"],["tab","Вкладка"],["download","Загрузка"],["notify","Уведомление"],["game","Game-режим"]];
  body=
   `<label class="fieldLabel">Набор звуков<select class="field" data-st-sel="soundPack">`+
   [["off","Выкл"],["minimal","Минимал"],["mech","Механика"],["synth","Синт"],["scifi","Сай-фай"]].map(([k,n])=>`<option value="${k}" ${studioState.soundPack===k?"selected":""}>${n}</option>`).join("")+
   `</select></label>`+
   `<label class="stSlider"><div class="stSliderHead"><span>Громкость</span><b>${studioState.masterVolume}%</b></div><input type="range" min="0" max="100" value="${studioState.masterVolume}" data-st-range="masterVolume"></label>`+
   evs.map(([k,lbl])=>`<div class="sbItemRow"><span class="trim">${lbl}</span><button type="button" data-st-snd-test="${k}" title="Тест">▶</button><button type="button" data-st-snd-up="${k}" title="Загрузить свой (.wav/.mp3/.ogg)">↑</button></div>`).join("");
 }else if(studioTab==="text"){
  body=
   `<label class="fieldLabel">Шрифт интерфейса<select class="field" data-st-sel="fontFamily">`+
   [["Manrope","Manrope (по умолчанию)"],["Segoe UI","Segoe UI"],["Inter","Inter"],["Consolas","Consolas (Mono)"],["CustomUserFont",studioState.customFontName||"Свой шрифт"]].map(([k,n])=>`<option value="${k}" ${studioState.fontFamily===k?"selected":""}>${esc(n)}</option>`).join("")+
   `</select></label>`+
   `<button type="button" class="secondary" data-st-act="uploadFont" style="margin-bottom:10px">Загрузить .ttf / .otf / .woff2…</button>`+
   `<label class="stSlider"><div class="stSliderHead"><span>Масштаб UI</span><b>${studioState.uiScale}%</b></div><input type="range" min="85" max="125" value="${studioState.uiScale}" data-st-range="uiScale"></label>`+
   `<label class="fieldLabel">Название бренда<input class="field" data-st-txt="brandTitle" placeholder="Клевер" value="${esc(studioState.brandTitle||"")}"></label>`+
   `<label class="fieldLabel">Подсказка поиска<input class="field" data-st-txt="searchPlaceholder" placeholder="Поиск или адрес сайта" value="${esc(studioState.searchPlaceholder||"")}"></label>`+
   `<label class="fieldLabel">Приветствие на новой вкладке<input class="field" data-st-txt="greetingSubtitle" placeholder="" value="${esc(studioState.greetingSubtitle||"")}"></label>`;
 }else{
  const slider=(key,lbl,min,max,val,unit)=>`<label class="stSlider"><div class="stSliderHead"><span>${lbl}</span><b>${val}${unit}</b></div><input type="range" min="${min}" max="${max}" value="${val}" data-st-range="${key}"></label>`;
  body=
   slider("wpBrightness","Яркость обоев",30,180,studioState.wpBrightness,"%")+
   slider("wpContrast","Контраст обоев",50,180,studioState.wpContrast,"%")+
   slider("wpSaturate","Насыщенность обоев",0,220,studioState.wpSaturate,"%")+
   slider("wpBlur","Размытие обоев",0,30,studioState.wpBlur,"px")+
   slider("wpVignette","Виньетка обоев",0,90,studioState.wpVignette,"%")+
   `<label class="fieldLabel">Свой CSS<textarea id="stCssInput" class="stCssArea" placeholder="/* Любой CSS для интерфейса */">${esc(studioState.customCss||"")}</textarea></label>`+
   `<div class="updActionsRow"><button type="button" class="primary" data-st-act="applyCss">Применить CSS</button><button type="button" class="secondary" data-st-act="clearCss">Сбросить CSS</button></div>`;
 }
 content.innerHTML=tabBar+body+
  `<button type="button" class="secondary" data-st-act="resetAll" style="margin-top:14px;width:100%">${studioResetArmed?"Точно сбросить всю Студию?":"Сбросить всё"}</button>`;
}

function saveStudioPatch(){
 send("studio",{action:"patch",data:studioState});
}

// === 2. Address-Bar Translator Popover ===
function ensureTransPopover(){
 let pop=document.getElementById("transPopover");
 if(pop)return pop;
 pop=document.createElement("div");
 pop.id="transPopover";
 pop.hidden=true;
 const opts=(sel,incAuto)=>TRANS_LANGS.filter(([c])=>incAuto||c!=="auto").map(([c,n])=>`<option value="${c}" ${sel===c?"selected":""}>${n}</option>`).join("");
 pop.innerHTML=
  `<div class="trHead"><strong>${icon("translate")}Переводчик</strong><button type="button" class="updCloseBtn" data-tr-close="1" title="Закрыть">${icon("x")}</button></div>`+
  `<div class="trLangRow"><select id="trSl">${opts(transState.sl,true)}</select><button type="button" class="trSwapBtn" data-tr-swap="1" title="Поменять местами">⇄</button><select id="trTl">${opts(transState.tl,false)}</select></div>`+
  `<button type="button" class="row shieldToggle" data-tr-page="1" role="switch" aria-checked="${!!transState.enabled}">Переводить всю страницу<i></i></button>`+
  `<button type="button" class="row shieldToggle" data-tr-imgs="1" role="switch" aria-checked="${!!transState.images}">Переводить текст на картинках<i></i></button>`+
  `<div id="trNote" class="muted" style="font-size:11px;margin:4px 0 10px"></div>`+
  `<textarea id="trQuickIn" class="trBox" placeholder="Введите или вставьте фразу (например, из игры)…"></textarea>`+
  `<div id="trQuickOut" class="trOut">Перевод появится здесь</div>`+
  `<div class="trMeta"><span id="trDetected">Автоопределение</span><button type="button" class="secondary" style="width:auto!important;padding:3px 10px;font-size:11px" data-tr-copy="1">Копировать</button></div>`+
  `<div id="trHistList" class="trHist"></div>`;
 document.body.append(pop);
 pop.querySelector("#trQuickIn").addEventListener("input",e=>{
  clearTimeout(transDebounce);
  const val=e.target.value.trim();
  if(!val){document.getElementById("trQuickOut").textContent="Перевод появится здесь";return}
  transDebounce=setTimeout(()=>{
   send("translate",{action:"quick",text:val,sl:document.getElementById("trSl")?.value||"auto",tl:document.getElementById("trTl")?.value||"ru"});
  },250);
 });
 pop.addEventListener("keydown",e=>{
  if(e.key==="Escape"){
   e.stopPropagation();
   pop.hidden=true;
   send("shell-overlay",{id:"#transPopover",open:false});
  }
 });
 return pop;
}
function updateTranslatorPopoverStatus(){
 const pop=document.getElementById("transPopover");
 if(!pop)return;
 pop.querySelector('[data-tr-page]')?.setAttribute("aria-checked",!!transState.enabled);
 pop.querySelector('[data-tr-imgs]')?.setAttribute("aria-checked",!!transState.images);
 const note=document.getElementById("trNote");
 if(note)note.textContent=transState.note||"";
}
function renderTransHistory(){
 const h=document.getElementById("trHistList");
 if(!h)return;
 h.innerHTML=transHist.map(line=>`<div class="trHistItem" title="${esc(line)}">${esc(line)}</div>`).join("");
}
function toggleTranslatorPopover(){
 const pop=ensureTransPopover();
 const willOpen=pop.hidden;
 pop.hidden=!willOpen;
 if(willOpen){
  send("translate",{action:"status"});
  setTimeout(()=>document.getElementById("trQuickIn")?.focus(),30);
 }
}

// === 3. Smart Search Autocomplete Dropdown ===
function ensureSmartDropdown(){
 let dd=document.getElementById("smartDrop");
 if(dd)return dd;
 dd=document.createElement("div");
 dd.id="smartDrop";
 dd.hidden=true;
 document.body.append(dd);
 return dd;
}
function renderSmartDropdown(){
 const dd=ensureSmartDropdown();
 const inp=document.getElementById(smartState.target==="search"?"search":"address");
 if(!inp||document.activeElement!==inp||!smartState.items.length){
  dd.hidden=true;
  try { send("quickMenu", { action: "hide" }); } catch {}
  return;
 }
 const r=inp.getBoundingClientRect();
 dd.style.left=Math.round(r.left)+"px";
 dd.style.top=Math.round(r.bottom+6)+"px";
 const ddW=Math.max(260,Math.round(r.width));
 if(document.body.classList.contains("klv-site-active")){
  dd.hidden=true;
  try {
   send("quickMenu", {
    action: "show",
    kind: "smartDrop",
    x: r.left,
    y: r.bottom + 6,
    w: ddW,
    items: smartState.items.slice(0, 10).map(it => ({ title: it.title || "", sub: it.sub || "" }))
   });
  } catch {}
  return;
 }
 dd.style.width=ddW+"px";
 dd.innerHTML=smartState.items.map((it,i)=>{
  const act=i===smartState.activeIdx?" active":"";
  const ico=it.kind==="color"
   ?`<span class="ssIco"><span class="ssSwatch" style="background:${esc(it.color)}"></span></span>`
   :`<span class="ssIco">${icon(it.kind==="tab"?"layers":it.kind==="history"?"history":it.kind==="math"?"zap":it.kind==="cmd"?"sparkles":"search")}</span>`;
  return `<button type="button" class="ssRow ${esc(it.kind)}${act}" data-ss-idx="${i}">${ico}<span class="ssTxt"><b>${esc(it.title)}</b><small>${esc(it.sub||"")}</small></span></button>`;
 }).join("");
 dd.hidden=false;
}
function activateSmartItem(it){
 if(!it)return;
 const dd=document.getElementById("smartDrop");if(dd)dd.hidden=true;
 if(it.kind==="math"||it.kind==="color"){send("v30",{action:"copyText",text:it.value});return}
 if(it.kind==="tab"&&it.tabId){send("select",it.tabId);return}
 if(it.kind==="cmd"){
  if(it.value.startsWith("panel:"))show(it.value.slice(6));
  else if(it.value==="v31:translator")toggleTranslatorPopover();
  else if(it.value==="action:resetVisuals")send("adaptiveTheme",{resetVisuals:true});
  else if(it.value==="action:toggleCalm")window.kleverCalm?.toggle();
  else if(it.value==="studio301:shaders")window.kleverShaders?.open();
  else if(it.value.startsWith("studio301:"))window.kleverV301?.openStudio(it.value.slice(10));
  else if(it.value.startsWith("defaultBrowser:"))send("defaultBrowser",{action:it.value.slice(15)});
  else if(it.value.startsWith("power:"))send("power",{action:it.value.slice(6)});
  return;
 }
 if(it.kind==="url"||it.kind==="history"){send("open",it.value);return}
 const q=it.value||"";
 const inp=document.getElementById(smartState.target==="search"?"search":"address");
 if(inp){inp.value=q;inp.form?.requestSubmit?.()}
}

function attachSmartSearch(inputId,target){
 const inp=document.getElementById(inputId);
 if(!inp||inp.dataset.smartBound)return;
 inp.dataset.smartBound="1";
 inp.addEventListener("input",()=>{
  clearTimeout(smartDebounce);
  const q=inp.value.trim();
  if(!q){const dd=document.getElementById("smartDrop");if(dd)dd.hidden=true;return}
  smartDebounce=setTimeout(()=>send("smartSearch",{query:q,target}),120);
 });
 inp.addEventListener("keydown",e=>{
  const dd=document.getElementById("smartDrop");
  if(!dd||dd.hidden||!smartState.items.length)return;
  if(e.key==="ArrowDown"){e.preventDefault();smartState.activeIdx=(smartState.activeIdx+1)%smartState.items.length;renderSmartDropdown()}
  else if(e.key==="ArrowUp"){e.preventDefault();smartState.activeIdx=(smartState.activeIdx-1+smartState.items.length)%smartState.items.length;renderSmartDropdown()}
  else if(e.key==="Tab"){
   const it=smartState.items[Math.max(0,smartState.activeIdx)];
   if(it){e.preventDefault();inp.value=it.value||it.title}
  }else if(e.key==="Enter"&&smartState.activeIdx>=0){
   e.preventDefault();activateSmartItem(smartState.items[smartState.activeIdx]);
  }else if(e.key==="Escape"){dd.hidden=true}
 });
 inp.addEventListener("blur",()=>setTimeout(()=>{const dd=document.getElementById("smartDrop");if(dd)dd.hidden=true},160));
}

// === Inject Translate button right next to QR button + Studio link ===
function injectV31Chrome(){
 const qrBtn=document.querySelector('[data-go="qr"]');
 if(qrBtn&&!document.getElementById("transRailBtn")){
  const tb=document.createElement("button");
  tb.type="button";tb.id="transRailBtn";tb.className="sys";
  tb.title="Переводчик · Ctrl+Shift+Y";
  tb.innerHTML=icon("translate");
  tb.onclick=toggleTranslatorPopover;
  qrBtn.parentNode.insertBefore(tb,qrBtn);
 }
 attachSmartSearch("address","address");
 attachSmartSearch("search","search");
 send("studio",{action:"get"});
}
setTimeout(injectV31Chrome,380);

// Hook render() for Studio panel & Appearance button
const _prevRenderV30=typeof render==="function"?render:null;
if(_prevRenderV30){
 render=function(){
  if(panel==="studio"){$("h2").textContent=titles.studio;renderStudioPanel();return}
  _prevRenderV30();
  if((panel==="theme"||panel==="settings")&&!document.getElementById("openStudioBtn")){
   const btn=document.createElement("button");
   btn.type="button";btn.id="openStudioBtn";btn.className="row";
   btn.dataset.go="studio";
   btn.innerHTML=icon("sparkles")+"Студия кастомизации";
   content.prepend(btn);
  }
 };
}

document.addEventListener("click",e=>{
 const b=e.target.closest?.("button");
 if(!b)return;
 if(b.dataset.stTab){studioTab=b.dataset.stTab;renderStudioPanel()}
 else if(b.dataset.stCmode){studioColorMode=b.dataset.stCmode;renderStudioPanel()}
 else if(b.dataset.stAct){
  const act=b.dataset.stAct;
  if(act==="applyCss"){studioState.customCss=document.getElementById("stCssInput")?.value||"";applyStudioToDom();saveStudioPatch();toast("CSS применён")}
  else if(act==="clearCss"){studioState.customCss="";applyStudioToDom();saveStudioPatch();renderStudioPanel()}
  else if(act==="presetSave"){const nm=prompt("Название пресета темы:","Моя тема");if(nm)send("studio",{action:"presetSave",name:nm})}
  else if(act==="presetImport")send("studio",{action:"presetImport"});
  else if(act==="presetExport")send("studio",{action:"presetExport",id:""});
  else if(act==="uploadFont")send("studio",{action:"uploadFont"});
  else if(act==="resetAll"){
   if(!studioResetArmed){studioResetArmed=true;renderStudioPanel();return}
   studioResetArmed=false;send("studio",{action:"resetAll"});
  }
 }else if(b.dataset.stSndUp){send("studio",{action:"uploadSound",eventKey:b.dataset.stSndUp})}
 else if(b.dataset.stSndTest){
  const u=studioSoundUrls[b.dataset.stSndTest];
  if(u){try{const a=new Audio(u);a.volume=(studioState.masterVolume||60)/100;a.play().catch(()=>{})}catch{}}
  else if(typeof playSfx==="function")playSfx(b.dataset.stSndTest==="tab"?"tab":"toggle");
 }else if(b.dataset.trClose){const pop=document.getElementById("transPopover");if(pop){pop.hidden=true;send("shell-overlay",{id:"#transPopover",open:false});}}
 else if(b.dataset.trSwap){
  const sl=document.getElementById("trSl"),tl=document.getElementById("trTl");
  if(sl&&tl&&sl.value!=="auto"){const tmp=sl.value;sl.value=tl.value;tl.value=tmp}
 }else if(b.dataset.trPage){
  const next=!transState.enabled;
  transState.enabled=next;
  send("translate",{action:"pageToggle",enabled:next,images:transState.images,sl:document.getElementById("trSl")?.value||"auto",tl:document.getElementById("trTl")?.value||"ru"});
 }else if(b.dataset.trImgs){
  const next=!transState.images;
  transState.images=next;
  updateTranslatorPopoverStatus();
  if(transState.enabled)send("translate",{action:"pageToggle",enabled:true,images:next,sl:document.getElementById("trSl")?.value||"auto",tl:document.getElementById("trTl")?.value||"ru"});
 }else if(b.dataset.trCopy){
  const txt=document.getElementById("trQuickOut")?.textContent||"";
  if(txt)send("v30",{action:"copyText",text:txt});
 }else if(b.dataset.ssIdx!=null){
  activateSmartItem(smartState.items[Number(b.dataset.ssIdx)]);
 }
});
document.addEventListener("input",e=>{
 const el=e.target;
 if(el.dataset?.stVar){
  const target=studioColorMode==="game"?(studioState.gameColors||(studioState.gameColors={})):(studioState.normalColors||(studioState.normalColors={}));
  target[el.dataset.stVar]=el.value;
  applyStudioToDom();
  saveStudioPatch();
 }else if(el.dataset?.stRange){
  studioState[el.dataset.stRange]=Number(el.value);
  applyStudioToDom();
  saveStudioPatch();
 }else if(el.dataset?.stTxt){
  studioState[el.dataset.stTxt]=el.value;
  applyStudioToDom();
  saveStudioPatch();
 }
});
document.addEventListener("change",e=>{
 const el=e.target;
 if(el.dataset?.stSel){
  studioState[el.dataset.stSel]=el.dataset.stSel==="animSpeed"?Number(el.value):el.value;
  applyStudioToDom();
  saveStudioPatch();
 }
});
document.addEventListener("keydown",e=>{
 if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==="y"){e.preventDefault();toggleTranslatorPopover()}
 if(e.key==="Escape"){
  const pop=document.getElementById("transPopover");
  if(pop&&!pop.hidden)pop.hidden=true;
 }
});

// ===== v1.0.31: Intelligent Dark Mode + Smooth Video Playback UI =====
(function(){
  let _darkState = {enabled:false,brightness:96,contrast:98,tint:"warm",excluded:false,host:""};
  let _vidState = {mode:"auto",codec:"auto",maxRes:0,autoStepDown:true,gpuLayer:true};

  function sendRaw(obj){try{window.chrome?.webview?.postMessage(obj);}catch{}}
  window.__klvV31ExtraRecv = function(m){
    if(m.videoHeavy!==undefined){
      document.body.classList.toggle("klv-video-heavy", !!m.videoHeavy);
    }
    if(m.darkState){
      _darkState = Object.assign(_darkState, m.darkState);
      syncDarkUI();
    }
    if(m.videoPerfState){
      _vidState = Object.assign(_vidState, m.videoPerfState);
      syncVidUI();
    }
  };

  function syncDarkUI(){
    const en = document.getElementById("v31DarkEn");
    const br = document.getElementById("v31DarkBr");
    const ct = document.getElementById("v31DarkCt");
    const tn = document.getElementById("v31DarkTint");
    const ex = document.getElementById("v31DarkExcl");
    if(en) en.checked = !!_darkState.enabled;
    if(br) br.value = String(_darkState.brightness ?? 96);
    if(ct) ct.value = String(_darkState.contrast ?? 98);
    if(tn) tn.value = _darkState.tint || "warm";
    if(ex) ex.textContent = _darkState.excluded ? "Включить на этом сайте" : "Исключить этот сайт";
  }

  function syncVidUI(){
    const md = document.getElementById("v31VidMode");
    const cd = document.getElementById("v31VidCodec");
    const rs = document.getElementById("v31VidRes");
    const sd = document.getElementById("v31VidStep");
    const gl = document.getElementById("v31VidGpu");
    const pill = document.getElementById("v31MiniSmooth");
    if(md) md.value = _vidState.mode || "auto";
    if(cd) cd.value = _vidState.codec || "auto";
    if(rs) rs.value = String(_vidState.maxRes ?? 0);
    if(sd) sd.checked = !!_vidState.autoStepDown;
    if(gl) gl.checked = !!_vidState.gpuLayer;
    if(pill) pill.classList.toggle("on", _vidState.mode !== "off");
  }

  function pushDark(){
    const en = document.getElementById("v31DarkEn");
    const br = document.getElementById("v31DarkBr");
    const ct = document.getElementById("v31DarkCt");
    const tn = document.getElementById("v31DarkTint");
    sendRaw({darkMode:{
      action:"set",
      enabled: en ? en.checked : _darkState.enabled,
      brightness: br ? +br.value : _darkState.brightness,
      contrast: ct ? +ct.value : _darkState.contrast,
      tint: tn ? tn.value : _darkState.tint
    }});
  }

  function pushVid(){
    const md = document.getElementById("v31VidMode");
    const cd = document.getElementById("v31VidCodec");
    const rs = document.getElementById("v31VidRes");
    const sd = document.getElementById("v31VidStep");
    const gl = document.getElementById("v31VidGpu");
    sendRaw({videoPerf:{
      action:"set",
      mode: md ? md.value : _vidState.mode,
      codec: cd ? cd.value : _vidState.codec,
      maxRes: rs ? +rs.value : _vidState.maxRes,
      autoStepDown: sd ? sd.checked : _vidState.autoStepDown,
      gpuLayer: gl ? gl.checked : _vidState.gpuLayer
    }});
  }

  function mountSettingsCards(){
    const host = document.querySelector("#settingsPanel .panel-body, #settings .panel-body, #settingsPanel, #settings");
    if(!host || document.getElementById("v31DarkCard")) return;
    const wrap = document.createElement("div");
    wrap.id = "v31DarkCard";
    wrap.innerHTML =
      '<div class="v31-section"><h4>Умный тёмный режим сайтов</h4>' +
      '<label class="row"><input type="checkbox" id="v31DarkEn"> <span>Автозатемнение светлых сайтов</span></label>' +
      '<label class="row"><span>Яркость</span><input type="range" id="v31DarkBr" min="70" max="120" value="96"></label>' +
      '<label class="row"><span>Контраст</span><input type="range" id="v31DarkCt" min="70" max="130" value="98"></label>' +
      '<label class="row"><span>Оттенок</span><select id="v31DarkTint"><option value="warm">Тёплый</option><option value="neutral">Нейтральный</option><option value="cool">Холодный</option></select></label>' +
      '<button type="button" id="v31DarkExcl" class="v31-mini-pill">Исключить этот сайт</button>' +
      '<div class="v31-note">Уже тёмные сайты определяются по яркости фона и не инвертируются. Медиа защищены от двойной инверсии.</div></div>' +
      '<div class="v31-section" id="v31VidCard" title="На слабых видеокартах H.264 и автоснижение убирают фризы; аппаратное 4K зависит от возможностей GPU/CPU."><h4>Видео и производительность</h4>' +
      '<label class="row"><span>Плавное видео (слабый ПК)</span><select id="v31VidMode"><option value="auto">Авто</option><option value="on">Вкл</option><option value="off">Выкл</option></select></label>' +
      '<label class="row"><span>Предпочтительный кодек</span><select id="v31VidCodec"><option value="auto">Авто</option><option value="h264">H.264 (лёгкий для слабых ПК)</option></select></label>' +
      '<label class="row"><span>Макс. разрешение</span><select id="v31VidRes"><option value="0">Без лимита (4K)</option><option value="1440">1440p</option><option value="1080">1080p</option><option value="720">720p</option></select></label>' +
      '<label class="row"><input type="checkbox" id="v31VidStep" checked> <span>Автоснижение при просадках кадров</span></label>' +
      '<label class="row"><input type="checkbox" id="v31VidGpu" checked> <span>GPU-слой для видео</span></label>' +
      '<div class="v31-note">На слабых видеокартах H.264 и автоснижение убирают фризы; аппаратное 4K зависит от возможностей GPU/CPU.</div></div>';
    host.appendChild(wrap);
    ["v31DarkEn","v31DarkBr","v31DarkCt","v31DarkTint"].forEach(id=>{
      const el = document.getElementById(id); if(el) el.addEventListener("change", pushDark);
    });
    const ex = document.getElementById("v31DarkExcl");
    if(ex) ex.addEventListener("click", ()=>sendRaw({darkMode:{action:"toggleSite"}}));
    ["v31VidMode","v31VidCodec","v31VidRes","v31VidStep","v31VidGpu"].forEach(id=>{
      const el = document.getElementById(id); if(el) el.addEventListener("change", pushVid);
    });
    sendRaw({darkMode:{action:"get"}});
    sendRaw({videoPerf:{action:"get"}});
  }

  function mountMiniPlayerPill(){
    const mp = document.querySelector("#v27MiniPlayer .v27-mp-eq, #v27MiniPlayer, .mini-player");
    if(!mp || document.getElementById("v31MiniSmooth")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "v31MiniSmooth";
    btn.className = "v31-mini-pill";
    btn.textContent = "Плавное видео";
    btn.title = "Переключить режим плавного видео (слабый ПК)";
    btn.addEventListener("click", ()=>{
      const next = _vidState.mode === "off" ? "on" : "off";
      _vidState.mode = next;
      syncVidUI();
      sendRaw({videoPerf:{action:"set", mode:next}});
    });
    mp.appendChild(btn);
  }

  setTimeout(()=>{ mountSettingsCards(); mountMiniPlayerPill(); }, 800);
  let _v31ObsT=0; const obs = new MutationObserver(()=>{ if(document.hidden||_v31ObsT)return; _v31ObsT=setTimeout(()=>{ _v31ObsT=0; mountSettingsCards(); mountMiniPlayerPill(); },350); });
  obs.observe(document.documentElement, {childList:true, subtree:true});
})();
