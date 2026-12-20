// Klever v2.1.0: Encrypted File Sync (.klvsync) & Self-Hosted E2E Server Sync UI
(function(){
 let syncState = {
  serverUrl: "",
  account: "",
  hasToken: false,
  hasPassphrase: false,
  lastSyncUtc: "",
  lastStatus: "",
  hasError: false,
  busy: false,
  conflict: false,
  selection: {
   tabs: true, vault: true, bookmarks: true, settings: true,
   hotkeys: true, sidebar: true, vpn: false, history: false
  }
 };

 function openSyncModal(){
  let bg = document.getElementById("syncModalBackdrop");
  if(!bg){
   bg = document.createElement("div");
   bg.id = "syncModalBackdrop";
   bg.className = "v30-modal-bg";
   bg.innerHTML = `<div class="syncModal" role="dialog" aria-modal="true">
    <div class="syncHead">
     <h2>Синхронизация (Файл / Сервер)</h2>
     <button type="button" class="syncClose" data-sync="close" aria-label="Закрыть">×</button>
    </div>
    <div id="syncBody"></div>
   </div>`;
   document.body.appendChild(bg);
   bg.addEventListener("click", e => { if(e.target === bg) closeSyncModal(); });
  }
  bg.hidden = false;
  renderSyncModal();
  try{ send("sync", { action: "get" }); }catch{}
 }

 function closeSyncModal(){
  const bg = document.getElementById("syncModalBackdrop");
  if(bg) bg.hidden = true;
 }

 function readSelectionFromUi(){
  const sel = {};
  document.querySelectorAll("[data-sync-sel]").forEach(inp => {
   sel[inp.dataset.syncSel] = !!inp.checked;
  });
  return sel;
 }

 function renderSyncModal(){
  const body = document.getElementById("syncBody");
  if(!body) return;
  const s = syncState;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const items = [
   ["tabs", "Вкладки и пространства"],
   ["vault", "Пароли / карты / 2FA / passkeys / сессии"],
   ["bookmarks", "Закладки"],
   ["settings", "Настройки, темы и Студия"],
   ["hotkeys", "Горячие клавиши и сниппеты"],
   ["sidebar", "Боковая панель и веб-панели"],
   ["vpn", "VPN-подписки"],
   ["history", "История"]
  ];
  const lastText = s.lastSyncUtc ? new Date(s.lastSyncUtc).toLocaleString() : "—";

  body.innerHTML = `
   <p class="syncNote">Сквозное шифрование <b>PBKDF2-SHA256 (310 000) + AES-256-GCM</b> выполняется локально. Работает без Google: через зашифрованный файл <code>.klvsync</code> (в стиле Firefox) или ваш собственный self-hosted сервер.</p>
   <label class="syncLabel">Кодовая фраза E2E (обязательна для шифрования)
    <input class="syncInput" id="syncPassphrase" type="password" placeholder="${s.hasPassphrase ? "•••••••• (введена на сессию)" : "Придумайте надёжную фразу"}" autocomplete="new-password">
   </label>
   <div class="syncChecks">
    ${items.map(([k, lbl]) => `<label class="syncCheck"><input type="checkbox" data-sync-sel="${k}"${s.selection?.[k] ? " checked" : ""}><span>${esc(lbl)}</span></label>`).join("")}
   </div>
   <div class="syncActions">
    <button type="button" class="syncBtn primary" data-sync="exportFile">Экспорт в файл (.klvsync)</button>
    <button type="button" class="syncBtn" data-sync="importMerge">Импорт (слияние)</button>
    <button type="button" class="syncBtn ghost" data-sync="importReplace">Импорт (замена)</button>
   </div>
   <hr style="border:0;border-top:1px solid rgba(255,255,255,.1);margin:6px 0">
   <label class="syncLabel">Self-Hosted Server URL
    <input class="syncInput" id="syncServerUrl" value="${esc(s.serverUrl)}" placeholder="https://sync.example.com" autocomplete="off">
   </label>
   <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
    <label class="syncLabel">Аккаунт
     <input class="syncInput" id="syncAccount" value="${esc(s.account)}" placeholder="my-pc" autocomplete="off">
    </label>
    <label class="syncLabel">Bearer Token
     <input class="syncInput" id="syncToken" type="password" placeholder="${s.hasToken ? "•••••••• (сохранён)" : "klv_..."}" autocomplete="off">
    </label>
   </div>
   ${s.conflict ? `<div class="syncStatus err">Обнаружен конфликт ревизий. Нажмите <b>Скачать</b> или <b>Отправить</b>.</div>` : ""}
   ${s.lastStatus ? `<div class="syncStatus${s.hasError ? " err" : " ok"}">${esc(s.lastStatus)}</div>` : ""}
   <div class="syncMeta">Последняя синхронизация: <b>${esc(lastText)}</b></div>
   <div class="syncActions">
    <button type="button" class="syncBtn primary" data-sync="sync"${s.busy ? " disabled" : ""}>Синхронизировать</button>
    <button type="button" class="syncBtn" data-sync="push"${s.busy ? " disabled" : ""}>Отправить</button>
    <button type="button" class="syncBtn" data-sync="pull"${s.busy ? " disabled" : ""}>Скачать</button>
   </div>
  `;
 }

 function payloadBase(){
  return {
   serverUrl: document.getElementById("syncServerUrl")?.value?.trim() || "",
   account: document.getElementById("syncAccount")?.value?.trim() || "",
   token: document.getElementById("syncToken")?.value?.trim() || "",
   passphrase: document.getElementById("syncPassphrase")?.value || "",
   selection: readSelectionFromUi()
  };
 }

 document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-sync]");
  if(!b) return;
  const act = b.dataset.sync;
  if(act === "open") return openSyncModal();
  if(act === "close") return closeSyncModal();
  const base = payloadBase();
  try{
   if(act === "importMerge") send("sync", Object.assign({ action: "importFile", mode: "merge" }, base));
   else if(act === "importReplace") send("sync", Object.assign({ action: "importFile", mode: "replace" }, base));
   else send("sync", Object.assign({ action: act }, base));
  }catch{}
 });

 document.addEventListener("change", e => {
  if(!e.target.matches?.("[data-sync-sel]")) return;
  try{ send("sync", Object.assign({ action: "saveConfig" }, payloadBase())); }catch{}
 });

 window.receiveSyncMessage = function(m){
  if(!m || !m.sync) return;
  syncState = Object.assign({}, syncState, m.sync);
  const bg = document.getElementById("syncModalBackdrop");
  if(bg && !bg.hidden) renderSyncModal();
 };
 window.openSyncModal = openSyncModal;
 window.closeSyncModal = closeSyncModal;

 document.addEventListener("keydown", e => {
  if (e.ctrlKey && e.altKey && e.code === "KeyS") { e.preventDefault(); window.openSyncModal?.(); }
  if (e.ctrlKey && e.altKey && e.code === "KeyM") { e.preventDefault(); window.openMarketplace?.(); }
 });
 function injectSettingsLinks(){
  if(document.getElementById("kleverV35Bar")) return;
  const host = document.getElementById("content");
  if(!host || typeof panel === "undefined" || panel !== "settings") return;
  const bar = document.createElement("div");
  bar.id = "kleverV35Bar";
  bar.className = "featBox";
  bar.style.cssText = "display:flex;flex-direction:column;gap:8px;margin-top:12px";
  bar.innerHTML = `
   <button type="button" class="row" data-sync="open">Синхронизация (Файл / Сервер)</button>
   <button type="button" class="row" data-mkt="open">Маркетплейс и шейдеры</button>
   <button type="button" class="row" data-ctr="open">Контейнеры вкладок</button>
   <button type="button" class="row" data-focus="open">Режим фокуса и Pomodoro</button>
   <button type="button" class="row" data-pdfa="open">Подписать / разметить PDF</button>
   <button type="button" class="row" data-cap="open">Живые субтитры</button>
   <button type="button" class="row" data-vis="open">Визуал и анимации</button>
   <button type="button" class="row" data-onb="open">Мастер первого запуска</button>
   <div style="display:flex;gap:8px">
    <button type="button" class="syncBtn" style="flex:1" data-lang-sw="ru">Русский</button>
    <button type="button" class="syncBtn" style="flex:1" data-lang-sw="en">English</button>
   </div>
  `;
  host.appendChild(bar);
 }
 document.addEventListener("click", e => {
  const lb = e.target.closest?.("[data-lang-sw]");
  if(lb && window.kleverI18n){ window.kleverI18n.setLang(lb.dataset.langSw); return; }
  setTimeout(injectSettingsLinks, 60);
 });
})();
