"use strict";
Object.assign(paths,{
 min:"M5 15H19",max:"M6 4H18Q20 4 20 6V18Q20 20 18 20H6Q4 20 4 18V6Q4 4 6 4Z",
 restore:"M8 7V5Q8 3 10 3H19Q21 3 21 5V14Q21 16 19 16H17 M5 8H14Q16 8 16 10V19Q16 21 14 21H5Q3 21 3 19V10Q3 8 5 8Z",
 back:"M15 5 8 12 15 19",forward:"M9 5 16 12 9 19",
 refresh:"M19.8 9A8 8 0 1 0 20 15M20 3.8V9H14.6",
 sidebar:"M6 3.5H18Q21 3.5 21 6.5V17.5Q21 20.5 18 20.5H6Q3 20.5 3 17.5V6.5Q3 3.5 6 3.5ZM10 4V20M6.5 8V12",
 star:"M12 17.4 7 20.3Q5.5 21.1 5.9 19L7 13.9 3 10.1Q1.8 8.8 3.7 8.6L9 8 11.1 3.1Q12 1.5 12.9 3.1L15 8 20.3 8.6Q22.2 8.8 21 10.1L17 13.9 18.1 19Q18.5 21.1 17 20.3Z",
 menu:"M5 4H9Q10 4 10 5V9Q10 10 9 10H5Q4 10 4 9V5Q4 4 5 4ZM15 4H19Q20 4 20 5V9Q20 10 19 10H15Q14 10 14 9V5Q14 4 15 4ZM5 14H9Q10 14 10 15V19Q10 20 9 20H5Q4 20 4 19V15Q4 14 5 14ZM17 14V20M14 17H20",
 folder:"M3 9V6Q3 4 5 4H10L13 7H19Q21 7 21 9V18Q21 20 19 20H5Q3 20 3 18ZM3 10H21",
 file:"M14 2H6Q4 2 4 4V20Q4 22 6 22H18Q20 22 20 20V8ZM14 2V8H20M8 13H16M8 17H13",
 pause:"M8 5V19M16 5V19",play:"M7 4 20 12 7 20Z",
 clock:"M21 12A9 9 0 1 1 3 12 9 9 0 1 1 21 12M12 7V12L16 14",
 arrow:"M6 18 18 6M6 6H18V18"
});
$$("[data-icon]").forEach(b=>b.innerHTML=icon(b.dataset.icon));
function windowState(max){
 const b=$('[data-go=max]');
 b.innerHTML=icon(max?"restore":"max");
 b.title=max?"Восстановить":"Развернуть";
}
const animateUI=()=>p.motion&&!p.eco&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
let closing,openingSlide;
function movePanel(name){
 const drawer=$("#panel");
 const opening=drawer.hidden||!!closing;
 const start=drawer.hidden?"translateX(100%)":getComputedStyle(drawer).transform;
 closing?.cancel();closing=null;openingSlide?.cancel();openingSlide=null;
 if(name){
  drawer.dataset.page=name;drawer.hidden=false;
  if(animateUI()){
   const el=opening?drawer:content;
   const effect=el.animate([{opacity:opening?1:.25,transform:opening?start:"translateX(13px)"},{opacity:1,transform:"none"}],{duration:opening?235:155,easing:"cubic-bezier(.32,0,.18,1)"});
   if(opening){openingSlide=effect;effect.onfinish=()=>{openingSlide=null;layout()}}
   if(opening)slideLayout();
  }
 }else if(!opening&&animateUI()){
  closing=drawer.animate([{transform:start},{transform:"translateX(100%)"}],{duration:195,easing:"cubic-bezier(.45,0,.75,.6)"});
  slideLayout();
  closing.onfinish=()=>{if(!panel){drawer.hidden=true;layout()}closing=null};
 }else drawer.hidden=true;
}
let clockJob,clockSignature="";
const two=n=>String(n).padStart(2,"0");
const monthFmt=new Intl.DateTimeFormat("ru",{day:"numeric",month:"long"});
const dayFmt=new Intl.DateTimeFormat("ru",{weekday:"long"});
const clockNames={glass:"Стекло",flip:"Табло",dial:"Орбита",line:"Контур",sun:"Горизонт",world:"Мир"};
function clockMarkup(type,d,preview=false){
 const hr=d.getHours(),min=d.getMinutes(),sec=d.getSeconds();
 const h=two(p.hour12?(hr%12||12):hr),m=two(min),s=two(sec);
 const period=p.hour12?'<sup>'+(hr<12?"AM":"PM")+'</sup>':"";
 const extra=p.seconds&&!preview?'<em>:'+s+'</em>':"";
 const date=monthFmt.format(d),day=dayFmt.format(d);
 const stamp=p.clockDate&&!preview?'<span class="stamp"><strong>'+day+'</strong><small>'+date+'</small></span>':"";
 let face='<time>'+h+':'+m+extra+period+'</time>';
 if(type==="flip")face='<time><b>'+h+'</b><i>:</i><b>'+m+'</b>'+extra+period+'</time>';
 if(type==="dial")face='<i class="analog" style="--short:'+((hr%12)*30+min/2)+'deg;--long:'+min*6+'deg"></i>'+face;
 if(type==="line")face='<time>'+h+'<i>:</i>'+m+extra+period+'</time><i class="timeline" style="--minute:'+min/60*100+'%"></i>';
 if(type==="sun"){
  const angle=(hr*60+min)/1440*Math.PI;
  face='<svg class="dayArc" viewBox="0 0 64 36"><path d="M3 32a29 29 0 0 1 58 0" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2 3"/><circle cx="'+(32-29*Math.cos(angle))+'" cy="'+(32-29*Math.sin(angle))+'" r="4" fill="currentColor"/><path d="M1 34H63" stroke="currentColor"/></svg>'+face;
 }
 if(type==="world"){
  const other=new Intl.DateTimeFormat("ru",{timeZone:p.zone,hour:"2-digit",minute:"2-digit"}).format(d);
  face+='<div class="away"><small>'+zones[p.zone]+'</small><b>'+other+'</b></div>';
 }
 return '<div class="watch '+type+'">'+face+stamp+'</div>';
}
let transfers=[],listFilter="all",visibleRows=40;
const statusText={active:"Загрузка",paused:"На паузе",done:"Готово",stopped:"Прервано",canceled:"Отменено"};
const ongoing=d=>["active","paused"].includes(d.status);
function receiveDownloads(list){
 const progressOnly=list.length===transfers.length&&list.every((d,i)=>d.id===transfers[i].id&&d.status===transfers[i].status&&d.name===transfers[i].name);
 transfers=list;
 const count=list.filter(ongoing).length;
 const button=$('#rail [data-go=downloads]');
 button.classList.toggle("running",count>0);
 button.title=count?"Загрузки · "+count+" в работе":"Загрузки · Ctrl+J";
 if(panel!=="downloads")return;
 if(!progressOnly){entries();return}
 for(const d of list){
  if(!ongoing(d))continue;
  const row=document.getElementById("file-"+d.id);
  if(!row)continue;
  const {pct,meta}=downloadProgress(d);
  row.querySelector(".amount").textContent=meta;
  if(d.total>0)row.querySelector("progress").value=pct;
 }
}
function renderMenu(){
 const jump=(id,glyph,label)=>'<button data-go="'+id+'">'+icon(glyph)+'<span>'+label+'</span></button>';
 const themeName=p.customColors?"Свои цвета":themes[p.theme][0];
 content.innerHTML='<button data-go="theme" class="themeHero" style="--thumb:url('+themes[p.theme][1]+'-sm.jpg)"><span><small>Оформление</small><strong>'+themeName+'</strong></span>'+icon("palette")+'</button>'+
 '<div class="jumps">'+jump("bookmarks","bookmark","Закладки")+jump("history","history","История")+jump("downloads","download","Загрузки")+'</div>'+
 '<div class="group">'+menu("new","plus","Новая вкладка","Ctrl+T")+(state.reopen?menu("restore","history","Вернуть вкладку","Ctrl+Shift+T"):"")+
 (tab.url?'<div class="row menuitem">'+icon("search")+'Масштаб<div class="space"></div><button data-zoom="-1">−</button><button data-zoom="0" title="Сбросить">'+Math.round(state.zoom*100)+'%</button><button data-zoom="1">+</button></div>':"")+
 menu("full","full","На весь экран","F11")+'</div><div class="group">'+menu("game","game","Режим Game",p.game?"Включён":"Выключен")+
 '<button class="row" data-feat="incognito">'+icon("incognito")+'Окно Инкогнито<kbd>Ctrl+Shift+N</kbd></button>'+
 '<button class="row" data-feat="newWindow">'+icon("win")+'Новое окно<kbd>Ctrl+N</kbd></button>'+
 '<button class="row" data-feat="splitToggle">'+icon("split")+'Разделённый экран</button>'+
 menu("audioEq","audio","Звук и эквалайзер (200%)")+
 menu("vpn","vpn","VPN")+menu("vault","key","Пароли и автозаполнение")+menu("extensions","puzzle","Расширения")+menu("tasks","tasks","Диспетчер задач","Shift+Esc")+menu("clockStyle","clock","Виджеты")+menu("settings","settings","Настройки","Ctrl+,")+'</div>';
}
let historyImportSources=[],historyImportResult=null,historyImportBusy=false;
function renderHistoryImport(){
 const box=$("#histImport");if(!box)return;
 const srcBtns=historyImportSources.map(s=>'<button class="histImportBtn" data-hist-import="'+esc(s.id)+'" '+(historyImportBusy?"disabled":"")+' title="'+esc(s.modified)+'">'+esc(s.name)+'</button>').join("");
 let msg="";
 if(historyImportResult){
  const r=historyImportResult;
  msg=r.ok?'<div class="histImportMsg ok">'+esc(r.label)+': импортировано '+r.imported+' · дубликатов '+r.duplicates+' · пропущено '+r.skipped+'</div>':
   '<div class="histImportMsg err">'+esc(r.error||"Не удалось импортировать историю")+'</div>';
 }
 box.innerHTML='<div class="histImportHead"><strong>Импорт истории</strong><span>Только URL, заголовки и даты</span></div>'+
 '<div class="histImportBtns">'+srcBtns+'<button class="histImportBtn file" data-hist-file="1" '+(historyImportBusy?"disabled":"")+'>'+icon("folder")+'Из файла…</button></div>'+
 (historyImportBusy?'<div class="histImportMsg">Импортируем…</div>':msg);
}
function renderLibrary(){
 visibleRows=40;listFilter="all";
 const files=panel==="downloads",hist=panel==="history";
 const placeholder=files?"Поиск по файлам":"Поиск по названию или адресу";
 content.innerHTML='<label class="find">'+icon("search")+'<input id="filter" type="search" placeholder="'+placeholder+'"></label>'+
 (hist?'<section class="histImport" id="histImport"></section>':"")+
 (files?'<div class="fileTabs">'+pick("filter","all","Все",true)+pick("filter","active","Активные",false)+pick("filter","done","Готовые",false)+'</div>':"")+
 '<div id="entries"></div><div class="listFoot">'+(files?'<button data-go="archive">Архив WebView2</button><button data-clean="files">Очистить список</button>':
 hist?'<button data-go="clearHistory" class="warn">Очистить историю Клевера</button>':"")+'</div>';
 let filterTimer=0;$("#filter").oninput=()=>{clearTimeout(filterTimer);filterTimer=setTimeout(()=>{visibleRows=40;entries()},100)};
 if(hist){renderHistoryImport();send("historyImport",{action:"list"});}
 entries();
}
const fileSize=n=>n<1024?n+" Б":n<1048576?(n/1024).toFixed(1)+" КБ":n<1073741824?(n/1048576).toFixed(1)+" МБ":(n/1073741824).toFixed(2)+" ГБ";
const timeFmt=new Intl.DateTimeFormat("ru",{hour:"2-digit",minute:"2-digit"});
const dateFmt=new Intl.DateTimeFormat("ru",{day:"numeric",month:"long",year:"numeric"});
function downloadProgress(d){
 const pct=d.total>0?Math.min(100,Math.round(100*d.bytes/d.total)):0;
 const meta=statusText[d.status]+" · "+fileSize(d.bytes)+(ongoing(d)&&d.total>0?" / "+fileSize(d.total)+" · "+pct+"%":"");
 return {pct,meta};
}
function fileRow(d){
 const action=(a,g,label)=>'<button data-file="'+a+'" data-id="'+esc(d.id)+'" title="'+label+'">'+icon(g)+'</button>';
 const {pct,meta}=downloadProgress(d);
 return '<div class="record transfer" id="file-'+esc(d.id)+'"><i>'+icon(d.status==="done"?"check":"file")+'</i><div class="trim"><b title="'+esc(d.name)+'">'+esc(d.name)+'</b><small>'+esc(d.site||"Локальный файл")+' · '+timeFmt.format(new Date(d.date))+'</small><small class="amount">'+meta+'</small>'+
 (ongoing(d)?'<progress max="100" '+(d.total>0?'value="'+pct+'"':"")+'></progress>':"")+'</div>'+
 (ongoing(d)?(d.status==="paused"?action("resume","play","Продолжить"):action("pause","pause","Приостановить"))+action("cancel","x","Отменить"):
 (d.status==="done"?action("open","arrow","Открыть")+action("folder","folder","Показать в папке")+
  '<div class="dlMoreWrap"><button type="button" data-dl-more="1" title="Ещё">⋯</button><div class="dlMoreMenu" hidden>'+
  '<button type="button" data-file="sha256" data-id="'+esc(d.id)+'">'+icon("check")+'Копировать SHA-256</button>'+
  
  '</div></div>':"")+action("remove","x","Удалить из списка"))+'</div>';
}
function entries(){
 const needle=$("#filter").value.trim().toLowerCase();
 const hist=panel==="history",files=panel==="downloads";
 const list=hist?visits:files?transfers:p.bookmarks;
 if(!hist&&!files){bookmarkGrid(needle);return}
 const now=new Date(),yesterday=new Date();yesterday.setDate(now.getDate()-1);
 let html="",last="",count=0;
 for(const [i,t] of list.entries()){
  if(files&&listFilter!=="all"&&!(listFilter==="active"?ongoing(t):t.status==="done"))continue;
  if(!(files?t.name+" "+t.site:t.title+" "+t.url).toLowerCase().includes(needle))continue;
  if(++count>visibleRows){html+='<button class="secondary" data-more="1">Показать ещё</button>';break}
  const when=t.date&&new Date(t.date);
  if(when){
   const key=when.toDateString();
   if(last!==key)html+='<h3>'+(key===now.toDateString()?"Сегодня":key===yesterday.toDateString()?"Вчера":dateFmt.format(when))+'</h3>';
   last=key;
  }
  if(files){html+=fileRow(t);continue}
  const domain=host(t.url);
  html+='<div class="record"><button data-entry="'+i+'" title="'+esc(t.url)+'"><i>'+esc(domain.replace(/^www\./,"").slice(0,1).toUpperCase())+'</i><span class="trim"><b>'+esc(t.title||domain)+'</b><small>'+esc(domain)+'</small></span>'+(hist?'<small>'+timeFmt.format(when)+'</small>':"")+
  '</button><button title="Открыть в новой вкладке" data-open="'+i+'">'+icon("arrow")+'</button><button title="Убрать из списка" data-'+(hist?"forget":"remove")+'="'+i+'">'+icon("x")+'</button></div>';
 }
 const empty=needle?"Ничего не найдено":hist?"Пока нет посещений":files?(listFilter==="all"?"Пока нет загрузок":"Список пуст"):"Пока нет закладок";
 const note=needle?"Попробуйте другой запрос":hist?"Здесь будут сайты, которые вы посетите.":files?"Новые загрузки появятся здесь.":"Добавьте сайт звёздочкой в адресной строке.";
 $("#entries").innerHTML=html||'<div class="empty">'+icon(hist?"history":files?"download":"bookmark")+'<strong>'+empty+'</strong><p>'+note+'</p></div>';
 const clear=$(".listFoot .warn");
 if(clear)clear.hidden=!visits.length;
 if(files)$("[data-clean]").hidden=!transfers.some(t=>!ongoing(t));
}
function libraryClick(b){
 const d=b.dataset;
 if(d.open!=null){send("newUrl",(panel==="history"?visits:p.bookmarks)[d.open].url);return true}
 if(d.forget!=null){send("forget",visits[d.forget].url);return true}
 if(d.histImport){historyImportBusy=true;historyImportResult=null;renderHistoryImport();send("historyImport",{action:"fromBrowser",id:d.histImport});return true}
 if(d.histFile){historyImportResult=null;renderHistoryImport();send("historyImport",{action:"fromFile"});return true}
 if(d.more){visibleRows+=40;entries();return true}
 if(d.file){send("transfer",{action:d.file,id:d.id});return true}
 if(d.clean){
  if(!d.confirm){d.confirm="1";b.textContent="Очистить без удаления файлов?";return true}
  send("transfer",{action:"clear"});b.textContent="Очистить список";delete d.confirm;return true;
 }
 if(d.filter){
  listFilter=d.filter;visibleRows=40;
  $$("[data-filter]").forEach(el=>el.setAttribute("aria-pressed",el===b));entries();return true;
 }
 return false;
}



function dlToastIcon(name,cat){
 const n=(name||"").toLowerCase();
 if(/\.(zip|rar|7z|tar|gz|bz2)$/.test(n)||cat==="Архивы")return "archive";
 if(/\.(jpg|jpeg|png|gif|webp|svg|bmp|ico)$/.test(n)||cat==="Изображения")return "image";
 if(/\.(mp4|mkv|webm|avi|mov)$/.test(n)||cat==="Видео")return "play";
 if(/\.(mp3|wav|flac|ogg|m4a)$/.test(n)||cat==="Аудио")return "audio";
 if(/\.(exe|msi|msix|dmg|apk)$/.test(n)||cat==="Установщики")return "zap";
 return "file";
}
function showDownloadToast(d){
 if(!d||!d.name)return;
 const dlBtn=$('#rail [data-go="downloads"]');
 if(dlBtn){
  dlBtn.classList.remove("dlPulse");
  void dlBtn.offsetWidth;
  dlBtn.classList.add("dlPulse");
  setTimeout(()=>dlBtn.classList.remove("dlPulse"),700);
 }
 let stack=$("#dlToastStack");
 if(!stack){
  stack=document.createElement("div");
  stack.id="dlToastStack";
  document.body.append(stack);
 }
 if(dlBtn){
  const r=dlBtn.getBoundingClientRect();
  stack.style.left=Math.round(r.right+10)+"px";
  stack.style.top=Math.max(48,Math.min(window.innerHeight-220,Math.round(r.top-4)))+"px";
 }
 while(stack.children.length>=3){const old=stack.lastElementChild;old?._dlCancelTimer?.();old?.remove();}
 const el=document.createElement("button");
 el.type="button";
 el.className="dlToast";
 const g=dlToastIcon(d.name,d.category);
 el.innerHTML='<i class="dlToastIco">'+icon(g)+'</i><div class="dlToastTxt"><b class="dlToastName">'+esc(d.name)+'</b><small>Загрузка началась</small></div>';
 let timer=0;
 const dismiss=()=>{
  clearTimeout(timer);
  el.classList.add("out");
  setTimeout(()=>el.remove(),240);
 };
 const schedule=(ms=3800)=>{clearTimeout(timer);timer=setTimeout(dismiss,ms)};
 el._dlCancelTimer=()=>clearTimeout(timer);
 el.onclick=()=>{show("downloads");dismiss()};
 el.onmouseenter=()=>clearTimeout(timer);
 el.onmouseleave=()=>schedule(1800);
 stack.prepend(el);
 requestAnimationFrame(()=>el.classList.add("in"));
 schedule(3800);
}
