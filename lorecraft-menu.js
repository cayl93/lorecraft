// Lorecraft : menu « sandwich » pour les rangées d'onglets trop longues.
// Quand une rangée de sections (nav.sous-onglets) ne tient pas sur une ligne, elle est repliée
// derrière un bouton ☰ qui affiche la section en cours ; un toucher déroule la liste complète.
(() => {
  const SEL = "nav.sous-onglets";
  const style = document.createElement("style");
  style.textContent = `
nav.lc-replie { flex-wrap: wrap !important; overflow: visible !important; gap: 0 !important; padding: 6px 12px !important; }
nav.lc-replie > :not(.lc-hamburger) { display: none !important; }
nav:not(.lc-replie) > .lc-hamburger { display: none !important; }
nav.lc-replie.ouvert > :not(.lc-hamburger):not(.sep) { display: flex !important; align-items: center; width: 100%; min-height: 46px; border-radius: 10px !important; padding: 8px 14px !important; text-align: left; font-size: 15px !important; border: 0 !important; }
nav.lc-replie.ouvert > .sep { display: block !important; width: 100% !important; height: 1px !important; margin: 6px 0 !important; }
nav.lc-replie.ouvert > [aria-current="page"] { background: rgba(233,185,73,.14) !important; color: var(--suno, #e9b949) !important; }
nav.lc-replie.ouvert > :not(.lc-hamburger):first-of-type { margin-top: 6px; }
.lc-hamburger { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 44px; padding: 6px 12px; border: 1px solid var(--trait, #2a2f4a); border-radius: 12px; background: var(--voile, rgba(255,255,255,.04)); color: inherit; font: inherit; font-weight: 600; font-size: 15px; cursor: pointer; text-align: left; }
.lc-hamburger .lc-ham-ic { width: 20px; height: 14px; flex: none; position: relative; }
.lc-hamburger .lc-ham-ic i { position: absolute; left: 0; right: 0; height: 2px; border-radius: 2px; background: currentColor; transition: transform .2s ease, opacity .2s ease, top .2s ease; }
.lc-hamburger .lc-ham-ic i:nth-child(1) { top: 0; } .lc-hamburger .lc-ham-ic i:nth-child(2) { top: 6px; } .lc-hamburger .lc-ham-ic i:nth-child(3) { top: 12px; }
nav.ouvert .lc-hamburger .lc-ham-ic i:nth-child(1) { top: 6px; transform: rotate(45deg); }
nav.ouvert .lc-hamburger .lc-ham-ic i:nth-child(2) { opacity: 0; }
nav.ouvert .lc-hamburger .lc-ham-ic i:nth-child(3) { top: 6px; transform: rotate(-45deg); }
.lc-hamburger .lc-ham-lib { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--suno, #e9b949); }
.lc-hamburger .lc-ham-nb { font-size: 12px; opacity: .65; font-weight: 500; }
@media (prefers-reduced-motion: reduce) { .lc-hamburger .lc-ham-ic i { transition: none; } }`;
  document.head.appendChild(style);

  const items = nav => [...nav.children].filter(x => !x.classList.contains("lc-hamburger") && !x.classList.contains("sep") && x.matches("button, a"));
  const libelleActif = nav => { const a = nav.querySelector(':scope > [aria-current="page"], :scope > [aria-selected="true"], :scope > .actif'); return a ? a.textContent.trim() : "Sections"; };

  // La rangée déborde-t-elle sur plusieurs lignes quand elle est dépliée normalement ?
  function deborde(nav) {
    const replie = nav.classList.contains("lc-replie"), ouvert = nav.classList.contains("ouvert");
    nav.classList.remove("lc-replie", "ouvert");
    const l = items(nav).filter(x => x.offsetParent);
    let res = false;
    if (l.length > 3) {
      const haut = l[0].offsetTop;
      res = l.some(x => Math.abs(x.offsetTop - haut) > 4) || nav.scrollWidth > nav.clientWidth + 4;
    }
    if (replie) nav.classList.add("lc-replie");
    if (ouvert) nav.classList.add("ouvert");
    return res;
  }
  function fermer(nav) { nav.classList.remove("ouvert"); const h = nav.querySelector(":scope > .lc-hamburger"); if (h) h.setAttribute("aria-expanded", "false"); }
  function majLibelle(nav) {
    const h = nav.querySelector(":scope > .lc-hamburger"); if (!h) return;
    const lib = libelleActif(nav), nb = `${items(nav).length} sections`;
    const a = h.querySelector(".lc-ham-lib"), b = h.querySelector(".lc-ham-nb");
    if (a.textContent !== lib) a.textContent = lib;
    if (b.textContent !== nb) b.textContent = nb;
  }
  function preparer(nav) {
    if (nav.dataset.lcMenu) return;
    nav.dataset.lcMenu = "1";
    const h = document.createElement("button");
    h.type = "button"; h.className = "lc-hamburger"; h.setAttribute("aria-expanded", "false");
    h.setAttribute("aria-label", "Menu des sections");
    h.innerHTML = '<span class="lc-ham-ic" aria-hidden="true"><i></i><i></i><i></i></span><span class="lc-ham-lib"></span><span class="lc-ham-nb"></span>';
    h.addEventListener("click", ev => { ev.stopPropagation(); const o = nav.classList.toggle("ouvert"); h.setAttribute("aria-expanded", String(o)); if (o) { const a = nav.querySelector(':scope > [aria-current="page"]') || items(nav)[0]; a && a.focus({ preventScroll: true }); } });
    nav.prepend(h);
    // Un choix referme le menu.
    nav.addEventListener("click", ev => { if (ev.target.closest(".lc-hamburger")) return; if (ev.target.closest("button, a")) { fermer(nav); setTimeout(() => majLibelle(nav), 0); } });
    nav.addEventListener("keydown", ev => { if (ev.key === "Escape" && nav.classList.contains("ouvert")) { fermer(nav); h.focus(); } });
    new MutationObserver(() => majLibelle(nav)).observe(nav, { subtree: true, attributes: true, attributeFilter: ["aria-current", "aria-selected", "class"], childList: true });
    evaluer(nav);
  }
  function evaluer(nav) {
    if (!nav.isConnected || !nav.offsetParent && !nav.classList.contains("lc-replie")) return;
    const r = deborde(nav);
    nav.classList.toggle("lc-replie", r);
    if (!r) fermer(nav);
    majLibelle(nav);
  }
  // Clic ailleurs : referme les menus ouverts.
  document.addEventListener("click", ev => { document.querySelectorAll("nav.lc-replie.ouvert").forEach(n => { if (!n.contains(ev.target)) fermer(n); }); });

  let attente = null;
  const tout = () => { clearTimeout(attente); attente = setTimeout(() => document.querySelectorAll(SEL).forEach(n => n.dataset.lcMenu ? evaluer(n) : preparer(n)), 60); };
  new MutationObserver(muts => { if (muts.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.matches(SEL) || n.querySelector && n.querySelector(SEL))))) tout(); }).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("resize", tout);
  window.addEventListener("hashchange", tout);
  // Changer de vue dans l'app peut afficher une rangée cachée jusque-là.
  document.addEventListener("click", ev => { if (!ev.target.closest(".lc-hamburger")) tout(); }, true);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tout); else tout();
})();
