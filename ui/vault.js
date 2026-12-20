"use strict";
Object.assign(titles,{vault:"Пароли и автозаполнение"});

let vaultState={
 locked:false,hasMasterPassword:false,error:"",status:"",
 logins:[],cards:[],addresses:[],notes:[],sessions:[],
 settings:{lockMinutes:15,autofill:true,savePrompts:true,clearClipboardSec:30,chromiumAutofill:false,neverSaveDomains:[]},
 audit:{weak:[],reused:[],insecure:[],expiredCards:[]}
};
let vaultTab="logins";
let vaultQuery="";
let vaultEdit=null; // {kind, item}
let vaultReveals={}; // id -> {data, timer}
let vaultConfirmDel=null;
let vaultGen={length:20,upper:true,lower:true,digits:true,symbols:true,passphrase:false,password:"",entropy:0};
let vaultTotpTimer=0;
let vaultPromptData=null;
let vaultShowSettings=false;
let vaultSesFilter="site";
let vaultSesSub="";
let vaultSesTokenPreset="discord";

const vaultBanks={
 sber:{name:"Сбербанк",cls:"bk-sber"},
 tbank:{name:"Т-Банк",cls:"bk-tbank"},
 alfa:{name:"Альфа-Банк",cls:"bk-alfa"},
 vtb:{name:"ВТБ",cls:"bk-vtb"},
 ozon:{name:"Озон Банк",cls:"bk-ozon"},
 yandex:{name:"Яндекс Пэй",cls:"bk-yandex"},
 mir:{name:"МИР",cls:"bk-mir"},
 visa:{name:"Visa",cls:"bk-visa"},
 mastercard:{name:"Mastercard",cls:"bk-mc"},
 custom:{name:"Карта",cls:"bk-custom"}
};

function receiveVault(data){
 vaultState=Object.assign({},vaultState,data||{});
 if(panel==="vault"&&!vaultEdit)renderVault();
 startVaultTotpLoop();
}

function receiveVaultGenerated(g){
 vaultGen.password=g?.password||"";
 vaultGen.entropy=g?.entropy||0;
 const out=$("#vgOut"),ent=$("#vgEntropy");
 if(out)out.value=vaultGen.password;
 if(ent)ent.textContent=vaultStrengthLabel(vaultGen.entropy)+" · "+Math.round(vaultGen.entropy)+" бит";
 const ep=$("#vePassword");
 if(ep&&vaultEdit?.kind==="login")ep.value=vaultGen.password;
}

function receiveVaultReveal(r){
 if(!r||!r.id)return;
 if(vaultReveals[r.id]?.timer)clearTimeout(vaultReveals[r.id].timer);
 const timer=setTimeout(()=>{
  delete vaultReveals[r.id];
  if(panel==="vault"&&!vaultEdit)renderVault();
 },15000);
 vaultReveals[r.id]={data:r,timer};
 if(panel==="vault"&&!vaultEdit)renderVault();
}

function receiveVaultPrompt(pr){
 vaultPromptData=pr||null;
 let el=$("#vaultSaveBanner");
 if(!vaultPromptData){
  if(el)el.remove();
  return;
 }
 if(!el){
  el=document.createElement("div");
  el.id="vaultSaveBanner";
  document.body.append(el);
 }
 el.innerHTML=
  '<div class="vsbHead">'+icon("key")+'<b>'+(pr.isUpdate?"Обновить пароль для ":"Сохранить пароль для ")+esc(pr.domain)+'?</b><button type="button" class="vsbClose" data-vp-dismiss="1" title="Закрыть">'+icon("x")+'</button></div>'
  +(pr.username?'<div class="vsbSub">'+esc(pr.username)+'</div>':'')
  +'<div class="vsbBtns">'
  +'<button type="button" class="primary" data-vp-save="1">'+(pr.isUpdate?"Обновить":"Сохранить")+'</button>'
  +'<button type="button" class="secondary" data-vp-never="1">Никогда для сайта</button>'
  +'</div>';
}

function vaultStrengthLabel(ent){
 if(ent>=80)return "Очень надёжный";
 if(ent>=60)return "Надёжный";
 if(ent>=45)return "Средний";
 return "Слабый";
}

function startVaultTotpLoop(){
 clearInterval(vaultTotpTimer);
 if(panel!=="vault"||vaultState.locked||vaultTab!=="logins")return;
 const hasAny=(vaultState.logins||[]).some(l=>l.hasTotp);
 if(!hasAny)return;
 vaultTotpTimer=setInterval(()=>{
  if(panel!=="vault"){clearInterval(vaultTotpTimer);return}
  if(document.hidden)return;
  send("vault",{action:"get"});
 },5000);
}

function renderVaultLockScreen(){
 content.innerHTML=
  '<div class="vaultLockCard">'
  +'<div class="vaultLockIcon">'+icon("lock")+'</div>'
  +'<h3>Хранилище заблокировано</h3>'
  +'<p class="muted">Введите мастер-пароль для доступа к логинам, картам, адресам и заметкам.</p>'
  +(vaultState.error?'<div class="vaultMsg err">'+esc(vaultState.error)+'</div>':'')
  +'<label>Мастер-пароль<input id="vaultUnlockPw" type="password" class="field" placeholder="••••••••" autocomplete="current-password"></label>'
  +'<button type="button" class="primary" data-v-unlock="1">'+icon("key")+'Разблокировать</button>'
  +'</div>';
 setTimeout(()=>$("#vaultUnlockPw")?.focus(),40);
}

function renderVault(){
 if(vaultState.locked){renderVaultLockScreen();return}
 if(vaultEdit){renderVaultEditor();return}

 const s=vaultState.settings||{};
 const q=vaultQuery.trim().toLowerCase();
 const audit=vaultState.audit||{weak:[],reused:[],insecure:[],expiredCards:[]};
 const issueCount=(audit.weak?.length||0)+(audit.reused?.length||0)+(audit.insecure?.length||0)+(audit.expiredCards?.length||0);

 const statusBanner=vaultState.hasMasterPassword
  ?'<div class="vaultSecBar ok">'+icon("shieldCheck")+'<span>Защищено мастер-паролем (AES-256-GCM)</span><button type="button" class="vaultMiniBtn" data-v-lock="1" title="Заблокировать">'+icon("lock")+'</button></div>'
  :'<div class="vaultSecBar warn">'+icon("shieldCheck")+'<span>Без мастер-пароля · быстрый доступ</span><button type="button" class="vaultMiniBtn accent" data-v-open-settings="1">Задать</button></div>';

 const tabs=[
  ["logins","Логины",vaultState.logins.length],
  ["cards","Карты",vaultState.cards.length],
  ["addresses","Адреса",vaultState.addresses.length],
  ["notes","Заметки",vaultState.notes.length],
  ["sessions","Сессии",(vaultState.sessions||[]).length],
  ["audit","Проверка",issueCount],
  ["gen","Генератор",0]
 ];
 const tabBar='<div class="vaultTabs">'+tabs.map(([id,name,cnt])=>
  '<button type="button" class="vaultTab'+(vaultTab===id?' on':'')+'" data-v-tab="'+id+'">'+name+(cnt?'<em>'+cnt+'</em>':'')+'</button>'
 ).join("")+'</div>';

 let body="";
 if(vaultTab==="logins"){
  const items=(vaultState.logins||[]).filter(l=>!q||((l.title||"")+" "+(l.domain||"")+" "+(l.username||"")).toLowerCase().includes(q));
  body='<div class="vaultToolRow"><label class="find">'+icon("search")+'<input id="vaultSearch" type="search" placeholder="Поиск логина или сайта…" value="'+esc(vaultQuery)+'"></label><button type="button" class="vaultAddBtn" data-v-add="login" title="Добавить логин">'+icon("plus")+'</button></div>'
   +(items.length?items.map(l=>{
    const rev=vaultReveals[l.id]?.data;
    const isDel=vaultConfirmDel===l.id;
    return '<div class="vaultItem">'
     +'<div class="viHead"><i>'+icon("key")+'</i><div class="trim"><b>'+esc(l.title||l.domain)+'</b><small>'+esc(l.username||l.domain)+'</small></div>'
     +'<button type="button" class="vaultIconBtn'+(l.pinned?' active':'')+'" data-v-pin-login="'+esc(l.id)+'" title="Закрепить">'+icon("pin")+'</button>'
     +'<button type="button" class="vaultIconBtn" data-v-edit-login="'+esc(l.id)+'" title="Изменить">'+icon("edit")+'</button>'
     +'</div>'
     +(rev?'<div class="viSecret"><code>'+esc(rev.password||"")+'</code></div>':'')
     +(l.hasTotp&&l.totpCode?'<div class="viTotp"><span>2FA</span><b>'+esc(l.totpCode.slice(0,3)+" "+l.totpCode.slice(3))+'</b><small>'+l.totpRemaining+'с</small><button type="button" class="vaultIconBtn" data-v-copy-login="'+esc(l.id)+'" data-v-field="totp" title="Копировать код">'+icon("copy")+'</button></div>':'')
     +'<div class="viActions">'
     +'<button type="button" class="vaultChip" data-v-copy-login="'+esc(l.id)+'" data-v-field="username">'+icon("copy")+'Логин</button>'
     +'<button type="button" class="vaultChip" data-v-copy-login="'+esc(l.id)+'" data-v-field="password">'+icon("copy")+'Пароль</button>'
     +'<button type="button" class="vaultChip" data-v-reveal-login="'+esc(l.id)+'">'+icon(rev?"eyeOff":"eye")+(rev?"Скрыть":"Показать")+'</button>'
     +(l.url?'<button type="button" class="vaultChip" data-v-open-url="'+esc(l.url)+'" title="Открыть сайт">'+icon("globe")+'</button>':'')
     +'<button type="button" class="vaultChip danger" data-v-del-login="'+esc(l.id)+'">'+(isDel?"Точно?":icon("x"))+'</button>'
     +'</div></div>';
   }).join(""):'<div class="empty">'+icon("key")+'<strong>Нет сохранённых логинов</strong><p>Нажмите «+» или войдите на любом HTTPS-сайте.</p></div>');
 }else if(vaultTab==="cards"){
  const items=(vaultState.cards||[]).filter(c=>!q||((c.nickname||"")+" "+(c.holder||"")+" "+(c.masked||"")).toLowerCase().includes(q));
  body='<div class="vaultToolRow"><label class="find">'+icon("search")+'<input id="vaultSearch" type="search" placeholder="Поиск карты…" value="'+esc(vaultQuery)+'"></label><button type="button" class="vaultAddBtn" data-v-add="card" title="Добавить карту">'+icon("plus")+'</button></div>'
   +(items.length?items.map(c=>{
    const bk=vaultBanks[c.bank]||vaultBanks.custom;
    const rev=vaultReveals[c.id]?.data;
    const isDel=vaultConfirmDel===c.id;
    const numDisp=rev?rev.number.replace(/(\d{4})(?=\d)/g,"$1 "):c.masked;
    return '<div class="vBankCard '+bk.cls+'">'
     +'<div class="vbcTop"><span>'+esc(bk.name)+'</span><b>'+esc(c.nickname)+'</b></div>'
     +'<div class="vbcNum">'+esc(numDisp||"••••")+'</div>'
     +'<div class="vbcBot"><div><small>Держатель</small><span>'+esc(c.holder||"—")+'</span></div><div><small>Срок</small><span>'+esc(c.expiry||"—")+(c.expired?' · истекла':'')+'</span></div>'+(rev&&rev.cvv?'<div><small>CVV</small><span>'+esc(rev.cvv)+'</span></div>':'')+'</div>'
     +'<div class="vbcActs">'
     +'<button type="button" data-v-copy-card="'+esc(c.id)+'" data-v-field="number">'+icon("copy")+'Номер</button>'
     +(c.hasCvv?'<button type="button" data-v-copy-card="'+esc(c.id)+'" data-v-field="cvv">CVV</button>':'')
     +'<button type="button" data-v-reveal-card="'+esc(c.id)+'">'+icon(rev?"eyeOff":"eye")+'</button>'
     +'<button type="button" data-v-edit-card="'+esc(c.id)+'">'+icon("edit")+'</button>'
     +'<button type="button" class="danger" data-v-del-card="'+esc(c.id)+'">'+(isDel?"?":icon("x"))+'</button>'
     +'</div></div>';
   }).join(""):'<div class="empty">'+icon("creditCard")+'<strong>Нет карт</strong><p>Добавьте карту с пресетом банка (Сбер, Т-Банк, Альфа, ВТБ, МИР и др.).</p></div>');
 }else if(vaultTab==="addresses"){
  const items=(vaultState.addresses||[]).filter(a=>!q||((a.label||"")+" "+(a.fullName||"")+" "+(a.email||"")+" "+(a.city||"")).toLowerCase().includes(q));
  body='<div class="vaultToolRow"><label class="find">'+icon("search")+'<input id="vaultSearch" type="search" placeholder="Поиск адреса…" value="'+esc(vaultQuery)+'"></label><button type="button" class="vaultAddBtn" data-v-add="address" title="Добавить адрес">'+icon("plus")+'</button></div>'
   +(items.length?items.map(a=>{
    const isDel=vaultConfirmDel===a.id;
    return '<div class="vaultItem">'
     +'<div class="viHead"><i>'+icon("userCard")+'</i><div class="trim"><b>'+esc(a.label)+'</b><small>'+esc(a.fullName||a.email||a.city)+'</small></div>'
     +'<button type="button" class="vaultIconBtn" data-v-edit-addr="'+esc(a.id)+'">'+icon("edit")+'</button>'
     +'<button type="button" class="vaultIconBtn danger" data-v-del-addr="'+esc(a.id)+'">'+(isDel?"?":icon("x"))+'</button></div>'
     +'<div class="viAddrMeta">'+[a.email,a.phone,[a.country,a.city,a.street,a.postalCode].filter(Boolean).join(", ")].filter(Boolean).map(x=>'<span>'+esc(x)+'</span>').join("")+'</div>'
     +'</div>';
   }).join(""):'<div class="empty">'+icon("userCard")+'<strong>Нет адресов</strong><p>Сохраните ФИО, почту, телефон и адрес для автозаполнения форм.</p></div>');
 }else if(vaultTab==="notes"){
  const items=(vaultState.notes||[]).filter(n=>!q||((n.title||"")+" "+(n.text||"")+" "+(n.tags||"")).toLowerCase().includes(q));
  body='<div class="vaultToolRow"><label class="find">'+icon("search")+'<input id="vaultSearch" type="search" placeholder="Поиск заметки…" value="'+esc(vaultQuery)+'"></label><button type="button" class="vaultAddBtn" data-v-add="note" title="Новая заметка">'+icon("plus")+'</button></div>'
   +(items.length?items.map(n=>{
    const isDel=vaultConfirmDel===n.id;
    return '<div class="vaultItem">'
     +'<div class="viHead"><i>'+icon("file")+'</i><div class="trim"><b>'+esc(n.title)+'</b>'+(n.tags?'<small>'+esc(n.tags)+'</small>':'')+'</div>'
     +'<button type="button" class="vaultIconBtn" data-v-edit-note="'+esc(n.id)+'">'+icon("edit")+'</button>'
     +'<button type="button" class="vaultIconBtn danger" data-v-del-note="'+esc(n.id)+'">'+(isDel?"?":icon("x"))+'</button></div>'
     +'<p class="viNoteText">'+esc((n.text||"").slice(0,220))+'</p></div>';
   }).join(""):'<div class="empty">'+icon("file")+'<strong>Нет заметок</strong><p>Храните коды восстановления и личные ключи под шифрованием AES-256-GCM.</p></div>');
 }else if(vaultTab==="sessions"){
  const curHost=(()=>{try{return new URL(tab?.url||"").hostname.replace(/^www\./i,"").toLowerCase()}catch{return ""}})();
  const all=vaultState.sessions||[];
  const items=all.filter(s=>{
   if(vaultSesFilter==="site"&&curHost){
    const d=(s.domain||"").toLowerCase();
    if(!(d===curHost||curHost.endsWith("."+d)||d.endsWith("."+curHost)))return false;
   }
   return !q||((s.title||"")+" "+(s.domain||"")+" "+(s.note||"")).toLowerCase().includes(q);
  });
  const subPanel=vaultSesSub==="token"
   ?'<div class="vaultSesSubBox">'
    +'<div class="vsbHead">'+icon("key")+'<b>Вход по токену</b><button type="button" class="vsbClose" data-vs-sub="">'+icon("x")+'</button></div>'
    +'<label>Пресет<select id="vsTokPreset" class="field">'
    +'<option value="discord"'+(vaultSesTokenPreset==="discord"?" selected":"")+'>Discord (localStorage.token)</option>'
    +'<option value="localStorage"'+(vaultSesTokenPreset==="localStorage"?" selected":"")+'>localStorage (свой ключ)</option>'
    +'<option value="sessionStorage"'+(vaultSesTokenPreset==="sessionStorage"?" selected":"")+'>sessionStorage (свой ключ)</option>'
    +'<option value="cookie"'+(vaultSesTokenPreset==="cookie"?" selected":"")+'>Cookie (свой ключ)</option>'
    +'</select></label>'
    +(vaultSesTokenPreset==="discord"?"":'<label>Имя ключа / Cookie<input id="vsTokKey" class="field" placeholder="token" value="token"></label>')
    +'<label>Токен<input id="vsTokVal" type="password" class="field" placeholder="Вставьте токен аккаунта"></label>'
    +'<label>Название (если сохранять)<input id="vsTokTitle" class="field" placeholder="Основа / Твинк"></label>'
    +'<label class="row">Сохранить в хранилище<input type="checkbox" id="vsTokSave" checked></label>'
    +'<div class="vaultIoRow"><button type="button" class="primary" data-vs-token-apply="1">'+icon("logIn")+'Войти</button><button type="button" class="secondary" data-vs-sub="">Отмена</button></div>'
    +'</div>'
   :vaultSesSub==="import"
   ?'<div class="vaultSesSubBox">'
    +'<div class="vsbHead">'+icon("download")+'<b>Импорт сессии</b><button type="button" class="vsbClose" data-vs-sub="">'+icon("x")+'</button></div>'
    +'<label>Пароль (для зашифрованного .klvsess)<input id="vsImpPw" type="password" class="field" placeholder="Необязательно для .json"></label>'
    +'<button type="button" class="secondary" data-vs-import-file="1">'+icon("folder")+'Выбрать файл (.klvsess / .json)</button>'
    +'<label>Или вставьте код сессии (KLVSESS:...)<textarea id="vsImpCode" class="field" rows="3" placeholder="KLVSESS:..."></textarea></label>'
    +'<button type="button" class="primary" data-vs-import-code="1">Импортировать код</button>'
    +'</div>'
   :"";
  body='<div class="vaultSesBar">'
   +'<button type="button" class="primary" data-vs-capture="1">'+icon("layers")+'Сохранить сессию сайта</button>'
   +'<div class="vaultSesQuick">'
   +'<button type="button" class="secondary" data-vs-sub="token">'+icon("key")+'Токен</button>'
   +'<button type="button" class="secondary" data-vs-sub="import">'+icon("download")+'Импорт</button>'
   +'<button type="button" class="secondary warn" data-vs-clear="1" title="Очистить cookies и storage текущего сайта">'+icon("logOut")+'Выйти</button>'
   +'</div></div>'
   +subPanel
   +'<div class="vaultSesFilters">'
   +'<button type="button" class="vaultChip'+(vaultSesFilter==="site"?" on":"")+'" data-vs-filter="site">Этот сайт'+(curHost?" ("+esc(curHost)+")":"")+'</button>'
   +'<button type="button" class="vaultChip'+(vaultSesFilter==="all"?" on":"")+'" data-vs-filter="all">Все ('+all.length+')</button>'
   +'</div>'
   +(items.length?items.map(s=>{
    const isDel=vaultConfirmDel==="ses:"+s.id;
    const stats=s.tokenPreview?'Токен '+esc(s.tokenPreview):esc(s.cookieCount+' cookies · '+s.storageCount+' storage');
    const lu=s.lastUsedAt?new Date(s.lastUsedAt*1000).toLocaleString("ru",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):"";
    return '<div class="vaultItem">'
     +'<div class="viHead"><i>'+icon("layers")+'</i><div class="trim"><b>'+esc(s.title)+'</b><small>'+esc(s.domain)+' · '+stats+(lu?' · '+lu:'')+'</small></div>'
     +'<button type="button" class="vaultIconBtn'+(s.pinned?' active':'')+'" data-vs-pin="'+esc(s.id)+'" title="Закрепить">'+icon("pin")+'</button>'
     +'<button type="button" class="vaultIconBtn" data-vs-edit="'+esc(s.id)+'" title="Изменить">'+icon("edit")+'</button>'
     +'</div>'
     +(s.note?'<p class="viNoteText">'+esc(s.note)+'</p>':'')
     +'<div class="viActions">'
     +'<button type="button" class="vaultChip primaryish" data-vs-apply="'+esc(s.id)+'">'+icon("logIn")+'Войти</button>'
     +'<button type="button" class="vaultChip" data-vs-refresh="'+esc(s.id)+'" title="Перезаписать из текущей вкладки">'+icon("refresh")+'Обновить</button>'
     +'<button type="button" class="vaultChip" data-vs-copy="'+esc(s.id)+'" title="Скопировать код сессии">'+icon("copy")+'</button>'
     +'<button type="button" class="vaultChip" data-vs-export="'+esc(s.id)+'" title="Экспорт в файл">'+icon("download")+'</button>'
     +'<button type="button" class="vaultChip danger" data-vs-del="'+esc(s.id)+'">'+(isDel?"Точно?":icon("x"))+'</button>'
     +'</div></div>';
   }).join(""):'<div class="empty">'+icon("layers")+'<strong>Нет сохранённых сессий</strong><p>Сохраните активный сайт или войдите по токену — данные хранятся зашифрованно в vault.bin.</p></div>')
   +'<p class="vaultSesWarn">Внимание: файл/строка сессии даёт полный доступ к аккаунту без пароля и 2FA. Передавайте только себе или доверенным лицам.</p>';
 }else if(vaultTab==="audit"){
  body='<div class="vaultAuditWrap">'
   +'<div class="vaultStatGrid">'
   +'<div class="vStat"><strong>'+audit.weak.length+'</strong><span>Слабые</span></div>'
   +'<div class="vStat"><strong>'+audit.reused.length+'</strong><span>Повторы</span></div>'
   +'<div class="vStat"><strong>'+audit.insecure.length+'</strong><span>HTTP</span></div>'
   +'<div class="vStat"><strong>'+audit.expiredCards.length+'</strong><span>Истекли</span></div>'
   +'</div>'
   +(issueCount===0?'<div class="empty">'+icon("shieldCheck")+'<strong>Всё чисто!</strong><p>Слабых, повторяющихся паролей и истёкших карт не найдено.</p></div>':'')
   +(audit.weak.length?'<h3>Слабые пароли</h3>'+audit.weak.map(w=>'<div class="vaultIssue"><b>'+esc(w.title)+'</b><small>'+esc(w.username)+' · длина '+w.length+' · '+Math.round(w.entropy)+' бит</small><button type="button" class="vaultChip" data-v-edit-login="'+esc(w.id)+'">Исправить</button></div>').join(""):'')
   +(audit.reused.length?'<h3>Повторяющиеся пароли</h3>'+audit.reused.map(g=>'<div class="vaultIssue"><b>Совпадают у '+g.count+' сайтов</b><small>'+g.items.map(i=>esc(i.domain||i.title)).join(", ")+'</small></div>').join(""):'')
   +(audit.insecure.length?'<h3>Небезопасный HTTP</h3>'+audit.insecure.map(i=>'<div class="vaultIssue"><b>'+esc(i.title)+'</b><small>'+esc(i.domain)+'</small></div>').join(""):'')
   +(audit.expiredCards.length?'<h3>Истёкшие карты</h3>'+audit.expiredCards.map(c=>'<div class="vaultIssue"><b>'+esc(c.nickname)+'</b><small>'+esc(c.masked)+' · '+esc(c.expiry)+'</small></div>').join(""):'')
   +'</div>';
 }else if(vaultTab==="gen"){
  if(!vaultGen.password)send("vault",{action:"generate",length:vaultGen.length,upper:vaultGen.upper,lower:vaultGen.lower,digits:vaultGen.digits,symbols:vaultGen.symbols,passphrase:vaultGen.passphrase});
  body='<div class="vaultGenWrap">'
   +'<div class="vgOutBox"><input id="vgOut" readonly value="'+esc(vaultGen.password)+'"><button type="button" class="vaultIconBtn" data-v-gen-copy="1" title="Копировать">'+icon("copy")+'</button><button type="button" class="vaultIconBtn" data-v-gen-run="1" title="Новый">'+icon("refresh")+'</button></div>'
   +'<div class="muted" id="vgEntropy">'+(vaultGen.entropy?vaultStrengthLabel(vaultGen.entropy)+" · "+Math.round(vaultGen.entropy)+" бит":"")+'</div>'
   +'<label class="row">'+(vaultGen.passphrase?"Количество слов: ":"Длина: ")+'<b id="vgLenVal">'+vaultGen.length+'</b><input id="vgLen" type="range" min="'+(vaultGen.passphrase?3:8)+'" max="'+(vaultGen.passphrase?8:64)+'" value="'+vaultGen.length+'"></label>'
   +'<label class="row">Запоминаемая фраза (слова)<input type="checkbox" id="vgPassphrase" '+(vaultGen.passphrase?'checked':'')+'></label>'
   +(vaultGen.passphrase?'':'<label class="row">Заглавные (A–Z)<input type="checkbox" id="vgUpper" '+(vaultGen.upper?'checked':'')+'></label>'
    +'<label class="row">Строчные (a–z)<input type="checkbox" id="vgLower" '+(vaultGen.lower?'checked':'')+'></label>'
    +'<label class="row">Цифры (0–9)<input type="checkbox" id="vgDigits" '+(vaultGen.digits?'checked':'')+'></label>'
    +'<label class="row">Символы (!@#$…)<input type="checkbox" id="vgSymbols" '+(vaultGen.symbols?'checked':'')+'></label>')
   +'<button type="button" class="primary" data-v-gen-run="1">'+icon("refresh")+'Сгенерировать новый</button>'
   +'</div>';
 }

 const settingsSection=
  '<details class="vaultSettingsBox" '+(vaultShowSettings?'open':'')+'>'
  +'<summary>'+icon("settings")+'Настройки, мастер-пароль и импорт</summary>'
  +'<div class="vaultSettingsBody">'
  +(vaultState.hasMasterPassword
   ?'<div class="vaultMsg ok">Активен мастер-пароль (PBKDF2-SHA256, 310 000 итераций).</div>'
    +'<label>Автоблокировка<select id="vsLockMin" class="field">'
    +[[5,"Через 5 мин"],[15,"Через 15 мин"],[30,"Через 30 мин"],[-1,"Только при выходе"],[0,"Никогда"]].map(([v,n])=>'<option value="'+v+'" '+(s.lockMinutes===v?'selected':'')+'>'+n+'</option>').join("")
    +'</select></label>'
    +'<button type="button" class="secondary" data-v-lock="1">'+icon("lock")+'Заблокировать сейчас</button>'
    +'<label>Отключить мастер-пароль (введите текущий)<input id="vsCurMaster" type="password" class="field" placeholder="Текущий мастер-пароль"></label>'
    +'<button type="button" class="secondary warn" data-v-remove-master="1">Убрать мастер-пароль</button>'
   :'<label>Задать мастер-пароль (мин. 6 символов)<input id="vsNewMaster" type="password" class="field" placeholder="Новый мастер-пароль"></label>'
    +'<button type="button" class="primary" data-v-set-master="1">'+icon("shieldCheck")+'Включить мастер-пароль</button>')
  +'<label class="row">Автозаполнение Клевера<input type="checkbox" id="vsAutofill" '+(s.autofill?'checked':'')+'></label>'
  +'<label class="row">Предлагать сохранять пароли<input type="checkbox" id="vsSavePrompts" '+(s.savePrompts?'checked':'')+'></label>'
  +'<label class="row">Встроенное автозаполнение Chromium<input type="checkbox" id="vsChromiumAf" '+(s.chromiumAutofill?'checked':'')+'></label>'
  +'<label>Очищать буфер обмена<select id="vsClipSec" class="field">'
  +[[0,"Никогда"],[15,"Через 15 с"],[30,"Через 30 с"],[60,"Через 60 с"]].map(([v,n])=>'<option value="'+v+'" '+(s.clearClipboardSec===v?'selected':'')+'>'+n+'</option>').join("")
  +'</select></label>'
  +'<button type="button" class="secondary" data-v-save-settings="1">Сохранить настройки</button>'
  +'<h3>Импорт и экспорт (вручную)</h3>'
  +'<div class="vaultIoRow">'
  +'<button type="button" class="secondary" data-v-import="1">'+icon("download")+'Импорт CSV/JSON</button>'
  +'<button type="button" class="secondary" data-v-export="csv">Экспорт CSV</button>'
  +'</div>'
  +'<div class="vaultIoRow">'
  +'<input id="vsExpPw" type="password" class="field" placeholder="Пароль для .klv бэкапа">'
  +'<button type="button" class="secondary" data-v-export="enc">Бэкап .klv</button>'
  +'</div>'
  +((s.neverSaveDomains||[]).length
   ?'<h3>Никогда не сохранять</h3>'+s.neverSaveDomains.map(d=>'<div class="vaultNeverRow"><span>'+esc(d)+'</span><button type="button" class="vaultIconBtn" data-v-rm-never="'+esc(d)+'">'+icon("x")+'</button></div>').join("")
   :'')
  +'</div></details>';

 content.innerHTML=
  statusBanner
  +(vaultState.error?'<div class="vaultMsg err">'+esc(vaultState.error)+'</div>':'')
  +(vaultState.status?'<div class="vaultMsg ok">'+esc(vaultState.status)+'</div>':'')
  +tabBar
  +body
  +settingsSection;

 bindVaultInputs();
}

function renderVaultEditor(){
 const {kind,item}=vaultEdit;
 let form="";
 if(kind==="login"){
  form='<h3>'+(item?'Редактировать логин':'Новый логин')+'</h3>'
   +'<label>Название<input id="veTitle" class="field" value="'+esc(item?.title||"")+'"></label>'
   +'<label>Сайт (URL)<input id="veUrl" class="field" placeholder="https://..." value="'+esc(item?.url||(tab?.url||""))+'"></label>'
   +'<label>Логин / Email<input id="veUser" class="field" value="'+esc(item?.username||"")+'"></label>'
   +'<label>Пароль<div class="vgOutBox"><input id="vePassword" type="password" class="field" placeholder="'+(item?'Оставьте пустым, чтобы не менять':'Введите или сгенерируйте')+'"><button type="button" class="vaultIconBtn" data-v-editor-gen="1" title="Сгенерировать">'+icon("refresh")+'</button></div></label>'
   +'<label>Секрет 2FA TOTP (необязательно)<input id="veTotp" class="field" placeholder="Base32 ключ" value="'+esc(item?.totpSecret||"")+'"></label>'
   +'<label>Заметка<textarea id="veNotes" class="field" rows="2">'+esc(item?.notes||"")+'</textarea></label>';
 }else if(kind==="card"){
  const bankOpts=Object.entries(vaultBanks).map(([k,v])=>'<option value="'+k+'" '+((item?.bank||"auto")===k?'selected':'')+'>'+v.name+'</option>').join("");
  form='<h3>'+(item?'Редактировать карту':'Новая карта')+'</h3>'
   +'<label>Название<input id="veNickname" class="field" placeholder="Основная дебетовая" value="'+esc(item?.nickname||"")+'"></label>'
   +'<label>Банк / платёжная система<select id="veBank" class="field"><option value="auto">Автоопределение</option>'+bankOpts+'</select></label>'
   +'<label>Держатель<input id="veHolder" class="field" placeholder="IVAN IVANOV" value="'+esc(item?.holder||"")+'"></label>'
   +'<label>Номер карты<input id="veCardNum" class="field" placeholder="'+(item?'Оставьте пустым, чтобы не менять':'2200 1234 5678 9012')+'" inputmode="numeric"></label>'
   +'<div class="vaultIoRow"><label>Срок (MM/YY)<input id="veExpiry" class="field" placeholder="08/29" value="'+esc(item?.expiry||"")+'"></label><label>CVV<input id="veCvv" type="password" class="field" placeholder="'+(item?'•••':'123')+'" maxlength="4"></label></div>'
   +'<label>Заметка<input id="veCardNote" class="field" value="'+esc(item?.note||"")+'"></label>';
 }else if(kind==="address"){
  form='<h3>'+(item?'Редактировать адрес':'Новый адрес')+'</h3>'
   +'<label>Название<input id="veLabel" class="field" placeholder="Дом" value="'+esc(item?.label||"")+'"></label>'
   +'<label>ФИО<input id="veFullName" class="field" value="'+esc(item?.fullName||"")+'"></label>'
   +'<label>Email<input id="veEmail" class="field" value="'+esc(item?.email||"")+'"></label>'
   +'<label>Телефон<input id="vePhone" class="field" value="'+esc(item?.phone||"")+'"></label>'
   +'<div class="vaultIoRow"><label>Страна<input id="veCountry" class="field" value="'+esc(item?.country||"Россия")+'"></label><label>Город<input id="veCity" class="field" value="'+esc(item?.city||"")+'"></label></div>'
   +'<label>Улица, дом, кв.<input id="veStreet" class="field" value="'+esc(item?.street||"")+'"></label>'
   +'<div class="vaultIoRow"><label>Индекс<input id="veZip" class="field" value="'+esc(item?.postalCode||"")+'"></label><label>Компания<input id="veCompany" class="field" value="'+esc(item?.company||"")+'"></label></div>';
 }else if(kind==="session"){
  form='<h3>Редактировать сессию</h3>'
   +'<label>Название<input id="veSesTitle" class="field" value="'+esc(item?.title||"")+'"></label>'
   +'<label>Заметка<textarea id="veSesNote" class="field" rows="3">'+esc(item?.note||"")+'</textarea></label>';
 }else if(kind==="note"){
  form='<h3>'+(item?'Редактировать заметку':'Новая заметка')+'</h3>'
   +'<label>Заголовок<input id="veNoteTitle" class="field" value="'+esc(item?.title||"")+'"></label>'
   +'<label>Теги<input id="veNoteTags" class="field" placeholder="работа, ключи" value="'+esc(item?.tags||"")+'"></label>'
   +'<label>Текст (шифруется AES-256-GCM)<textarea id="veNoteText" class="field" rows="6">'+esc(item?.text||"")+'</textarea></label>';
 }
 content.innerHTML='<div class="vaultEditor">'+form+'<div class="vaultIoRow"><button type="button" class="primary" data-v-save-edit="1">Сохранить</button><button type="button" class="secondary" data-v-cancel-edit="1">Отмена</button></div></div>';
}

function bindVaultInputs(){
 const sr=$("#vaultSearch");
 if(sr){
  sr.oninput=()=>{vaultQuery=sr.value;renderVault();const n=$("#vaultSearch");if(n){n.focus();n.setSelectionRange(n.value.length,n.value.length)}};
 }
 const len=$("#vgLen");
 if(len)len.oninput=()=>{vaultGen.length=+len.value;const v=$("#vgLenVal");if(v)v.textContent=len.value};
 const pp=$("#vgPassphrase");
 if(pp)pp.onchange=()=>{vaultGen.passphrase=pp.checked;vaultGen.length=pp.checked?4:20;vaultGen.password="";renderVault()};
 for(const [id,key] of [["#vgUpper","upper"],["#vgLower","lower"],["#vgDigits","digits"],["#vgSymbols","symbols"]]){
  const el=$(id);if(el)el.onchange=()=>{vaultGen[key]=el.checked};
 }
 const tp=$("#vsTokPreset");
 if(tp)tp.onchange=()=>{vaultSesTokenPreset=tp.value;renderVault()};
 const upw=$("#vaultUnlockPw");
 if(upw)upw.onkeydown=e=>{if(e.key==="Enter")send("vault",{action:"unlock",password:upw.value})};
}

function vaultClick(b){
 const d=b.dataset;
 if(d.vpSave){send("vault",{action:"promptSave"});return true}
 if(d.vpNever){send("vault",{action:"promptNever"});return true}
 if(d.vpDismiss){send("vault",{action:"promptDismiss"});return true}
 if(d.vTab){vaultTab=d.vTab;vaultConfirmDel=null;renderVault();startVaultTotpLoop();return true}
 if(d.vUnlock){send("vault",{action:"unlock",password:$("#vaultUnlockPw")?.value||""});return true}
 if(d.vLock){send("vault",{action:"lock"});return true}
 if(d.vOpenSettings){vaultShowSettings=true;renderVault();return true}
 if(d.vAdd){vaultEdit={kind:d.vAdd,item:null};renderVault();return true}
 if(d.vCancelEdit){vaultEdit=null;renderVault();return true}
 if(d.vEditLogin){const it=vaultState.logins.find(x=>x.id===d.vEditLogin);if(it){vaultEdit={kind:"login",item:it};renderVault()}return true}
 if(d.vEditCard){const it=vaultState.cards.find(x=>x.id===d.vEditCard);if(it){vaultEdit={kind:"card",item:it};renderVault()}return true}
 if(d.vEditAddr){const it=vaultState.addresses.find(x=>x.id===d.vEditAddr);if(it){vaultEdit={kind:"address",item:it};renderVault()}return true}
 if(d.vEditNote){const it=vaultState.notes.find(x=>x.id===d.vEditNote);if(it){vaultEdit={kind:"note",item:it};renderVault()}return true}
 if(d.vPinLogin){send("vault",{action:"pinLogin",id:d.vPinLogin});return true}
 if(d.vCopyLogin){send("vault",{action:"copyLogin",id:d.vCopyLogin,field:d.vField||"password"});return true}
 if(d.vRevealLogin){
  if(vaultReveals[d.vRevealLogin]){clearTimeout(vaultReveals[d.vRevealLogin].timer);delete vaultReveals[d.vRevealLogin];renderVault()}
  else send("vault",{action:"revealLogin",id:d.vRevealLogin});
  return true;
 }
 if(d.vOpenUrl){openUrl(d.vOpenUrl);return true}
 if(d.vDelLogin){
  if(vaultConfirmDel===d.vDelLogin){vaultConfirmDel=null;send("vault",{action:"deleteLogin",id:d.vDelLogin})}
  else{vaultConfirmDel=d.vDelLogin;renderVault()}
  return true;
 }
 if(d.vCopyCard){send("vault",{action:"copyCard",id:d.vCopyCard,field:d.vField||"number"});return true}
 if(d.vRevealCard){
  if(vaultReveals[d.vRevealCard]){clearTimeout(vaultReveals[d.vRevealCard].timer);delete vaultReveals[d.vRevealCard];renderVault()}
  else send("vault",{action:"revealCard",id:d.vRevealCard});
  return true;
 }
 if(d.vDelCard){
  if(vaultConfirmDel===d.vDelCard){vaultConfirmDel=null;send("vault",{action:"deleteCard",id:d.vDelCard})}
  else{vaultConfirmDel=d.vDelCard;renderVault()}
  return true;
 }
 if(d.vDelAddr){
  if(vaultConfirmDel===d.vDelAddr){vaultConfirmDel=null;send("vault",{action:"deleteAddress",id:d.vDelAddr})}
  else{vaultConfirmDel=d.vDelAddr;renderVault()}
  return true;
 }
 if(d.vDelNote){
  if(vaultConfirmDel===d.vDelNote){vaultConfirmDel=null;send("vault",{action:"deleteNote",id:d.vDelNote})}
  else{vaultConfirmDel=d.vDelNote;renderVault()}
  return true;
 }
 if(d.vSaveEdit&&vaultEdit){
  const {kind,item}=vaultEdit;
  if(kind==="login"){
   send("vault",{action:"saveLogin",id:item?.id||"",title:$("#veTitle")?.value||"",url:$("#veUrl")?.value||"",username:$("#veUser")?.value||"",password:$("#vePassword")?.value||"",totpSecret:$("#veTotp")?.value||"",notes:$("#veNotes")?.value||""});
  }else if(kind==="card"){
   send("vault",{action:"saveCard",id:item?.id||"",nickname:$("#veNickname")?.value||"",bank:$("#veBank")?.value||"auto",holder:$("#veHolder")?.value||"",number:$("#veCardNum")?.value||"",expiry:$("#veExpiry")?.value||"",cvv:$("#veCvv")?.value||"",note:$("#veCardNote")?.value||""});
  }else if(kind==="address"){
   send("vault",{action:"saveAddress",id:item?.id||"",label:$("#veLabel")?.value||"",fullName:$("#veFullName")?.value||"",email:$("#veEmail")?.value||"",phone:$("#vePhone")?.value||"",country:$("#veCountry")?.value||"Россия",city:$("#veCity")?.value||"",street:$("#veStreet")?.value||"",postalCode:$("#veZip")?.value||"",company:$("#veCompany")?.value||""});
  }else if(kind==="note"){
   send("vault",{action:"saveNote",id:item?.id||"",title:$("#veNoteTitle")?.value||"",tags:$("#veNoteTags")?.value||"",text:$("#veNoteText")?.value||""});
  }else if(kind==="session"){
   send("vault",{action:"sessionEdit",id:item?.id||"",title:$("#veSesTitle")?.value||"",note:$("#veSesNote")?.value||""});
  }
  vaultEdit=null;
  return true;
 }
 if(d.vGenRun){
  send("vault",{action:"generate",length:vaultGen.length,upper:vaultGen.upper,lower:vaultGen.lower,digits:vaultGen.digits,symbols:vaultGen.symbols,passphrase:vaultGen.passphrase});
  return true;
 }
 if(d.vEditorGen){
  send("vault",{action:"generate",length:20,upper:true,lower:true,digits:true,symbols:true,passphrase:false});
  const ep=$("#vePassword");if(ep)ep.type="text";
  return true;
 }
 if(d.vGenCopy){
  const v=$("#vgOut")?.value||"";
  if(v)navigator.clipboard?.writeText(v).then(()=>toast("Сгенерированный пароль скопирован")).catch(()=>toast("Не удалось скопировать"));
  return true;
 }
 if(d.vSetMaster){send("vault",{action:"setMaster",password:$("#vsNewMaster")?.value||""});return true}
 if(d.vRemoveMaster){send("vault",{action:"removeMaster",currentPassword:$("#vsCurMaster")?.value||""});return true}
 if(d.vSaveSettings){
  send("vault",{
   action:"settings",
   lockMinutes:Number($("#vsLockMin")?.value??vaultState.settings.lockMinutes??15),
   autofill:!!$("#vsAutofill")?.checked,
   savePrompts:!!$("#vsSavePrompts")?.checked,
   chromiumAutofill:!!$("#vsChromiumAf")?.checked,
   clearClipboardSec:Number($("#vsClipSec")?.value??30)
  });
  return true;
 }
 if(d.vImport){send("vault",{action:"import"});return true}
 if(d.vExport){send("vault",{action:"export",format:d.vExport,exportPassword:$("#vsExpPw")?.value||""});return true}
 if(d.vsFilter){vaultSesFilter=d.vsFilter;renderVault();return true}
 if(d.vsSub!=null){vaultSesSub=d.vsSub;renderVault();return true}
 if(d.vsCapture){send("vault",{action:"sessionCapture"});return true}
 if(d.vsClear){send("vault",{action:"sessionClear"});return true}
 if(d.vsPin){send("vault",{action:"sessionPin",id:d.vsPin});return true}
 if(d.vsApply){send("vault",{action:"sessionApply",id:d.vsApply});return true}
 if(d.vsRefresh){send("vault",{action:"sessionCapture",id:d.vsRefresh});return true}
 if(d.vsCopy){send("vault",{action:"sessionCopyCode",id:d.vsCopy});return true}
 if(d.vsExport){send("vault",{action:"sessionExportFile",id:d.vsExport,password:""});return true}
 if(d.vsEdit){const it=(vaultState.sessions||[]).find(x=>x.id===d.vsEdit);if(it){vaultEdit={kind:"session",item:it};renderVault()}return true}
 if(d.vsDel){
  const key="ses:"+d.vsDel;
  if(vaultConfirmDel===key){vaultConfirmDel=null;send("vault",{action:"sessionDelete",id:d.vsDel})}
  else{vaultConfirmDel=key;renderVault()}
  return true;
 }
 if(d.vsTokenApply){
  send("vault",{action:"sessionTokenApply",preset:vaultSesTokenPreset,key:$("#vsTokKey")?.value||"token",token:$("#vsTokVal")?.value||"",title:$("#vsTokTitle")?.value||"",save:!!$("#vsTokSave")?.checked});
  vaultSesSub="";
  return true;
 }
 if(d.vsImportFile){send("vault",{action:"sessionImportFile",password:$("#vsImpPw")?.value||""});vaultSesSub="";return true}
 if(d.vsImportCode){send("vault",{action:"sessionImportCode",code:$("#vsImpCode")?.value||"",password:$("#vsImpPw")?.value||""});vaultSesSub="";return true}
 if(d.vRmNever){send("vault",{action:"removeNeverDomain",domain:d.vRmNever});return true}
 return false;
}

document.addEventListener("click",ev=>{
 const btn=ev.target.closest?.("#vaultSaveBanner button");
 if(!btn)return;
 vaultClick(btn);
});
