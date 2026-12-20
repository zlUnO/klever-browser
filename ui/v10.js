"use strict";
Object.assign(titles,{
 sourceView:"Исходный код (Ctrl+U)",
 kleverLinks:"Служебные страницы klever://",
 siteInfo:"Что сайт о вас знает",
 dataViewer:"Просмотрщик CSV / JSON",
 templates:"Шаблоны текста",
 agentPanel:"AI-агент и CLI",
 miniPlayer:"Мини-плеер",
 fingerprint:"Отпечаток браузера (Гео)"
});

let v10State={tabIndicator:"line",themeTransition:true,minerGuard:true,clickjackGuard:true,httpPasswordWarn:true,shortUrlExpand:true,autoMaxQuality:false,weatherCity:"",textTemplates:[],agentRunning:false,agentPort:0,agentToken:""};
let sourceData={url:"",title:"",code:""};
let siteInfoData=null;
let vpnExitData=null;
let fpState=null;

// #2 Mouse-wheel tab switching over tab strip
document.addEventListener("wheel",e=>{
 const strip=e.target.closest("#strip");
 if(!strip||!state?.tabs||state.tabs.length<2)return;
 e.preventDefault();
 const idx=state.tabs.findIndex(t=>t.id===state.id);
 if(idx<0)return;
 const step=e.deltaY>0?1:-1;
 const next=state.tabs[(idx+step+state.tabs.length)%state.tabs.length];
 if(next)send("select",next.id);
},{passive:false});

function receiveV10Message(m){
 if(m.v10){
  v10State=m.v10;
  document.body.dataset.tabInd=v10State.tabIndicator||"line";
  document.body.classList.toggle("smoothTheme",!!v10State.themeTransition);
  if(panel==="templates")renderTemplates();
  if(panel==="agentPanel")renderAgentPanel();
 }
 if(m.sourceData){sourceData=m.sourceData;if(panel==="sourceView")renderSourceView()}
 if(m.siteInfoData){siteInfoData=m.siteInfoData;if(panel==="siteInfo")renderSiteInfo()}
 if(m.fingerprint){fpState=m.fingerprint;if(panel==="fingerprint")renderFingerprint()}
 if(m.vpnExit){
  vpnExitData=m.vpnExit;
  const vb=$('[data-go="vpn"]');
  if(vb&&vpnExitData.ip)vb.title="VPN · "+vpnExitData.ip+(vpnExitData.country?" ("+vpnExitData.country+")":"");
 }
 if(m.weather)renderWeatherChip(m.weather);
 if(m.expandedUrl&&m.expandedUrl.expanded!==m.expandedUrl.original){
  toast("→ "+m.expandedUrl.expanded);
 }
 if(m.pickedColor){
  toast("Цвет: "+m.pickedColor.hex+" / "+m.pickedColor.rgb);
 }
}

// #18 Pure STATIC JS/HTML/CSS Deobfuscator (10 methods, ZERO eval!)
function staticDeobfuscate(input,method){
 let s=String(input||"");
 if(method==="all"||method==="htmlEntities"){
  s=s.replace(/&#x([0-9a-f]+);/gi,(_,h)=>{const n=parseInt(h,16);return n>0&&n<0x110000?String.fromCodePoint(n):_})
     .replace(/&#(\d+);/g,(_,d)=>{const n=parseInt(d,10);return n>0&&n<0x110000?String.fromCodePoint(n):_})
     .replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'");
 }
 if(method==="all"||method==="url"){
  s=s.replace(/(?:%[0-9A-Fa-f]{2}){2,}/g,m=>{try{return decodeURIComponent(m)}catch{return m}});
 }
 if(method==="all"||method==="jsEscape"){
  s=s.replace(/\\u\{([0-9a-fA-F]+)\}/g,(_,h)=>{const n=parseInt(h,16);return n>0&&n<0x110000?String.fromCodePoint(n):_})
     .replace(/\\u([0-9a-fA-F]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16)))
     .replace(/\\x([0-9a-fA-F]{2})/g,(_,h)=>String.fromCharCode(parseInt(h,16)));
 }
 if(method==="all"||method==="octal"){
  s=s.replace(/\\([0-3][0-7]{2})/g,(_,o)=>String.fromCharCode(parseInt(o,8)));
 }
 if(method==="all"||method==="fromCharCode"){
  s=s.replace(/String\.fromCharCode\(\s*([\d,\s]+)\s*\)/g,(_,nums)=>{
   try{
    const arr=nums.split(",").map(x=>parseInt(x.trim(),10)).filter(n=>Number.isFinite(n)&&n>=0&&n<=65535);
    if(!arr.length)return _;
    return JSON.stringify(String.fromCharCode(...arr));
   }catch{return _}
  });
 }
 if(method==="all"||method==="base64"){
  s=s.replace(/atob\(\s*['"]([A-Za-z0-9+/=]{8,})['"]\s*\)/g,(_,b64)=>{
   try{return JSON.stringify(atob(b64))}catch{return _}
  });
 }
 if(method==="all"||method==="packer"){
  s=s.replace(/eval\(function\(p,a,c,k,e,[dr]\)\{[\s\S]*?\}\('([\s\S]*?)',(\d+),(\d+),'([^']*)'\.split\('\|'\)/g,(_,p,aStr,cStr,kStr)=>{
   try{
    let a=parseInt(aStr,10),c=parseInt(cStr,10),k=kStr.split("|");
    const enc=n=>(n<a?"":enc(Math.floor(n/a)))+((n%=a)>35?String.fromCharCode(n+29):n.toString(36));
    let out=p;
    while(c--){if(k[c])out=out.replace(new RegExp("\\b"+enc(c)+"\\b","g"),k[c])}
    return out;
   }catch{return _}
  });
 }
 if(method==="all"||method==="hexArray"){
  const m=s.match(/(?:const|let|var)\s+(_0x[a-f0-9]+)\s*=\s*\[([\s\S]{1,2000}?)\]\s*;/i);
  if(m){
   try{
    const arrName=m[1];
    const items=m[2].match(/['"](?:\\.|[^'"\\])*['"]/g)||[];
    if(items.length){
     const rx=new RegExp(arrName+"\\[(\\d+)\\]","g");
     s=s.replace(rx,(orig,idx)=>{const i=parseInt(idx,10);return items[i]!=null?items[i]:orig});
    }
   }catch{}
  }
 }
 if(method==="all"||method==="json"){
  const t=s.trim();
  if((t.startsWith("{")&&t.endsWith("}"))||(t.startsWith("[")&&t.endsWith("]"))){
   try{s=JSON.stringify(JSON.parse(t),null,2)}catch{}
  }
 }
 if(method==="all"||method==="beautify"){
  s=s.replace(/;\s*/g,";\n").replace(/\{\s*/g,"{\n  ").replace(/\s*\}/g,"\n}\n").replace(/\n{3,}/g,"\n\n");
 }
 return s;
}

function renderSourceView(){
 const code=sourceData.code||"";
 content.innerHTML='<div class="featBox">'+
 '<small class="trim">'+esc(sourceData.url||"Нет открытой страницы")+'</small>'+
 '<div class="histImportBtns">'+
 '<button class="histImportBtn" data-deob="all">Авто-деобфускация</button>'+
 '<button class="histImportBtn" data-deob="base64">Base64</button>'+
 '<button class="histImportBtn" data-deob="url">URL</button>'+
 '<button class="histImportBtn" data-deob="htmlEntities">HTML</button>'+
 '<button class="histImportBtn" data-deob="jsEscape">\\x/\\u</button>'+
 '<button class="histImportBtn" data-deob="fromCharCode">CharCode</button>'+
 '<button class="histImportBtn" data-deob="packer">Packer</button>'+
 '<button class="histImportBtn" data-deob="beautify">Формат</button>'+
 '</div>'+
 '<pre id="srcOut" class="srcPre">'+esc(code)+'</pre></div>';
}

function renderKleverLinks(){
 const links=["settings","vpn","shield","extensions","history","bookmarks","downloads","privacy","tasks","notes","snippets","source","info"];
 content.innerHTML='<div class="group">'+links.map(l=>'<button class="row" data-klever="klever://'+l+'">klever://'+l+'</button>').join("")+'</div>';
}

function renderSiteInfo(){
 const s=siteInfoData||{};
 content.innerHTML='<div class="featBox">'+
 '<div class="infoRow"><span>Сайт</span><b>'+esc(s.host||"—")+'</b></div>'+
 '<div class="infoRow"><span>User-Agent</span><small>'+esc(s.ua||navigator.userAgent)+'</small></div>'+
 '<div class="infoRow"><span>Язык</span><b>'+esc(navigator.language)+'</b></div>'+
 '<div class="infoRow"><span>Часовой пояс</span><b>'+esc(Intl.DateTimeFormat().resolvedOptions().timeZone)+'</b></div>'+
 '<div class="infoRow"><span>Экран / DPR</span><b>'+screen.width+'×'+screen.height+' @'+devicePixelRatio+'x</b></div>'+
 '<div class="infoRow"><span>WebView2</span><b>'+esc(s.runtime||"—")+'</b></div>'+
 '<div class="infoRow"><span>VPN выход</span><b>'+(s.vpnEnabled?(esc(s.vpnIp||"Проверка…")+(s.vpnCountry?" · "+esc(s.vpnCountry):"")):"Выключен")+'</b></div>'+
 (s.homograph?'<div class="histImportMsg err">'+esc(s.homographReason)+'</div>':"")+
 '<button class="secondary" data-v10="vpnExit">Обновить IP выхода VPN</button>'+
 '<button class="secondary" data-v10="saveUrl">Сохранить ярлык .url</button>'+
 '<button class="secondary" data-v10="pickColor">Пипетка цвета (HEX/RGB)</button>'+
 '</div>';
}

// #16 CSV/TSV & JSON Table Viewer
function parseCsvRows(text){
 const sep=text.includes("\t")?"\t":(text.includes(";")?";":",");
 return text.trim().split(/\r?\n/).slice(0,200).map(line=>line.split(sep).map(c=>c.trim().replace(/^"|"$/g,"")));
}
function renderDataViewer(){
 content.innerHTML='<div class="featBox">'+
 '<textarea id="dvInput" class="field" rows="4" placeholder="Вставьте CSV, TSV или JSON…"></textarea>'+
 '<div class="histImportBtns"><button class="primary" data-dv="table">Таблица</button><button class="secondary" data-dv="pretty">Форматировать JSON</button></div>'+
 '<div id="dvOut"></div></div>';
}

// #19 Text Expander Templates
function renderTemplates(){
 const rows=(v10State.textTemplates||[]).map(t=>
  '<div class="taskRow"><div class="trim"><b>'+esc(t.trigger)+'</b><small>'+esc(t.value)+'</small></div>'+
  '<button class="histImportBtn" data-tpl-del="'+esc(t.id)+'">×</button></div>'
 ).join("");
 content.innerHTML='<div class="featBox">'+
 '<input id="tplTrig" class="field" placeholder="Триггер (например, ;mail)">'+
 '<textarea id="tplVal" class="field" rows="2" placeholder="Текст для вставки"></textarea>'+
 '<button class="primary" data-tpl-save="1">Сохранить шаблон</button>'+
 '<p class="muted">Шаблоны хранятся локально в профиле в открытом виде — не сохраняйте в них пароли.</p></div>'+
 '<div class="featList">'+rows+'</div>';
}

// #26 Single-EXE AI Agent & CLI Panel
function renderAgentPanel(){
 const s=v10State;
 content.innerHTML='<div class="featBox">'+
 '<div class="infoRow"><span>Статус API</span><b>'+(s.agentRunning?"Запущен на 127.0.0.1:"+s.agentPort:"Остановлен")+'</b></div>'+
 '<input id="agPort" class="field" type="number" min="1024" max="65535" value="'+(s.agentPort||9229)+'" placeholder="Порт (например, 9229)">'+
 (s.agentToken?'<small class="trim">Токен: '+esc(s.agentToken)+'</small>':"")+
 '<div class="histImportBtns">'+
 '<button class="primary" data-agent="'+(s.agentRunning?"stop":"start")+'">'+(s.agentRunning?"Остановить API":"Запустить API (127.0.0.1)")+'</button></div>'+
 '<p class="muted">CLI: Клевер.exe --cli tabs · open &lt;url&gt; · text &lt;id&gt; · screenshot &lt;id&gt; · vpn on|off</p></div>';
}

function renderWeatherChip(w){
 let chip=$("#weatherChip");
 if(!chip){
  const foot=$("#start footer");if(!foot)return;
  chip=document.createElement("button");chip.id="weatherChip";chip.type="button";
  chip.onclick=()=>{const c=prompt("Город для виджета погоды:",v10State.weatherCity||"");if(c!==null)send("v10",{action:"weather",city:c})};
  foot.append(chip);
 }
 chip.textContent=w.ok?(w.city+" · "+w.temp+" · "+w.desc):(w.city?"Погода: "+w.error:"Погода");
}

function renderV10Panel(){
 if(panel==="sourceView")renderSourceView();
 else if(panel==="kleverLinks")renderKleverLinks();
 else if(panel==="siteInfo")renderSiteInfo();
 else if(panel==="dataViewer")renderDataViewer();
 else if(panel==="templates")renderTemplates();
 else if(panel==="agentPanel")renderAgentPanel();
 else if(panel==="fingerprint")renderFingerprint();
}

document.addEventListener("click",e=>{
 const b=e.target.closest("button");if(!b)return;
 const d=b.dataset;
 if(d.deob){
  const out=$("#srcOut");if(out)out.textContent=staticDeobfuscate(sourceData.code||"",d.deob);
 }else if(d.klever){
  send("open",d.klever);
 }else if(d.v10){
  send("v10",{action:d.v10});
 }else if(d.dv){
  const txt=($("#dvInput")?.value||"").trim(),out=$("#dvOut");if(!out||!txt)return;
  if(d.dv==="pretty"){
   try{out.innerHTML='<pre class="srcPre">'+esc(JSON.stringify(JSON.parse(txt),null,2))+'</pre>'}
   catch(err){out.innerHTML='<div class="histImportMsg err">'+esc(err.message)+'</div>'}
  }else{
   const rows=parseCsvRows(txt);
   out.innerHTML='<div class="dvScroll"><table class="dvTable">'+rows.map((r,i)=>'<tr>'+r.map(c=>i===0?'<th>'+esc(c)+'</th>':'<td>'+esc(c)+'</td>').join("")+'</tr>').join("")+'</table></div>';
  }
 }else if(d.tplSave){
  send("v10",{action:"templateSave",trigger:$("#tplTrig").value,value:$("#tplVal").value});
 }else if(d.tplDel){
  send("v10",{action:"templateDelete",id:d.tplDel});
 }else if(d.fp){
  if(d.fp==="generate")send("fingerprint",{action:"generate",country:$("#fpCountry")?.value||"FI"});
  else if(d.fp==="toggle")send("fingerprint",{action:"toggle",enabled:!(fpState?.profile?.enabled)});
  else send("fingerprint",{action:d.fp});
 }else if(d.agent){
  send("v10",{action:"agentToggle",enabled:d.agent==="start",port:+($("#agPort")?.value||9229)});
 }
});

function renderFingerprint(){
 const st=fpState||{profile:{country:"FI",timezone:"Europe/Helsinki",language:"fi-FI",locale:"fi-FI",enabled:false},presets:[],vpnCountry:""};
 const pr=st.profile||{};
 const opts=(st.presets||[{code:"FI",name:"Финляндия",timezone:"Europe/Helsinki"},{code:"DE",name:"Германия",timezone:"Europe/Berlin"},{code:"NL",name:"Нидерланды",timezone:"Europe/Amsterdam"},{code:"GB",name:"Великобритания",timezone:"Europe/London"},{code:"US",name:"США",timezone:"America/New_York"},{code:"RU",name:"Россия",timezone:"Europe/Moscow"}])
  .map(p=>'<option value="'+esc(p.code)+'"'+(p.code===pr.country?" selected":"")+'>'+esc(p.name)+" ("+esc(p.code)+") · "+esc(p.timezone)+'</option>').join("");
 content.innerHTML='<div class="featBox">'+
 '<div class="infoRow"><span>Страна VPN</span><b>'+esc(st.vpnCountry||"Не определена")+'</b></div>'+
 '<button class="row shieldToggle" data-fp="toggle" role="switch" aria-checked="'+(!!pr.enabled)+'">Применить в браузере<i></i></button>'+
 '<label>Страна / профиль<select id="fpCountry" class="field">'+opts+'</select></label>'+
 '<div class="histImportBtns">'+
 '<button class="primary" data-fp="matchVpn">Подобрать под IP VPN</button>'+
 '<button class="secondary" data-fp="generate">Сгенерировать профиль</button>'+
 '</div>'+
 '<div class="infoRow"><span>Таймзона</span><b>'+esc(pr.timezone||"—")+'</b></div>'+
 '<div class="infoRow"><span>Язык / локаль</span><b>'+esc(pr.language||"—")+' / '+esc(pr.locale||"—")+'</b></div>'+
 '<pre class="srcPre">'+esc(JSON.stringify(pr,null,2))+'</pre>'+
 '<div class="histImportBtns">'+
 '<button class="secondary" data-fp="copyJson">Копировать JSON</button>'+
 '<button class="secondary" data-fp="exportJson">Скачать JSON</button>'+
 '</div></div>';
}
