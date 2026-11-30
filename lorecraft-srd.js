// Lorecraft : bibliothèque du SRD 5.2 (monstres et sorts).
// Contenu tiré du System Reference Document 5.2 de Wizards of the Coast LLC, sous licence CC-BY-4.0.
(function () {
  "use strict";
  const ATTRIBUTION = "Contient du contenu du System Reference Document 5.2 (« SRD 5.2 ») de Wizards of the Coast LLC, disponible sur https://www.dndbeyond.com/srd, sous licence Creative Commons Attribution 4.0 International (https://creativecommons.org/licenses/by/4.0/legalcode). Noms et textes des capacités et des sorts en anglais, d'origine.";
  const S = { monstres: null, sorts: null, promesse: null, regex: null, parId: {} };
  const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const enLigne = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  const paragraphes = t => String(t || "").split(/\n\s*\n/).map(p => `<p>${enLigne(p).replace(/\n/g, "<br>")}</p>`).join("");
  const sansAcc = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  function charger() {
    if (S.promesse) return S.promesse;
    S.promesse = Promise.all([fetch("srd/monstres.json").then(r => r.json()), fetch("srd/sorts.json").then(r => r.json())]).then(([m, s]) => {
      S.monstres = m.sort((a, b) => a.nom.localeCompare(b.nom));
      S.sorts = s.sort((a, b) => a.niveau - b.niveau || a.nom.localeCompare(b.nom));
      s.forEach(x => { S.parId[x.id] = x; });
      const noms = s.map(x => x.nom).filter(n => n.length >= 4).sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      S.regex = new RegExp("(?<!Legendary |Magic |Damage )\\b(" + noms.join("|") + ")\\b", "g");
      S.parNom = Object.fromEntries(s.map(x => [x.nom, x]));
      return S;
    }).catch(e => { S.promesse = null; throw e; });
    return S.promesse;
  }

  // ---------- fiche d'un sort (fenêtre) ----------
  function niveauTexte(n) { return n === 0 ? "Sort mineur" : `Niveau ${n}`; }
  function ficheSort(sp) {
    document.querySelectorAll(".lc-sort-fond").forEach(x => x.remove());
    const fond = document.createElement("div"); fond.className = "lc-sort-fond";
    fond.innerHTML = `<div class="lc-sort" role="dialog" aria-modal="true" aria-label="${esc(sp.nom)}">
      <button type="button" class="btn mini lc-sort-fermer" aria-label="Fermer">×</button>
      <p class="trad">${esc(niveauTexte(sp.niveau))} · ${esc(sp.ecole)}${sp.rituel ? " · rituel" : ""}</p>
      <h2>${esc(sp.nom)}</h2>
      <dl class="lc-sort-ligne">
        <div><dt>Incantation</dt><dd>${esc(sp.temps)}</dd></div>
        <div><dt>Portée</dt><dd>${esc(sp.portee)}</dd></div>
        <div><dt>Composantes</dt><dd>${esc(sp.composantes)}</dd></div>
        <div><dt>Durée</dt><dd>${sp.concentration ? "Concentration, " : ""}${esc(sp.duree)}</dd></div>
      </dl>
      <div class="corps">${paragraphes(sp.desc)}${sp.superieur ? `<p><strong>Niveaux supérieurs.</strong> ${enLigne(sp.superieur)}</p>` : ""}</div>
      ${sp.classes && sp.classes.length ? `<p class="aide">Classes : ${esc(sp.classes.join(", "))}</p>` : ""}
      <p class="aide">Source : SRD 5.2 (CC-BY-4.0)</p></div>`;
    const fermer = () => fond.remove();
    fond.addEventListener("click", e => { if (e.target === fond) fermer(); });
    fond.querySelector(".lc-sort-fermer").onclick = fermer;
    fond.addEventListener("keydown", e => { if (e.key === "Escape") fermer(); });
    document.body.appendChild(fond);
    fond.querySelector(".lc-sort-fermer").focus();
  }
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest(".lien-sort"); if (!b) return;
    e.preventDefault(); charger().then(() => { const sp = S.parId[b.dataset.sort]; if (sp) ficheSort(sp); });
  });

  // ---------- noms de sorts cliquables dans un bloc de statistiques ----------
  function lierSorts(racine) {
    if (!racine) return;
    charger().then(() => {
      if (!racine.isConnected) return;
      const marche = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest(".lien-sort, button, a, h3") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      const noeuds = []; while (marche.nextNode()) noeuds.push(marche.currentNode);
      noeuds.forEach(n => {
        const t = n.nodeValue; S.regex.lastIndex = 0; if (!S.regex.test(t)) return;
        const frag = document.createDocumentFragment(); let i = 0; S.regex.lastIndex = 0; let m;
        while ((m = S.regex.exec(t))) {
          frag.appendChild(document.createTextNode(t.slice(i, m.index)));
          const sp = S.parNom[m[1]]; const b = document.createElement("button");
          b.type = "button"; b.className = "lien-sort"; b.dataset.sort = sp.id; b.textContent = m[1]; b.title = "Voir le sort";
          frag.appendChild(b); i = m.index + m[1].length;
        }
        frag.appendChild(document.createTextNode(t.slice(i))); n.replaceWith(frag);
      });
    }).catch(() => {});
  }

  // ---------- page « Sorts » ----------
  const CLASSES = ["Barde", "Clerc", "Druide", "Ensorceleur", "Magicien", "Occultiste", "Paladin", "Rôdeur"];
  const filtres = { q: "", niveau: "", classe: "", ecole: "", conc: false, rituel: false };
  function pageSorts(c) {
    const h = document.createElement("h1"); h.textContent = "Sorts"; c.appendChild(h);
    const zone = document.createElement("div"); zone.innerHTML = '<p class="aide">Chargement des sorts…</p>'; c.appendChild(zone);
    charger().then(() => dessinerSorts(zone)).catch(() => { zone.innerHTML = '<p class="aide">Impossible de charger les sorts. Vérifie ta connexion.</p>'; });
  }
  function dessinerSorts(zone) {
    zone.innerHTML = "";
    const ecoles = [...new Set(S.sorts.map(s => s.ecole))].sort();
    const f = document.createElement("div"); f.className = "formulaire lc-filtres-sorts";
    f.innerHTML = `<input type="search" placeholder="Chercher un sort (nom anglais ou mot de la description)" aria-label="Chercher un sort" value="${esc(filtres.q)}">
      <div class="rangee">
        <select aria-label="Niveau"><option value="">Tous les niveaux</option>${[0,1,2,3,4,5,6,7,8,9].map(n => `<option value="${n}" ${String(filtres.niveau) === String(n) ? "selected" : ""}>${n === 0 ? "Sorts mineurs" : "Niveau " + n}</option>`).join("")}</select>
        <select aria-label="Classe"><option value="">Toutes les classes</option>${CLASSES.map(x => `<option ${filtres.classe === x ? "selected" : ""}>${x}</option>`).join("")}</select>
        <select aria-label="École"><option value="">Toutes les écoles</option>${ecoles.map(x => `<option ${filtres.ecole === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
      </div>
      <div class="rangee"><label class="etiquette"><input type="checkbox" ${filtres.conc ? "checked" : ""}> Concentration</label><label class="etiquette"><input type="checkbox" ${filtres.rituel ? "checked" : ""}> Rituel</label></div>`;
    zone.appendChild(f);
    const compte = document.createElement("p"); compte.className = "aide"; zone.appendChild(compte);
    const liste = document.createElement("div"); liste.className = "fiches lc-liste-sorts"; zone.appendChild(liste);
    const [q, sN, sC, sE] = [f.querySelector("input[type=search]"), ...f.querySelectorAll("select")];
    const [cC, cR] = f.querySelectorAll("input[type=checkbox]");
    const maj = () => {
      filtres.q = q.value; filtres.niveau = sN.value; filtres.classe = sC.value; filtres.ecole = sE.value; filtres.conc = cC.checked; filtres.rituel = cR.checked;
      const qq = sansAcc(filtres.q.trim());
      const res = S.sorts.filter(s => (!qq || sansAcc(s.nom).includes(qq) || (qq.length > 3 && sansAcc(s.desc).includes(qq)))
        && (filtres.niveau === "" || String(s.niveau) === filtres.niveau) && (!filtres.classe || s.classes.includes(filtres.classe))
        && (!filtres.ecole || s.ecole === filtres.ecole) && (!filtres.conc || s.concentration) && (!filtres.rituel || s.rituel));
      compte.textContent = `${res.length} sort${res.length > 1 ? "s" : ""}`;
      liste.innerHTML = "";
      res.slice(0, 200).forEach(s => {
        const b = document.createElement("button"); b.type = "button"; b.className = "fiche lien-sort lc-sort-carte"; b.dataset.sort = s.id;
        b.innerHTML = `<span style="min-width:0"><b>${esc(s.nom)}</b><span class="sous">${esc([niveauTexte(s.niveau), s.ecole, s.temps, s.concentration ? "concentration" : "", s.rituel ? "rituel" : ""].filter(Boolean).join(" · "))}</span></span>`;
        liste.appendChild(b);
      });
      if (res.length > 200) { const p = document.createElement("p"); p.className = "aide"; p.textContent = "Affine ta recherche pour voir les autres."; liste.appendChild(p); }
    };
    [q, sN, sC, sE, cC, cR].forEach(x => x.addEventListener(x === q ? "input" : "change", maj));
    maj();
    const a = document.createElement("p"); a.className = "aide"; a.style.marginTop = "24px"; a.textContent = ATTRIBUTION; zone.appendChild(a);
  }

  // ---------- champ de recherche de monstres (formulaire PNJ) ----------
  function champMonstres(parent, choisir) {
    const l = document.createElement("label"); l.className = "formulaire";
    l.appendChild(document.createTextNode("Partir d'un monstre du SRD 5.2 (331 créatures)"));
    const i = document.createElement("input"); i.type = "search"; i.placeholder = "Tape un nom : Goblin, Dragon, Bandit…"; i.setAttribute("list", "lc-srd-monstres"); i.autocomplete = "off";
    const dl = document.createElement("datalist"); dl.id = "lc-srd-monstres";
    l.append(i, dl); parent.appendChild(l);
    charger().then(() => { S.monstres.forEach(m => { const o = document.createElement("option"); o.value = `${m.nom} (FP ${m.fp})`; dl.appendChild(o); }); });
    const valider = () => {
      if (!S.monstres) return;
      const m = S.monstres.find(x => `${x.nom} (FP ${x.fp})` === i.value) || S.monstres.find(x => sansAcc(x.nom) === sansAcc(i.value.trim()));
      if (m) choisir(m);
    };
    i.addEventListener("change", valider);
    i.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); valider(); } });
    return i;
  }

  window.LC_SRD = { charger, lierSorts, pageSorts, champMonstres, ficheSort, ATTRIBUTION, etat: S };
})();
