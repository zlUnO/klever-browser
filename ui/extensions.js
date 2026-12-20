"use strict";

Object.assign(titles,{extensions:"Расширения"});

let extState={
 items:[],
 status:"",
 error:"",
 busy:false
};

let storePrompt=null;
let cookieImportStatus="";

let extFilter="all";
let extSearch="";
let extDraft="";
let extDraftChanged=false;
let extRemoveId="";
let extRemoveTimer=0;

const extExpanded=new Set();

const extSources={
 chrome:"Chrome",
 firefox:"Firefox (.xpi)",
 local:"Локальное"
};

const extCatalogs={
 chrome:"https://chromewebstore.google.com/",
 firefox:"https://addons.mozilla.org/ru/firefox/"
};

const extEsc=value=>String(value??"")
 .replace(/&/g,"&amp;")
 .replace(/</g,"&lt;")
 .replace(/>/g,"&gt;")
 .replace(/"/g,"&quot;")
 .replace(/'/g,"&#39;");

const extNormalize=value=>String(value??"")
 .toLocaleLowerCase("ru")
 .replace(/ё/g,"е")
 .replace(/\s+/g," ")
 .trim();

const extArray=value=>Array.isArray(value)?value:[];

const extFind=id=>
 extState.items.find(item=>String(item.id)===String(id));

function extPlural(n,one,few,many){
 const last=n%10;
 const tens=n%100;

 if(tens>=11&&tens<=14)return many;
 if(last===1)return one;
 if(last>=2&&last<=4)return few;

 return many;
}

function extGlyph(item){
 if(!item.icon)return icon("puzzle");

 return `<img
  src="${extEsc(item.icon)}"
  alt=""
  draggable="false"
  decoding="async"
  referrerpolicy="no-referrer"
  data-ext-icon="1">`;
}

/* Запасная иконка */

document.addEventListener("error",event=>{
 const img=event.target;

 if(!img.matches?.("img[data-ext-icon]"))return;

 img.outerHTML=icon("puzzle");
},true);


/* Предложение установки из магазина */

function updateStorePrompt(){
 let bar=$("#storePrompt");

 if(!storePrompt||!storePrompt.url||!tab.url){
  if(bar&&!bar.hidden){
   bar.hidden=true;
   layout();
  }

  return;
 }

 if(!bar){
  const header=$("header");
  if(!header)return;

  bar=document.createElement("div");
  bar.id="storePrompt";
  bar.setAttribute("role","region");
  bar.setAttribute("aria-label","Установка расширения");

  header.append(bar);
 }

 const firefox=["firefox","firefox-xpi"].includes(
  storePrompt.store
 );

 const label=firefox
  ?"Найдено дополнение Firefox · Бета"
  :"Найдено расширение Chrome Web Store";

 const busy=extState.busy;

 const key=JSON.stringify([
  storePrompt.url,
  storePrompt.store,
  busy
 ]);

 const changed=bar.dataset.key!==key;
 const wasHidden=bar.hidden;

 if(changed){
  bar.dataset.key=key;

  bar.innerHTML=`
   ${icon("puzzle")}

   <span class="trim" title="${extEsc(label)}">
    ${extEsc(label)}
   </span>

   <button type="button"
    class="primary"
    data-ext-install-current="1"
    ${busy?"disabled":""}>
    ${busy?"Установка…":"Установить"}
   </button>

   <button type="button"
    class="sys"
    data-ext-dismiss="1"
    title="Скрыть"
    aria-label="Скрыть предложение установки">
    ${icon("x")}
   </button>
  `;
 }

 bar.hidden=false;

 if(changed||wasHidden)layout();
}


/* Закреплённые расширения */

let extPinnedKey="";

function renderPinnedExtensions(){
 const bar=$("#pinnedExts");

 if(!bar)return;

 const pinned=extState.items.filter(
  item=>item.enabled&&item.pinned
 );

 const key=JSON.stringify(pinned.map(item=>[
  item.id,
  item.name,
  item.icon,
  item.hasPopup,
  item.hasOptions
 ]));

 if(!pinned.length){
  extPinnedKey=key;
  bar.replaceChildren();
  bar.hidden=true;
  return;
 }

 if(
  key===extPinnedKey&&
  bar.childElementCount===pinned.length
 ){
  bar.hidden=false;
  return;
 }

 extPinnedKey=key;

 const scroll=bar.scrollLeft;

 const focused=document.activeElement
  ?.closest?.("[data-ext-pinned-click]")
  ?.dataset.extPinnedClick;

 bar.innerHTML=pinned.map(item=>{
  const name=String(item.name||"Расширение");

  const hint=item.hasPopup
   ?`${name} — открыть`
   :item.hasOptions
    ?`${name} — настройки`
    :`${name} — управление`;

  return `
   <button type="button"
    class="extPinBtn"
    data-ext-pinned-click="${extEsc(item.id)}"
    title="${extEsc(hint)}"
    aria-label="${extEsc(hint)}">
    ${extGlyph(item)}
   </button>
  `;
 }).join("");

 bar.hidden=false;
 bar.scrollLeft=scroll;

 if(focused){
  for(const button of bar.children){
   if(button.dataset.extPinnedClick===focused){
    button.focus({preventScroll:true});
    break;
   }
  }
 }
}

/* Горизонтальная прокрутка закреплённых расширений */

document.addEventListener("wheel",event=>{
 const bar=event.target.closest?.("#pinnedExts");

 if(!bar||bar.scrollWidth<=bar.clientWidth)return;
 if(event.ctrlKey||event.metaKey)return;
 if(Math.abs(event.deltaX)>Math.abs(event.deltaY))return;

 const previous=bar.scrollLeft;

 bar.scrollLeft+=event.deltaY;

 if(previous!==bar.scrollLeft){
  event.preventDefault();
 }
},{passive:false});


/* Получение состояния */

function receiveExtensions(data){
 if(!data||typeof data!=="object")return;

 const busy=!!data.busy;

 const incoming=Array.isArray(data.items)
  ?data.items.filter(item=>item&&item.id!=null)
  :null;

 const items=busy&&extState.items.length
  ?extState.items
  :incoming??extState.items;

 extState={
  items,
  busy,
  status:String(data.status||""),
  error:String(data.error||"")
 };

 if(!busy){
  const activeIds=new Set(
   items.map(item=>String(item.id))
  );

  for(const id of extExpanded){
   if(!activeIds.has(id))extExpanded.delete(id);
  }

  if(extRemoveId&&!activeIds.has(extRemoveId)){
   extCancelRemoval();
  }
 }

 renderPinnedExtensions();

 if(storePrompt)updateStorePrompt();

 if(panel==="extensions"){
  renderExtensions();
 }
}

function receiveCookieImport(data){
 cookieImportStatus=String(data?.message||"");

 if(panel==="settings"||panel==="extensions"){
  const note=$("#cookieImportStatus");

  if(note)note.textContent=cookieImportStatus;
 }
}


/* Совместимость и информация */

function extCompatibility(item){
 switch(item.compatibility){
  case "warning":
   return '<span class="extBadge warn">Бета</span>';

  case "error":
  case "incompatible":
   return '<span class="extBadge err">Несовместимо</span>';

  case "unknown":
   return '<span class="extBadge warn">Не проверено</span>';

  default:
   return '<span class="extBadge ok">Совместимо</span>';
 }
}

function extDetails(item){
 const permissions=[
  ...new Set(
   extArray(item.permissions)
    .filter(Boolean)
    .map(String)
  )
 ];

 const id=String(item.id);

 const row=(label,value)=>`
  <div class="extMetaRow">
   <span>${extEsc(label)}</span>
   <b>${extEsc(value)}</b>
  </div>
 `;

 const source=extSources[item.source]||"Локальное";

 return `
  <details class="extDetails"
   data-ext-details="${extEsc(id)}"
   ${extExpanded.has(id)?"open":""}>

   <summary>Подробнее</summary>

   <div class="extDetailsBody">
    ${item.description
     ?`<p class="extDesc">${extEsc(item.description)}</p>`
     :""}

    ${row("Источник",source)}

    ${item.version
     ?row("Версия",item.version)
     :""}

    ${item.manifestVersion
     ?row("Manifest","v"+item.manifestVersion)
     :""}

    ${row("Состояние",item.enabled?"Включено":"Выключено")}

    ${row("Закреплено",item.pinned?"Да":"Нет")}

    ${row("ID",id)}

    ${permissions.length?`
     <div class="extPermWrap">
      <span class="extPermTitle">
       Разрешения (${permissions.length})
      </span>

      <div class="extPermList">
       ${permissions.map(permission=>
        `<span class="extPermTag">${extEsc(permission)}</span>`
       ).join("")}
      </div>
     </div>
    `:""}
   </div>
  </details>
 `;
}


/* Карточка расширения */

function extCard(item){
 const id=String(item.id);
 const safeId=extEsc(id);

 const name=extEsc(item.name||"Без названия");

 const source=extEsc(
  extSources[item.source]||"Локальное"
 );

 const version=item.version
  ?`<span class="extVer">v${extEsc(item.version)}</span>`
  :"";

 const enabled=!!item.enabled;
 const pinned=!!item.pinned;

 const disabled=extState.busy?"disabled":"";

 const action=(key,glyph,label,hint,extra="")=>`
  <button type="button"
   class="extActionBtn ${extra}"
   data-ext-${key}="${safeId}"
   title="${extEsc(hint)}"
   ${key==="pin"?`aria-pressed="${pinned}"`:""}
   ${disabled}>
   ${icon(glyph)}
   <span>${label}</span>
  </button>
 `;

 const actions=[];

 if(enabled&&item.hasPopup){
  actions.push(action(
   "popup","puzzle","Открыть",
   "Открыть окно расширения","primaryish"
  ));
 }

 if(enabled&&item.hasOptions){
  actions.push(action(
   "options","settings","Настройки",
   "Настройки расширения"
  ));
 }

 actions.push(action(
  "pin",
  "pin",
  pinned?"Открепить":"Закрепить",
  pinned?"Убрать с панели инструментов":"Закрепить на панели инструментов",
  pinned?"active":""
 ));

 const notes=extArray(item.notes)
  .filter(Boolean)
  .map(note=>`<li>${extEsc(note)}</li>`)
  .join("");

 const confirming=extRemoveId===id;

 const toggleLabel=enabled?"Выключить":"Включить";

 return `
  <div class="extCard" data-ext-card="${safeId}">

   <div class="extTop">
    <i>${extGlyph(item)}</i>

    <div class="trim">
     <b title="${name}">${name}</b>

     <small>
      ${source}
      ${version}
      ${extCompatibility(item)}
     </small>
    </div>

    <button type="button"
     class="extSwitch"
     role="switch"
     aria-checked="${enabled}"
     data-ext-toggle="${safeId}"
     title="${toggleLabel}"
     aria-label="${toggleLabel}: ${name}"
     ${disabled}>
     <i></i>
    </button>

    <button type="button"
     class="extDel"
     data-ext-remove="${safeId}"
     title="Удалить расширение"
     aria-label="Удалить: ${name}"
     ${disabled}>
     ${icon("x")}
    </button>
   </div>

   <div class="extActionBar">
    ${actions.join("")}
   </div>

   ${confirming?`
    <div class="extStatus warn" role="alert">
     ${icon("x")}
     <span>Удалить расширение «${name}»?</span>
    </div>

    <div class="extRow2">
     <button type="button"
      class="secondary warn"
      data-ext-confirm-remove="${safeId}"
      ${disabled}>
      Удалить
     </button>

     <button type="button"
      class="secondary"
      data-ext-cancel-remove="1">
      Отмена
     </button>
    </div>
   `:""}

   ${extDetails(item)}

   ${notes?`<ul class="extNotes">${notes}</ul>`:""}
  </div>
 `;
}


/* Поиск и фильтрация */

function extMatches(item,words){
 if(extFilter==="enabled"&&!item.enabled)return false;
 if(extFilter==="disabled"&&item.enabled)return false;
 if(extFilter==="pinned"&&!item.pinned)return false;

 if(!words.length)return true;

 const text=extNormalize([
  item.name,
  item.description,
  item.id,
  item.version,
  item.source,
  extSources[item.source],
  ...extArray(item.permissions)
 ].join(" "));

 return words.every(word=>text.includes(word));
}

function extFilteredItems(){
 const query=extNormalize(extSearch);
 const words=query?query.split(" "):[];

 return extState.items.filter(
  item=>extMatches(item,words)
 );
}

function extEmpty(message,note){
 return `
  <div class="empty">
   ${icon("puzzle")}
   <strong>${extEsc(message)}</strong>
   <p>${extEsc(note)}</p>
  </div>
 `;
}

function extListHtml(){
 const items=extFilteredItems();

 if(items.length){
  return items.map(extCard).join("");
 }

 if(!extState.items.length){
  return extEmpty(
   "Нет расширений",
   "Установите расширение по ссылке или выберите пакет с диска."
  );
 }

 if(extSearch.trim()){
  return extEmpty(
   "Ничего не найдено",
   "Попробуйте изменить запрос или выбрать другой фильтр."
  );
 }

 const empty={
  enabled:["Нет активных расширений","Все расширения сейчас выключены."],
  disabled:["Нет выключенных расширений","Все расширения включены."],
  pinned:["Нет закреплённых расширений","Нажмите «Закрепить» в карточке расширения."]
 };

 const [title,note]=empty[extFilter]||[
  "Список пуст",
  "Попробуйте изменить фильтр."
 ];

 return extEmpty(title,note);
}

function renderExtList(){
 const list=$("#extList");

 if(!list)return;

 list.innerHTML=extListHtml();

 const count=$("#extResultCount");

 if(count){
  const total=extState.items.length;
  const found=extFilteredItems().length;

  count.textContent=extSearch.trim()||extFilter!=="all"
   ?`Найдено: ${found} из ${total}`
   :`Установленные (${total})`;
 }

 content.querySelectorAll("[data-ext-filter]").forEach(button=>{
  button.setAttribute(
   "aria-pressed",
   String(button.dataset.extFilter===extFilter)
  );
 });
}


/* Панель расширений */

function renderExtensions(){
 const items=extState.items;
 const total=items.length;
 const busy=extState.busy;

 const enabled=items.filter(item=>item.enabled).length;
 const pinned=items.filter(item=>item.pinned&&item.enabled).length;

 const existing=$("#extUrl");

 const scrollBox=content.scrollHeight>content.clientHeight
  ?content
  :$("#panel");

 const scroll=existing?scrollBox?.scrollTop||0:0;

 const focused=document.activeElement;
 const focusedId=focused?.id;

 const selection=focusedId==="extUrl"||
  focusedId==="extSearch"
   ?[focused.selectionStart,focused.selectionEnd]
   :null;

 const focusedCard=focused
  ?.closest?.("[data-ext-card]")
  ?.dataset.extCard;

 const focusedAction=focusedCard
  ?Array.from(focused.attributes)
   .find(attr=>attr.name.startsWith("data-ext-"))?.name
  :null;

 if(existing&&extDraftChanged){
  extDraft=existing.value;
 }

 const url=extDraftChanged
  ?extDraft
  :storePrompt?.url||"";

 const disabled=busy?"disabled":"";

 const word=extPlural(
  total,
  "расширение",
  "расширения",
  "расширений"
 );

 const filters=[
  ["all","Все"],
  ["enabled","Вкл."],
  ["disabled","Выкл."],
  ["pinned","Закреп."]
 ];

 const filterButtons=filters.map(([key,label])=>`
  <button type="button"
   data-ext-filter="${key}"
   aria-pressed="${extFilter===key}">
   ${label}
  </button>
 `).join("");

 content.innerHTML=`
  <div class="extHero">
   ${icon("puzzle")}

   <strong class="extCountNum">
    ${total} ${word}
   </strong>

   <span class="extCountLabel">
    Активно: ${enabled} · На панели: ${pinned}
   </span>

   <small>
    Поддерживаются расширения Chrome.
    Совместимость с Firefox .xpi — экспериментальная.
   </small>
  </div>

  <label>
   Ссылка на расширение

   <input
    id="extUrl"
    class="field"
    type="url"
    placeholder="https://chromewebstore.google.com/detail/..."
    value="${extEsc(url)}"
    spellcheck="false"
    autocomplete="off"
    ${disabled}>
  </label>

  <div class="extActions">
   <button type="button"
    class="primary"
    data-ext-install-url="1"
    ${disabled}>
    ${busy
     ?`<span class="spin">${icon("refresh")}</span>Обработка…`
     :icon("download")+"Установить по ссылке"}
   </button>

   <div class="extRow2">
    <button type="button"
     class="secondary"
     data-ext-install-file="0"
     ${disabled}>
     ${icon("file")}
     Файл .crx / .xpi
    </button>

    <button type="button"
     class="secondary"
     data-ext-install-file="1"
     ${disabled}>
     ${icon("folder")}
     Из папки
    </button>
   </div>
  </div>

  ${extState.status?`
   <div class="extStatus ${busy?"":"ok"}" role="status">
    ${busy
     ?`<span class="spin">${icon("refresh")}</span>`
     :icon("check")}
    <span>${extEsc(extState.status)}</span>
   </div>
  `:""}

  ${extState.error?`
   <div class="extStatus err" role="alert">
    ${icon("x")}
    <span>${extEsc(extState.error)}</span>
   </div>
  `:""}

  <h3 id="extResultCount">Установленные (${total})</h3>

  ${total?`
   <label class="find">
    ${icon("search")}

    <input
     id="extSearch"
     type="search"
     placeholder="Поиск расширений"
     aria-label="Поиск расширений"
     value="${extEsc(extSearch)}"
     autocomplete="off"
     spellcheck="false">
   </label>

   <div class="fileTabs">
    ${filterButtons}
   </div>
  `:""}

  <div id="extList" aria-busy="${busy}"></div>

  <h3>Каталоги расширений</h3>

  <div class="extRow2">
   <button type="button"
    class="secondary"
    data-ext-open="${extCatalogs.chrome}">
    Chrome Web Store
   </button>

   <button type="button"
    class="secondary"
    data-ext-open="${extCatalogs.firefox}"
    title="Не все дополнения Firefox совместимы с Chromium">
    Firefox .xpi
   </button>
  </div>
 `;

 renderExtList();

 const input=$("#extUrl");
 const search=$("#extSearch");

 if(input){
  input.oninput=()=>{
   extDraft=input.value;
   extDraftChanged=true;
  };

  input.onkeydown=event=>{
   if(event.key!=="Enter"||event.isComposing)return;

   event.preventDefault();

   if(!extState.busy){
    extInstallUrl(input.value);
   }
  };
 }

 if(search){
  search.oninput=()=>{
   extSearch=search.value;
   renderExtList();
  };

  search.onkeydown=event=>{
   if(event.key==="Escape"&&search.value){
    event.preventDefault();
    event.stopPropagation();

    search.value="";
    extSearch="";

    renderExtList();
   }
  };
 }

 if(scrollBox)scrollBox.scrollTop=scroll;

 if(selection&&focusedId){
  const el=document.getElementById(focusedId);

  if(el&&!el.disabled){
   el.focus({preventScroll:true});

   try{
    el.setSelectionRange(...selection);
   }catch{}
  }
 }else if(focusedCard&&focusedAction){
  for(const card of content.querySelectorAll("[data-ext-card]")){
   if(card.dataset.extCard!==focusedCard)continue;

   const button=card.querySelector(`[${focusedAction}]`);

   button?.focus({preventScroll:true});

   break;
  }
 }
}


/* Сохранение раскрытых подробностей */

content.addEventListener("toggle",event=>{
 const details=event.target;

 if(!details.matches?.(".extDetails[data-ext-details]"))return;

 const id=details.dataset.extDetails;

 if(details.open){
  extExpanded.add(id);
 }else{
  extExpanded.delete(id);
 }
},true);


/* Проверка ссылки */

function extInstallUrl(value){
 if(extState.busy)return;

 const raw=String(value||"").trim();

 if(!raw){
  toast("Вставьте ссылку на расширение");

  $("#extUrl")?.focus();
  return;
 }

 let url;

 try{
  url=new URL(raw);
 }catch{
  toast("Некорректная ссылка");
  return;
 }

 if(
  url.protocol!=="https:"||
  url.username||
  url.password
 ){
  toast("Используйте безопасную ссылку HTTPS");
  return;
 }

 send("extensions",{
  action:"installUrl",
  url:url.href
 });
}


/* Удаление с подтверждением */

function extCancelRemoval(){
 clearTimeout(extRemoveTimer);

 extRemoveId="";
 extRemoveTimer=0;
}

function extRequestRemoval(id){
 const item=extFind(id);

 if(!item)return;

 extCancelRemoval();

 extRemoveId=String(id);

 renderExtList();

 extRemoveTimer=setTimeout(()=>{
  extCancelRemoval();

  if(panel==="extensions"){
   renderExtList();
  }
 },10000);
}


/* Открытие закреплённого расширения */

function handlePinnedExtClick(id){
 const item=extFind(id);

 if(!item||!item.enabled){
  show("extensions");
  return;
 }

 if(item.hasPopup){
  send("extensions",{
   action:"openPopup",
   id:item.id
  });

  return;
 }

 if(item.hasOptions){
  send("extensions",{
   action:"openOptions",
   id:item.id
  });

  return;
 }

 show("extensions");
}


/* Обработчик кнопок */

function extensionsClick(b){
 if(!b?.dataset)return false;

 const d=b.dataset;

 if(d.extPinnedClick!=null){
  handlePinnedExtClick(d.extPinnedClick);
  return true;
 }

 if(d.extFilter){
  if(!["all","enabled","disabled","pinned"].includes(d.extFilter)){
   return false;
  }

  extFilter=d.extFilter;

  extCancelRemoval();
  renderExtList();

  return true;
 }

 if(d.extDismiss){
  storePrompt=null;

  updateStorePrompt();

  return true;
 }

 if(d.extOpen){
  if(Object.values(extCatalogs).includes(d.extOpen)){
   openUrl(d.extOpen);
  }

  return true;
 }

 if(d.extCancelRemove){
  extCancelRemoval();
  renderExtList();

  return true;
 }

 if(d.cookieImport){
  send("importCookies");
  return true;
 }

 if(d.extInstallCurrent){
  if(extState.busy)return true;

  const url=storePrompt?.url;

  if(url){
   extDraft=url;
   extDraftChanged=true;

   extInstallUrl(url);
  }

  show("extensions");

  return true;
 }

 if(d.extInstallUrl){
  extInstallUrl($("#extUrl")?.value);

  return true;
 }

 if(d.extInstallFile!=null){
  if(extState.busy)return true;

  send("extensions",{
   action:"installFile",
   folder:d.extInstallFile==="1"
  });

  return true;
 }

 if(d.extRemove!=null){
  if(!extState.busy){
   extRequestRemoval(d.extRemove);
  }

  return true;
 }

 if(d.extConfirmRemove!=null){
  if(extState.busy)return true;

  const id=d.extConfirmRemove;

  if(extRemoveId!==id||!extFind(id)){
   return true;
  }

  extCancelRemoval();

  send("extensions",{
   action:"remove",
   id
  });

  renderExtList();

  return true;
 }

 const commands=[
  ["extPopup","openPopup"],
  ["extOptions","openOptions"],
  ["extPin","pin"],
  ["extToggle","toggle"]
 ];

 for(const [key,action] of commands){
  if(d[key]==null)continue;

  if(extState.busy)return true;

  const item=extFind(d[key]);

  if(!item)return true;

  if(action==="openPopup"&&(!item.enabled||!item.hasPopup)){
   return true;
  }

  if(action==="openOptions"&&(!item.enabled||!item.hasOptions)){
   return true;
  }

  send("extensions",{
   action,
   id:item.id
  });

  return true;
 }

 return false;
}


/* Закреплённые расширения в адресной строке */

document.addEventListener("click",event=>{
 const button=event.target.closest?.(
  "#pinnedExts [data-ext-pinned-click]"
 );

 if(!button)return;

 event.preventDefault();
 event.stopPropagation();

 handlePinnedExtClick(
  button.dataset.extPinnedClick
 );
},true);