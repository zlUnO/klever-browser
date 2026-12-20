// Lightweight RU/EN localization engine for Klever v1.0.36
(function(){
 const KEY = "klever.lang";
 const DICT = {
  ru: {
   "nav.home": "Главная",
   "nav.bookmarks": "Закладки",
   "nav.history": "История",
   "nav.downloads": "Загрузки",
   "nav.extensions": "Расширения",
   "nav.vpn": "VPN",
   "nav.shield": "Блокировщик рекламы",
   "nav.vault": "Пароли и сессии",
   "nav.ai": "AI-помощник",
   "nav.game": "Режим Game",
   "nav.theme": "Оформление",
   "nav.settings": "Настройки",
   "sync.title": "Синхронизация Google",
   "sync.clientId": "Google OAuth Client ID (Desktop)",
   "sync.passphrase": "Кодовая фраза E2E (не уходит в Google)",
   "sync.signIn": "Войти через Google",
   "sync.signOut": "Выйти",
   "sync.syncNow": "Синхронизировать",
   "sync.push": "Отправить на Google",
   "sync.pull": "Скачать с Google",
   "sync.sel.tabs": "Вкладки и пространства",
   "sync.sel.vault": "Пароли / карты / сессии",
   "sync.sel.bookmarks": "Закладки",
   "sync.sel.settings": "Настройки и темы (вкл. Студию)",
   "sync.sel.hotkeys": "Горячие клавиши и сниппеты",
   "sync.sel.sidebar": "Боковая панель и веб-панели",
   "sync.sel.vpn": "VPN-подписки",
   "sync.sel.history": "История",
   "market.title": "Маркетплейс и шейдеры",
   "market.refresh": "Обновить с GitHub",
   "market.share": "Скопировать код темы",
   "market.import": "Импортировать по коду / ссылке",
   "market.install": "Применить",
   "market.reset": "Выключить шейдер",
   "lang.title": "Язык / Language",
   "upd.title": "Обновление",
   "studio.title": "Студия кастомизации",
   "vault.title": "Пароли и сессии",
   "cmd.placeholder": "Поиск команд, вкладок и настроек…"
  },
  en: {
   "nav.home": "Home",
   "nav.bookmarks": "Bookmarks",
   "nav.history": "History",
   "nav.downloads": "Downloads",
   "nav.extensions": "Extensions",
   "nav.vpn": "VPN",
   "nav.shield": "Ad Blocker",
   "nav.vault": "Passwords & Sessions",
   "nav.ai": "AI Assistant",
   "nav.game": "Game Mode",
   "nav.theme": "Appearance",
   "nav.settings": "Settings",
   "sync.title": "Google Sync",
   "sync.clientId": "Google OAuth Client ID (Desktop)",
   "sync.passphrase": "E2E Passphrase (never sent to Google)",
   "sync.signIn": "Sign in with Google",
   "sync.signOut": "Sign out",
   "sync.syncNow": "Sync now",
   "sync.push": "Push to Google",
   "sync.pull": "Pull from Google",
   "sync.sel.tabs": "Tabs & workspaces",
   "sync.sel.vault": "Passwords / cards / sessions",
   "sync.sel.bookmarks": "Bookmarks",
   "sync.sel.settings": "Settings & themes (incl. Studio)",
   "sync.sel.hotkeys": "Hotkeys & snippets",
   "sync.sel.sidebar": "Sidebar & web panels",
   "sync.sel.vpn": "VPN subscriptions",
   "sync.sel.history": "History",
   "market.title": "Marketplace & Shaders",
   "market.refresh": "Refresh from GitHub",
   "market.share": "Copy theme share code",
   "market.import": "Import by code / link",
   "market.install": "Apply",
   "market.reset": "Disable shader",
   "lang.title": "Language / Язык",
   "upd.title": "Updater",
   "studio.title": "Customization Studio",
   "vault.title": "Passwords & Sessions",
   "cmd.placeholder": "Search commands, tabs, and settings…"
  }
 };

 function getLang(){
  try{
   const v = localStorage.getItem(KEY);
   return v === "en" ? "en" : "ru";
  }catch{ return "ru"; }
 }

 function t(key, fallback){
  const lang = getLang();
  return (DICT[lang] && DICT[lang][key]) || (DICT.ru && DICT.ru[key]) || fallback || key;
 }

 function applyI18n(){
  const lang = getLang();
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach(el => {
   const k = el.getAttribute("data-i18n");
   if(k) el.textContent = t(k, el.textContent);
  });
  document.querySelectorAll("[data-i18n-title]").forEach(el => {
   const k = el.getAttribute("data-i18n-title");
   if(k) el.title = t(k, el.title);
  });
  const railMap = {
   home:"nav.home", bookmarks:"nav.bookmarks", history:"nav.history",
   downloads:"nav.downloads", extensions:"nav.extensions", vpn:"nav.vpn",
   shield:"nav.shield", vault:"nav.vault", ai:"nav.ai", game:"nav.game",
   theme:"nav.theme", settings:"nav.settings"
  };
  for(const [go, key] of Object.entries(railMap)){
   const b = document.querySelector(`#rail [data-go="${go}"]`);
   if(b){
    b.title = t(key, b.title);
    b.setAttribute("aria-label", t(key, b.getAttribute("aria-label") || ""));
   }
  }
  const cmd = document.getElementById("cmdInput");
  if(cmd) cmd.placeholder = t("cmd.placeholder", cmd.placeholder);
 }

 function setLang(lang){
  const next = lang === "en" ? "en" : "ru";
  try{ localStorage.setItem(KEY, next); }catch{}
  applyI18n();
  try{
   if(typeof send === "function") send("savePrefs", { lang: next });
  }catch{}
  if(typeof toast === "function"){
   toast(next === "en" ? "Language switched to English" : "Язык переключён на русский");
  }
 }

 window.kleverI18n = { getLang, setLang, t, applyI18n };
 window.t = t;

 document.addEventListener("DOMContentLoaded", () => {
  applyI18n();
  // Register quick switch in Command Palette if present
  if(typeof registerCmdItem === "function"){
   registerCmdItem("Язык: Русский / Language: Russian", "Language", () => setLang("ru"));
   registerCmdItem("Язык: English / Language: English", "Language", () => setLang("en"));
  }
 });
})();
