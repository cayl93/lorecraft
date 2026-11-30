// Lorecraft : ajustements d'ergonomie (barre d'onglets, bouton +, filtres, mode lecteur).
(function () {
  "use strict";
  const $ = s => document.querySelector(s);

  // ---------- onglets : icône + libellé court pour la barre du bas ----------
  const ICONES = { "onglet-wiki": ["📖", "Wiki"], "onglet-carte": ["🗺️", "Carte"], "onglet-liens": ["🕸️", "Liens"], "onglet-chronologie": ["⏳", "Temps"], "onglet-roman": ["✒️", "Roman"], "onglet-jdr": ["🎲", "JdR"] };
  function habillerOnglet(a, ic, court) {
    if (a.querySelector(".ic")) return;
    const long = document.createElement("span"); long.className = "long";
    while (a.firstChild) long.appendChild(a.firstChild);
    const i = document.createElement("span"); i.className = "ic"; i.setAttribute("aria-hidden", "true"); i.textContent = ic;
    const c = document.createElement("span"); c.className = "court"; c.textContent = court;
    a.append(i, long, c);
  }
  function habiller() { for (const id in ICONES) { const a = document.getElementById(id); if (a) habillerOnglet(a, ...ICONES[id]); } }

  // ---------- graphe des liens : bouton Filtres ----------
  function boutonFiltres() {
    const o = $("#outils-liens"); if (!o || o.querySelector(".lc-filtres")) return;
    const b = document.createElement("button"); b.type = "button"; b.className = "btn lc-filtres"; b.textContent = "Filtres";
    b.setAttribute("aria-expanded", "false");
    b.onclick = () => { const ouv = o.classList.toggle("filtres-ouverts"); b.setAttribute("aria-expanded", String(ouv)); };
    o.insertBefore(b, $("#filtres-cat"));
  }
  // Le bouton n'a de sens que sur petit écran.
  const styleFiltres = document.createElement("style");
  styleFiltres.textContent = "@media (min-width: 761px) { .lc-filtres { display: none; } }";
  document.head.appendChild(styleFiltres);

  // ---------- bouton + flottant ----------
  function vueActive() { const v = document.querySelector("main .vue.active"); return v ? v.id : ""; }
  function boutonCreer() {
    const v = vueActive();
    if (v === "wiki") return $("#nouvel-article");
    if (v === "chrono") return $("#nouvel-evt");
    if (v === "graphe" || v === "joueurs") return null;
    const zone = document.getElementById(v); if (!zone) return null;
    const plus = [...zone.querySelectorAll("button")].filter(b => /^\s*\+/.test(b.textContent) && !b.closest("[hidden]") && getComputedStyle(b).display !== "none");
    // Préférer l'action principale de la page (bouton doré), puis la plus haute.
    return plus.find(b => b.classList.contains("or")) || plus[0] || null;
  }
  function fab() {
    const b = document.createElement("button"); b.type = "button"; b.className = "lc-fab"; b.textContent = "+";
    b.setAttribute("aria-label", "Créer"); b.title = "Créer";
    b.onclick = () => {
      const cible = boutonCreer();
      if (!cible) { const e = $("#etat"); if (e) { e.textContent = "Rien à créer sur cette page."; setTimeout(() => { if (e.textContent === "Rien à créer sur cette page.") e.textContent = ""; }, 2500); } return; }
      cible.click();
    };
    document.body.appendChild(b);
    const maj = () => {
      const v = vueActive();
      b.hidden = v === "graphe" || v === "joueurs";
      const c = !b.hidden && boutonCreer();
      if (c) b.setAttribute("aria-label", c.textContent.replace(/^\s*\+\s*/, "Créer : ").trim());
    };
    window.addEventListener("hashchange", () => setTimeout(maj, 50));
    setTimeout(maj, 800);
  }

  // ---------- mode lecteur (joueurs) ----------
  function modeLecteur() {
    document.body.classList.add("lecteur");
    const nav = $("body > header nav"); if (!nav || nav.querySelector("#onglet-partie")) return;
    const a = document.createElement("a"); a.href = "#joueur"; a.id = "onglet-partie"; a.title = "La partie en cours"; a.textContent = "Partie";
    nav.appendChild(a); habillerOnglet(a, "⚔️", "Partie");
  }

  async function demarrer() {
    habiller(); boutonFiltres();
    let mj = false;
    try { mj = window.LORECRAFT ? await LORECRAFT.estMJ() : false; } catch (e) {}
    if (mj) { document.body.classList.add("lc-mj-actif"); fab(); }
    else modeLecteur();
    // Le bouton MJ va dans l'en-tête, à côté de l'univers, plutôt qu'en fin de rangée.
    const mjb = document.querySelector("header .lc-mj"), univ = document.querySelector("header .univers");
    if (mjb && univ && mjb.parentNode === univ.parentNode) univ.after(mjb);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer); else demarrer();
})();
