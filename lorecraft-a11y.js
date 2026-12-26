// Lorecraft : accessibilité au clavier (WCAG 2.1.1, 2.4.3 et 2.4.11).
// 1. L'app redessine ses pages après chaque action : au clavier, on remet le repère sur le même bouton.
// 2. Dans une fenêtre, Tab reste dans la fenêtre.
(function () {
  "use strict";
  let clavier = false, dernier = null, avant = null;   // avant : ce qui avait ouvert la fenêtre en cours
  addEventListener("pointerdown", () => { clavier = false; }, true);
  const texte = n => (n.textContent || "").replace(/\s+/g, " ").trim();
  const signe = n => ({ n, tag: n.tagName, id: n.id, nom: n.getAttribute("aria-label") || "", txt: n.tagName === "SELECT" ? "" : texte(n).slice(0, 80), cl: n.classList[0] || "", zone: n.closest(".vue, .lc-sort-fond, .lc-cam") });
  document.addEventListener("focusin", ev => { if (ev.target === document.body) return; const s = signe(ev.target), f = z => z && !z.classList.contains("vue"); if (f(s.zone) && !(dernier && f(dernier.zone))) avant = dernier; dernier = s; });
  function retrouver(s) {
    if (s.id) return document.getElementById(s.id);
    const z = s.zone && s.zone.isConnected ? s.zone : document, l = [...z.querySelectorAll(s.tag.toLowerCase())].filter(x => x.offsetParent);
    return (s.nom && l.find(x => x.getAttribute("aria-label") === s.nom)) || (s.txt && l.find(x => texte(x).slice(0, 80) === s.txt)) || null;
  }
  let attente = 0;
  new MutationObserver(() => {
    if (!clavier || !dernier || dernier.n.isConnected || attente) return;
    attente = requestAnimationFrame(() => {
      attente = 0; const a = document.activeElement; if ((a && a !== document.body) || !dernier || dernier.n.isConnected) return;
      const ferme = dernier.zone && !dernier.zone.isConnected && !dernier.zone.classList.contains("vue"), c = ferme ? avant && (avant.n.isConnected ? avant.n : retrouver(avant)) : retrouver(dernier); if (c) c.focus({ preventScroll: true });
    });
  }).observe(document.body, { childList: true, subtree: true });

  const CIBLES = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';
  document.addEventListener("keydown", ev => {
    clavier = true; if (ev.key !== "Tab") return;
    const d = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].filter(x => x.offsetParent || getComputedStyle(x).position === "fixed").pop(); if (!d) return;
    const l = [...d.querySelectorAll(CIBLES)].filter(x => x.getClientRects().length); if (!l.length) return;
    const p = l[0], f = l[l.length - 1], a = document.activeElement;
    if (!d.contains(a)) { ev.preventDefault(); p.focus(); } else if (ev.shiftKey && a === p) { ev.preventDefault(); f.focus(); } else if (!ev.shiftKey && a === f) { ev.preventDefault(); p.focus(); }
  }, true);
})();
