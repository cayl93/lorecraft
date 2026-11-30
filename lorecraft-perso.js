// Lorecraft : espace joueur (lien d'invitation), créateur de personnage pas à pas et fiche calculée.
// Les joueurs n'ont pas de compte : chaque invitation porte un code secret, vérifié par Supabase
// (fonctions joueur_info, joueur_regles, joueur_ecrire_pj, joueur_supprimer_pj).
(function () {
  "use strict";
  const R = window.LC_REGLES;
  const CLE = "lorecraft-joueur-code";
  const sansAcc = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const e = (tag, attrs, parent) => el(tag, attrs || {}, parent);
  const bouton = (parent, texte, fn, cls = "btn") => { const b = el("button", { class: cls, type: "button", text: texte }, parent); b.onclick = fn; return b; };
  const signaler = t => { try { etat(t); } catch (x) {} };
  const signe = n => (n >= 0 ? "+" : "") + n;
  const mod = s => Math.floor(((s || 10) - 10) / 2);
  const CAR = Object.fromEntries(R.CARACS.map(([id, nom, ab]) => [id, { nom, ab }]));
  const CAR_PAR_NOM = Object.fromEntries(R.CARACS.flatMap(([id, nom]) => [[sansAcc(nom), id]]).concat([["strength", "for"], ["dexterity", "dex"], ["constitution", "con"], ["intelligence", "int"], ["wisdom", "sag"], ["charisma", "cha"]]));
  const COMP = Object.fromEntries(R.COMPETENCES.map(([id, nom, car, en]) => [id, { nom, car, en }]));
  const COMP_PAR_NOM = Object.fromEntries(R.COMPETENCES.flatMap(([id, nom, , en]) => [[sansAcc(nom), id], [sansAcc(en), id]]));

  // ---------- code d'invitation ----------
  function capturerCode() {
    const m = location.hash.match(/^#perso=([a-f0-9]{20,})/i);
    if (m) { try { localStorage.setItem(CLE, m[1]); } catch (x) {} history.replaceState(null, "", location.pathname + location.search + "#perso"); }
  }
  capturerCode();
  window.addEventListener("hashchange", capturerCode);
  const code = () => { try { return localStorage.getItem(CLE) || ""; } catch (x) { return ""; } };

  async function rpc(nom, args) {
    const c = await LORECRAFT.sb();
    const { data, error } = await c.rpc(nom, args);
    if (error) throw error;
    return data;
  }

  // ---------- chargement des données ----------
  const D = { promesse: null };
  async function charger(force) {
    if (D.promesse && !force) return D.promesse;
    D.promesse = (async () => {
      const cd = code();
      const [info, regles, srd, sorts] = await Promise.all([
        cd ? rpc("joueur_info", { p_code: cd }) : null,
        cd ? rpc("joueur_regles", { p_code: cd }).catch(() => []) : [],
        fetch("srd/creation.json").then(r => r.json()),
        fetch("srd/sorts.json").then(r => r.json())
      ]);
      D.info = info; D.srd = srd;
      indexerRegles(regles || [], sorts);
      return D;
    })().catch(x => { D.promesse = null; throw x; });
    return D.promesse;
  }
  function indexerRegles(regles, sortsSrd) {
    const col = p => regles.filter(x => x.path.startsWith("regles-dnd/" + p + "/")).map(x => ({ id: x.path.split("/").pop(), ...x.data }));
    D.articles = {};
    regles.filter(x => /\/articles\/regle-/.test(x.path)).forEach(x => { D.articles[x.path.split("/").pop()] = x.data; });
    D.sousClassesPHB = col("sous-classes");
    D.especesPHB = col("especes");
    D.donsPHB = col("dons");
    D.historiques = R.HISTORIQUES_SRD.map(h => ({ ...h, id: "srd:" + h.id })).concat(col("historiques").map(h => ({
      id: "phb:" + h.id, nom: h.nom, caracs: (h.caracteristiques || []).map(c => CAR_PAR_NOM[sansAcc(c)]).filter(Boolean),
      comps: (h.competences || []).map(c => COMP_PAR_NOM[sansAcc(c)]).filter(Boolean), don: h.don, outil: h.outil, equip: h.equipement, source: h.source, resume: h.resume
    }))).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    D.sorts = sortsSrd.concat(col("sorts").map(s => ({ classes: [], ...s, id: "phb-" + s.id, prive: true }))).sort((a, b) => a.niveau - b.niveau || a.nom.localeCompare(b.nom, "fr"));
    D.sortParId = Object.fromEntries(D.sorts.map(s => [s.id, s]));
  }
  // Pour la vue MJ (fiche d'un joueur) : le MJ lit directement la zone privée.
  async function chargerMJ() {
    if (D.mj) return D;
    const [srd, sorts] = await Promise.all([fetch("srd/creation.json").then(r => r.json()), fetch("srd/sorts.json").then(r => r.json())]);
    D.srd = srd;
    const db = await window.claude.use("db");
    const lire = async c => (await db.collection(c).get()).docs.map(d => ({ path: c + "/" + d.id, data: d.data() }));
    const parts = await Promise.all(["sous-classes", "historiques", "dons", "especes", "sorts"].map(c => lire("regles-dnd/" + c).catch(() => [])));
    const regles = parts.flat();
    if (typeof ART === "object") Object.values(ART).filter(a => a && /^regle-/.test(a.id)).forEach(a => regles.push({ path: "univers/x/articles/" + a.id, data: a }));
    indexerRegles(regles, sorts);
    D.mj = true;
    return D;
  }

  // ---------- options selon l'univers ----------
  const estWow = F => F.mode === "wow";
  function classesDispo(F) {
    if (estWow(F)) return R.WOW_CLASSES.map(c => ({ id: c.id, nom: c.nom, base: c.base, wow: c }));
    return Object.entries(R.CLASSES).map(([id, c]) => ({ id, nom: c.nom, base: id }));
  }
  const classeBase = F => F.classe ? R.CLASSES[F.classe] : null;
  const classeWow = F => estWow(F) ? R.WOW_CLASSES.find(c => c.id === F.classeWow) : null;
  function especesDispo(F) {
    if (estWow(F)) return R.WOW_ORIGINES;
    return R.ESPECES.concat(D.especesPHB.map(x => ({ id: "phb:" + x.id, nom: x.nom, tailles: /Petite/.test(x.taille || "") ? ["Moyenne", "Petite"] : ["Moyenne"], vitesse: 9, resume: x.resume, prive: x })));
  }
  const especeDe = F => especesDispo(F).find(x => x.id === F.espece) || null;
  function specsWow(F) {
    const c = classeWow(F); const a = c && D.articles[c.article]; if (!a) return [];
    const corps = String(a.corps || "");
    const base = (corps.match(/\*\*Classe D&D\*\*\s*:([^\n]*)/) || [])[1] || "";
    const sousBase = (base.match(/\*\*(?!Classe)(.+?)\*\*/) || [])[1] || "";
    const sec = corps.split(/^## /m).find(s => /^Spécialisations/.test(s)) || "";
    return sec.split("\n").map(l => l.match(/^-\s*\*\*(.+?)\*\*(.*)$/)).filter(Boolean).map(m => {
      const sous = (m[2].match(/\*\*(.+?)\*\*/) || [])[1] || sousBase;
      return { spec: m[1], sous, texte: m[2].replace(/^\s*(\([^)]*\))?\s*—\s*/, "") };
    });
  }
  function sousClassesDispo(F) {
    const cl = F.classe; if (!cl) return [];
    const nomCl = R.CLASSES[cl].nom;
    const srd = Object.entries(D.srd.sousClasses).filter(([, s]) => s.classe === cl).map(([k]) => ({ nom: R.SOUS_SRD[k] || k, srd: k }));
    const phb = D.sousClassesPHB.filter(s => s.classe === nomCl).map(s => ({ nom: s.nom, phb: s }));
    return srd.concat(phb).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  }
  const histDe = F => D.historiques.find(h => h.id === F.historique) || null;

  // ---------- calcul de la fiche ----------
  const pbDe = n => 2 + Math.floor((Math.max(1, n) - 1) / 4);
  function niveauxASI(F) { const c = classeBase(F); return (c && c.asi) || [4, 8, 12, 16, 19]; }
  function scores(F) {
    const s = {};
    R.CARACS.forEach(([id]) => { s[id] = Number((F.base || {})[id]) || 0; });
    Object.entries(F.bonus || {}).forEach(([k, v]) => { if (s[k] !== undefined) s[k] += Number(v) || 0; });
    (F.asi || []).filter(a => a && a.niv <= F.niveau && a.type === "carac").forEach(a => Object.entries(a.carac || {}).forEach(([k, v]) => { if (s[k] !== undefined) s[k] = Math.min(20, s[k] + (Number(v) || 0)); }));
    return s;
  }
  function dons(F) {
    const h = histDe(F); const l = [];
    if (h && h.don) l.push({ nom: h.don, origine: "Historique" });
    if (F.donEspece) l.push({ nom: F.donEspece, origine: "Espèce" });
    (F.asi || []).filter(a => a && a.niv <= F.niveau && a.type === "don" && a.don).forEach(a => l.push({ nom: a.don, origine: "Niveau " + a.niv }));
    return l;
  }
  function competences(F) {
    const h = histDe(F); const set = new Set(F.comps || []);
    (h ? h.comps : []).forEach(c => set.add(c));
    if (F.compEspece) set.add(F.compEspece);
    return set;
  }
  function calculer(F) {
    const n = Math.max(1, Math.min(20, Number(F.niveau) || 1));
    const c = classeBase(F) || { de: 8, sauv: [], nom: "?" };
    const s = scores(F); const m = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, mod(v)]));
    const pb = pbDe(n); const esp = especeDe(F) || {};
    const ds = dons(F).map(d => sansAcc(d.nom));
    const robuste = ds.some(d => d.startsWith("robuste"));
    const pv = Math.max(1, c.de + m.con + (n - 1) * (c.de / 2 + 1 + m.con) + n * (esp.pvParNiveau || (/^nain/.test(sansAcc(esp.nom)) ? 1 : 0)) + (robuste ? 2 * n : 0));
    let ca; const arm = (D.srd.armures || []).find(a => a.id === F.armure);
    if (arm) ca = arm.ac_base + (arm.ac_add_dexmod ? (arm.ac_cap_dexmod != null ? Math.min(m.dex, arm.ac_cap_dexmod) : m.dex) : 0);
    else ca = 10 + m.dex + (c.nu ? m[c.nu] : 0);
    if (F.bouclier) ca += 2;
    const comps = competences(F);
    const comp = Object.fromEntries(R.COMPETENCES.map(([id, , car]) => [id, m[car] + (comps.has(id) ? pb : 0) + ((F.expertises || []).includes(id) ? pb : 0)]));
    const sauv = Object.fromEntries(R.CARACS.map(([id]) => [id, m[id] + (c.sauv.includes(id) ? pb : 0)]));
    const init = m.dex + (ds.some(d => d.startsWith("vigilant")) ? pb : 0);
    const sp = c.sorts;
    const empl = R.emplacements(F.classe, n);
    let vitesse = esp.vitesse || 9; if (/sylvestre/i.test(F.lignee || "")) vitesse = 10.5;
    return {
      n, pb, s, m, pv: Math.floor(pv), ca, comp, comps, sauv, init, vitesse,
      perception: 10 + comp.perception,
      sorts: sp ? { carac: sp.carac, dd: 8 + pb + m[sp.carac], att: pb + m[sp.carac], mineurs: sp.mineurs(n), prep: sp.prep(n), empl, maxNiv: empl.length, liste: sp.liste } : null
    };
  }
  function libelleClasse(F) {
    const esp = especeDe(F); const cw = classeWow(F); const c = classeBase(F);
    const cl = cw ? cw.nom : c ? c.nom : "";
    const sous = F.spec ? F.spec : F.sousClasse;
    return [esp && esp.nom, cl + (sous ? " (" + sous + ")" : "")].filter(Boolean).join(" · ");
  }

  // ---------- page joueur ----------
  let RACINE = null, ETAT = { vue: "accueil", F: null, id: null, etape: 0, mes: [] };
  async function afficher(r) {
    if (r.querySelector(".perso-app")) return;
    r.innerHTML = ""; RACINE = e("div", { class: "perso-app" }, r);
    if (!code()) { pageSansCode(); return; }
    RACINE.innerHTML = '<div class="message"><h2>Chargement…</h2><p>Ouverture de ton espace joueur.</p></div>';
    try { await charger(); } catch (x) { RACINE.innerHTML = ""; messageErreur("Connexion impossible", "Vérifie ta connexion Internet, puis recharge la page."); return; }
    if (!D.info) { RACINE.innerHTML = ""; pageSansCode("Ce lien d'invitation n'est plus valide. Demande un nouveau lien à ton MJ."); return; }
    await chargerMes();
    rendre();
  }
  function messageErreur(t, p) { const m = e("div", { class: "message" }, RACINE); e("h2", { text: t }, m); e("p", { text: p }, m); }
  function pageSansCode(texte) {
    RACINE.innerHTML = "";
    const m = e("div", { class: "message perso-code" }, RACINE);
    e("h2", { text: "Espace joueur" }, m);
    e("p", { text: texte || "Pour créer ton personnage, ouvre le lien d'invitation que ton MJ t'a envoyé. Tu peux aussi le coller ici." }, m);
    const f = e("form", { class: "rangee" }, m);
    const i = e("input", { type: "text", placeholder: "Lien ou code d'invitation", "aria-label": "Lien ou code d'invitation", autocomplete: "off", style: "flex:1;min-width:0" }, f);
    e("button", { class: "btn or", text: "Valider" }, f);
    f.onsubmit = ev => { ev.preventDefault(); const mm = i.value.match(/([a-f0-9]{20,})/i); if (!mm) { i.setCustomValidity("Code non reconnu"); i.reportValidity(); return; } localStorage.setItem(CLE, mm[1]); D.promesse = null; RACINE.remove(); afficher(document.getElementById("joueurs")); };
    const r2 = e("p", {}, m); const a = e("a", { href: "#joueur", class: "btn" }, r2); a.textContent = "Suivre la partie";
  }
  async function chargerMes() {
    const db = await window.claude.use("db");
    const sn = await db.collection(D.info.campagne + "/pj").get();
    ETAT.mes = sn.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.joueurId === D.info.id);
  }
  function rendre() {
    RACINE.innerHTML = ""; window.scrollTo(0, 0);
    if (ETAT.vue === "assistant") return assistant();
    if (ETAT.vue === "fiche") { const p = ETAT.mes.find(x => x.id === ETAT.id); if (p) return pageFiche(p); ETAT.vue = "accueil"; }
    accueil();
  }
  function entete(titre, retour) {
    const t = e("div", { class: "perso-tete" }, RACINE);
    if (retour) { const b = bouton(t, "←", retour, "btn mini"); b.setAttribute("aria-label", "Retour"); }
    e("span", { class: "perso-titre", text: titre }, t);
    const a = e("a", { href: "#joueur", class: "btn mini" }, t); a.textContent = "Partie";
  }
  function accueil() {
    const i = D.info; const h = i.histoireData || {}, k = i.campagneData || {};
    entete("Espace joueur");
    const c = e("div", { class: "perso-corps" }, RACINE);
    e("h1", { text: "Bonjour " + i.nom + " !" }, c);
    e("p", { class: "resume", text: `${h.titre || "Histoire"} · ${k.nom || "Campagne"}` + (i.univers === "azeroth" ? " · Azeroth (règles D&D × World of Warcraft)" : " · règles D&D 2024") }, c);
    if (h.accroches) { const d = e("details", { class: "perso-accroches" }, c); e("summary", { text: "Accroches du MJ" }, d); e("div", { class: "corps", html: md(h.accroches) }, d); }
    e("h2", { text: "Mes personnages" }, c);
    if (!ETAT.mes.length) e("p", { class: "aide", text: "Tu n'as pas encore de personnage dans cette campagne." }, c);
    const l = e("div", { class: "perso-liste" }, c);
    ETAT.mes.forEach(p => {
      const b = bouton(l, "", () => { ETAT.vue = "fiche"; ETAT.id = p.id; rendre(); }, "perso-carte");
      if (p.image) e("img", { src: LORECRAFT.blobUrl(p.image), alt: "" }, b); else e("span", { class: "perso-ini", text: (p.nom || "?").slice(0, 1) }, b);
      const t = e("span", {}, b); e("b", { text: p.nom || "Sans nom" }, t); e("small", { text: `${p.classe || ""} · niv. ${p.niveau || 1}` }, t);
    });
    bouton(c, "+ Créer un personnage", () => nouveau(), "btn or perso-gros");
    e("p", { class: "aide", text: "Ton personnage apparaît tout de suite dans la campagne du MJ, prêt pour la table de jeu." }, c);
  }
  function nouveau() {
    const i = D.info;
    ETAT.F = { version: 1, mode: i.univers === "azeroth" ? "wow" : "dnd", niveau: Number((i.histoireData || {}).niveau) || 1, methode: "standard", base: {}, bonus: {}, bonusMode: "21", comps: [], mineurs: [], sorts: [], asi: [], equipOption: "A", joueur: i.nom };
    ETAT.id = null; ETAT.etape = 0; ETAT.vue = "assistant"; rendre();
  }

  // ---------- assistant ----------
  const ETAPES = [["classe", "Classe"], ["origine", "Origine"], ["caracs", "Caractéristiques"], ["comps", "Compétences"], ["sorts", "Sorts"], ["equip", "Équipement"], ["identite", "Identité"], ["recap", "Récapitulatif"]];
  function assistant() {
    const F = ETAT.F;
    entete(ETAT.id ? "Modifier " + (F.nom || "le personnage") : "Nouveau personnage", () => { if (confirm("Quitter sans enregistrer ?")) { ETAT.vue = ETAT.id ? "fiche" : "accueil"; rendre(); } });
    const nav = e("nav", { class: "perso-etapes", "aria-label": "Étapes" }, RACINE);
    ETAPES.forEach(([id, lab], i) => { const b = bouton(nav, `${i + 1}. ${lab}`, () => { ETAT.etape = i; rendre(); }, "puce"); if (i === ETAT.etape) b.setAttribute("aria-current", "step"); if (id === "sorts" && !classeBase(F)?.sorts) b.classList.add("discret"); });
    const c = e("div", { class: "perso-corps" }, RACINE);
    const [id, lab] = ETAPES[ETAT.etape];
    e("h1", { text: lab }, c);
    ({ classe: etClasse, origine: etOrigine, caracs: etCaracs, comps: etComps, sorts: etSorts, equip: etEquip, identite: etIdentite, recap: etRecap })[id](c, F);
    const bas = e("div", { class: "perso-bas" }, RACINE);
    if (ETAT.etape > 0) bouton(bas, "← Précédent", () => { ETAT.etape--; rendre(); });
    else e("span", {}, bas);
    if (ETAT.etape < ETAPES.length - 1) bouton(bas, "Suivant →", () => { ETAT.etape++; rendre(); }, "btn or");
    else bouton(bas, "Enregistrer", () => sauver(), "btn or");
  }
  const rafraichir = () => { const y = window.scrollY; rendre(); window.scrollTo(0, y); };
  function champ(parent, label, input) { const l = e("label", { class: "perso-champ" }, parent); e("span", { text: label }, l); l.appendChild(input); return input; }
  function select(options, valeur, vide) {
    const s = e("select");
    if (vide !== undefined) e("option", { value: "", text: vide }, s);
    options.forEach(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; const op = e("option", { value: v, text: t }, s); if (String(v) === String(valeur ?? "")) op.selected = true; });
    return s;
  }
  function bloc(parent, titre, ouvert) { const d = e("details", { class: "perso-bloc" }, parent); if (ouvert) d.open = true; e("summary", { text: titre }, d); return e("div", { class: "perso-bloc-corps" }, d); }
  function article(parent, id, titre, ouvert) {
    const a = D.articles[id]; if (!a) return;
    const b = bloc(parent, titre || a.nom, ouvert);
    b.innerHTML = md(String(a.corps || "").replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, "$1"));
  }
  function aptitudesSRD(parent, cle, jusqua, titre) {
    const l = (D.srd.aptitudes[cle] || []).filter(a => a.niv <= jusqua && !/Subclass$|Spell List$|^Spellcasting$|^Epic Boon$|^Ability Score Improvement$/.test(a.nom));
    if (!l.length) return;
    const b = bloc(parent, titre);
    l.forEach(a => { const d = e("details", { class: "perso-apt" }, b); e("summary", { text: `Niv. ${a.niv} · ${a.nom}` }, d); e("div", { class: "corps", html: md(a.desc) }, d); });
    e("p", { class: "aide", text: "Texte du SRD 5.2 (CC-BY-4.0), en anglais." }, b);
  }

  function etClasse(c, F) {
    const n = champ(c, "Niveau du personnage", e("input", { type: "number", min: 1, max: 20, value: F.niveau || 1, inputmode: "numeric" }));
    n.onchange = () => { F.niveau = Math.max(1, Math.min(20, Number(n.value) || 1)); rafraichir(); };
    if (D.info && (D.info.histoireData || {}).niveau) e("p", { class: "aide", text: `Le MJ a prévu cette histoire pour le niveau ${D.info.histoireData.niveau}.` }, c);
    const g = e("div", { class: "perso-choix" }, c);
    classesDispo(F).forEach(cl => {
      const actif = estWow(F) ? F.classeWow === cl.id : F.classe === cl.id;
      const b = bouton(g, "", () => {
        if (estWow(F)) { F.classeWow = cl.id; F.classe = cl.base; } else F.classe = cl.id;
        F.sousClasse = ""; F.spec = ""; F.comps = []; F.mineurs = []; F.sorts = []; F.armure = undefined; F.bouclier = undefined; rafraichir();
      }, "perso-option" + (actif ? " choisi" : ""));
      e("b", { text: cl.nom }, b);
      const base = R.CLASSES[cl.base];
      e("small", { text: (cl.wow ? "Classe D&D : " + base.nom + " · " : "") + `d${base.de} · ${base.princ.map(x => CAR[x].nom).join(" ou ")}` + (cl.wow && cl.wow.heroique ? " · héroïque" : "") }, b);
    });
    const cb = classeBase(F); if (!cb) { e("p", { class: "aide", text: "Choisis une classe pour continuer." }, c); return; }
    const cw = classeWow(F);
    if (cw && cw.heroique && F.niveau < 3) e("p", { class: "alerte-texte", text: "Classe héroïque : elle commence normalement au niveau 3. Au niveau 1 ou 2, il faut l'accord du MJ, et la spécialisation est fixée dès maintenant." }, c);
    if (cw && cw.especes && F.espece && !cw.especes.includes(F.espece)) e("p", { class: "alerte-texte", text: `Selon le lore, cette classe est réservée aux espèces suivantes : ${cw.especes.map(x => (R.WOW_ORIGINES.find(o => o.id === x) || {}).nom).join(", ")}. Demande au MJ pour une autre espèce.` }, c);
    if (cw && cw.renom) e("p", { class: "aide", text: "Renommée : " + cw.renom + " en prenant cette classe." }, c);
    const r = e("div", { class: "perso-infos" }, c);
    [["Dé de vie", "d" + cb.de], ["Sauvegardes", cb.sauv.map(x => CAR[x].nom).join(", ")], ["Armures", cb.armures], ["Armes", cb.armes], ["Sorts", cb.sorts ? `Oui (${CAR[cb.sorts.carac].nom})` : "Non"]].forEach(([k, v]) => { const d = e("div", {}, r); e("dt", { text: k }, d); e("dd", { text: v }, d); });
    // Spécialisation (Azeroth) ou sous-classe.
    if (cw) {
      const specs = specsWow(F);
      if (specs.length) {
        const s = champ(c, "Spécialisation", select(specs.map(x => [x.spec, x.sous ? `${x.spec} → ${x.sous}` : x.spec]), F.spec, "— choisir plus tard —"));
        s.onchange = () => { F.spec = s.value; const x = specs.find(y => y.spec === s.value); F.sousClasse = x ? x.sous : ""; rafraichir(); };
        const x = specs.find(y => y.spec === F.spec);
        if (x && x.texte) e("div", { class: "corps resume", html: md(x.texte) }, c);
        e("p", { class: "aide", text: "La spécialisation fixe la sous-classe (dès le niveau 3, ou dès la création pour une classe héroïque)." }, c);
      }
      article(c, cw.article, "Règles de la classe : " + cw.nom, false);
    } else if (F.niveau >= 3) {
      const ss = sousClassesDispo(F);
      const s = champ(c, "Sous-classe (niveau 3)", select(ss.map(x => x.nom), F.sousClasse, "— choisir —"));
      s.onchange = () => { F.sousClasse = s.value; rafraichir(); };
      const x = ss.find(y => y.nom === F.sousClasse);
      if (x && x.phb) { const b = bloc(c, x.nom + " · " + (x.phb.source || ""), true); e("p", { class: "resume", text: x.phb.resume || "" }, b); e("div", { class: "corps", html: md(x.phb.corps || "") }, b); }
      if (x && x.srd) aptitudesSRD(c, x.srd, F.niveau, "Aptitudes de " + x.nom);
    }
    aptitudesSRD(c, F.classe, F.niveau, `Aptitudes de ${cb.nom} jusqu'au niveau ${F.niveau}`);
    const note = champ(c, "Choix de classe (style de combat, ordre divin, invocations, maîtrises d'armes…)", e("textarea", { rows: 3 }));
    note.value = F.choixClasse || ""; note.oninput = () => { F.choixClasse = note.value; };
  }

  function etOrigine(c, F) {
    e("h2", { text: estWow(F) ? "Espèce d'Azeroth" : "Espèce" }, c);
    const g = e("div", { class: "perso-choix" }, c);
    const cw = classeWow(F);
    especesDispo(F).forEach(x => {
      const b = bouton(g, "", () => { F.espece = x.id; F.lignee = ""; F.compEspece = ""; F.donEspece = ""; F.taille = x.tailles[0]; rafraichir(); }, "perso-option" + (F.espece === x.id ? " choisi" : "") + (cw && cw.especes && !cw.especes.includes(x.id) ? " discret" : ""));
      e("b", { text: x.nom }, b); e("small", { text: x.camp ? "Camp : " + x.camp : (x.resume || "").slice(0, 90) }, b);
    });
    const esp = especeDe(F);
    if (esp) {
      if (esp.tailles.length > 1) { const s = champ(c, "Taille", select(esp.tailles, F.taille)); s.onchange = () => { F.taille = s.value; }; }
      if (esp.options) { const s = champ(c, esp.options.label, select(esp.options.choix, F.lignee, "— choisir —")); s.onchange = () => { F.lignee = s.value; rafraichir(); }; }
      if (esp.competence) { const s = champ(c, esp.competence.label + " : une compétence", select(esp.competence.choix.map(id => [id, COMP[id].nom]), F.compEspece, "— choisir —")); s.onchange = () => { F.compEspece = s.value; }; }
      if (esp.donOrigine) { const s = champ(c, "Polyvalent : un don d'origine", select(donsOrigine(), F.donEspece, "— choisir —")); s.onchange = () => { F.donEspece = s.value; }; }
      if (estWow(F)) article(c, esp.article, "Traits : " + esp.nom, true);
      else if (esp.prive) { const b = bloc(c, "Traits : " + esp.nom, true); e("div", { class: "corps", html: md(esp.prive.traits || "") }, b); }
      else { const b = bloc(c, "Traits : " + esp.nom, true); e("p", { class: "resume", text: esp.resume }, b); (D.srd.especes[esp.srd] || []).filter(t => !/^(Size|Speed|Creature Type)$/.test(t.nom)).forEach(t => { e("h4", { text: t.nom }, b); e("div", { class: "corps", html: md(t.desc) }, b); }); e("p", { class: "aide", text: "Texte du SRD 5.2 (CC-BY-4.0), en anglais." }, b); }
      if (estWow(F) && esp.srd) { const b = bloc(c, "Traits de base (Manuel des joueurs, SRD)"); (D.srd.especes[esp.srd] || []).filter(t => !/^(Size|Speed|Creature Type)$/.test(t.nom)).forEach(t => { e("h4", { text: t.nom }, b); e("div", { class: "corps", html: md(t.desc) }, b); }); }
    }
    if (estWow(F)) {
      const s = champ(c, "Camp", select(["Alliance", "Horde", "Neutre", "Accord des Dracthyrs"], F.faction, "— choisir —")); s.onchange = () => { F.faction = s.value; };
      e("p", { class: "aide", text: "Langues : Commun (Alliance) ou Orc (Horde), plus deux langues d'Azeroth." }, c);
      article(c, "regle-langues", "Langues d'Azeroth");
    }
    e("h2", { text: "Historique" }, c);
    const hs = champ(c, "Historique", select(D.historiques.map(h => [h.id, h.nom + (h.id.startsWith("srd:") ? " (SRD)" : "")]), F.historique, "— choisir —"));
    hs.onchange = () => { F.historique = hs.value; F.bonus = {}; rafraichir(); };
    const h = histDe(F);
    if (h) {
      if (h.resume) e("p", { class: "resume", text: h.resume }, c);
      const r = e("div", { class: "perso-infos" }, c);
      [["Caractéristiques", h.caracs.map(x => CAR[x].nom).join(", ")], ["Compétences", h.comps.map(x => COMP[x].nom).join(", ")], ["Don d'origine", h.don], ["Outil", h.outil], ["Équipement", h.equip], ["Source", h.source]].forEach(([k, v]) => { if (!v) return; const d = e("div", {}, r); e("dt", { text: k }, d); e("dd", { html: typeof enLigne === "function" ? enLigne(String(v)) : esc(v) }, d); });
      const don = trouverDon(h.don); if (don) { const b = bloc(c, "Don : " + h.don); e("div", { class: "corps", html: md(don) }, b); }
    }
  }
  function donsOrigine() { return [...new Set(["Vigilant", "Initié à la magie", "Agresseur sauvage", "Doué"].concat(D.donsPHB.filter(d => d.categorie === "Origine").map(d => d.nom)))].sort((a, b) => a.localeCompare(b, "fr")); }
  function trouverDon(nom) {
    if (!nom) return "";
    const base = sansAcc(nom).replace(/\s*\(.*\)$/, "");
    const p = D.donsPHB.find(d => sansAcc(d.nom).replace(/\s*\(.*\)$/, "") === base);
    if (p) return (p.prerequis ? `*Prérequis : ${p.prerequis}*\n\n` : "") + (p.corps || p.resume || "");
    const k = R.DONS_ORIGINE_SRD[Object.keys(R.DONS_ORIGINE_SRD).find(x => sansAcc(x) === base)];
    const s = k && D.srd.dons[k];
    return s ? s.desc + "\n\n" + s.avantages.map(a => "- " + a).join("\n") + "\n\n*Texte du SRD 5.2 (CC-BY-4.0), en anglais.*" : "";
  }

  const STANDARD = [15, 14, 13, 12, 10, 8];
  const COUT = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  function etCaracs(c, F) {
    const cb = classeBase(F);
    if (cb) e("p", { class: "aide", text: "Conseil : mets ta meilleure valeur en " + cb.princ.map(x => CAR[x].nom).join(" ou ") + ", puis en Constitution." }, c);
    const m = champ(c, "Méthode", select([["standard", "Tableau standard (15, 14, 13, 12, 10, 8)"], ["achat", "Achat de points (27 points)"], ["des", "Lancer les dés (4d6, garder les 3 meilleurs)"]], F.methode));
    m.onchange = () => { F.methode = m.value; F.base = {}; if (m.value === "achat") R.CARACS.forEach(([id]) => { F.base[id] = 8; }); rafraichir(); };
    if (F.methode === "des") {
      bouton(c, F.des ? "Relancer les dés" : "🎲 Lancer les dés", () => { if (F.des && !confirm("Relancer ? Les valeurs actuelles seront perdues.")) return; F.des = Array.from({ length: 6 }, () => { const r = Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 6)).sort((a, b) => b - a); return r[0] + r[1] + r[2]; }).sort((a, b) => b - a); F.base = {}; rafraichir(); }, "btn");
      if (F.des) e("p", { class: "resume", text: "Résultats : " + F.des.join(", ") }, c);
    }
    const t = e("div", { class: "perso-caracs" }, c);
    const valeurs = F.methode === "des" ? (F.des || []) : STANDARD;
    R.CARACS.forEach(([id, nom]) => {
      const l = e("div", { class: "perso-car" }, t); e("b", { text: nom }, l);
      if (F.methode === "achat") {
        const v = F.base[id] || 8; const r = e("div", { class: "rangee" }, l);
        bouton(r, "−", () => { if (v > 8) { F.base[id] = v - 1; rafraichir(); } }, "btn mini");
        e("span", { class: "perso-val", text: v }, r);
        bouton(r, "+", () => { if (v < 15) { F.base[id] = v + 1; rafraichir(); } }, "btn mini");
      } else {
        const s = select(valeurs.map((v, i) => [i + ":" + v, v]), F.baseIdx && F.baseIdx[id] != null ? F.baseIdx[id] + ":" + F.base[id] : "", "—");
        s.setAttribute("aria-label", nom); l.appendChild(s);
        s.onchange = () => { F.baseIdx = F.baseIdx || {}; if (!s.value) { delete F.base[id]; delete F.baseIdx[id]; } else { const [i, v] = s.value.split(":").map(Number); Object.keys(F.baseIdx).forEach(k => { if (F.baseIdx[k] === i && k !== id) { delete F.baseIdx[k]; delete F.base[k]; } }); F.baseIdx[id] = i; F.base[id] = v; } rafraichir(); };
      }
    });
    if (F.methode === "achat") { const total = R.CARACS.reduce((a, [id]) => a + (COUT[F.base[id] || 8] || 0), 0); e("p", { class: total > 27 ? "alerte-texte" : "aide", text: `Points dépensés : ${total} / 27` }, c); }
    // Bonus d'historique (règle 2024).
    const h = histDe(F);
    e("h2", { text: "Bonus de l'historique" }, c);
    if (!h) e("p", { class: "aide", text: "Choisis d'abord un historique (étape Origine)." }, c);
    else {
      const mo = champ(c, "Répartition", select([["21", "+2 à une caractéristique, +1 à une autre"], ["111", "+1 à chacune des trois"]], F.bonusMode || "21"));
      mo.onchange = () => { F.bonusMode = mo.value; F.bonus = mo.value === "111" ? Object.fromEntries(h.caracs.map(x => [x, 1])) : {}; rafraichir(); };
      if ((F.bonusMode || "21") === "21") {
        const deux = Object.keys(F.bonus || {}).find(k => F.bonus[k] === 2) || "", un = Object.keys(F.bonus || {}).find(k => F.bonus[k] === 1) || "";
        const s2 = champ(c, "+2", select(h.caracs.map(x => [x, CAR[x].nom]), deux, "—")), s1 = champ(c, "+1", select(h.caracs.map(x => [x, CAR[x].nom]), un, "—"));
        const maj = () => { F.bonus = {}; if (s2.value) F.bonus[s2.value] = 2; if (s1.value && s1.value !== s2.value) F.bonus[s1.value] = 1; rafraichir(); };
        s2.onchange = maj; s1.onchange = maj;
      } else F.bonus = Object.fromEntries(h.caracs.map(x => [x, 1]));
    }
    // Améliorations de caractéristiques (niveaux 4, 8…).
    const nivs = niveauxASI(F).filter(n => n <= F.niveau);
    if (nivs.length) {
      e("h2", { text: "Améliorations (niveaux " + nivs.join(", ") + ")" }, c);
      F.asi = nivs.map(n => (F.asi || []).find(a => a && a.niv === n) || { niv: n, type: "carac", carac: {} });
      F.asi.forEach(a => {
        const b = e("div", { class: "perso-asi" }, c); e("b", { text: "Niveau " + a.niv }, b);
        const ty = select([["carac", "+2 / +1 +1 aux caractéristiques"], ["don", "Un don"]], a.type); b.appendChild(ty);
        ty.onchange = () => { a.type = ty.value; rafraichir(); };
        if (a.type === "don") {
          const ds = D.donsPHB.filter(d => d.categorie === "Général").map(d => d.nom).concat(["Agrippeur (SRD)"]).sort((x, y) => x.localeCompare(y, "fr"));
          const s = select(ds, a.don, "— choisir —"); b.appendChild(s); s.onchange = () => { a.don = s.value; };
        } else {
          const cs = Object.keys(a.carac || {});
          const s1 = select(R.CARACS.map(([id, n]) => [id, n]), cs[0] || "", "—"), s2 = select(R.CARACS.map(([id, n]) => [id, n]), cs[1] || "", "(même : +2)");
          b.appendChild(s1); b.appendChild(s2);
          const maj = () => { a.carac = {}; if (s1.value) { if (!s2.value || s2.value === s1.value) a.carac[s1.value] = 2; else { a.carac[s1.value] = 1; a.carac[s2.value] = 1; } } rafraichir(); };
          s1.onchange = maj; s2.onchange = maj;
        }
      });
    }
    const k = calculer(F);
    const res = e("div", { class: "perso-caracs resultat" }, c);
    R.CARACS.forEach(([id, , ab]) => { const d = e("div", { class: "perso-car" }, res); e("small", { text: ab }, d); e("b", { text: k.s[id] || "—" }, d); e("span", { text: k.s[id] ? signe(k.m[id]) : "" }, d); });
  }

  function etComps(c, F) {
    const cb = classeBase(F); if (!cb) { e("p", { class: "aide", text: "Choisis d'abord une classe." }, c); return; }
    const h = histDe(F); const fixes = new Set((h ? h.comps : []).concat(F.compEspece ? [F.compEspece] : []));
    e("p", { class: "aide", text: `Ta classe te donne ${cb.nbComp} compétences au choix. Celles de ton historique${F.compEspece ? " et de ton espèce" : ""} sont déjà acquises.` }, c);
    F.comps = (F.comps || []).filter(x => cb.comps.includes(x) && !fixes.has(x));
    e("p", { class: F.comps.length === cb.nbComp ? "aide" : "alerte-texte", text: `Choisies : ${F.comps.length} / ${cb.nbComp}` }, c);
    const g = e("div", { class: "perso-comps" }, c);
    R.COMPETENCES.forEach(([id, nom, car]) => {
      const fixe = fixes.has(id), dispo = cb.comps.includes(id);
      const l = e("label", { class: "perso-comp" + (fixe ? " fixe" : "") + (!dispo && !fixe ? " discret" : "") }, g);
      const i = e("input", { type: "checkbox" }, l); i.checked = fixe || F.comps.includes(id); i.disabled = fixe || !dispo || (!i.checked && F.comps.length >= cb.nbComp);
      i.onchange = () => { if (i.checked) F.comps.push(id); else F.comps = F.comps.filter(x => x !== id); rafraichir(); };
      e("span", { text: `${nom} (${CAR[car].ab})` + (fixe ? " · acquise" : "") }, l);
    });
    const ex = champ(c, "Expertises (roublard, barde…) : compétences où ta maîtrise est doublée", e("input", { type: "text", placeholder: "ex. Discrétion, Escamotage" }));
    ex.value = (F.expertises || []).map(x => COMP[x] ? COMP[x].nom : x).join(", ");
    ex.onchange = () => { F.expertises = ex.value.split(",").map(x => COMP_PAR_NOM[sansAcc(x)]).filter(Boolean); };
  }

  function etSorts(c, F) {
    const cb = classeBase(F); const k = calculer(F);
    if (!cb || !k.sorts) { e("p", { class: "aide", text: "Ta classe ne lance pas de sorts au départ. Tu peux passer à l'étape suivante." }, c); return; }
    const S = k.sorts;
    const d = e("div", { class: "perso-infos" }, c);
    [["Caractéristique", CAR[S.carac].nom], ["DD des sorts", S.dd], ["Attaque de sort", signe(S.att)], ["Emplacements", S.empl.map((n, i) => n ? `${n} × niv. ${i + 1}` : "").filter(Boolean).join(", ") || "—"]].forEach(([a, b]) => { const x = e("div", {}, d); e("dt", { text: a }, x); e("dd", { text: b }, x); });
    const liste = D.sorts.filter(s => (s.classes || []).includes(S.liste));
    const filtre = champ(c, "Rechercher un sort", e("input", { type: "search", placeholder: "Nom du sort" }));
    const zone = e("div", {}, c);
    const dessiner = () => {
      zone.innerHTML = ""; const q = sansAcc(filtre.value);
      const grp = [[0, "Sorts mineurs", "mineurs", S.mineurs]].concat(S.maxNiv ? [[1, "Sorts préparés (niveaux 1 à " + S.maxNiv + ")", "sorts", S.prep]] : []);
      grp.forEach(([niv0, titre, cle, max]) => {
        if (!max) return;
        F[cle] = (F[cle] || []).filter(id => D.sortParId[id]);
        e("h2", { text: `${titre} : ${F[cle].length} / ${max}` }, zone);
        const g = e("div", { class: "perso-sorts" }, zone);
        liste.filter(s => (niv0 === 0 ? s.niveau === 0 : s.niveau >= 1 && s.niveau <= S.maxNiv) && (!q || sansAcc(s.nom).includes(q) || sansAcc(s.trad).includes(q))).forEach(s => {
          const l = e("div", { class: "perso-sort" }, g);
          const i = e("input", { type: "checkbox", id: "sp-" + s.id, "aria-label": s.nom }, l); i.checked = F[cle].includes(s.id);
          i.disabled = !i.checked && F[cle].length >= max;
          i.onchange = () => { if (i.checked) F[cle].push(s.id); else F[cle] = F[cle].filter(x => x !== s.id); dessiner(); };
          const b = bouton(l, `${s.nom}${s.niveau ? " · niv. " + s.niveau : ""}${s.prive ? " · PHB" : ""}`, () => window.LC_SRD && LC_SRD.ficheSort(s), "perso-lien");
          b.title = "Voir le sort";
        });
      });
    };
    filtre.oninput = dessiner; dessiner();
    e("p", { class: "aide", text: "Touche le nom d'un sort pour lire sa description. Les sorts du SRD sont en anglais ; ceux du Manuel des joueurs sont résumés en français." }, c);
  }

  function etEquip(c, F) {
    const cb = classeBase(F); if (!cb) { e("p", { class: "aide", text: "Choisis d'abord une classe." }, c); return; }
    e("h2", { text: "Équipement de classe" }, c);
    cb.equip.forEach(([op, txt, arm, bou]) => {
      const l = e("label", { class: "perso-comp" }, c); const i = e("input", { type: "radio", name: "eq" }, l); i.checked = F.equipOption === op;
      i.onchange = () => { F.equipOption = op; F.armure = arm || ""; F.bouclier = !!bou; rafraichir(); };
      e("span", { text: `${op} : ${txt}` }, l);
    });
    if (F.armure === undefined) { const o = cb.equip.find(x => x[0] === F.equipOption) || cb.equip[0]; F.armure = o[2] || ""; F.bouclier = !!o[3]; }
    const h = histDe(F); if (h && h.equip) e("p", { class: "aide", text: "Historique : " + h.equip }, c);
    e("h2", { text: "Armure portée" }, c);
    const arms = (D.srd.armures || []).filter(a => a.id !== "shield");
    const noms = { "padded-armor": "Matelassée", "leather-armor": "Cuir", "studded-leather-armor": "Cuir clouté", "hide-armor": "Peaux", "chain-shirt": "Chemise de mailles", "scale-mail": "Écailles", "breastplate": "Cuirasse", "half-plate-armor": "Demi-plate", "ring-mail": "Broigne", "chain-mail": "Cotte de mailles", "splint-armor": "Clibanion", "plate-armor": "Harnois" };
    const s = champ(c, "Armure", select(arms.map(a => [a.id, `${noms[a.id] || a.name} (CA ${a.ac_base}${a.ac_add_dexmod ? " + Dex" + (a.ac_cap_dexmod != null ? " max " + a.ac_cap_dexmod : "") : ""})`]), F.armure, cb.nu ? `Aucune (défense sans armure : 10 + Dex + ${CAR[cb.nu].ab})` : "Aucune (10 + Dex)"));
    s.onchange = () => { F.armure = s.value; rafraichir(); };
    const bl = e("label", { class: "perso-comp" }, c); const bi = e("input", { type: "checkbox" }, bl); bi.checked = !!F.bouclier; bi.onchange = () => { F.bouclier = bi.checked; rafraichir(); }; e("span", { text: "Bouclier (+2 CA)" }, bl);
    e("p", { class: "resume", text: "Classe d'armure calculée : " + calculer(F).ca }, c);
    const n = champ(c, "Armes, objets et notes d'équipement", e("textarea", { rows: 4 })); n.value = F.equipNotes || ""; n.oninput = () => { F.equipNotes = n.value; };
  }

  function etIdentite(c, F) {
    const nom = champ(c, "Nom du personnage", e("input", { type: "text", required: true, maxlength: 80 })); nom.value = F.nom || ""; nom.oninput = () => { F.nom = nom.value; };
    const j = champ(c, "Joueur ou joueuse", e("input", { type: "text", maxlength: 60 })); j.value = F.joueur || ""; j.oninput = () => { F.joueur = j.value; };
    const p = e("div", { class: "perso-portrait" }, c);
    if (F.image) e("img", { src: LORECRAFT.blobUrl(F.image), alt: "Portrait" }, p);
    const fi = champ(p, F.image ? "Changer le portrait" : "Portrait (photo ou dessin)", e("input", { type: "file", accept: "image/*" }));
    fi.onchange = async () => { const f = fi.files[0]; if (!f) return; try { F.image = await reduireImage(f); rafraichir(); } catch (x) { alert("Image illisible."); } };
    if (F.image) bouton(p, "Retirer le portrait", () => { F.image = ""; rafraichir(); }, "btn mini");
    const al = champ(c, "Alignement", select(["Loyal bon", "Neutre bon", "Chaotique bon", "Loyal neutre", "Neutre", "Chaotique neutre", "Loyal mauvais", "Neutre mauvais", "Chaotique mauvais"], F.alignement, "—")); al.onchange = () => { F.alignement = al.value; };
    if (estWow(F)) e("p", { class: "aide", text: "Tendance : Alliance plutôt loyal bon, Horde plutôt chaotique bon." }, c);
    [["langues", "Langues", 1], ["apparence", "Apparence", 3], ["histoireP", "Histoire et personnalité", 5], ["notes", "Note pour le MJ (liens avec l'histoire, secrets, objectifs)", 3]].forEach(([k, lab, rows]) => {
      const t = champ(c, lab, e(rows > 1 ? "textarea" : "input", rows > 1 ? { rows } : { type: "text" })); t.value = F[k] || ""; t.oninput = () => { F[k] = t.value; };
    });
  }
  function reduireImage(f) {
    return new Promise((ok, ko) => {
      const im = new Image(); const u = URL.createObjectURL(f);
      im.onload = () => { const max = 360, r = Math.min(1, max / Math.max(im.width, im.height)); const cv = document.createElement("canvas"); cv.width = Math.round(im.width * r); cv.height = Math.round(im.height * r); cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); ok(cv.toDataURL("image/jpeg", 0.82)); };
      im.onerror = () => { URL.revokeObjectURL(u); ko(); }; im.src = u;
    });
  }

  function verifier(F) {
    const k = calculer(F); const pb = [];
    const cb = classeBase(F);
    if (!cb) pb.push("Choisis une classe.");
    if (!F.espece) pb.push("Choisis une espèce.");
    if (!F.historique) pb.push("Choisis un historique.");
    if (R.CARACS.some(([id]) => !F.base || !F.base[id])) pb.push("Attribue toutes les caractéristiques.");
    if (cb && (F.comps || []).length !== cb.nbComp) pb.push(`Choisis ${cb.nbComp} compétences de classe.`);
    if (k.sorts && (F.mineurs || []).length > k.sorts.mineurs) pb.push("Trop de sorts mineurs.");
    if (k.sorts && (F.sorts || []).length > k.sorts.prep) pb.push("Trop de sorts préparés.");
    if (!String(F.nom || "").trim()) pb.push("Donne un nom à ton personnage (étape Identité).");
    return pb;
  }
  function etRecap(c, F) {
    const pb = verifier(F);
    if (pb.length) { const b = e("div", { class: "perso-alerte" }, c); e("b", { text: "À compléter :" }, b); const ul = e("ul", {}, b); pb.forEach(x => e("li", { text: x }, ul)); }
    else e("p", { class: "resume", text: "Tout est prêt. Vérifie ta fiche, puis enregistre." }, c);
    dessinerFiche(c, { ...versDoc(F), fiche: F }, true);
  }
  function versDoc(F) {
    const k = calculer(F);
    return { nom: String(F.nom || "").trim() || "Sans nom", joueur: F.joueur || "", classe: libelleClasse(F), niveau: k.n, ca: k.ca, pvMax: k.pv, init: k.init, perception: k.perception, image: F.image || "", notes: F.notes || "" };
  }
  async function sauver() {
    const F = ETAT.F; const pb = verifier(F);
    if (pb.some(x => /nom/.test(x))) { ETAT.etape = ETAPES.findIndex(x => x[0] === "identite"); rendre(); alert("Donne un nom à ton personnage."); return; }
    if (pb.length && !confirm("Il reste des choses à compléter :\n• " + pb.join("\n• ") + "\n\nEnregistrer quand même ? Tu pourras modifier la fiche plus tard.")) return;
    const id = ETAT.id || ("pj-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    const data = { ...versDoc(F), fiche: F, maj: Date.now() };
    try { await rpc("joueur_ecrire_pj", { p_code: code(), p_id: id, p_data: data }); }
    catch (x) { alert("Enregistrement impossible : " + (x.message || "erreur réseau")); return; }
    try { localStorage.setItem("lorecraft-tel-pj", JSON.stringify(id)); } catch (x) {}
    await chargerMes(); ETAT.id = id; ETAT.vue = "fiche"; rendre();
  }

  // ---------- fiche ----------
  function pageFiche(p) {
    entete(p.nom || "Personnage", () => { ETAT.vue = "accueil"; rendre(); });
    const c = e("div", { class: "perso-corps" }, RACINE);
    const r = e("div", { class: "barre" }, c);
    if (p.fiche) bouton(r, "Modifier / monter de niveau", () => { ETAT.F = JSON.parse(JSON.stringify(p.fiche)); ETAT.etape = 0; ETAT.vue = "assistant"; rendre(); }, "btn or");
    const sup = bouton(r, "Supprimer", async () => {
      if (sup.dataset.c !== "1") { sup.dataset.c = "1"; sup.textContent = "Confirmer la suppression"; return; }
      try { await rpc("joueur_supprimer_pj", { p_code: code(), p_id: p.id }); } catch (x) { alert("Suppression impossible."); return; }
      await chargerMes(); ETAT.vue = "accueil"; rendre();
    }, "btn");
    dessinerFiche(c, p, false);
  }
  function dessinerFiche(c, p, apercu) {
    const F = p.fiche || {}; const ok = !!F.classe; const k = ok ? calculer(F) : null;
    const t = e("div", { class: "perso-fiche-tete" }, c);
    if (p.image) e("img", { src: LORECRAFT.blobUrl(p.image), alt: "" }, t);
    const tt = e("div", {}, t); e("h2", { text: p.nom }, tt); e("p", { class: "resume", text: `${p.classe || ""} · niveau ${p.niveau || 1}` }, tt);
    const meta = [histDe(F) && "Historique : " + histDe(F).nom, F.lignee, F.taille, F.faction, F.alignement, p.joueur && "Joué par " + p.joueur].filter(Boolean).join(" · ");
    if (meta) e("p", { class: "aide", text: meta }, tt);
    const st = e("div", { class: "perso-stats" }, c);
    [["CA", p.ca], ["PV", p.pvMax], ["Initiative", signe(p.init || 0)], ["Vitesse", k ? String(k.vitesse).replace(".", ",") + " m" : "—"], ["Maîtrise", k ? signe(k.pb) : "—"], ["Perception passive", p.perception]].forEach(([a, b]) => { const d = e("div", {}, st); e("small", { text: a }, d); e("b", { text: b ?? "—" }, d); });
    if (!k) { if (p.notes) e("div", { class: "corps", html: md(p.notes) }, c); return; }
    const ca = e("div", { class: "perso-caracs resultat" }, c);
    R.CARACS.forEach(([id, , ab]) => { const d = e("div", { class: "perso-car" + (classeBase(F).sauv.includes(id) ? " maitrise" : "") }, ca); e("small", { text: ab }, d); e("b", { text: k.s[id] }, d); e("span", { text: signe(k.m[id]) }, d); e("small", { class: "sv", text: "JS " + signe(k.sauv[id]) }, d); });
    const b1 = bloc(c, "Compétences", !apercu);
    const ul = e("ul", { class: "perso-liste-comp" }, b1);
    R.COMPETENCES.forEach(([id, nom, car]) => { const li = e("li", { class: k.comps.has(id) ? "maitrise" : "" }, ul); e("span", { text: `${nom} (${CAR[car].ab})` }, li); e("b", { text: signe(k.comp[id]) }, li); });
    if (k.sorts) {
      const b = bloc(c, "Sorts", !apercu);
      e("p", { class: "resume", text: `DD ${k.sorts.dd} · attaque ${signe(k.sorts.att)} · ${CAR[k.sorts.carac].nom}` + (k.sorts.empl.length ? " · emplacements : " + k.sorts.empl.map((n, i) => n ? `${n}×${i + 1}` : "").filter(Boolean).join(", ") : "") }, b);
      [["Sorts mineurs", F.mineurs], ["Sorts préparés", F.sorts]].forEach(([tit, ids]) => {
        const l = (ids || []).map(id => D.sortParId[id]).filter(Boolean); if (!l.length) return;
        e("h4", { text: tit }, b); const g = e("div", { class: "perso-puces" }, b);
        l.forEach(s => bouton(g, s.nom + (s.niveau ? " (" + s.niveau + ")" : ""), () => window.LC_SRD && LC_SRD.ficheSort(s), "puce"));
      });
    }
    const ds = dons(F);
    if (ds.length) { const b = bloc(c, "Dons"); ds.forEach(d => { e("h4", { text: `${d.nom} · ${d.origine}` }, b); const t2 = trouverDon(d.nom); if (t2) e("div", { class: "corps", html: md(t2) }, b); }); }
    const cw = classeWow(F);
    if (cw) article(c, cw.article, "Classe : " + cw.nom);
    const sc = F.sousClasse && sousClassesDispo(F).find(x => x.nom === F.sousClasse);
    if (sc && sc.phb) { const b = bloc(c, "Sous-classe : " + sc.nom); e("div", { class: "corps", html: md(sc.phb.corps || "") }, b); }
    if (sc && sc.srd) aptitudesSRD(c, sc.srd, k.n, "Sous-classe : " + sc.nom);
    aptitudesSRD(c, F.classe, k.n, "Aptitudes de classe");
    const esp = especeDe(F);
    if (esp && estWow(F)) article(c, esp.article, "Espèce : " + esp.nom);
    if (F.choixClasse) { const b = bloc(c, "Choix de classe"); e("div", { class: "corps", html: md(F.choixClasse) }, b); }
    const eq = [((classeBase(F).equip.find(x => x[0] === F.equipOption) || [])[1]) && "Classe (" + F.equipOption + ") : " + classeBase(F).equip.find(x => x[0] === F.equipOption)[1], histDe(F) && histDe(F).equip && "Historique : " + histDe(F).equip, F.equipNotes].filter(Boolean);
    if (eq.length) { const b = bloc(c, "Équipement"); e("div", { class: "corps", html: md(eq.join("\n\n")) }, b); }
    const ident = [["Langues", F.langues], ["Apparence", F.apparence], ["Histoire et personnalité", F.histoireP], ["Note pour le MJ", F.notes]].filter(x => x[1]);
    if (ident.length) { const b = bloc(c, "Identité"); ident.forEach(([a, v]) => { e("h4", { text: a }, b); e("div", { class: "corps", html: md(v) }, b); }); }
  }

  // ---------- côté MJ ----------
  async function ficheModal(p) {
    document.querySelectorAll(".lc-sort-fond.perso-modal").forEach(x => x.remove());
    const fond = e("div", { class: "lc-sort-fond perso-modal" }, document.body);
    const box = e("div", { class: "lc-sort", role: "dialog", "aria-modal": "true", "aria-label": p.nom || "Personnage" }, fond);
    const x = bouton(box, "×", () => fond.remove(), "btn mini lc-sort-fermer"); x.setAttribute("aria-label", "Fermer");
    fond.addEventListener("click", ev => { if (ev.target === fond) fond.remove(); });
    const c = e("div", {}, box); c.textContent = "Chargement…";
    try { await chargerMJ(); } catch (er) {}
    c.textContent = ""; dessinerFiche(c, p, false);
  }
  async function sectionInvitations(parent, campagne) {
    const s = e("section", { class: "perso-invit" }, parent);
    e("h3", { text: "Joueurs invités" }, s);
    e("p", { class: "aide", text: "Chaque joueur reçoit un lien personnel et secret. En l'ouvrant, il crée son personnage, qui arrive directement dans cette campagne. Il ne peut modifier que ses propres personnages." }, s);
    const l = e("div", {}, s);
    const c = await LORECRAFT.sb();
    const dessiner = async () => {
      l.textContent = "Chargement…";
      const { data, error } = await c.from("joueurs").select("id,code,nom,cree").eq("campagne", campagne).order("cree");
      l.textContent = "";
      if (error) { e("p", { class: "aide", text: "Liste indisponible (connecte-toi comme MJ)." }, l); return; }
      if (!data.length) e("p", { class: "aide", text: "Aucun joueur invité pour l'instant." }, l);
      data.forEach(j => {
        const lien = location.origin + location.pathname + "#perso=" + j.code;
        const r = e("div", { class: "perso-invite" }, l);
        e("b", { text: j.nom }, r);
        const ent = e("input", { type: "text", readonly: true, value: lien, "aria-label": "Lien de " + j.nom }, r); ent.onfocus = () => ent.select();
        bouton(r, navigator.share ? "Partager" : "Copier", async () => {
          try { if (navigator.share) await navigator.share({ title: "Lorecraft : ton lien joueur", text: `Lien personnel de ${j.nom} pour créer ton personnage`, url: lien }); else { await navigator.clipboard.writeText(lien); signaler("Lien copié"); } } catch (x) {}
        }, "btn mini");
        const sup = bouton(r, "Retirer", async () => {
          if (sup.dataset.c !== "1") { sup.dataset.c = "1"; sup.textContent = "Confirmer"; return; }
          await c.from("joueurs").delete().eq("id", j.id); dessiner();
        }, "btn mini");
      });
    };
    const f = e("form", { class: "rangee" }, s);
    const i = e("input", { type: "text", placeholder: "Prénom du joueur", "aria-label": "Prénom du joueur", maxlength: 60, style: "flex:1;min-width:0" }, f);
    e("button", { class: "btn or", text: "+ Inviter" }, f);
    f.onsubmit = async ev => { ev.preventDefault(); const nom = i.value.trim(); if (!nom) return; const { error } = await c.from("joueurs").insert({ campagne, nom }); if (error) { alert("Invitation impossible : " + error.message); return; } i.value = ""; dessiner(); };
    dessiner();
  }

  window.LC_PERSO = { afficher, ficheModal, sectionInvitations, calculer, code };
})();
