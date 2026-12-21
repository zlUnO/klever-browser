// Klever v2.3.4 — Clean Inline SVG Icon System (Arc / Linear / Raycast style)
(function () {
  const SVG_ATTR = 'class="klv-ico %CLS%" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

  const PATHS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5"/>',
    tabs: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 9.5h18"/><path d="M9 5v4.5"/>',
    back: '<path d="M15 18l-6-6 6-6"/>',
    forward: '<path d="M9 18l6-6-6-6"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v5.5h-5.5"/>',
    shield: '<path d="M12 3l7.5 3.5v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6.5L12 3z"/><path d="M9.2 12.2l1.9 1.9 3.8-4.1"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    translate: '<path d="M4 5h10"/><path d="M9 3v2"/><path d="M6.5 5c.6 3.7 2.8 6.8 6 8.5"/><path d="M11.5 5c-.7 3.7-3 6.8-6.5 8.5"/><path d="M14 20l3.5-9 3.5 9"/><path d="M15.2 17h4.6"/>',
    bookmark: '<path d="M6 4a1.5 1.5 0 0 1 1.5-1.5h9A1.5 1.5 0 0 1 18 4v17l-6-3.8L6 21V4z"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3.5 2"/>',
    downloads: '<path d="M12 4v11"/><path d="M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
    extensions: '<path d="M14 4a2 2 0 1 1 4 0v2h1.5A1.5 1.5 0 0 1 21 7.5V12h-2a2 2 0 1 0 0 4h2v3.5a1.5 1.5 0 0 1-1.5 1.5H15v-2a2 2 0 1 0-4 0v2H6.5A1.5 1.5 0 0 1 5 19.5V15h2a2 2 0 1 0 0-4H5V7.5A1.5 1.5 0 0 1 6.5 6H12V4a2 2 0 0 1 2 0z"/>',
    vault: '<circle cx="8.5" cy="14" r="3.5"/><path d="M11.5 12l8-7"/><path d="M16.5 7.5l2 2"/><path d="M14.5 9.5l2 2"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.6 1.6 0 0 0 .32 1.76l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.6 1.6 0 0 0-1.76-.32 1.6 1.6 0 0 0-.97 1.46V21a2 2 0 1 1-4 0v-.09a1.6 1.6 0 0 0-1.05-1.46 1.6 1.6 0 0 0-1.76.32l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.6 1.6 0 0 0 .32-1.76 1.6 1.6 0 0 0-1.46-.97H3a2 2 0 1 1 0-4h.09a1.6 1.6 0 0 0 1.46-1.05 1.6 1.6 0 0 0-.32-1.76l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.6 1.6 0 0 0 1.76.32H9a1.6 1.6 0 0 0 .97-1.46V3a2 2 0 1 1 4 0v.09a1.6 1.6 0 0 0 .97 1.46 1.6 1.6 0 0 0 1.76-.32l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.6 1.6 0 0 0-.32 1.76V9c.22.58.77.97 1.4 1H21a2 2 0 1 1 0 4h-.09c-.63.03-1.18.42-1.51 1z"/>',
    theme: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
    audio: '<path d="M11 5L6.5 9H3.5v6h3L11 19V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>',
    ambient: '<path d="M3 12c2.5-4 5.5-4 8 0s5.5 4 8 0"/><path d="M5 17c2-2.8 4.2-2.8 6 0s4 2.8 6 0"/>',
    screenshot: '<rect x="3" y="6" width="18" height="13" rx="2"/><circle cx="12" cy="12.5" r="3"/><path d="M8.5 6l1.3-2h4.4l1.3 2"/>',
    split: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M12 4.5v15"/>',
    game: '<rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M8 10.5v3M6.5 12h3"/><circle cx="15.5" cy="11" r="0.8"/><circle cx="17.8" cy="13" r="0.8"/>',
    menu: '<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>',
    close: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
    pin: '<path d="M12 17v5"/><path d="M8 4h8l-1 5 3 3v2H6v-2l3-3-1-5z"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>'
  };

  const ANIM_CLASS = {
    settings: "klv-ico-gear",
    shield: "klv-ico-shield",
    refresh: "klv-ico-refresh",
    search: "klv-ico-search",
    sparkle: "klv-ico-sparkle",
    theme: "klv-ico-theme"
  };

  function svg(name, extraClass) {
    const inner = PATHS[name];
    if (!inner) return "";
    const cls = [ANIM_CLASS[name] || "", extraClass || ""].filter(Boolean).join(" ");
    return `<svg ${SVG_ATTR.replace("%CLS%", cls)}>${inner}</svg>`;
  }

  // Idempotently enhance core toolbar/rail buttons with clean vector icons
  const SELECTOR_MAP = [
    ["button[data-go='back'], #back", "back"],
    ["button[data-go='forward'], #forward", "forward"],
    ["button[data-go='reload'], #reload", "refresh"],
    ["#shield", "shield"],
    ["button[data-go='bookmark'], #bookmark", "bookmark"],
    ["#menuBtn", "menu"],
    ["#themeBtn", "theme"],
    ["button[data-go='new'], #newTab", "plus"],
    ["button[data-go='settings'], #settingsBtn", "settings"],
    ["button[data-go='downloads'], #downloadsBtn", "downloads"],
    ["button[data-go='history'], #historyBtn", "history"],
    ["button[data-go='extensions'], #extensionsBtn", "extensions"],
    ["button[data-go='vault'], #vaultBtn", "vault"],
    ["#translateBtn", "translate"],
    ["#splitBtn", "split"],
    ["#shotBtn", "screenshot"]
  ];

  function applyKleverIcons() {
    for (const [sel, name] of SELECTOR_MAP) {
      const el = document.querySelector(sel);
      if (!el || el.dataset.klvIco === name) continue;
      const cls = ANIM_CLASS[name];
      if (cls) {
        const existingSvg = el.querySelector("svg");
        if (existingSvg) {
          existingSvg.classList.add("klv-ico", cls);
          el.dataset.klvIco = name;
          continue;
        }
      }
      // Only replace text-only buttons with crisp SVG when empty or single-glyph
      const existingSvg = el.querySelector("svg");
      if (!existingSvg && (el.textContent || "").trim().length <= 2) {
        el.innerHTML = svg(name);
      } else if (existingSvg) {
        existingSvg.classList.add("klv-ico");
        if (cls) existingSvg.classList.add(cls);
      }
      el.dataset.klvIco = name;
    }
  }

  window.kleverIcons = { svg, apply: applyKleverIcons, names: Object.keys(PATHS) };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(applyKleverIcons, 60));
  } else {
    setTimeout(applyKleverIcons, 60);
  }
})();

// Klever v2.3.4 — Quick "Спокойный режим" helper
window.kleverCalm = {
  isOn: () => document.body.classList.contains("klv-calm"),
  set(on) {
    document.body.classList.toggle("klv-calm", !!on);
    try { localStorage.setItem("klever.calm", on ? "1" : "0"); } catch {}
  },
  toggle() {
    this.set(!this.isOn());
    return this.isOn();
  }
};
try {
  if (localStorage.getItem("klever.calm") === "1") {
    document.addEventListener("DOMContentLoaded", () => document.body.classList.add("klv-calm"));
  }
} catch {}
