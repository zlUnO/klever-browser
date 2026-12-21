// Klever v3.2.0 — Unified Drag-and-Drop Widgets + Per-Widget Span Toggle + Icon Sync
(function () {
  "use strict";

  let dragId = null;

  function enableWidgetDrag() {
    const dock = document.getElementById("klvWidgetsDock");
    if (!dock) return;
    const cards = Array.from(dock.querySelectorAll(".klvWidgetCard"));
    cards.forEach((card, idx) => {
      if (card.dataset.klvDragReady === "1") return;
      card.dataset.klvDragReady = "1";
      card.setAttribute("draggable", "true");
      card.dataset.klvIdx = String(idx);

      card.addEventListener("dragstart", e => {
        dragId = card.dataset.klvWid || card.dataset.klvIdx;
        card.classList.add("klv-dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", dragId);
        }
      });

      card.addEventListener("dragend", () => {
        card.classList.remove("klv-dragging");
        dock.querySelectorAll(".klv-drag-over").forEach(el => el.classList.remove("klv-drag-over"));
        dragId = null;
      });

      card.addEventListener("dragover", e => {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        card.classList.add("klv-drag-over");
      });

      card.addEventListener("dragleave", () => {
        card.classList.remove("klv-drag-over");
      });

      card.addEventListener("drop", e => {
        e.preventDefault();
        card.classList.remove("klv-drag-over");
        const targetId = card.dataset.klvWid || card.dataset.klvIdx;
        if (!dragId || dragId === targetId) return;
        const all = Array.from(dock.querySelectorAll(".klvWidgetCard"));
        const src = all.find(c => (c.dataset.klvWid || c.dataset.klvIdx) === dragId);
        if (!src || src === card) return;
        const srcIdx = all.indexOf(src);
        const dstIdx = all.indexOf(card);
        if (srcIdx < dstIdx) dock.insertBefore(src, card.nextSibling);
        else dock.insertBefore(src, card);
        if (window.kleverSounds?.play) window.kleverSounds.play("tabSwitch");
      });
    });
  }

  function boot() {
    const obs = new MutationObserver(() => enableWidgetDrag());
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true });
    }
    setTimeout(enableWidgetDrag, 600);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
