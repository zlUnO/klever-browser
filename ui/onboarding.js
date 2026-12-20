// 10-Second First-Run Onboarding Wizard (Klever v1.0.38)
(function(){
 const KEY = "klever.onboardingDone";
 let step = 1;

 function openOnboarding(){
  let bg = document.getElementById("onboardingBackdrop");
  if(!bg){
   bg = document.createElement("div");
   bg.id = "onboardingBackdrop";
   bg.className = "v30-modal-bg";
   bg.innerHTML = `<div class="onbModal" role="dialog" aria-modal="true">
    <div id="onbBody"></div>
   </div>`;
   document.body.appendChild(bg);
  }
  step = 1;
  bg.hidden = false;
  render();
 }

 function finishOnboarding(){
  try{ localStorage.setItem(KEY, "1"); }catch{}
  const bg = document.getElementById("onboardingBackdrop");
  if(bg) bg.hidden = true;
  if(typeof toast === "function") toast("Добро пожаловать в Клевер!");
 }

 function render(){
  const body = document.getElementById("onbBody");
  if(!body) return;
  if(step === 1){
   body.innerHTML = `
    <div class="onbStep">Шаг 1 из 3</div>
    <h2>Добро пожаловать в Клевер</h2>
    <p class="onbSub">Выберите язык интерфейса / Choose interface language</p>
    <div class="onbGrid2">
     <button type="button" class="onbChoice" data-onb-lang="ru"><b>Русский</b><small>По умолчанию</small></button>
     <button type="button" class="onbChoice" data-onb-lang="en"><b>English</b><small>Instant switch</small></button>
    </div>
    <div class="onbFoot"><button type="button" class="syncBtn ghost" data-onb="skip">Пропустить</button><button type="button" class="syncBtn primary" data-onb="next">Далее</button></div>
   `;
  } else if(step === 2){
   body.innerHTML = `
    <div class="onbStep">Шаг 2 из 3</div>
    <h2>Выберите оформление</h2>
    <p class="onbSub">Тему и шейдеры всегда можно поменять в Студии или Маркетплейсе.</p>
    <div class="onbGrid2">
     <button type="button" class="onbChoice" data-onb-theme="tgweb"><b>Матовый (тёмный)</b><small>Liquid Glass</small></button>
     <button type="button" class="onbChoice" data-onb-theme="tgweb-light"><b>Матовый (светлый)</b><small>Высокий контраст</small></button>
    </div>
    <div class="onbFoot"><button type="button" class="syncBtn ghost" data-onb="back">Назад</button><button type="button" class="syncBtn primary" data-onb="next">Далее</button></div>
   `;
  } else {
   body.innerHTML = `
    <div class="onbStep">Шаг 3 из 3</div>
    <h2>Всё готово к старту</h2>
    <p class="onbSub">Включены встроенный блокировщик рекламы, локальный AES-256-GCM сейф паролей и автообновление. При желании подключите E2E Google Sync.</p>
    <div class="onbFoot">
     <button type="button" class="syncBtn" data-onb="sync">Настроить Google Sync</button>
     <button type="button" class="syncBtn primary" data-onb="done">Начать работу</button>
    </div>
   `;
  }
 }

 document.addEventListener("click", e => {
  const lg = e.target.closest?.("[data-onb-lang]");
  if(lg){ window.kleverI18n?.setLang(lg.dataset.onbLang); step = 2; render(); return; }
  const th = e.target.closest?.("[data-onb-theme]");
  if(th){ document.body.dataset.theme = th.dataset.onbTheme; step = 3; render(); return; }
  const b = e.target.closest?.("[data-onb]");
  if(!b) return;
  const act = b.dataset.onb;
  if(act === "open") openOnboarding();
  else if(act === "next"){ step = Math.min(3, step + 1); render(); }
  else if(act === "back"){ step = Math.max(1, step - 1); render(); }
  else if(act === "skip" || act === "done") finishOnboarding();
  else if(act === "sync"){ finishOnboarding(); window.openSyncModal?.(); }
 });

 document.addEventListener("DOMContentLoaded", () => {
  try{
   if(localStorage.getItem(KEY) !== "1") setTimeout(openOnboarding, 700);
  }catch{}
 });
 window.openOnboarding = openOnboarding;
})();
