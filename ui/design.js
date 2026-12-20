"use strict";

/* Вкладки */

let fitKey="";
let designFitFrame=0;

function fitTabs(){
 const strip=$("#strip"),list=$("#tabs");
 if(!strip||!list)return;

 const count=list.childElementCount;
 if(!count||!strip.clientWidth){
  fitKey="";
  return;
 }

 const px=v=>parseFloat(v)||0;

 const width=el=>{
  if(!el)return 0;
  const s=getComputedStyle(el);
  if(s.display==="none")return 0;
  return el.offsetWidth+px(s.marginLeft)+px(s.marginRight);
 };

 const style=getComputedStyle(strip);
 const listStyle=getComputedStyle(list);
 const drag=$("#drag");

 const gap=px(listStyle.columnGap);
 const dragWidth=drag?px(getComputedStyle(drag).minWidth):0;

 const available=strip.clientWidth
  -px(style.paddingLeft)
  -px(style.paddingRight)
  -width($("#windowKeys"))
  -width($("#addTab"))
  -dragWidth
  -px(listStyle.paddingLeft)
  -px(listStyle.paddingRight)
  -gap*Math.max(0,count-1);

 const key=[available,count,gap].join("/");

 if(key===fitKey)return;
 fitKey=key;

 const icons=available/count<109;

 document.body.classList.toggle("iconTabs",icons);

 cancelAnimationFrame(designFitFrame);

 designFitFrame=requestAnimationFrame(()=>{
  if(!list.isConnected||list.scrollWidth<=list.clientWidth)return;

  list.querySelector(".selected")?.scrollIntoView({
   block:"nearest",
   inline:"nearest",
   behavior:"instant"
  });
 });
}

const designHeader=$("header");

designHeader?.addEventListener("transitionend",e=>{
 if(e.target!==designHeader)return;
 layout();
 fitTabs();
});

const designStripObserver=new ResizeObserver(()=>{
 fitTabs();
});

for(const selector of ["#strip","#windowKeys","#addTab"]){
 const el=$(selector);
 if(el)designStripObserver.observe(el);
}

document.fonts?.ready.then(()=>{
 fitKey="";
 fitTabs();
});


/* Формы элементов */

const forms={
 cut:"Срез",
 soft:"Мягкая",
 square:"Прямая",
 pill:"Капсула",
 blade:"Лезвие",
 leaf:"Лист",
 arc:"Арка",
 ticket:"Билет",
 chip:"Чип",
 orbit:"Орбита",
 shield:"Щит",
 facet:"Грань"
};

const profiles={
 cut:["10px 2px","bevel"],
 soft:["11px","round"],
 square:["2px","round"],
 pill:["60px","round"],
 blade:["2px 15px","bevel"],
 leaf:["17px 3px","round"],
 arc:["18px 18px 3px 3px","round"],
 ticket:["6px","scoop"],
 chip:["5px 1px","notch"],
 orbit:["18px 4px 4px 18px","round"],
 shield:["3px 3px 13px 13px","bevel"],
 facet:["9px","bevel"]
};

let shapeGroup="tabs";

const validShape=value=>
 Object.hasOwn(profiles,value)?value:"soft";

function shapePanel(){
 const key={
  tabs:p.game?"tabForm":"dayTabs",
  buttons:p.game?"buttonForm":"dayButtons",
  tiles:"tileForm"
 }[shapeGroup];

 const options=[
  ["tabs","Вкладки"],
  ["buttons","Кнопки"],
  ["tiles","Плитки"]
 ];

 const picker=options.map(([value,label])=>
  pick("formgroup",value,label,shapeGroup===value)
 ).join("");

 const buttons=Object.entries(forms).map(([variant,label])=>{
  const [radius,corner]=profiles[variant];

  return `<button type="button"
   data-form="${key}"
   data-variant="${variant}"
   aria-pressed="${validShape(p[key])===variant}">
   <i style="border-radius:${radius};corner-shape:${corner}"></i>
   ${label}
  </button>`;
 }).join("");

 return `<div class="scopePicker">${picker}</div>
  <h3>Форма</h3>
  <div class="forms">${buttons}</div>`;
}


/* Настройки обводок */

const groups={
 tab:["Активная вкладка",".tab.selected",true],
 rest:["Остальные вкладки",".tab:not(.selected)",false],
 add:["Новая вкладка","#addTab",true],
 nav:["Кнопки навигации","#tools [data-go=back],#tools [data-go=forward],#tools [data-go=reload]",false],
 menu:["Меню и панель","#tools [data-go=sidebar],#tools [data-go=menu]",true],
 window:["Кнопки окна","#windowKeys button",false],
 address:["Адресная строка","#addressForm",true],
 rail:["Боковая панель","#rail button:not(.brand):not([data-go=game])",false],
 search:["Поиск","#searchForm",true],
 tiles:["Быстрые ссылки",".tile i",true],
 settings:["Кнопка «Настроить»","#themeBtn",true]
};

let target="all";
let edgeConfigs={};
let advanced=false;

const designKey=()=>
 (p.game?"game-":"normal-")+
 (p.customColors?"custom":p.theme);

const design=()=>p.outlines?.[designKey()]||{};

const baseEdge=()=>({
 type:p.game?"gradient":"off",
 palette:true,
 a:"#aaf7d4",
 b:"#83a6ff",
 width:1,
 alpha:90,
 angle:125,
 play:"always",
 seconds:5,
 direction:"normal",
 ease:"linear",
 length:70,
 intensity:95
});

const designClamp=(value,min,max,fallback)=>{
 const n=Number(value);
 return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback;
};

function designColor(value,fallback){
 if(typeof value!=="string")return fallback;

 if(/^#[0-9a-f]{6}$/i.test(value))return value;

 if(/^#[0-9a-f]{3}$/i.test(value)){
  return "#"+value.slice(1).split("").map(c=>c+c).join("");
 }

 return fallback;
}

function designPalette(){
 const pair=p.customColors
  ?[p.a,p.b]
  :themes[p.theme]
   ?pairColors(themes[p.theme])
   :[];

 return [
  designColor(pair?.[0],"#aaf7d4"),
  designColor(pair?.[1],"#83a6ff")
 ];
}

function edgeFor(group){
 const current=design();
 const defaults=baseEdge();

 if(group!=="all"&&!groups[group]?.[2]){
  defaults.type="off";
 }

 const stored=current[group]||current.all||{};
 const c={...defaults,...stored};

 if(!["off","solid","gradient","flow"].includes(c.type)){
  c.type=defaults.type;
 }

 if(!["always","auto","hover"].includes(c.play)){
  c.play="always";
 }

 if(!["normal","reverse","alternate"].includes(c.direction)){
  c.direction="normal";
 }

 c.ease=c.ease==="ease-in-out"?"ease-in-out":"linear";
 c.palette=c.palette!==false;

 c.a=designColor(c.a,defaults.a);
 c.b=designColor(c.b,defaults.b);

 c.width=designClamp(c.width,1,5,1);
 c.alpha=designClamp(c.alpha,10,100,90);
 c.angle=designClamp(c.angle,0,360,125);
 c.seconds=designClamp(c.seconds,1,20,5);
 c.length=designClamp(c.length,20,260,70);
 c.intensity=designClamp(c.intensity,5,100,95);

 return c;
}

function edgeStyle(c){
 const vars={
  one:c.palette?"var(--a)":c.a,
  two:c.palette?"var(--b)":c.b,
  thick:c.width+"px",
  tilt:c.angle+"deg",
  alphaEdge:c.alpha/100,
  trail:c.length+"px",
  shine:c.intensity/100
 };

 return Object.entries(vars)
  .map(([key,value])=>`--${key}:${value}`)
  .join(";");
}


/* Контраст и применение дизайна */

function designLuma(color){
 const weights=[.2126,.7152,.0722];

 return weights.reduce((total,weight,i)=>{
  const x=parseInt(color.slice(1+i*2,3+i*2),16)/255;
  const linear=x<=.04045?x/12.92:((x+.055)/1.055)**2.4;

  return total+weight*linear;
 },0);
}

let designVisualKey="";

function applyDesign(){
 const body=document.body;

 const tabs=validShape(p.game?p.tabForm:p.dayTabs);
 const buttons=validShape(p.game?p.buttonForm:p.dayButtons);
 const tile=validShape(p.tileForm);

 const [a,b]=designPalette();

 const visualKey=[
  p.game,tabs,buttons,tile,a,b,
  !!p.dayTabs,!!p.dayButtons
 ].join("/");

 if(visualKey!==designVisualKey){
  designVisualKey=visualKey;

  body.dataset.tabs=tabs;
  body.dataset.buttons=buttons;
  body.dataset.tile=tile;

  for(const [name,variant] of [
   ["tab",tabs],
   ["button",buttons],
   ["tile",tile]
  ]){
   const [radius,corner]=profiles[variant];

   body.style.setProperty(`--${name}-radius`,radius);
   body.style.setProperty(`--${name}-corner`,corner);
  }

  body.classList.toggle(
   "customForm",
   !!(p.game||p.dayTabs||p.dayButtons)
  );

  const lumaA=designLuma(a);
  const lumaB=designLuma(b);
  const ink=lumaA*.63+lumaB*.37;
  const dark=Math.min(lumaA,lumaB)<=.19;

  const accent=ink<.12
   ?"color-mix(in srgb,var(--a) 28%,white)"
   :ink<.34
    ?"color-mix(in srgb,var(--a) 42%,white)"
    :"color-mix(in srgb,var(--a) 63%,var(--b))";

  body.style.setProperty("--accent",accent);
  body.style.setProperty("--onFill",dark?"#fff":"#07111d");
  body.classList.toggle("darkFill",dark);

  fitKey="";
  fitTabs();
 }

 const current=design();
 const allowMotion=animateUI();

 edgeConfigs={};

 for(const group of [...Object.keys(groups),"preview"]){
  const c=edgeFor(group==="preview"?target:group);

  const moving=c.type==="flow"&&allowMotion;

  const primary=
   ["tab","address","search"].includes(group)||
   current[group]?.type==="flow";

  const live=
   group==="preview"||
   c.play==="always"||
   (c.play==="auto"&&primary);

  edgeConfigs[group]={
   type:c.type==="flow"&&!moving?"gradient":c.type,
   style:edgeStyle(c),
   live,
   motion:moving?{
    duration:c.seconds*1000,
    direction:c.direction,
    easing:c.ease==="ease-in-out"
     ?"cubic-bezier(.42,0,.58,1)"
     :"linear",
    iterations:Infinity
   }:null
  };
 }

 refreshEdges();
}


/* Движение блика по контуру */

const movingLayers=new Set();
const pendingStrokes=new Set();

let strokeFrame=0;

function queueStroke(layer){
 if(!layer.motion||document.hidden)return;

 pendingStrokes.add(layer);

 if(strokeFrame)return;

 strokeFrame=requestAnimationFrame(()=>{
  strokeFrame=0;

  const pending=[...pendingStrokes];
  pendingStrokes.clear();

  for(const item of pending){
   if(!item.isConnected){
    setMotion(item,null);
    continue;
   }

   if(item.motion)traceStroke(item);
  }
 });
}

function traceStroke(layer){
 const settings=layer.motion;
 const spot=layer.firstElementChild;

 if(!settings||!spot||document.hidden)return;

 const pad=(parseFloat(layer.style.getPropertyValue("--thick"))||1)/2;
 const length=parseFloat(layer.style.getPropertyValue("--trail"))||70;

 const w=layer.clientWidth-pad*2;
 const h=layer.clientHeight-pad*2;

 const previous=layer.effect;

 if(w<=1||h<=1){
  previous?.pause();
  return;
 }

 const style=getComputedStyle(layer);

 const corners=[
  "TopRight",
  "BottomRight",
  "BottomLeft",
  "TopLeft"
 ];

 const compact=w<150&&h<100;

 const radii=corners.map(key=>{
  const value=style["border"+key+"Radius"]||"0";
  const radius=value.endsWith("%")
   ?parseFloat(value)*Math.min(w,h)/100
   :parseFloat(value)||0;

  return Math.max(
   .5,
   Math.min(w/2,h/2,radius-pad)
  );
 });

 const shapes=corners.map(key=>
  style["corner"+key+"Shape"]||"round"
 );

 const pathKey=[
  w,h,pad,length,compact,
  ...radii,...shapes
 ].join("/");

 if(layer.pathKey===pathKey&&previous){
  if(previous.playState==="paused")previous.play();
  return;
 }

 layer.pathKey=pathKey;
 layer.classList.toggle("compactFlow",compact);

 const points=[];
 let distance=0;

 function add(x,y,angle,span){
  const last=points.at(-1);

  if(last){
   const delta=Math.hypot(x-last.x,y-last.y);

   if(delta<.001)return;

   distance+=delta;
  }

  points.push({x,y,angle,span,distance});
 }

 const sideSpan=i=>Math.min(
  length,
  Math.max(
   8,
   (i%2?h:w)-radii[i]-radii[(i+3)%4]
  )
 );

 add(w/2,0,0,sideSpan(0));

 radii.forEach((r,i)=>{
  const dx=i<2?1:-1;
  const dy=i===0||i===3?-1:1;

  const cx=dx>0?w-r:r;
  const cy=dy>0?h-r:r;

  const kind=shapes[i];

  const steps=kind==="bevel"||kind==="notch"
   ?2
   :Math.max(5,Math.min(12,Math.ceil(r/2)));

  if(i===1)add(w,h/2,90,sideSpan(i));
  if(i===2)add(w/2,h,180,sideSpan(i));
  if(i===3)add(0,h/2,270,sideSpan(i));

  for(let j=0;j<=steps;j++){
   const progress=j/steps;
   const rad=(i+progress)*Math.PI/2;

   let x=Math.sin(rad);
   let y=-Math.cos(rad);

   if(kind==="bevel"&&j===1){
    x=dx/2;
    y=dy/2;
   }else if(kind==="scoop"){
    [x,y]=[
     dx*(1-Math.abs(y)),
     dy*(1-Math.abs(x))
    ];
   }else if(kind==="notch"&&j===1){
    x=0;
    y=0;
   }

   add(
    cx+r*x,
    cy+r*y,
    (i+progress)*90,
    Math.min(length,Math.max(8,r*.95,pad*5))
   );
  }
 });

 add(w/2,0,360,sideSpan(0));

 if(!distance||points.length<2)return;

 points.at(-1).angle=360;
 points.at(-1).span=points[0].span;

 const frames=points.map(point=>({
  offset:point.distance/distance,
  transform:
   `translate3d(${point.x+pad}px,${point.y+pad}px,0) `+
   "translate(-50%,-50%)"+
   (compact
    ?` rotate(${point.angle}deg) scaleX(${point.span/32})`
    :"")
 }));

 if(previous){
  previous.effect.setKeyframes(frames);

  if(previous.playState==="paused")previous.play();
 }else{
  layer.effect=spot.animate(frames,settings);
 }
}


/* Управление анимациями */

const pathsChanged=new ResizeObserver(changes=>{
 for(const {target:layer} of changes){
  if(!layer.isConnected){
   setMotion(layer,null);
   continue;
  }

  queueStroke(layer);
 }
});

function setMotion(layer,motion){
 const previous=layer.motion;

 layer.motion=motion;

 if(!motion){
  if(!previous&&!layer.effect)return;

  layer.classList.remove("compactFlow");

  layer.motionKey="";
  layer.pathKey="";

  movingLayers.delete(layer);
  pendingStrokes.delete(layer);

  pathsChanged.unobserve(layer);

  layer.effect?.cancel();
  layer.effect=null;

  layer.replaceChildren();

  return;
 }

 const key=[
  layer.style.getPropertyValue("--thick"),
  layer.style.getPropertyValue("--trail"),
  document.body.dataset.tabs,
  document.body.dataset.buttons,
  document.body.dataset.tile,
  p.game
 ].join("/");

 if(previous&&layer.effect){
  const timingChanged=
   previous.duration!==motion.duration||
   previous.direction!==motion.direction||
   previous.easing!==motion.easing;

  if(timingChanged){
   const time=Number(layer.effect.currentTime)||0;
   const progress=time/previous.duration;

   layer.effect.effect.updateTiming(motion);
   layer.effect.currentTime=progress*motion.duration;
  }
 }

 if(layer.motionKey===key&&layer.firstElementChild)return;

 layer.motionKey=key;
 layer.pathKey="";

 if(!layer.firstElementChild){
  layer.append(document.createElement("em"));
 }

 if(!movingLayers.has(layer)){
  movingLayers.add(layer);
  pathsChanged.observe(layer);
 }

 queueStroke(layer);
}

function getStroke(el){
 const last=el.lastElementChild;

 if(last?.classList.contains("stroke"))return last;

 return el.querySelector(":scope > .stroke");
}

function motionFor(el){
 const layer=getStroke(el);

 if(!layer)return;

 const c=edgeConfigs[layer.group];

 if(!c)return;

 const live=c.motion&&(
  c.live||
  el.matches(":hover,:focus-visible,:focus-within")
 );

 setMotion(layer,live?c.motion:null);
}

const designHoverQueue=new Set();
let designHoverFrame=0;

for(const type of ["pointerover","pointerout","focusin","focusout"]){
 document.addEventListener(type,event=>{
  const el=event.target.closest?.("[data-outlined]");

  if(!el)return;

  if(event.relatedTarget instanceof Node&&el.contains(event.relatedTarget)){
   return;
  }

  const layer=getStroke(el);
  const config=edgeConfigs[layer?.group];

  if(!config?.motion||config.live)return;

  designHoverQueue.add(el);

  if(designHoverFrame)return;

  designHoverFrame=requestAnimationFrame(()=>{
   designHoverFrame=0;

   for(const item of designHoverQueue){
    if(item.isConnected)motionFor(item);
   }

   designHoverQueue.clear();
  });
 });
}

document.addEventListener("visibilitychange",()=>{
 for(const layer of movingLayers){
  if(!layer.isConnected){
   setMotion(layer,null);
   continue;
  }

  if(document.hidden){
   layer.effect?.pause();
  }else{
   queueStroke(layer);
  }
 }
});

matchMedia("(prefers-reduced-motion: reduce)")
 .addEventListener("change",applyDesign);


/* Применение обводок */

function decorate(el,group){
 const c=edgeConfigs[group];

 if(!c)return;

 let layer=getStroke(el);

 if(c.type==="off"){
  if(layer){
   setMotion(layer,null);
   layer.remove();
  }

  el.removeAttribute("data-outlined");
  return;
 }

 if(!layer){
  layer=document.createElement("u");
  layer.className="stroke";

  layer.setAttribute("aria-hidden","true");

  el.append(layer);
 }

 if(!el.hasAttribute("data-outlined")){
  el.dataset.outlined="";
 }

 if(layer.dataset.paint!==c.type){
  layer.dataset.paint=c.type;
 }

 if(layer.paint!==c.style){
  layer.style.cssText=c.style;
  layer.paint=c.style;
 }

 layer.group=group;

 motionFor(el);
}

function refreshEdges(tabsOnly=false){
 if(!edgeConfigs.tab)return;

 for(const layer of movingLayers){
  if(!layer.isConnected)setMotion(layer,null);
 }

 for(const [group,[,selector]] of Object.entries(groups)){
  if(tabsOnly&&!["tab","rest","nav"].includes(group)){
   continue;
  }

  for(const el of $$(selector)){
   decorate(el,group);
  }
 }

 if(tabsOnly)return;

 const preview=$("#edgePreview");

 if(preview)decorate(preview,"preview");
}


/* Панель настройки контуров */

function outlinePanel(){
 const c=edgeFor(target);

 const moving=c.type==="flow";
 const gradient=moving||c.type==="gradient";

 const option=(key,label,values,current=c[key])=>
  `<label class="row">${label}
   <select data-edge="${key}">
    ${Object.entries(values).map(([value,name])=>
     `<option value="${value}" ${current===value?"selected":""}>
      ${name}
     </option>`
    ).join("")}
   </select>
  </label>`;

 const range=(key,label,min,max,step=1)=>
  `<label class="row range">${label}
   <input type="range"
    min="${min}"
    max="${max}"
    step="${step}"
    data-edge="${key}"
    value="${c[key]}">
   <output>${c[key]}</output>
  </label>`;

 const choices=Object.fromEntries(
  Object.entries(groups).map(([key,[label]])=>[
   key,label+(design()[key]?" •":"")
  ])
 );

 const themeName=p.customColors
  ?"Свои цвета"
  :themes[p.theme]?.[0]||"Клевер";

 const paints={
  off:"Нет",
  solid:"Цвет",
  gradient:"Градиент",
  flow:"Поток"
 };

 let html=`
  <div class="edgeSample">
   <div id="edgePreview">
    ${logo}
    <strong>${esc(themeName)}</strong>
    <small>${p.game?"GAME":"Клевер"}</small>
   </div>
  </div>

  <div class="scopePicker">
   ${pick("scope","all","Вся тема",target==="all")}
   ${pick("scope","one","Отдельно",target!=="all")}
  </div>

  ${target!=="all"?option("target","Элемент",choices,target):""}

  <div class="paintModes">
   ${Object.entries(paints).map(([value,label])=>
    pick("paint",value,"<i></i>"+label,c.type===value)
   ).join("")}
  </div>
 `;

 if(c.type!=="off"){
  html+=`<div class="group">
   ${range("width","Толщина, px",1,5)}
   ${moving?range("seconds","Оборот, с",1,20,.5):""}

   <label class="row">
    Цвета темы
    <input data-edge="palette" type="checkbox"
     ${c.palette?"checked":""}>
   </label>`;

  if(!c.palette){
   html+=`<div class="row colors">
    Свои цвета
    <input aria-label="Первый цвет"
     type="color" data-edge="a" value="${c.a}">
    ${gradient
     ?`<input aria-label="Второй цвет"
       type="color" data-edge="b" value="${c.b}">`
     :""}
   </div>`;
  }

  if(moving){
   html+=option("play","Движение",{
    always:"Постоянно",
    auto:"Выборочно",
    hover:"При наведении"
   });
  }

  html+="</div>";

  if(moving){
   const message=!animateUI()
    ?"Анимации отключены. Используется статичный градиент."
    :c.play==="hover"
     ?"Блик появляется при наведении или фокусе."
     :c.play==="auto"
      ?target==="all"
       ?"Постоянно на активной вкладке, адресной строке и поиске. На остальных — при наведении."
       :"На выбранном элементе блик движется постоянно."
      :"Блик непрерывно движется по контуру.";

   html+=`<p class="muted">${message}</p>`;
  }

  html+=`<details class="fineTune" ${advanced?"open":""}>
   <summary>Точная настройка</summary>

   ${range("alpha","Яркость, %",10,100)}
   ${gradient?range("angle","Угол, °",0,360):""}

   ${moving
    ?range("length","Длина, px",20,260,5)+
     range("intensity","Блик, %",5,100)+
     option("direction","Направление",{
      normal:"По часовой",
      reverse:"Против часовой",
      alternate:"Туда и обратно"
     })+
     option("ease","Скорость",{
      linear:"Постоянная",
      "ease-in-out":"С ускорением"
     })
    :""}
  </details>`;
 }

 return html+`
  <button type="button" class="secondary" data-style="inherit">
   ${target==="all"?"Сбросить контуры этой темы":"Как у темы"}
  </button>`;
}

content.addEventListener("toggle",event=>{
 if(event.target.matches(".fineTune")){
  advanced=event.target.open;
 }
},true);


/* Редактирование и сохранение */

let designUpdateFrame=0;

function scheduleDesignUpdate(){
 if(designUpdateFrame)return;

 designUpdateFrame=requestAnimationFrame(()=>{
  designUpdateFrame=0;
  applyDesign();
 });
}

function changeEdge(key,value,defer=false){
 if(!Object.hasOwn(baseEdge(),key))return;

 p.outlines??={};

 const record=p.outlines[designKey()]??={};
 const settings={...edgeFor(target)};

 if(key==="palette"&&!value){
  [settings.a,settings.b]=designPalette();
 }

 settings[key]=value;
 record[target]=settings;

 if(defer){
  scheduleDesignUpdate();
 }else{
  if(designUpdateFrame){
   cancelAnimationFrame(designUpdateFrame);
   designUpdateFrame=0;
  }

  applyDesign();
 }
}

function editOutline(field){
 const key=field.dataset.edge;

 if(key==="target"){
  if(!Object.hasOwn(groups,field.value))return;

  target=field.value;

  applyDesign();
  renderStyle();

  return;
 }

 const value=field.type==="checkbox"
  ?field.checked
  :field.type==="range"
   ?Number(field.value)
   :field.value;

 const continuous=
  field.type==="range"||
  field.type==="color";

 changeEdge(key,value,continuous);

 if(field.type==="range"){
  const output=field.nextElementSibling;

  if(output)output.textContent=value;
 }

 if(!continuous){
  save();

  if(key==="palette"||key==="play"){
   renderStyle();
  }
 }
}

content.addEventListener("change",event=>{
 const field=event.target;

 if(!field.matches(
  'input[data-edge][type="range"],input[data-edge][type="color"]'
 ))return;

 save();
});

function designClick(d){
 if(d.formgroup){
  if(!["tabs","buttons","tiles"].includes(d.formgroup)){
   return false;
  }

  shapeGroup=d.formgroup;
  renderStyle();

  return true;
 }

 if(d.scope){
  target=d.scope==="all"?"all":"tab";
  advanced=false;

  applyDesign();
  renderStyle();

  return true;
 }

 if(d.form){
  const allowed=[
   "tabForm",
   "buttonForm",
   "dayTabs",
   "dayButtons",
   "tileForm"
  ];

  if(!allowed.includes(d.form))return false;
  if(!Object.hasOwn(profiles,d.variant))return false;

  p[d.form]=d.variant;

 }else if(d.paint){
  if(!["off","solid","gradient","flow"].includes(d.paint)){
   return false;
  }

  changeEdge("type",d.paint);

  save();
  renderStyle();

  return true;

 }else if(d.style==="inherit"){
  if(target==="all"){
   if(p.outlines)delete p.outlines[designKey()];
  }else{
   delete design()[target];
  }

 }else{
  return false;
 }

 applyDesign();
 save();
 renderStyle();

 return true;
}