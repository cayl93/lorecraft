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
nav.lc-replie.ouvert > .lc-menu-extra { display: flex !important; flex-direction: column; gap: 10px; width: 100%; padding: 10px 0 8px; border-bottom: 1px solid var(--trait, #2a2f4a); margin-bottom: 4px; }
nav.lc-replie.ouvert > .lc-menu-extra > .jdr-barre { padding: 0 !important; border: 0 !important; }
nav.lc-replie.ouvert > .lc-menu-extra > nav.modes-jdr { padding: 0 !important; }
.lc-hamburger .lc-ham-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; }
.lc-hamburger .lc-ham-txt .lc-ham-lib, .lc-hamburger .lc-ham-txt .lc-ham-nb { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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

  // Éléments placés juste au-dessus de la rangée qui rejoignent le menu quand il est replié.
  const EXTRA = ".jdr-barre, nav.modes-jdr";
  const items = nav => [...nav.children].filter(x => !x.classList.contains("lc-hamburger") && !x.classList.contains("sep") && x.matches("button, a"));
  function extrasAvant(nav) {
    const l = []; let n = nav.previousElementSibling;
    while (n && n.matches(EXTRA)) { l.unshift(n); n = n.previousElementSibling; }
    return l;
  }
  function rentrerExtras(nav) {
    if (nav.querySelector(":scope > .lc-menu-extra")) return;
    const ex = extrasAvant(nav); if (!ex.length) return;
    const w = document.createElement("div"); w.className = "lc-menu-extra";
    ex.forEach(x => w.appendChild(x));
    nav.querySelector(":scope > .lc-hamburger").after(w);
  }
  function sortirExtras(nav) {
    const w = nav.querySelector(":scope > .lc-menu-extra"); if (!w) return;
    [...w.children].forEach(x => nav.before(x)); w.remove();
  }
  const libelleActif = nav => {
    const a = nav.querySelector(':scope > [aria-current="page"], :scope > [aria-selected="true"], :scope > .actif');
    const mode = nav.querySelector(':scope > .lc-menu-extra .mode-btn[aria-current="page"] b');
    return [mode && mode.textContent.trim(), a ? a.textContent.trim() : "Sections"].filter(Boolean).join(" › ");
  };
  const sousTitre = nav => {
    const sel = [...nav.querySelectorAll(":scope > .lc-menu-extra select")].map(s => s.selectedOptions[0] && s.selectedOptions[0].value ? s.selectedOptions[0].textContent.trim() : "").filter(Boolean);
    return sel.length ? sel.join(" · ") : `${items(nav).length} sections`;
  };

  // La rangée déborde-t-elle sur plusieurs lignes quand elle est dépliée normalement ?
  function deborde(nav) {
    const replie = nav.classList.contains("lc-replie"), ouvert = nav.classList.contains("ouvert");
    nav.classList.remove("lc-replie", "ouvert");
    const l = items(nav).filter(x => x.offsetParent);
    let res = false;
    if (l.length > 1) {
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
    const lib = libelleActif(nav), nb = sousTitre(nav);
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
    h.innerHTML = '<span class="lc-ham-ic" aria-hidden="true"><i></i><i></i><i></i></span><span class="lc-ham-txt"><span class="lc-ham-lib"></span><span class="lc-ham-nb"></span></span>';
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
    // Sur téléphone, la barre du haut (histoire, campagne, moments) rejoint toujours le menu,
    // sauf quand le MJ vient de demander à voir les menus pendant la partie (« ⤒ Masquer les menus »).
    const avecExtras = !!(nav.querySelector(":scope > .lc-menu-extra") || extrasAvant(nav).length);
    const menusDemandes = items(nav).some(x => x.textContent.trim().startsWith("⤒"));
    const r = !menusDemandes && (deborde(nav) || (avecExtras && window.innerWidth <= 760));
    nav.classList.toggle("lc-replie", r);
    if (r) rentrerExtras(nav); else { fermer(nav); sortirExtras(nav); }
    majLibelle(nav);
  }
  // Clic ailleurs : referme les menus ouverts.
  document.addEventListener("click", ev => { document.querySelectorAll("nav.lc-replie.ouvert").forEach(n => { if (!n.contains(ev.target)) fermer(n); }); });

  let attente = null;
  const tout = () => { clearTimeout(attente); attente = setTimeout(() => document.querySelectorAll(SEL).forEach(n => n.dataset.lcMenu ? evaluer(n) : preparer(n)), 60); };
  // Traitement immédiat des nouvelles rangées (avant l'affichage, pour éviter un clignotement).
  new MutationObserver(muts => {
    const nouv = new Set();
    muts.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType !== 1) return; if (n.matches(SEL)) nouv.add(n); n.querySelectorAll && n.querySelectorAll(SEL).forEach(x => nouv.add(x)); }));
    nouv.forEach(n => { if (!n.dataset.lcMenu) preparer(n); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("resize", tout);
  window.addEventListener("hashchange", tout);
  // Changer de vue dans l'app peut afficher une rangée cachée jusque-là.
  document.addEventListener("click", ev => { if (!ev.target.closest(".lc-hamburger")) tout(); }, true);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tout); else tout();
})();
