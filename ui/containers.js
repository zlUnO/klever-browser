// Isolated Tab Containers UI (Klever v1.0.37)
(function(){
 let list = [];

 function openContainersModal(){
  let bg = document.getElementById("containersModalBackdrop");
  if(!bg){
   bg = document.createElement("div");
   bg.id = "containersModalBackdrop";
   bg.className = "v30-modal-bg";
   bg.innerHTML = `<div class="syncModal" role="dialog" aria-modal="true">
    <div class="syncHead">
     <h2>Контейнеры вкладок</h2>
     <button type="button" class="syncClose" data-ctr="close" aria-label="Закрыть">×</button>
    </div>
    <div id="containersBody"></div>
   </div>`;
   document.body.appendChild(bg);
   bg.addEventListener("click", e => { if(e.target === bg) closeContainersModal(); });
  }
  bg.hidden = false;
  renderContainersModal();
  try{ send("containers", { action: "get" }); }catch{}
 }

 function closeContainersModal(){
  const bg = document.getElementById("containersModalBackdrop");
  if(bg) bg.hidden = true;
 }

 function renderContainersModal(){
  const body = document.getElementById("containersBody");
  if(!body) return;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  body.innerHTML = `
   <p class="syncNote">Каждый контейнер использует отдельный профиль WebView2 (изолированные cookies, localStorage и сессии). Можно держать открытыми несколько аккаунтов Discord, Telegram или Google одновременно.</p>
   <div class="ctrList">
    ${list.map(c => `
     <div class="ctrRow">
      <span class="ctrDot" style="background:${esc(c.color)}"></span>
      <span class="ctrName">${esc(c.name)}${c.ephemeral ? " <small>(временный)</small>" : ""}</span>
      <button type="button" class="syncBtn primary" data-ctr-open="${esc(c.id)}">Новая вкладка</button>
      ${c.builtIn ? "" : `<button type="button" class="syncBtn ghost" data-ctr-del="${esc(c.id)}">×</button>`}
     </div>`).join("")}
   </div>
   <div class="ctrAddRow">
    <input id="ctrNewName" class="syncInput" placeholder="Название контейнера (например, Клиент A)" maxlength="40">
    <input id="ctrNewColor" type="color" value="#3b82f6" aria-label="Цвет контейнера">
    <button type="button" class="syncBtn primary" data-ctr="add">Добавить</button>
   </div>
  `;
 }

 document.addEventListener("click", e => {
  const op = e.target.closest?.("[data-ctr-open]");
  if(op){
   try{ send("containers", { action: "openTab", containerId: op.dataset.ctrOpen, url: "" }); }catch{}
   closeContainersModal();
   return;
  }
  const dl = e.target.closest?.("[data-ctr-del]");
  if(dl){
   try{ send("containers", { action: "delete", id: dl.dataset.ctrDel }); }catch{}
   return;
  }
  const b = e.target.closest?.("[data-ctr]");
  if(!b) return;
  if(b.dataset.ctr === "open") openContainersModal();
  else if(b.dataset.ctr === "close") closeContainersModal();
  else if(b.dataset.ctr === "add"){
   const name = document.getElementById("ctrNewName")?.value?.trim();
   const color = document.getElementById("ctrNewColor")?.value || "#3b82f6";
   if(!name) return;
   try{ send("containers", { action: "save", name, color }); }catch{}
   document.getElementById("ctrNewName").value = "";
  }
 });

 window.receiveContainersMessage = function(m){
  if(!m || !Array.isArray(m.containers)) return;
  list = m.containers;
  const bg = document.getElementById("containersModalBackdrop");
  if(bg && !bg.hidden) renderContainersModal();
 };
 window.openContainersModal = openContainersModal;
 window.closeContainersModal = closeContainersModal;
})();
