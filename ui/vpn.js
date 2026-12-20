"use strict";
Object.assign(titles,{vpn:"VPN (только браузер)"});

let vpnState={enabled:false,mode:"all",transport:"proxy",localProxy:"http://127.0.0.1:10808",localDns:true,selectedSubId:"",selectedNodeId:"",alwaysDomains:[],bypassDomains:[],subscriptions:[],status:"Отключён",error:"",pinging:false,loading:false,proxyReachable:null};
let vpnSearch="",vpnSearchTimer=0,vpnSubUrlDraft="";
function receiveVpnClipboard(text){const t=(text||"").trim();if(!t){toast("Буфер обмена пуст");return}vpnSubUrlDraft=t;const inp=$("#vpnSubUrl");if(inp){inp.value=t;inp.focus();toast("Ссылка вставлена из буфера");}}

function receiveVpn(data){
 const prevCount=(vpnState.subscriptions||[]).length;
 vpnState=data||vpnState;
 if((vpnState.subscriptions||[]).length>prevCount&&!vpnState.error)vpnSubUrlDraft="";
 const railBtn=$('#rail [data-go="vpn"]');
 if(railBtn){
  railBtn.classList.toggle("vpnOn",!!vpnState.enabled);
  railBtn.title=vpnState.enabled?"VPN включён (только браузер)":"VPN (только браузер)";
 }
 if(panel==="vpn")renderVpn();
}

function fmtGb(bytes){
 if(!bytes||bytes<=0)return "0 ГБ";
 return (bytes/(1024*1024*1024)).toFixed(bytes>10*1024*1024*1024?0:1)+" ГБ";
}
function fmtExpire(unix){
 if(!unix||unix<=0)return "∞";
 try{return new Date(unix*1000).toLocaleDateString("ru-RU")}catch{return "—"}
}

function filterVpnNodesInPlace(){
 const needle=vpnSearch.trim().toLowerCase();
 for(const box of $$("#content .vpnNode")){
  const txt=(box.dataset.search||"").toLowerCase();
  box.hidden=!!needle&&!txt.includes(needle);
 }
}

function renderVpn(){
 const v=vpnState;
 const subs=v.subscriptions||[];
 const needle=vpnSearch.trim().toLowerCase();

 const subCards=subs.length?subs.map(s=>{
  const used=(s.upload||0)+(s.download||0);
  const pct=s.total>0?Math.min(100,Math.round(used*100/s.total)):0;
  const totalLabel=s.total>0?fmtGb(s.total):"∞";
  const sorted=[...(s.nodes||[])].sort((a,b)=>{
   const pa=a.pingMs>0?a.pingMs:999999;
   const pb=b.pingMs>0?b.pingMs:999999;
   return pa-pb;
  });
  const nodesHtml=sorted.map(n=>{
   const sel=n.id===v.selectedNodeId;
   const ping=n.pingMs==null?"—":n.pingMs<0?"n/a":n.pingMs+"ms";
   const pingCls=n.pingMs>0&&n.pingMs<250?"good":n.pingMs>=250?"mid":"bad";
   const hay=(n.name+" "+n.tags+" "+n.host).toLowerCase();
   const hide=needle&&!hay.includes(needle)?" hidden":"";
   return '<button class="vpnNode'+(sel?" selected":"")+'" data-vpn-node="'+esc(n.id)+'" data-vpn-sub="'+esc(s.id)+'" data-search="'+esc(hay)+'"'+hide+'>'
    +'<span class="trim"><b>'+esc(n.name||n.host)+'</b><small>'+esc(n.tags||n.protocol.toUpperCase())+'</small></span>'
    +'<em class="vpnPing '+pingCls+'">'+esc(ping)+'</em>'
    +'</button>';
  }).join("");
  return '<div class="vpnSub">'
   +'<div class="vpnSubHead"><div class="trim"><b>'+esc(s.title||"Подписка")+'</b>'
   +'<small>'+esc(s.updatedAt||"не обновлялась")+(s.updateIntervalHours?' · авто '+s.updateIntervalHours+'ч.':"")+'</small></div>'
   +'<button class="vpnIconBtn" data-vpn-refresh="'+esc(s.id)+'" title="Обновить подписку" aria-label="Обновить подписку" '+(v.loading?"disabled":"")+'>'+icon("refresh")+'</button>'
   +'<button class="vpnIconBtn" data-vpn-ping="'+esc(s.id)+'" title="Тест пинга" aria-label="Тест пинга" '+(v.pinging?"disabled":"")+'>'+icon("ping")+'</button>'
   +'<button class="vpnIconBtn warn" data-vpn-del-sub="'+esc(s.id)+'" title="Удалить подписку" aria-label="Удалить подписку">'+icon("x")+'</button>'
   +'</div>'
   +'<div class="vpnQuota"><div class="vpnBar"><i style="width:'+pct+'%"></i></div><small>'+fmtGb(used)+' / '+totalLabel+' · Истекает: '+fmtExpire(s.expire)+'</small></div>'
   +(s.error?'<p class="extStatus warn">'+icon("x")+'<span>'+esc(s.error)+'</span></p>':"")
   +'<div class="vpnNodes">'+(nodesHtml||'<small class="muted">Нет серверов</small>')+'</div>'
   +'</div>';
 }).join(""):'<div class="empty">'+icon("vpn")+'<strong>Подписки не добавлены</strong><p>Вставьте ссылку на подписку Happ, чтобы увидеть серверы.</p><button class="secondary" data-vpn-paste="1" style="margin-top:10px">'+icon("plus")+'Вставить из буфера</button></div>';

 const activeSub=subs.find(s=>s.id===v.selectedSubId)||subs[0];
 const activeNode=(activeSub?.nodes||[]).find(n=>n.id===v.selectedNodeId);

 const proxyCls=v.proxyReachable===true?"ok":v.proxyReachable===false?"bad":"";
 const proxyTxt=v.proxyReachable===true?"Локальный прокси доступен":v.proxyReachable===false?"Порт прокси не отвечает":"Проверка порта прокси…";

 content.innerHTML=
  '<div class="vpnHero'+(v.enabled?" on":"")+'">'
  +'<div class="vpnHeroLeft"><i>'+icon("vpn")+'</i><div class="trim"><strong>'+(v.enabled?"VPN включён":"VPN выключен")+'</strong><small>'+esc(activeNode?activeNode.name:v.status)+'</small></div></div>'
  +'<button class="extSwitch" role="switch" aria-checked="'+(v.enabled?"true":"false")+'" data-vpn-toggle="1" title="Включить / выключить VPN"><i></i></button>'
  +'</div>'
  +(tab.url?'<div class="vpnLiveRow"><span>Переключение без перезапуска</span><button class="secondary" data-vpn-reload="1">Обновить вкладку</button></div>':"")
  +(v.error?'<p class="extStatus warn">'+icon("x")+'<span>'+esc(v.error)+'</span></p>':"")
  +'<h3>Подписка (Happ / VLESS / VMess / Trojan)</h3>'
  +'<div class="vpnAddRow"><input id="vpnSubUrl" class="field" placeholder="https://..., sub:// или vless://..." spellcheck="false" value="'+esc(vpnSubUrlDraft)+'"><button class="secondary" data-vpn-paste="1" title="Вставить из буфера" aria-label="Вставить из буфера">'+icon("copy")+'</button><button class="primary" data-vpn-add-sub="1" '+(v.loading?"disabled":"")+'>'+(v.loading?"Загрузка…":icon("plus")+"Добавить")+'</button></div>'
  +'<div class="vpnToolsRow"><input id="vpnFilter" class="field" placeholder="Поиск сервера..." value="'+esc(vpnSearch)+'">'
  +'<button class="secondary" data-vpn-ping="" '+(v.pinging?"disabled":"")+'>'+icon("ping")+(v.pinging?"Пинг…":"Тест пинга")+'</button></div>'
  +(subs.length?'<div class="vpnInlineBtns"><button class="secondary" data-vpn-best="1">'+icon("zap")+'Лучший сервер</button><button class="secondary" data-vpn-cores="1">'+icon("folder")+'Папка cores</button></div>':"")
  +subCards
  +'<h3>Транспорт (только браузер)</h3>'
  +'<label class="row">Режим<select id="vpnTransport">'
  +'<option value="proxy"'+(v.transport==="proxy"?" selected":"")+'>Прокси (Happ / локальный)</option>'
  +'<option value="xray"'+(v.transport==="xray"?" selected":"")+'>Xray Core (xray.exe)</option>'
  +'<option value="singbox"'+(v.transport==="singbox"?" selected":"")+'>Sing-box Core (sing-box.exe)</option>'
  +'</select></label>'
  +(v.transport==="proxy"?'<div class="vpnProxyState '+proxyCls+'"><i></i><span>'+proxyTxt+'</span><button data-vpn-check-proxy="1" title="Проверить снова">'+icon("refresh")+'</button></div>':"")
  +'<label>Локальный прокси (для режима «Прокси»)<input id="vpnLocalProxy" class="field" value="'+esc(v.localProxy||"http://127.0.0.1:10808")+'" placeholder="http://127.0.0.1:10808"></label>'
  +'<label class="row">Использовать локальный DNS<input id="vpnLocalDns" type="checkbox"'+(v.localDns?" checked":"")+'></label>'
  +'<p class="muted">Системные настройки Windows не изменяются. Файл vpn.json в профиле содержит ключи подписок — не передавайте папку профиля другим.</p>'
  +'<h3>Правила для сайтов</h3>'
  +'<label class="row">Маршрут<select id="vpnMode">'
  +'<option value="all"'+(v.mode==="all"?" selected":"")+'>Весь браузер через VPN</option>'
  +'<option value="bypass"'+(v.mode==="bypass"?" selected":"")+'>Кроме списка «Без VPN»</option>'
  +'<option value="only"'+(v.mode==="only"?" selected":"")+'>Только для «Всегда через VPN»</option>'
  +'</select></label>'
  +'<label>Всегда через VPN (по одному домену в строке)<textarea id="vpnAlways" class="field vpnArea" rows="3" placeholder="youtube.com\n*.openai.com">'+esc((v.alwaysDomains||[]).join("\n"))+'</textarea></label>'
  +'<label>Без VPN — напрямую<textarea id="vpnBypass" class="field vpnArea" rows="3" placeholder="localhost\n*.ru\n192.168.*">'+esc((v.bypassDomains||[]).join("\n"))+'</textarea></label>'
  +'<button class="primary vpnSaveBtn" data-vpn-save="1">'+icon("check")+'Сохранить правила и транспорт</button>';

 const filter=$("#vpnFilter");
 if(filter)filter.oninput=()=>{
  vpnSearch=filter.value;
  clearTimeout(vpnSearchTimer);
  vpnSearchTimer=setTimeout(filterVpnNodesInPlace,60);
 };
 const subInp=$("#vpnSubUrl");
 if(subInp){
  subInp.oninput=()=>{vpnSubUrlDraft=subInp.value;};
  subInp.onkeydown=e=>{
   if(e.key==="Enter"){
    e.preventDefault();
    const url=subInp.value.trim();
    if(!url){toast("Вставьте ссылку на подписку");return;}
    if(vpnState.loading)return;
    vpnSubUrlDraft=url;
    send("vpn",{action:"addSub",url});
   }
  };
 }
}

function vpnClick(b){
 const d=b.dataset;
 if(d.vpnToggle){send("vpn",{action:"toggle",enabled:!vpnState.enabled});return true}
 if(d.vpnReload){send("reload");return true}
 if(d.vpnCheckProxy){send("vpn",{action:"checkProxy"});return true}
 if(d.vpnBest){send("vpn",{action:"selectBest"});return true}
 if(d.vpnCores){send("vpn",{action:"openCores"});return true}
 if(d.vpnPaste){
  if(navigator.clipboard&&navigator.clipboard.readText){
   navigator.clipboard.readText().then(t=>{
    const v=(t||"").trim();
    if(v)receiveVpnClipboard(v);else send("vpn",{action:"readClipboard"});
   }).catch(()=>send("vpn",{action:"readClipboard"}));
  }else{send("vpn",{action:"readClipboard"});}
  return true;
 }
 if(d.vpnAddSub){
  const url=($("#vpnSubUrl")?.value||vpnSubUrlDraft||"").trim();
  if(!url){toast("Вставьте ссылку на подписку");$("#vpnSubUrl")?.focus();return true}
  if(vpnState.loading)return true;
  vpnSubUrlDraft=url;
  send("vpn",{action:"addSub",url});return true;
 }
 if(d.vpnRefresh){send("vpn",{action:"refreshSub",id:d.vpnRefresh});return true}
 if(d.vpnDelSub){
  if(!b.dataset.confirm){b.dataset.confirm="1";b.title="Нажмите ещё раз для удаления";toast("Нажмите ещё раз, чтобы удалить подписку");setTimeout(()=>{delete b.dataset.confirm;b.title="Удалить подписку"},3000);return true}
  send("vpn",{action:"removeSub",id:d.vpnDelSub});return true
 }
 if(d.vpnPing!=null){send("vpn",{action:"pingAll",subId:d.vpnPing||null});return true}
 if(d.vpnNode){send("vpn",{action:"selectNode",subId:d.vpnSub,nodeId:d.vpnNode});return true}
 if(d.vpnSave){
  const lines=id=>($("#"+id)?.value||"").split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  send("vpn",{
   action:"settings",
   transport:$("#vpnTransport").value,
   localProxy:$("#vpnLocalProxy").value.trim(),
   localDns:$("#vpnLocalDns").checked,
   mode:$("#vpnMode").value,
   alwaysDomains:lines("vpnAlways"),
   bypassDomains:lines("vpnBypass")
  });
  return true;
 }
 return false;
}
