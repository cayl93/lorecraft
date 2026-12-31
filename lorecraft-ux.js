// Lorecraft : recherche globale (Ctrl+K), page d'accueil « Reprendre », menu du compte,
// panneau Référence (sorts et règles) et repli des filtres de la chronologie.
// Chargé en dernier : il utilise les données de la page (ART, CHRONO, MODIFS, UNIVERS…) et JDR, ROMAN, CARTE.
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const mk = (tag, attrs = {}, parent) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") n.textContent = v; else if (k === "html") n.innerHTML = v; else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? "" : v);
    }
    if (parent) parent.appendChild(n);
    return n;
  };
  const norm = s => (s || "").toString().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const echap = s => (s || "").toString().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const g = nom => { try { return eval(nom); } catch (e) { return undefined; } }; // variables globales de la page
  const estAdmin = () => !!g("ADMIN");
  const ecrit = () => !!g("peutEcrire");
  const aller = h => { if (location.hash === h) window.dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = h; };

  // Traductions anglaises des nouveaux libellés.
  try {
    Object.assign(DICT_EN, {
      "Accueil": "Home", "Rechercher": "Search", "Chronologie": "Timeline", "Frise": "Strip", "Référence": "Reference", "📖 Référence": "📖 Reference",
      "Vue d'ensemble": "Overview", "Campagne": "Campaign", "Reprendre": "Resume", "Continuer d'écrire": "Keep writing",
      "Dernières modifications": "Recent changes", "Points à trancher": "Open questions", "Liens dans les textes": "Links in texts",
      "Suggestions de liens": "Link suggestions", "Articles sans lien": "Unlinked articles", "Partie en cours": "Game in progress",
      "Bienvenue à la table !": "Welcome to the table!", "Compris": "Got it", "Compte et réglages": "Account and settings",
      "Langue": "Language", "Écran des joueurs (télé)": "Player screen (TV)", "Espace joueur": "Player space", "Sorts": "Spells", "Règles": "Rules",
      "Fermer": "Close", "Annuler": "Cancel", "Confirmer": "Confirm", "Valider": "OK", "+ Nouvelle histoire…": "+ New story…",
      "+ Ajouter la première scène": "+ Add the first scene", "Aucun résultat.": "No results."
    });
  } catch (e) {}

  // ================= RECHERCHE GLOBALE =================
  const TYPES = {
    page: ["Aller à", "➜"], article: ["Wiki", "📖"], jdr: ["Jeu de rôle", "🎲"], roman: ["Roman", "✒"], carte: ["Cartes", "🗺"],
    evt: ["Chronologie", "⏳"], sort: ["Sorts", "✨"], action: ["Créer", "+"]
  };
  const LIB_JDR = { scene: "Scène", pnj: "PNJ ou monstre", rencontre: "Rencontre", quete: "Quête", boutique: "Boutique", pj: "Personnage" };
  function sources() {
    const out = [];
    const add = (type, titre, sous, ouvrir, extra) => out.push({ type, titre: titre || "Sans titre", sous: sous || "", ouvrir, cle: norm(titre), texte: norm(extra || "") });
    // Pages et actions
    [["Accueil", "#accueil"], ["Wiki", "#wiki"], ["Carte", "#carte"], ["Liens", "#liens"], ["Chronologie", "#chronologie"], ["Roman", "#roman"], ["Jeu de rôle", "#jdr"]].forEach(([t, h]) => add("page", t, "", () => aller(h)));
    if (window.JDR && JDR.allerA) {
      [["Préparer : scènes", "scenes"], ["Préparer : PNJ et monstres", "pnj"], ["Préparer : rencontres", "rencontres"], ["Jouer : écran du MJ", "table"], ["Jouer : plateau", "plateau"], ["Campagne : vue d'ensemble", "campagne"], ["Campagne : personnages", "pj"], ["Campagne : journal", "journal"], ["Campagne : inventaire", "inventaire"]].forEach(([t, o]) => add("page", t, "Jeu de rôle", () => JDR.allerA(o)));
    }
    add("page", "Sorts", "Référence", () => reference("sorts"));
    add("page", "Règles", "Référence", () => reference("regles"));
    add("page", "Écran des joueurs (télé)", "Vue joueurs", () => aller("#joueurs"));
    (g("UNIVERS") || []).forEach(u => { if (u.id !== g("uid")) add("page", "Changer d'univers : " + u.nom, "Univers", () => { const s = $("#choix-univers"); s.value = u.id; s.dispatchEvent(new Event("change", { bubbles: true })); aller("#accueil"); }); });
    if (ecrit()) {
      add("action", "Nouvel article", "Wiki", () => { aller("#wiki"); setTimeout(() => { const b = $("#nouvel-article"); if (b) b.click(); }, 60); });
      if (window.LC_VILLE) add("action", "Nouvelle ville", "Wiki", () => LC_VILLE.ouvrir());
      if (window.LC_ATELIERS) LC_ATELIERS.liste.forEach(([k, , t]) => add("action", "Atelier : " + t.toLowerCase(), "Wiki", () => LC_ATELIERS.nouveau(k)));
      add("action", "Nouvel événement", "Chronologie", () => { aller("#chronologie"); setTimeout(() => { const b = $("#nouvel-evt"); if (b) b.click(); }, 60); });
      if (window.JDR && JDR.nouveau) [["scene", "Nouvelle scène"], ["pnj", "Nouveau PNJ ou monstre"], ["rencontre", "Nouvelle rencontre"], ["quete", "Nouvelle quête"]].forEach(([t, lab]) => add("action", lab, "Jeu de rôle", () => JDR.nouveau(t)));
    }
    // Wiki
    const ART = g("ART") || {}, CATS = g("CATS") || {};
    Object.values(ART).forEach(a => add("article", a.nom, [(CATS[a.cat] || {}).label, a.trad].filter(Boolean).join(" · "), () => aller("#a-" + a.id), [a.trad, a.resume, a.corps, (a.tags || []).join(" ")].join(" ")));
    // Jeu de rôle
    if (window.JDR && JDR.etat) {
      const j = JDR.etat();
      Object.values(j.H || {}).forEach(h => add("jdr", h.titre, "Histoire", () => { JDR.choisirHistoire(h.id); aller("#jdr"); }, h.pitch));
      Object.values(j.EL || {}).forEach(x => add("jdr", j.nomEl(x), [LIB_JDR[x.type] || x.type, j.hist && j.hist.titre].filter(Boolean).join(" · "), () => JDR.ouvrir(x.id), [x.lieu, x.resume, x.genre, x.notes].join(" ")));
      Object.values(j.PJ || {}).forEach(p => add("jdr", p.nom, ["Personnage", p.joueur, p.classe].filter(Boolean).join(" · "), () => JDR.ouvrir(p.id)));
    }
    // Roman
    if (window.ROMAN && ROMAN.etat) {
      const r = ROMAN.etat();
      Object.values(r.S || {}).forEach(s => add("roman", s.titre, "Scène du roman" + (s.mots ? ` · ${s.mots} mots` : ""), () => ROMAN.ouvrir(s.id), [s.resume, s.notes].join(" ")));
    }
    // Cartes
    if (window.CARTE && CARTE.etat) Object.values(CARTE.etat().C || {}).forEach(c => add("carte", c.nom || c.titre || "Carte", "Carte", () => CARTE.ouvrir(c.id)));
    // Chronologie
    const CH = g("CHRONO");
    if (CH) (CH.evenements || []).forEach(v => add("evt", v.titre, "Événement", () => { aller("#chronologie"); setTimeout(() => { try { choisirEvt(v.id); } catch (e) {} }, 80); }, v.texte || v.resume));
    // Sorts (SRD et résumés privés)
    const S = window.LC_SRD && LC_SRD.etat;
    if (S && S.sorts) S.sorts.forEach(sp => add("sort", sp.nom, ["Sort", sp.niveau === 0 ? "tour de magie" : "niveau " + sp.niveau, sp.ecole].filter(Boolean).join(" · "), () => LC_SRD.ficheSort(sp), sp.nomEn || sp.en));
    return out;
  }
  function chercher(q) {
    const l = sources(); q = norm(q).trim();
    if (!q) return l.filter(x => x.type === "page" || x.type === "action").slice(0, 14);
    const mots = q.split(/\s+/);
    const res = [];
    l.forEach(x => {
      let sc = 0;
      if (x.cle === q) sc = 100; else if (x.cle.startsWith(q)) sc = 60; else if (mots.every(m => x.cle.includes(m))) sc = 40;
      else if (mots.every(m => (x.cle + " " + norm(x.sous) + " " + x.texte).includes(m))) sc = 10;
      if (!sc) return;
      if (x.type === "page" || x.type === "action") sc += 5;
      if (x.type === "sort") sc -= 8;
      res.push([sc, x]);
    });
    res.sort((a, b) => b[0] - a[0] || a[1].titre.localeCompare(b[1].titre, "fr"));
    const parType = {}, out = [];
    res.forEach(([, x]) => { parType[x.type] = (parType[x.type] || 0) + 1; if (parType[x.type] <= 8 && out.length < 40) out.push(x); });
    return out;
  }
  let dlg = null;
  function ouvrirRecherche() {
    if (dlg) { dlg.querySelector("input").focus(); return; }
    if (window.LC_SRD && LC_SRD.charger) LC_SRD.charger().then(() => { if (dlg) dlg._dessiner(); }).catch(() => {});
    const fond = mk("div", { class: "lc-recherche-fond" }, document.body);
    const d = mk("div", { class: "lc-recherche", role: "dialog", "aria-modal": "true", "aria-label": "Rechercher" }, fond);
    const tete = mk("div", { class: "lc-recherche-tete" }, d);
    tete.insertAdjacentHTML("beforeend", '<svg class="lc-loupe" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>');
    const i = mk("input", { type: "search", placeholder: "Rechercher un article, une scène, un PNJ, un sort…", "aria-label": "Rechercher", autocomplete: "off", spellcheck: "false" }, tete);
    const x = mk("button", { type: "button", class: "btn mini", text: "Esc", "aria-label": "Fermer la recherche" }, tete);
    const liste = mk("div", { class: "lc-recherche-liste", role: "listbox" }, d);
    mk("p", { class: "lc-recherche-pied", text: "↑ ↓ pour choisir · Entrée pour ouvrir · Ctrl+K ou / pour revenir ici" }, d);
    let res = [], sel = 0;
    const fermer = () => { fond.remove(); dlg = null; };
    const choisir = k => { const r = res[k]; if (!r) return; fermer(); r.ouvrir(); };
    const dessiner = () => {
      res = chercher(i.value); sel = Math.min(sel, Math.max(0, res.length - 1));
      liste.innerHTML = "";
      if (!res.length) { mk("p", { class: "aide", style: "padding:12px 16px", text: "Aucun résultat." }, liste); return; }
      let type = null;
      res.forEach((r, k) => {
        if (r.type !== type) { type = r.type; mk("div", { class: "lc-recherche-groupe", text: (TYPES[type] || [type])[0] }, liste); }
        const b = mk("button", { type: "button", class: "lc-recherche-item" + (k === sel ? " actif" : ""), role: "option", "aria-selected": String(k === sel) }, liste);
        mk("span", { class: "lc-ri-ic", "aria-hidden": "true", text: (TYPES[r.type] || ["", "•"])[1] }, b);
        const t = mk("span", { class: "lc-ri-txt" }, b);
        mk("b", { text: r.titre }, t);
        if (r.sous) mk("small", { text: r.sous }, t);
        b.onclick = () => choisir(k);
        b.onpointermove = () => { if (sel !== k) { sel = k; liste.querySelectorAll(".lc-recherche-item").forEach((n, m) => { n.classList.toggle("actif", m === sel); n.setAttribute("aria-selected", String(m === sel)); }); } };
      });
    };
    d._dessiner = dessiner; fond._dessiner = dessiner;
    i.oninput = () => { sel = 0; dessiner(); };
    i.onkeydown = e => {
      if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(res.length - 1, sel + 1); dessiner(); const a = liste.querySelector(".actif"); if (a) a.scrollIntoView({ block: "nearest" }); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); dessiner(); const a = liste.querySelector(".actif"); if (a) a.scrollIntoView({ block: "nearest" }); }
      else if (e.key === "Enter") { e.preventDefault(); choisir(sel); }
      else if (e.key === "Escape") { e.preventDefault(); fermer(); }
    };
    x.onclick = fermer;
    fond.addEventListener("pointerdown", e => { if (e.target === fond) fermer(); });
    dlg = fond;
    dessiner(); setTimeout(() => i.focus(), 20);
  }
  document.addEventListener("keydown", e => {
    const champ = e.target.closest && e.target.closest("input, textarea, select, [contenteditable='true']");
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ouvrirRecherche(); }
    else if (e.key === "/" && !champ && !document.body.classList.contains("mode-joueurs")) { e.preventDefault(); ouvrirRecherche(); }
  });

  // ================= EN-TÊTE : accueil, recherche, compte =================
  function entete() {
    const h = $("body > header"); if (!h || h.querySelector(".lc-recherche-btn")) return;
    const marque = h.querySelector(".marque");
    if (marque && !marque.querySelector("a")) {
      const a = mk("a", { href: "#accueil", class: "lc-marque-lien", title: "Accueil" });
      while (marque.firstChild) a.appendChild(marque.firstChild);
      marque.appendChild(a);
    }
    const maison = mk("a", { href: "#accueil", class: "lc-maison", "aria-label": "Accueil", title: "Accueil" });
    maison.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    h.insertBefore(maison, h.firstChild);
    const univ = h.querySelector(".univers");
    const rb = mk("button", { type: "button", class: "lc-recherche-btn", title: "Rechercher partout (Ctrl+K)" });
    rb.innerHTML = '<svg class="lc-loupe" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span class="lc-rb-txt">Rechercher</span><kbd>Ctrl K</kbd>';
    rb.onclick = ouvrirRecherche;
    (univ ? univ.after.bind(univ) : h.appendChild.bind(h))(rb);
    // Menu du compte : langue, connexion MJ, liens utiles.
    const pb = mk("button", { type: "button", class: "lc-profil", "aria-haspopup": "true", "aria-expanded": "false", title: "Compte et réglages" });
    pb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.8 19.5c1.4-3.4 4-5 7.2-5s5.8 1.6 7.2 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span class="lc-profil-badge" hidden>MJ</span><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap">Compte et réglages</span>';
    const menu = mk("div", { class: "lc-profil-menu", hidden: true, role: "menu" });
    mk("p", { class: "lc-pm-titre", text: "Compte et réglages" }, menu);
    const zoneCompte = mk("div", { class: "lc-pm-compte" }, menu);
    const zoneLangue = mk("label", { class: "lc-pm-ligne" }, menu); mk("span", { text: "Langue" }, zoneLangue);
    const liens = mk("div", { class: "lc-pm-liens" }, menu);
    [["#accueil", "Accueil"], ["#joueurs", "Écran des joueurs (télé)"], ["#joueur", "Vue joueurs (téléphone)"], ["#perso", "Espace joueur"]].forEach(([hh, t]) => { const a = mk("a", { href: hh, role: "menuitem", text: t }, liens); a.onclick = () => fermerMenu(); });
    h.appendChild(pb); h.appendChild(menu);
    const fermerMenu = () => { menu.hidden = true; pb.setAttribute("aria-expanded", "false"); };
    pb.onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; pb.setAttribute("aria-expanded", String(!menu.hidden)); };
    document.addEventListener("pointerdown", e => { if (!menu.hidden && !menu.contains(e.target) && !pb.contains(e.target)) fermerMenu(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { fermerMenu(); pb.focus(); } });
    // Ranger la langue et les boutons du compte (ajoutés plus tard par d'autres scripts) dans le menu.
    const ranger = () => {
      const l = h.querySelector(":scope > #choix-langue"); if (l) zoneLangue.appendChild(l);
      h.querySelectorAll(":scope > .lc-mj").forEach(b => zoneCompte.appendChild(b));
      zoneCompte.querySelectorAll(".lc-mj").forEach(b => {
        if (b.textContent.trim() === "MJ ✓") { b.textContent = "Connecté comme MJ · Se déconnecter"; pb.querySelector(".lc-profil-badge").hidden = false; }
      });
    };
    ranger(); new MutationObserver(ranger).observe(h, { childList: true });
    new MutationObserver(ranger).observe(zoneCompte, { childList: true, subtree: true, characterData: true });
  }

  // ================= ACCUEIL « REPRENDRE » =================
  let signature = "", minuteur = null;
  function carte(parent, o) {
    const b = mk(o.href ? "a" : "button", { class: "lc-acc-carte" + (o.principal ? " principal" : ""), href: o.href, type: o.href ? undefined : "button" }, parent);
    if (o.onclick) b.onclick = o.onclick;
    if (o.image) { const im = mk("img", { src: o.image, alt: "", loading: "lazy" }, b); im.onerror = () => im.remove(); }
    const t = mk("span", { class: "lc-acc-txt" }, b);
    mk("small", { text: o.sur }, t); mk("b", { text: o.titre }, t);
    if (o.sous) mk("span", { class: "lc-acc-sous", text: o.sous }, t);
    if (o.barre != null) { const z = mk("span", { class: "lc-acc-barre" }, t); mk("i", { style: `width:${Math.max(2, Math.min(100, o.barre))}%` }, z); }
    return b;
  }
  function etatAccueil() {
    const j = window.JDR && JDR.etat ? JDR.etat() : null;
    const r = window.ROMAN && ROMAN.etat ? ROMAN.etat() : null;
    return { j, r, ART: g("ART") || {}, MODIFS: g("MODIFS") || [], ACC: g("ACCUEIL") || {}, CHRONO: g("CHRONO") || { evenements: [] } };
  }
  function dessinerAccueil() {
    const sec = $("#accueil"); if (!sec || !sec.classList.contains("active")) return;
    const { j, r, ART, MODIFS, ACC, CHRONO } = etatAccueil();
    const sig = JSON.stringify([g("uid"), Object.keys(ART).length, MODIFS.length && MODIFS[0], j && [j.hid, j.cid, j.T && j.T.scene, Object.keys(j.H || {}).length, Object.keys(j.EL || {}).length], r && [r.rid, Object.values(r.S || {}).map(s => s.maj).sort().pop()], (ACC.questions || []).length, g("LANGUE")]);
    if (sig === signature && sec.childElementCount) return;
    signature = sig; sec.innerHTML = "";
    const p = mk("div", { class: "lc-acc" }, sec);
    const nomU = (typeof nomUnivers === "function") ? nomUnivers() : "";
    mk("p", { class: "lc-acc-sur", text: "Univers · " + nomU }, p);
    mk("h1", { text: "Reprendre" }, p);
    const grille = mk("div", { class: "lc-acc-grille" }, p);
    // Partie
    if (j && j.hist) {
      const sc = j.T && j.EL[j.T.scene], k = j.camp;
      const img = sc && sc.image && typeof urlImage === "function" ? urlImage(sc.image) : null;
      if (k) carte(grille, { principal: true, sur: "▶ Jouer · " + (k.nom || "Campagne"), titre: j.hist.titre || "Histoire", sous: sc ? "Scène en cours : " + (sc.titre || "") : "Aucune scène lancée", image: img, onclick: () => JDR.allerA("table") });
      else carte(grille, { principal: true, sur: "Préparer", titre: j.hist.titre || "Histoire", sous: `${Object.values(j.EL).filter(x => x.type === "scene").length} scènes · aucune campagne`, onclick: () => JDR.allerA("apercu") });
    } else if (ecrit()) carte(grille, { sur: "Jeu de rôle", titre: "Créer une histoire jouable", sous: "Scènes, PNJ, rencontres, puis la table de jeu", href: "#jdr" });
    // Roman
    if (r && r.rid && r.R && r.R[r.rid]) {
      const l = r.R[r.rid], sc = Object.values(r.S || {}).sort((a, b) => (b.maj || 0) - (a.maj || 0))[0];
      const total = Object.values(r.S || {}).reduce((n, s) => n + (+s.mots || 0), 0);
      carte(grille, { sur: "✒ Continuer d'écrire · " + (l.titre || "Roman"), titre: sc ? sc.titre || "Scène" : "Première scène", sous: `${total.toLocaleString("fr-CA")} mots` + (l.objectif ? ` sur ${(+l.objectif).toLocaleString("fr-CA")}` : ""), barre: l.objectif ? total / l.objectif * 100 : null, onclick: () => sc ? ROMAN.ouvrir(sc.id) : aller("#roman") });
    }
    // Wiki
    const q = (ACC.questions || []).filter(x => x && !x.fait);
    carte(grille, { sur: "📖 Wiki", titre: `${Object.keys(ART).length} articles`, sous: q.length ? `${q.length} point${q.length > 1 ? "s" : ""} à trancher` : `${(CHRONO.evenements || []).length} événements dans la chronologie`, href: "#wiki" });
    // Actions rapides
    const act = mk("div", { class: "lc-acc-actions" }, p);
    const rb = mk("button", { type: "button", class: "btn or", text: "Rechercher partout" }, act); rb.onclick = ouvrirRecherche;
    if (ecrit()) {
      const a1 = mk("button", { type: "button", class: "btn", text: "+ Article" }, act); a1.onclick = () => { aller("#wiki"); setTimeout(() => { const b = $("#nouvel-article"); if (b) b.click(); }, 60); };
      if (j && j.hist && window.JDR) { const a2 = mk("button", { type: "button", class: "btn", text: "+ Scène de jeu" }, act); a2.onclick = () => JDR.nouveau("scene"); }
      const a3 = mk("button", { type: "button", class: "btn", text: "+ Événement" }, act); a3.onclick = () => { aller("#chronologie"); setTimeout(() => { const b = $("#nouvel-evt"); if (b) b.click(); }, 60); };
    }
    // Dernières modifications
    const mods = MODIFS.slice().sort((a, b) => (b.t || 0) - (a.t || 0)).filter((m, i, l) => l.findIndex(x => x.id === m.id) === i).slice(0, 6);
    if (mods.length) {
      mk("h2", { text: "Dernières modifications" }, p);
      const ul = mk("ul", { class: "lc-acc-modifs" }, p);
      mods.forEach(m => {
        const li = mk("li", {}, ul);
        if (ART[m.id]) mk("a", { href: "#a-" + m.id, text: m.nom || ART[m.id].nom }, li); else mk("span", { text: m.nom || m.id }, li);
        mk("small", { text: ` · ${m.action || ""}${m.t ? " · " + new Date(m.t).toLocaleDateString("fr-CA", { day: "numeric", month: "short" }) : ""}` }, li);
      });
    }
    // Points à trancher
    if (q.length) {
      mk("h2", { text: "Points à trancher" }, p);
      const ul = mk("ul", { class: "lc-acc-questions" }, p);
      q.slice(0, 4).forEach(x => { const li = mk("li", {}, ul); li.innerHTML = typeof enLigne === "function" ? enLigne(x.texte || "") : echap(x.texte || ""); });
      if (q.length > 4) mk("a", { href: "#wiki", class: "lnk", text: `Voir les ${q.length} points →` }, p);
    }
  }
  function accueil() {
    clearTimeout(minuteur); minuteur = setTimeout(dessinerAccueil, 30);
  }
  // Les données des histoires et du roman arrivent après coup : on vérifie de temps en temps.
  setInterval(() => { if (location.hash === "#accueil" || !location.hash) dessinerAccueil(); }, 1500);

  // ================= RÉFÉRENCE : sorts et règles =================
  let refOnglet = "sorts";
  try { refOnglet = localStorage.getItem("lorecraft-ref") || "sorts"; } catch (e) {}
  function reference(o) {
    if (o) refOnglet = o;
    let p = $("#lc-reference");
    if (!p) {
      p = mk("aside", { id: "lc-reference", class: "lc-reference", role: "dialog", "aria-label": "Référence" }, document.body);
      document.addEventListener("keydown", e => { if (e.key === "Escape" && !p.hidden && !document.querySelector(".lc-sort-fond")) fermerRef(); });
    }
    p.hidden = false; p.innerHTML = "";
    const t = mk("div", { class: "lc-ref-tete" }, p);
    const onglets = mk("div", { class: "puces", role: "tablist" }, t);
    [["sorts", "Sorts"], ["regles", "Règles"]].forEach(([id, lab]) => {
      const b = mk("button", { type: "button", class: "puce", role: "tab", "aria-selected": String(id === refOnglet), "aria-pressed": String(id === refOnglet), text: lab }, onglets);
      b.onclick = () => reference(id);
    });
    const f = mk("button", { type: "button", class: "btn mini", text: "Fermer", style: "margin-left:auto" }, t); f.onclick = fermerRef;
    const c = mk("div", { class: "lc-ref-corps" }, p);
    try { localStorage.setItem("lorecraft-ref", refOnglet); } catch (e) {}
    if (window.LC_SRD) { if (refOnglet === "regles") LC_SRD.pageRegles(c); else LC_SRD.pageSorts(c); }
    else mk("p", { class: "aide", text: "Bibliothèque de règles indisponible." }, c);
    document.body.classList.add("lc-ref-ouverte");
  }
  function fermerRef() { const p = $("#lc-reference"); if (p) p.hidden = true; document.body.classList.remove("lc-ref-ouverte"); }

  // ================= CHRONOLOGIE : filtres repliés =================
  function filtresChrono() {
    const o = $("#outils-chrono"), f = $("#filtres-lignes"); if (!o || !f || o.querySelector(".lc-lignes-btn")) return;
    const b = mk("button", { type: "button", class: "btn mini lc-lignes-btn", "aria-expanded": "false" });
    o.insertBefore(b, f);
    const maj = () => {
      const tous = f.querySelectorAll(".puce").length, vis = f.querySelectorAll('.puce[aria-pressed="true"]').length;
      b.textContent = `Lignes affichées : ${vis === tous ? "toutes" : vis + " sur " + tous} ▾`;
      b.hidden = !tous;
    };
    b.onclick = () => { const ouv = o.classList.toggle("lignes-ouvertes"); b.setAttribute("aria-expanded", String(ouv)); };
    new MutationObserver(maj).observe(f, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
    maj();
  }

  const marquerAccueil = () => document.body.classList.toggle("lc-sur-accueil", !location.hash || location.hash === "#accueil");
  window.addEventListener("hashchange", marquerAccueil);
  function demarrer() { entete(); filtresChrono(); marquerAccueil(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer); else demarrer();

  window.LC_UX = { accueil, recherche: ouvrirRecherche, reference, fermerReference: fermerRef };
  if (location.hash === "#accueil" || !location.hash) accueil();
})();
