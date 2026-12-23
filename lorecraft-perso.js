// Lorecraft : espace joueur (lien d'invitation), créateur de personnage pas à pas et fiche calculée.
// Chaque invitation porte un code secret, vérifié par Supabase (joueur_info, joueur_regles, joueur_ecrire_pj…).
// Le joueur peut lier l'invitation à son compte Google (joueur_lier) : le lien ne marche alors plus qu'avec
// ce compte, et il retrouve son espace sur n'importe quel appareil (joueur_mes_invitations).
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
  // Valeurs de départ des caractéristiques (avant bonus).
  function pool(F) {
    if (F.methode === "des") return (F.desDetail || []).map(d => totalDes(d)).filter(Boolean).sort((a, b) => b - a);
    return STANDARD;
  }
  function totalDes(d) { const v = (d || []).map(Number).filter(x => x >= 1 && x <= 6); if (v.length < 4) return 0; const s = [...v].sort((a, b) => b - a); return s[0] + s[1] + s[2]; }
  function scoresDetail(F) {
    const det = {};
    R.CARACS.forEach(([id]) => { det[id] = [[Number((F.base || {})[id]) || 0, F.methode === "achat" ? "achat de points" : F.methode === "des" ? "jet de dés" : "tableau standard"]]; });
    Object.entries(F.bonus || {}).forEach(([k, v]) => { if (det[k] && v) det[k].push([Number(v), "historique"]); });
    (F.asi || []).filter(a => a && a.niv <= F.niveau && a.type === "carac").forEach(a => Object.entries(a.carac || {}).forEach(([k, v]) => { if (det[k] && v) det[k].push([Number(v), "amélioration niv. " + a.niv]); }));
    const s = {};
    R.CARACS.forEach(([id]) => { s[id] = Math.min(20, det[id].reduce((a, [v]) => a + v, 0)); });
    return { s, det };
  }
  function scores(F) { return scoresDetail(F).s; }
  function dons(F) {
    const h = histDe(F); const l = [];
    if (h && h.don) l.push({ nom: h.don, origine: "Historique" });
    if (F.donEspece) l.push({ nom: F.donEspece, origine: "Espèce" });
    if (F.style) l.push({ nom: F.style, origine: "Style de combat" });
    (F.asi || []).filter(a => a && a.niv <= F.niveau && a.type === "don" && a.don).forEach(a => l.push({ nom: a.don, origine: "Niveau " + a.niv }));
    return l;
  }
  const aDon = (F, debut) => dons(F).some(d => sansAcc(d.nom).startsWith(sansAcc(debut)));
  function competences(F) {
    const h = histDe(F); const set = new Set(F.comps || []);
    (h ? h.comps : []).forEach(c => set.add(c));
    if (F.compEspece) set.add(F.compEspece);
    if (F.classe === "cleric" && F.ordre === "Protecteur") {} // armures et armes seulement
    return set;
  }
  // Formule lisible : [[valeur, libellé], …] → « 10 (base) + 2 (Dex) = 12 »
  function formule(parts, total) {
    const l = parts.filter(([v]) => v !== 0 || parts.length === 1);
    const txt = l.map(([v, lab], i) => (i === 0 ? (v < 0 ? "−" + Math.abs(v) : String(v)) : (v < 0 ? " − " + Math.abs(v) : " + " + v)) + (lab ? ` (${lab})` : "")).join("");
    return txt + " = " + (total ?? l.reduce((a, [v]) => a + v, 0));
  }
  const somme = parts => parts.reduce((a, [v]) => a + v, 0);
  const val = parts => ({ v: somme(parts), parts, f: formule(parts) });
  const ARMES = () => (D.srd && D.srd.armes) || [];
  function maitriseArme(F, a) {
    const c = classeBase(F); const p = c && c.profArmes;
    if (a.simple) return true;
    if (p === "guerre") return true;
    if ((F.classe === "cleric" && F.ordre === "Protecteur") || (F.classe === "druid" && F.ordre === "Gardien")) return true;
    if (p === "roublard") return a.props.includes("finesse") || a.props.includes("légère");
    if (p === "moine") return a.props.includes("légère");
    return false;
  }
  const deArtsMartiaux = n => n >= 17 ? 12 : n >= 11 ? 10 : n >= 5 ? 8 : 6;
  const bonusRage = n => n >= 16 ? 4 : n >= 9 ? 3 : 2;
  const TYPES_EN = { acid: "acide", bludgeoning: "contondants", cold: "froid", fire: "feu", force: "force", lightning: "foudre", necrotic: "nécrotiques", piercing: "perforants", poison: "poison", psychic: "psychiques", radiant: "radiants", slashing: "tranchants", thunder: "tonnerre" };
  const TYPES_FR = { acide: "acide", contondant: "contondants", froid: "froid", feu: "feu", force: "force", foudre: "foudre", necrotique: "nécrotiques", perforant: "perforants", poison: "poison", psychique: "psychiques", radiant: "radiants", tranchant: "tranchants", tonnerre: "tonnerre" };
  // Dégâts et mode d'un sort, lus dans sa description (SRD en anglais ou résumé PHB en français).
  function analyseSort(sp, n) {
    const t = String(sp.desc || "").replace(/\*/g, "");
    const groupes = [];
    let m; const reEn = /(\d+)d(\d+)(?:\s*\+\s*(\d+))?\s+(Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder)\s+damage/gi;
    while ((m = reEn.exec(t))) groupes.push({ n: +m[1], f: +m[2], type: TYPES_EN[m[4].toLowerCase()], bonus: m[3] ? [[+m[3], "fixe"]] : undefined });
    const reFr = /(\d+)d(\d+)\s+(?:points de\s+)?dégâts\s+(?:de\s+|d')?(acide|contondants?|froid|feu|force|foudre|nécrotiques?|perforants?|poison|psychiques?|radiants?|tranchants?|tonnerre)/gi;
    while ((m = reFr.exec(t))) groupes.push({ n: +m[1], f: +m[2], type: TYPES_FR[sansAcc(m[3]).replace(/s$/, "")] || m[3] });
    const soin = /regains?\s+(?:a number of )?Hit Points|récupère\w*\s+.*points de vie|regagne/i.test(t) && !groupes.length;
    if (soin) { const s = t.match(/(\d+)d(\d+)/); if (s) groupes.push({ n: +s[1], f: +s[2], type: "soins", plusCarac: true }); }
    const vus = new Set(); const uniques = groupes.filter(g => { const k = g.n + "d" + g.f + g.type; if (vus.has(k)) return false; vus.add(k); return true; }).slice(0, 3);
    let mode = null, car = null;
    if (/spell attack|attaque de sort/i.test(t)) mode = "attaque";
    const sv = t.match(/(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/i) || t.match(/sauvegarde d[e']\s*(Force|Dextérité|Constitution|Intelligence|Sagesse|Charisme)/i);
    if (!mode && sv) { mode = "sauvegarde"; car = CAR_PAR_NOM[sansAcc(sv[1])]; }
    // Amélioration des sorts mineurs aux niveaux 5, 11 et 17.
    if (sp.niveau === 0 && uniques.length) { const k = n >= 17 ? 4 : n >= 11 ? 3 : n >= 5 ? 2 : 1; uniques[0] = { ...uniques[0], n: uniques[0].n * k, palier: k > 1 }; }
    return { mode, car, groupes: uniques };
  }
  function calculer(F) {
    const n = Math.max(1, Math.min(20, Number(F.niveau) || 1));
    const c = classeBase(F) || { de: 8, sauv: [], nom: "?" };
    const { s, det: detCar } = scoresDetail(F);
    const m = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, mod(v)]));
    const pb = pbDe(n); const esp = especeDe(F) || {};
    const ab = id => CAR[id].ab;
    // Points de vie
    const pvParts = [[c.de, `niv. 1 : maximum du d${c.de}`], [m.con, "Con, niv. 1"]];
    for (let i = 2; i <= n; i++) {
      const jet = F.pvMode === "des" ? Number((F.pvDes || {})[i]) : 0;
      pvParts.push(jet >= 1 && jet <= c.de ? [jet, `jet niv. ${i}`] : [c.de / 2 + 1, `moyenne niv. ${i}`]);
      pvParts.push([m.con, `Con niv. ${i}`]);
    }
    if (esp.pvParNiveau) pvParts.push([n * esp.pvParNiveau, "robustesse naine"]);
    if (aDon(F, "robuste")) pvParts.push([2 * n, "don Robuste"]);
    if (F.classe === "sorcerer" && /draconique/i.test(F.sousClasse || "") && n >= 3) pvParts.push([n, "résilience draconique"]);
    const pv = val(pvParts.map(([v, l]) => [Math.floor(v), l])); pv.v = Math.max(n, pv.v);
    // Classe d'armure
    const arm = (D.srd.armures || []).find(a => a.id === F.armure);
    let caParts;
    if (arm) {
      const dex = arm.ac_add_dexmod ? (arm.ac_cap_dexmod != null ? Math.min(m.dex, arm.ac_cap_dexmod) : m.dex) : 0;
      caParts = [[arm.ac_base, NOMS_ARMURES[arm.id] || arm.name], [dex, arm.ac_add_dexmod ? "Dex" + (arm.ac_cap_dexmod != null ? " max " + arm.ac_cap_dexmod : "") : ""]];
      if (F.style === "Défense") caParts.push([1, "style Défense"]);
    } else if (F.classe === "sorcerer" && /draconique/i.test(F.sousClasse || "") && n >= 3) caParts = [[10, "base"], [m.dex, "Dex"], [m.cha, "Cha, résilience draconique"]];
    else caParts = [[10, "base"], [m.dex, "Dex"]].concat(c.nu && !(c.nu === "sag" && F.bouclier) ? [[m[c.nu], ab(c.nu) + ", défense sans armure"]] : []);
    if (F.bouclier) caParts.push([2, "bouclier"]);
    const ca = val(caParts);
    // Compétences, sauvegardes, initiative
    const comps = competences(F); const exp = new Set(F.expertises || []);
    const touche = F.classe === "bard" && n >= 2 ? Math.floor(pb / 2) : 0;
    const comp = Object.fromEntries(R.COMPETENCES.map(([id, , car]) => {
      const p = [[m[car], ab(car)]];
      if (comps.has(id)) p.push([pb, "maîtrise"]); else if (touche) p.push([touche, "touche-à-tout"]);
      if (comps.has(id) && exp.has(id)) p.push([pb, "expertise"]);
      if ((F.classe === "cleric" && F.ordre === "Thaumaturge" && (id === "arcanes" || id === "religion")) || (F.classe === "druid" && F.ordre === "Magicien" && (id === "arcanes" || id === "nature"))) p.push([Math.max(1, m.sag), "ordre " + F.ordre]);
      return [id, { ...val(p), prof: comps.has(id), exp: comps.has(id) && exp.has(id) }];
    }));
    const sauv = Object.fromEntries(R.CARACS.map(([id]) => [id, { ...val([[m[id], ab(id)]].concat(c.sauv.includes(id) ? [[pb, "maîtrise"]] : [])), prof: c.sauv.includes(id) }]));
    const initParts = [[m.dex, "Dex"]];
    if (aDon(F, "vigilant")) initParts.push([pb, "don Vigilant"]);
    if (touche) initParts.push([touche, "touche-à-tout"]);
    const init = val(initParts);
    const perception = val([[10, "base"], [comp.perception.v, "Perception"]]);
    // Vitesse (en mètres)
    const vParts = [[esp.vitesse || 9, (esp.nom || "espèce")]];
    if (/sylvestre/i.test(F.lignee || "")) vParts[0] = [10.5, "elfe sylvestre"];
    if (F.classe === "barbarian" && n >= 5 && !(arm && !arm.ac_add_dexmod)) vParts.push([3, "déplacement rapide"]);
    if (F.classe === "monk" && n >= 2 && !arm && !F.bouclier) vParts.push([n >= 18 ? 9 : n >= 14 ? 7.5 : n >= 10 ? 6 : n >= 6 ? 4.5 : 3, "déplacement sans armure"]);
    const vitesse = val(vParts); vitesse.f = vitesse.f.replace(/\./g, ",") + " m";
    // Sorts
    const sp = c.sorts; let sorts = null;
    if (sp) {
      const empl = R.emplacements(F.classe, n);
      const mineursBonus = (F.classe === "cleric" && F.ordre === "Thaumaturge") || (F.classe === "druid" && F.ordre === "Magicien") ? 1 : 0;
      sorts = { carac: sp.carac, dd: val([[8, "base"], [pb, "maîtrise"], [m[sp.carac], ab(sp.carac)]]), att: val([[pb, "maîtrise"], [m[sp.carac], ab(sp.carac)]]), mineurs: sp.mineurs(n) + mineursBonus, mineursBonus, prep: sp.prep(n), empl, maxNiv: empl.length, liste: sp.liste };
    }
    // Attaques
    const attaques = [];
    const style = F.style || "";
    const ajouterArme = (a, opts = {}) => {
      const fin = a.props.includes("finesse"), dist = a.distance;
      const moine = F.classe === "monk" && (a.simple && !dist || a.props.includes("légère")) && !a.props.includes("lourde");
      let car = dist ? "dex" : fin || moine ? (m.dex > m.for ? "dex" : "for") : "for";
      const prof = maitriseArme(F, a);
      const att = [[m[car], ab(car)]]; if (prof) att.push([pb, "maîtrise"]);
      if (dist && style === "Archerie") att.push([2, "style Archerie"]);
      let de = a.de;
      if (moine) { const f = deArtsMartiaux(n); if (f > +a.de.split("d")[1]) de = "1d" + f; }
      const [dn, df] = de.split("d").map(Number);
      const deg = [[m[car], ab(car)]];
      attaques.push({ id: "arme:" + a.id, nom: a.nom, type: "arme", car, distance: dist, att: val(att), prof, groupes: [{ n: dn, f: df, type: a.type }], bonusDeg: deg, arme: a, moine,
        polyvalente: a.polyvalente, maitrise: (F.maitrises || []).includes(a.id) ? a.maitrise : null, portee: a.portee, props: a.props });
    };
    (F.armes || []).forEach(id => { const a = ARMES().find(x => x.id === id); if (a) ajouterArme(a); });
    // Frappe à mains nues
    { const moine = F.classe === "monk"; const car = moine && m.dex > m.for ? "dex" : "for";
      const att = [[m[car], ab(car)], [pb, "maîtrise"]];
      attaques.push({ id: "mains-nues", nom: "Frappe à mains nues", type: "arme", car, distance: false, att: val(att), prof: true,
        groupes: moine ? [{ n: 1, f: deArtsMartiaux(n), type: "contondants" }] : [], bonusDeg: moine ? [[m[car], ab(car)]] : [[1, "base"], [m[car], ab(car)]], props: [] }); }
    // Sorts offensifs
    if (sorts) (F.mineurs || []).concat(F.sorts || []).map(id => D.sortParId[id]).filter(Boolean).forEach(x => {
      const a = analyseSort(x, n); if (!a.groupes.length && !a.mode) return;
      attaques.push({ id: "sort:" + x.id, nom: x.nom, type: "sort", niveau: x.niveau, mode: a.mode, carJS: a.car, att: a.mode === "attaque" ? sorts.att : null, dd: a.mode === "sauvegarde" ? sorts.dd : null,
        groupes: a.groupes, bonusDeg: a.groupes.some(g => g.plusCarac) ? [[m[sp.carac], ab(sp.carac)]] : [], sort: x, palier: a.groupes.some(g => g.palier) });
    });
    // Ressources de classe (rappel chiffré)
    const ress = [];
    if (F.classe === "barbarian") { ress.push(["Rages", `${n >= 17 ? 6 : n >= 12 ? 5 : n >= 6 ? 4 : n >= 3 ? 3 : 2} par repos long`, `bonus aux dégâts de Force en rage : +${bonusRage(n)}`]); }
    if (F.classe === "rogue") ress.push(["Attaque sournoise", `${Math.ceil(n / 2)}d6`, `moitié du niveau (${n}) arrondie au supérieur`]);
    if (F.classe === "monk") ress.push(["Arts martiaux", "d" + deArtsMartiaux(n), "selon le niveau de moine"], ["Points de discipline", String(n >= 2 ? n : 0), "égaux au niveau de moine (à partir du niveau 2)"]);
    if (F.classe === "paladin") ress.push(["Imposition des mains", `${5 * n} PV`, `5 × niveau ${n}`]);
    if (F.classe === "fighter") ress.push(["Second souffle", `1d10 + ${n}`, "PV regagnés : 1d10 + niveau de guerrier"]);
    if (F.classe === "sorcerer" && n >= 2) ress.push(["Points de sorcellerie", String(n), "égaux au niveau d'ensorceleur"]);
    if (F.classe === "bard") ress.push(["Inspiration bardique", `d${n >= 15 ? 12 : n >= 10 ? 10 : n >= 5 ? 8 : 6} × ${Math.max(1, m.cha)}`, "dé selon le niveau, utilisations = mod. de Charisme (min. 1)"]);
    if (F.classe === "cleric" && n >= 2) ress.push(["Conduit divin", `${n >= 18 ? 4 : n >= 6 ? 3 : 2} par repos long`, "selon le niveau de clerc"]);
    if (["fighter", "paladin", "ranger", "barbarian", "monk"].includes(F.classe) && n >= 5) ress.push(["Attaque supplémentaire", F.classe === "fighter" ? (n >= 20 ? "4 attaques" : n >= 11 ? "3 attaques" : "2 attaques") : "2 attaques", "par action Attaquer"]);
    const critMin = F.classe === "fighter" && /champion/i.test(F.sousClasse || "") ? (n >= 15 ? 18 : n >= 3 ? 19 : 20) : 20;
    return { n, pb, s, m, detCar, pv, ca, comp, comps, sauv, init, vitesse, perception, sorts, attaques, ress, critMin, arm };
  }
  const NOMS_ARMURES = { "padded-armor": "Matelassée", "leather-armor": "Cuir", "studded-leather-armor": "Cuir clouté", "hide-armor": "Peaux", "chain-shirt": "Chemise de mailles", "scale-mail": "Écailles", "breastplate": "Cuirasse", "half-plate-armor": "Demi-plate", "ring-mail": "Broigne", "chain-mail": "Cotte de mailles", "splint-armor": "Clibanion", "plate-armor": "Harnois" };
  function libelleClasse(F) {
    const esp = especeDe(F); const cw = classeWow(F); const c = classeBase(F);
    const cl = cw ? cw.nom : c ? c.nom : "";
    const sous = F.spec ? F.spec : F.sousClasse;
    return [esp && esp.nom, cl + (sous ? " (" + sous + ")" : "")].filter(Boolean).join(" · ");
  }

  // ---------- page joueur ----------
  let RACINE = null, ETAT = { vue: "accueil", F: null, id: null, etape: 0, mes: [] };
  // ---------- compte Google ----------
  const G = { session: null, invits: [] };
  const choisirCode = cd => { try { localStorage.setItem(CLE, cd); } catch (x) {} D.promesse = null; };
  const courriel = () => (G.session && G.session.user && G.session.user.email) || "";
  async function preparerCompte() {
    G.session = await LORECRAFT.session().catch(() => null); G.invits = []; G.alerte = "";
    if (!G.session) return;
    const cd = code();
    if (cd) {
      const st = await rpc("joueur_etat_code", { p_code: cd }).catch(() => "");
      if (st === "libre") {
        try { await rpc("joueur_lier", { p_code: cd }); signaler("Compte Google lié à ton invitation ✓"); }
        catch (x) { G.alerte = "Liaison impossible : " + (x.message || x); }
      }
    }
    G.invits = (await rpc("joueur_mes_invitations").catch(() => [])) || [];
    // Pas de code valide sur cet appareil : on reprend celui du compte.
    const valide = cd && G.invits.some(i => i.code === cd);
    if (!valide && G.invits.length === 1 && !(cd && G.alerte)) choisirCode(G.invits[0].code);
  }
  async function afficher(r) {
    if (r.querySelector(".perso-app")) return;
    r.innerHTML = ""; RACINE = e("div", { class: "perso-app" }, r);
    RACINE.innerHTML = '<div class="message"><h2>Chargement…</h2><p>Ouverture de ton espace joueur.</p></div>';
    try { await preparerCompte(); } catch (x) {}
    const cd = code();
    if (G.session && G.invits.length > 1 && !G.invits.some(i => i.code === cd)) { pageChoixCampagne(); return; }
    if (!cd) { pageSansCode(); return; }
    try { await charger(); } catch (x) { RACINE.innerHTML = ""; messageErreur("Connexion impossible", "Vérifie ta connexion Internet, puis recharge la page."); return; }
    if (!D.info) {
      const st = await rpc("joueur_etat_code", { p_code: cd }).catch(() => "invalide");
      pageSansCode(st === "lie_autre"
        ? (G.session ? `Cette invitation est liée à un autre compte Google que ${courriel()}. Connecte-toi avec le bon compte.` : "Ton invitation est protégée par ton compte Google. Connecte-toi pour ouvrir ton espace.")
        : "Ce lien d'invitation n'est plus valide. Demande un nouveau lien à ton MJ.", st === "lie_autre");
      return;
    }
    await chargerMes();
    // Un seul personnage : on l'ouvre directement à la première visite de la session.
    let dejaOuvert = false; try { dejaOuvert = sessionStorage.getItem("lc-perso-ouvert") === "1"; sessionStorage.setItem("lc-perso-ouvert", "1"); } catch (x) {}
    if (!dejaOuvert && ETAT.vue === "accueil" && ETAT.mes.length === 1) { ETAT.vue = "fiche"; ETAT.id = ETAT.mes[0].id; }
    rendre();
  }
  function relancer() { D.promesse = null; const p = document.getElementById("joueurs"); RACINE.remove(); afficher(p); }
  function boutonGoogle(parent, texte) {
    const b = bouton(parent, "", () => LORECRAFT.connexionGoogle("#perso"), "btn or perso-google");
    e("span", { class: "g", text: "G", "aria-hidden": "true" }, b); b.appendChild(document.createTextNode(texte || "Continuer avec Google"));
    return b;
  }
  function pageChoixCampagne() {
    RACINE.innerHTML = "";
    const m = e("div", { class: "message perso-code" }, RACINE);
    e("h2", { text: "Choisis ta campagne" }, m);
    e("p", { class: "aide", text: "Connecté avec " + courriel() }, m);
    const l = e("div", { class: "perso-liste" }, m);
    G.invits.forEach(i => {
      const b = bouton(l, "", () => { choisirCode(i.code); relancer(); }, "perso-carte");
      e("span", { class: "perso-ini", text: "⚔" }, b);
      const t = e("span", {}, b); e("b", { text: i.titre || "Campagne" }, t); e("small", { text: "Invitation de " + i.nom }, t);
    });
    bouton(m, "Déconnexion", () => LORECRAFT.deconnexion(true), "btn mini");
  }
  function messageErreur(t, p) { const m = e("div", { class: "message" }, RACINE); e("h2", { text: t }, m); e("p", { text: p }, m); }
  function pageSansCode(texte, googleDabord) {
    RACINE.innerHTML = "";
    const m = e("div", { class: "message perso-code" }, RACINE);
    e("h2", { text: "Espace joueur" }, m);
    if (G.alerte) e("p", { class: "aide", style: "color:var(--alerte)", text: G.alerte }, m);
    e("p", { text: texte || (G.session ? `Ton compte Google (${courriel()}) n'est lié à aucune invitation. Ouvre le lien que ton MJ t'a envoyé : il sera lié automatiquement.` : "Pour créer ton personnage, ouvre le lien d'invitation que ton MJ t'a envoyé. Tu peux aussi le coller ici.") }, m);
    // 1. Le cas le plus courant : le lien reçu du MJ. 2. Un compte Google déjà lié. 3. Juste regarder.
    const blocCode = () => {
      const f = e("form", { class: "rangee perso-code-form" }, m);
      const i = e("input", { type: "text", placeholder: "Colle ici le lien reçu du MJ", "aria-label": "Lien ou code d'invitation", autocomplete: "off", style: "flex:1;min-width:0" }, f);
      e("button", { class: "btn " + (googleDabord ? "" : "or"), text: "Ouvrir" }, f);
      f.onsubmit = ev => { ev.preventDefault(); const mm = i.value.match(/([a-f0-9]{20,})/i); if (!mm) { i.setCustomValidity("Code non reconnu : colle le lien complet que ton MJ t'a envoyé."); i.reportValidity(); return; } localStorage.setItem(CLE, mm[1]); D.promesse = null; RACINE.remove(); afficher(document.getElementById("joueurs")); };
      i.oninput = () => i.setCustomValidity("");
    };
    const blocGoogle = () => {
      if (!G.session) {
        const g = e("div", { class: "perso-compte" }, m);
        if (!googleDabord) e("p", { class: "aide", style: "margin:0", text: "Tu as déjà lié ton compte Google ?" }, g);
        const bg = boutonGoogle(g, "Me connecter avec Google"); if (!googleDabord) bg.classList.remove("or");
      } else bouton(m, "Changer de compte Google", () => LORECRAFT.connexionGoogle("#perso"), "btn mini");
    };
    if (googleDabord) { blocGoogle(); blocCode(); } else { blocCode(); blocGoogle(); }
    const r2 = e("p", { class: "aide", style: "margin-top:18px" }, m); const a = e("a", { href: "#joueur", class: "lnk" }, r2); a.textContent = "Juste regarder la partie, sans personnage →";
  }
  async function chargerMes() {
    const db = await window.claude.use("db");
    const sn = await db.collection(D.info.campagne + "/pj").get();
    ETAT.mes = sn.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.joueurId === D.info.id);
    if (window.LC_SALLE) ETAT.nbCartes = await LC_SALLE.nbCartesJoueur(D.info.campagne);
    try { const rc = await db.collection(D.info.campagne + "/recits").get(); ETAT.recits = rc.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.date || 0) - (a.date || 0)); } catch (x) { ETAT.recits = []; }
  }
  function rendre() {
    RACINE.innerHTML = ""; window.scrollTo(0, 0);
    if (ETAT.vue !== "salle" && window.LC_SALLE) LC_SALLE.quitterJoueur();
    if (ETAT.vue === "salle" && window.LC_SALLE) { entete("🗺 Salle des cartes", () => { ETAT.vue = "accueil"; rendre(); }); LC_SALLE.pageJoueur(RACINE, D.info.campagne); return; }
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
  function blocCompte(c) {
    const b = e("div", { class: "perso-compte" + (G.session ? " lie" : "") }, c);
    if (G.alerte) e("p", { class: "aide", style: "color:var(--alerte);margin:0", text: G.alerte }, b);
    if (!G.session) {
      e("p", { text: "Lie ton compte Google : tu retrouveras ton personnage sur tous tes appareils, et ton lien d'invitation ne fonctionnera plus que pour toi." }, b);
      boutonGoogle(b, "Lier mon compte Google");
      return;
    }
    const lie = G.invits.some(x => x.code === code());
    const p = e("p", {}, b); p.appendChild(document.createTextNode((lie ? "✓ Lié à " : "Connecté : ") + courriel()));
    const r = e("div", { class: "rangee" }, b);
    if (G.invits.length > 1) bouton(r, "Changer de campagne", () => { try { localStorage.removeItem(CLE); } catch (x) {} relancer(); }, "btn mini");
    bouton(r, "Déconnexion", () => LORECRAFT.deconnexion(true), "btn mini");
  }
  function accueil() {
    const i = D.info; const h = i.histoireData || {}, k = i.campagneData || {};
    entete("Espace joueur");
    const c = e("div", { class: "perso-corps" }, RACINE);
    e("h1", { text: "Bonjour " + i.nom + " !" }, c);
    blocCompte(c);
    e("p", { class: "resume", text: `${h.titre || "Histoire"} · ${k.nom || "Campagne"}` + (i.univers === "azeroth" ? " · Azeroth (règles D&D × World of Warcraft)" : " · règles D&D 2024") }, c);
    if (h.accroches) { const d = e("details", { class: "perso-accroches" }, c); e("summary", { text: "Accroches du MJ" }, d); e("div", { class: "corps", html: md(h.accroches) }, d); }
    if (ETAT.nbCartes) { const sc = bouton(c, "", () => { ETAT.vue = "salle"; rendre(); }, "perso-carte salle-entree"); e("span", { class: "perso-ini", text: "🗺" }, sc); const t = e("span", {}, sc); e("b", { text: "Salle des cartes" }, t); e("small", { text: ETAT.nbCartes + " carte" + (ETAT.nbCartes > 1 ? "s" : "") + " partagée" + (ETAT.nbCartes > 1 ? "s" : "") + " par le MJ" }, t); }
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
    const rc = ETAT.recits || [];
    if (rc.length) {
      e("h2", { text: "📜 Récits des séances" }, c);
      const l2 = e("div", { class: "perso-recits" }, c);
      rc.forEach((r, i) => {
        const d = e("details", { class: "perso-recit" }, l2); d.open = i === 0;
        const sm = e("summary", {}, d); e("b", { text: r.titre || "Séance" }, sm);
        const dt = r.date ? new Date(r.date).toLocaleDateString("fr-CA", { dateStyle: "long" }) : "";
        if (dt && !(r.titre || "").includes(dt)) e("small", { text: " · " + dt }, sm);
        if (r.image) e("img", { src: LORECRAFT.blobUrl(r.image), alt: "", loading: "lazy" }, d);
        e("div", { class: "corps", html: md(r.texte || "") }, d);
      });
    }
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
    entete(ETAT.id ? "Modifier " + (F.nom || "le personnage") : "Nouveau personnage", async () => { if (await LC_UI.confirmer("Quitter sans enregistrer ? Ce que tu as entré sera perdu.", { oui: "Quitter", danger: true })) { ETAT.vue = ETAT.id ? "fiche" : "accueil"; rendre(); } });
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
        F.sousClasse = ""; F.spec = ""; F.comps = []; F.mineurs = []; F.sorts = []; F.armure = undefined; F.bouclier = undefined; F.armes = undefined; F.maitrises = []; F.style = ""; F.ordre = ""; F.expertises = []; rafraichir();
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
    choixClasseStructures(c, F);
    aptitudesSRD(c, F.classe, F.niveau, `Aptitudes de ${cb.nom} jusqu'au niveau ${F.niveau}`);
    const note = champ(c, "Autres choix de classe (invocations, métamagie, etc.)", e("textarea", { rows: 3 }));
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

  function etSorts(c, F) {
    const cb = classeBase(F); const k = calculer(F);
    if (!cb || !k.sorts) { e("p", { class: "aide", text: "Ta classe ne lance pas de sorts au départ. Tu peux passer à l'étape suivante." }, c); return; }
    const S = k.sorts;
    const d = e("div", { class: "perso-infos" }, c);
    [["Caractéristique", CAR[S.carac].nom], ["DD des sorts", S.dd.f], ["Attaque de sort", S.att.f], ["Sorts mineurs", S.mineurs + (S.mineursBonus ? " (dont 1 de ton ordre)" : "")], ["Sorts préparés", S.prep], ["Emplacements", S.empl.map((n, i) => n ? `${n} × niv. ${i + 1}` : "").filter(Boolean).join(", ") || "—"]].forEach(([a, b]) => { const x = e("div", {}, d); e("dt", { text: a }, x); e("dd", { text: b }, x); });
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

  const STANDARD = [15, 14, 13, 12, 10, 8];
  const COUT = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  function etCaracs(c, F) {
    const cb = classeBase(F);
    if (cb) e("p", { class: "aide", text: "Conseil : mets ta meilleure valeur en " + cb.princ.map(x => CAR[x].nom).join(" ou ") + ", puis en Constitution." }, c);
    const m = champ(c, "Méthode", select([["standard", "Tableau standard (15, 14, 13, 12, 10, 8)"], ["achat", "Achat de points (27 points)"], ["des", "Lancer tes dés (4d6, garder les 3 meilleurs)"]], F.methode));
    m.onchange = () => { F.methode = m.value; F.base = {}; F.baseIdx = {}; if (m.value === "achat") R.CARACS.forEach(([id]) => { F.base[id] = 8; }); rafraichir(); };
    if (F.methode === "des") {
      e("p", { class: "aide", text: "Lance 4d6 six fois avec tes vrais dés et entre chaque dé. Le plus faible est retiré automatiquement." }, c);
      F.desDetail = F.desDetail || Array.from({ length: 6 }, () => ["", "", "", ""]);
      const t = e("div", { class: "perso-desgrille" }, c);
      F.desDetail.forEach((serie, i) => {
        const r = e("div", { class: "perso-saisie" }, t); e("span", { text: `Série ${i + 1}` }, r);
        const out = e("b", { class: "perso-serie" }, r);
        const aff = () => { const v = serie.map(Number); const tot = totalDes(serie); if (!tot) { out.textContent = ""; return; } const s = [...v].sort((a, b) => b - a); out.textContent = `${s[0]} + ${s[1]} + ${s[2]} (${s[3]} retiré) = ${tot}`; };
        serie.forEach((d, j) => { const inp = inputDe(r, 6, d, () => { const avant = pool(F).join(); serie[j] = inp.value; aff(); if (F.desDetail.every(x => totalDes(x)) && pool(F).join() !== avant) { F.base = {}; F.baseIdx = {}; rafraichir(); } }, `Série ${i + 1}, dé ${j + 1}`); });
        aff();
      });
    }
    const t = e("div", { class: "perso-caracs" }, c);
    const valeurs = pool(F);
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
    const dl = e("div", { class: "perso-calculs" }, c);
    R.CARACS.forEach(([id, nom]) => { if (k.s[id]) e("p", { text: `${nom} : ${formule(k.detCar[id], k.s[id])} → modificateur ${signe(k.m[id])}` }, dl); });
    // Points de vie
    if (cb) {
      e("h2", { text: "Points de vie" }, c);
      const pm = champ(c, "Au-delà du niveau 1", select([["moyenne", `Valeur moyenne fixe (${cb.de / 2 + 1} par niveau)`], ["des", `Lancer tes dés (1d${cb.de} par niveau)`]], F.pvMode || "moyenne"));
      pm.onchange = () => { F.pvMode = pm.value; rafraichir(); };
      if (F.pvMode === "des" && F.niveau > 1) {
        F.pvDes = F.pvDes || {};
        const r = e("div", { class: "perso-saisie" }, c);
        for (let i = 2; i <= F.niveau; i++) { const lab = e("label", { class: "perso-mini" }, r); e("small", { text: "niv. " + i }, lab); const inp = inputDe(lab, cb.de, F.pvDes[i], () => { F.pvDes[i] = inp.value; fpv.textContent = "PV : " + calculer(F).pv.f; }, `PV niveau ${i}, d${cb.de}`); }
      }
      const fpv = e("p", { class: "perso-formule", text: "PV : " + k.pv.f }, c);
    }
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
    const nbExp = cb.expertise ? cb.expertise(F.niveau) : 0;
    if (nbExp) {
      e("h2", { text: `Expertise : ${nbExp} compétence${nbExp > 1 ? "s" : ""}` }, c);
      e("p", { class: "aide", text: "Ton bonus de maîtrise est doublé pour ces compétences (elles doivent être maîtrisées)." }, c);
      const toutes = competences(F); F.expertises = (F.expertises || []).filter(x => toutes.has(x));
      const ge = e("div", { class: "perso-comps" }, c);
      [...toutes].forEach(id => { const l = e("label", { class: "perso-comp" }, ge); const i = e("input", { type: "checkbox" }, l); i.checked = F.expertises.includes(id); i.disabled = !i.checked && F.expertises.length >= nbExp; i.onchange = () => { if (i.checked) F.expertises.push(id); else F.expertises = F.expertises.filter(x => x !== id); rafraichir(); }; e("span", { text: COMP[id].nom }, l); });
    } else F.expertises = [];
    const k = calculer(F);
    const dl = bloc(c, "Détail des bonus de compétence");
    R.COMPETENCES.forEach(([id, nom]) => e("p", { text: `${nom} : ${k.comp[id].f}` }, dl));
  }
  function etEquip(c, F) {
    const cb = classeBase(F); if (!cb) { e("p", { class: "aide", text: "Choisis d'abord une classe." }, c); return; }
    e("h2", { text: "Équipement de classe" }, c);
    cb.equip.forEach(([op, txt, arm, bou]) => {
      const l = e("label", { class: "perso-comp" }, c); const i = e("input", { type: "radio", name: "eq" }, l); i.checked = F.equipOption === op;
      i.onchange = () => { F.equipOption = op; F.armure = arm || ""; F.bouclier = !!bou; F.armes = armesDuTexte(txt); rafraichir(); };
      e("span", { text: `${op} : ${txt}` }, l);
    });
    if (F.armure === undefined) { const o = cb.equip.find(x => x[0] === F.equipOption) || cb.equip[0]; F.armure = o[2] || ""; F.bouclier = !!o[3]; }
    if (!F.armes) { const o = cb.equip.find(x => x[0] === F.equipOption) || cb.equip[0]; F.armes = armesDuTexte(o[1]); }
    const h = histDe(F); if (h && h.equip) e("p", { class: "aide", text: "Historique : " + h.equip }, c);
    e("h2", { text: "Armure portée" }, c);
    const arms = (D.srd.armures || []).filter(a => a.id !== "shield");
    const s = champ(c, "Armure", select(arms.map(a => [a.id, `${NOMS_ARMURES[a.id] || a.name} (CA ${a.ac_base}${a.ac_add_dexmod ? " + Dex" + (a.ac_cap_dexmod != null ? " max " + a.ac_cap_dexmod : "") : ""}${a.grants_stealth_disadvantage ? ", désavantage en Discrétion" : ""})`]), F.armure, cb.nu ? `Aucune (défense sans armure : 10 + Dex + ${CAR[cb.nu].ab})` : "Aucune (10 + Dex)"));
    s.onchange = () => { F.armure = s.value; rafraichir(); };
    const bl = e("label", { class: "perso-comp" }, c); const bi = e("input", { type: "checkbox" }, bl); bi.checked = !!F.bouclier; bi.onchange = () => { F.bouclier = bi.checked; rafraichir(); }; e("span", { text: "Bouclier (+2 CA)" }, bl);
    const k = calculer(F);
    e("p", { class: "perso-formule", text: "Classe d'armure : " + k.ca.f }, c);
    e("h2", { text: "Armes" }, c);
    e("p", { class: "aide", text: "Coche les armes que ton personnage porte : leurs jets d'attaque et de dégâts seront calculés." }, c);
    [["Armes courantes", true], ["Armes de guerre", false]].forEach(([tit, simple]) => {
      const d = e("details", { class: "perso-bloc" }, c); if (ARMES().some(a => a.simple === simple && F.armes.includes(a.id))) d.open = true;
      e("summary", { text: tit }, d); const g = e("div", { class: "perso-comps perso-bloc-corps" }, d);
      ARMES().filter(a => a.simple === simple).forEach(a => {
        const l = e("label", { class: "perso-comp" + (maitriseArme(F, a) ? "" : " discret") }, g); const i = e("input", { type: "checkbox" }, l); i.checked = F.armes.includes(a.id);
        i.onchange = () => { F.armes = i.checked ? F.armes.concat(a.id) : F.armes.filter(x => x !== a.id); rafraichir(); };
        e("span", { text: `${a.nom} (${a.de} ${a.type}${a.props.length ? ", " + a.props.join(", ") : ""})${maitriseArme(F, a) ? "" : " · non maîtrisée"}` }, l);
      });
    });
    const nbM = cb.maitrises ? cb.maitrises(F.niveau) : 0;
    if (nbM) {
      e("h2", { text: `Bottes d'armes : ${nbM}` }, c);
      e("p", { class: "aide", text: "Ta classe te permet d'utiliser la botte (propriété de maîtrise) de quelques armes." }, c);
      F.maitrises = (F.maitrises || []).filter(x => F.armes.includes(x));
      const g = e("div", { class: "perso-comps" }, c);
      ARMES().filter(a => F.armes.includes(a.id) && a.maitrise && maitriseArme(F, a)).forEach(a => { const l = e("label", { class: "perso-comp" }, g); const i = e("input", { type: "checkbox" }, l); i.checked = F.maitrises.includes(a.id); i.disabled = !i.checked && F.maitrises.length >= nbM; i.onchange = () => { F.maitrises = i.checked ? F.maitrises.concat(a.id) : F.maitrises.filter(x => x !== a.id); rafraichir(); }; e("span", { text: `${a.nom} : ${a.maitrise}` }, l); });
    }
    const n = champ(c, "Autres objets et notes d'équipement", e("textarea", { rows: 3 })); n.value = F.equipNotes || ""; n.oninput = () => { F.equipNotes = n.value; };
  }
  function armesDuTexte(txt) {
    const t = sansAcc(txt);
    return ARMES().filter(a => { const n = sansAcc(a.nom); return t.includes(n) || t.includes(n.replace(/e$/, "es")) || (a.id === "handaxe" && t.includes("hachette")) || (a.id === "javelin" && t.includes("javeline")) || (a.id === "dagger" && t.includes("dague")); })
      .filter((a, i, l) => !(a.id === "spear" && l.some(x => x.id === "lance")) && !(a.id === "light-crossbow" && false)).map(a => a.id)
      .filter(id => !(id === "spear" && /lance d'arcon/.test(t)));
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
    return { nom: String(F.nom || "").trim() || "Sans nom", joueur: F.joueur || "", classe: libelleClasse(F), niveau: k.n, ca: k.ca.v, pvMax: k.pv.v, init: k.init.v, perception: k.perception.v, image: F.image || "", notes: F.notes || "" };
  }
  async function sauver() {
    const F = ETAT.F; const pb = verifier(F);
    if (pb.some(x => /nom/.test(x))) { ETAT.etape = ETAPES.findIndex(x => x[0] === "identite"); rendre(); alert("Donne un nom à ton personnage."); return; }
    if (pb.length && !(await LC_UI.confirmer("• " + pb.join("\n• ") + "\n\nEnregistrer quand même ? Tu pourras modifier la fiche plus tard.", { titre: "Il reste des choses à compléter", oui: "Enregistrer quand même" }))) return;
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
    ficheAOnglets(c, p, { ecrire: F => ecrireFicheJoueur(p, F), campagne: D.info.campagne, estJoueur: true });
  }
  async function ecrireFicheJoueur(p, F) {
    const { id, ...reste } = p;
    await rpc("joueur_ecrire_pj", { p_code: code(), p_id: p.id, p_data: { ...reste, fiche: F, maj: Date.now() } });
    p.fiche = F;
  }
  function dessinerFiche(c, p, apercu, onglet, ctx) {
    const F = p.fiche || {}; const ok = !!F.classe; const k = ok ? calculer(F) : null;
    const voir = x => !onglet || onglet === x;
    const t = e("div", { class: "perso-fiche-tete" }, c);
    if (p.image) e("img", { src: LORECRAFT.blobUrl(p.image), alt: "" }, t);
    const tt = e("div", {}, t); e("h2", { text: p.nom }, tt); e("p", { class: "resume", text: `${p.classe || ""} · niveau ${p.niveau || 1}` }, tt);
    const meta = [histDe(F) && "Historique : " + histDe(F).nom, F.lignee, F.taille, F.faction, F.alignement, p.joueur && "Joué par " + p.joueur].filter(Boolean).join(" · ");
    if (meta) e("p", { class: "aide", text: meta }, tt);
    if (!apercu && window.LC_FIG) LC_FIG.bouton(tt, p, "btn mini");
    if (k && onglet === "sorts") return dessinerSorts(c, F, k, p, ctx);
    if (onglet === "inventaire") return dessinerInventaire(c, F, k, p, ctx);
    if (onglet === "memoire") return dessinerMemoire(c, p, ctx);
    if (!k) { const st = e("div", { class: "perso-stats" }, c); [["CA", p.ca], ["PV", p.pvMax], ["Initiative", signe(p.init || 0)]].forEach(([a, b]) => { const d = e("div", {}, st); e("small", { text: a }, d); e("b", { text: b ?? "—" }, d); }); if (p.notes) e("div", { class: "corps", html: md(p.notes) }, c); return; }
    // Statistiques : touche une case pour voir le calcul.
    const st = e("div", { class: "perso-stats" }, c);
    const expl = e("p", { class: "perso-formule perso-explication", hidden: true }, c);
    const tuiles = [["CA", k.ca.v, "Classe d'armure : " + k.ca.f], ["PV", k.pv.v, "Points de vie : " + k.pv.f], ["Initiative", signe(k.init.v), "Initiative : " + k.init.f], ["Vitesse", String(k.vitesse.v).replace(".", ",") + " m", "Vitesse : " + k.vitesse.f], ["Maîtrise", signe(k.pb), `Bonus de maîtrise : 2 + (niveau ${k.n} − 1) ÷ 4, arrondi à l'inférieur = ${signe(k.pb)}`], ["Perception passive", k.perception.v, "Perception passive : " + k.perception.f]];
    tuiles.forEach(([a, b, f]) => { const d = bouton(st, "", () => { const meme = expl.textContent === f && !expl.hidden; expl.hidden = meme; expl.textContent = f; st.querySelectorAll("button").forEach(x => x.removeAttribute("aria-pressed")); if (!meme) d.setAttribute("aria-pressed", "true"); }, "perso-tuile"); e("small", { text: a }, d); e("b", { text: b }, d); d.setAttribute("aria-label", f); });
    e("p", { class: "aide", text: "Touche une case pour voir le détail du calcul." }, c);
    if (TABLE.pv != null && TABLE.pj === p.id) e("p", { class: "resume", text: `À la table : ${TABLE.pv} / ${k.pv.v} PV` }, c);
    const ca = e("div", { class: "perso-caracs resultat" }, c);
    R.CARACS.forEach(([id, , ab]) => { const d = e("div", { class: "perso-car" + (k.sauv[id].prof ? " maitrise" : "") }, ca); e("small", { text: ab }, d); e("b", { text: k.s[id] }, d); e("span", { text: signe(k.m[id]) }, d); e("small", { class: "sv", text: "JS " + signe(k.sauv[id].v) }, d); });
    if (!apercu && voir("jets")) sectionJets(c, F, k, p);
    if (onglet === "jets") return;
    const b0 = bloc(c, "Détail des calculs", apercu);
    e("h4", { text: "Caractéristiques" }, b0);
    R.CARACS.forEach(([id, nom]) => e("p", { text: `${nom} : ${formule(k.detCar[id], k.s[id])} → modificateur (${k.s[id]} − 10) ÷ 2 = ${signe(k.m[id])}` }, b0));
    e("h4", { text: "Jets de sauvegarde" }, b0);
    R.CARACS.forEach(([id, nom]) => e("p", { text: `${nom} : ${k.sauv[id].f}` }, b0));
    e("h4", { text: "Combat" }, b0);
    [["Classe d'armure", k.ca.f], ["Points de vie", k.pv.f], ["Initiative", k.init.f], ["Vitesse", k.vitesse.f], ["Perception passive", k.perception.f]].forEach(([a, f]) => e("p", { text: `${a} : ${f}` }, b0));
    k.attaques.filter(a => a.type === "arme").forEach(a => e("p", { text: `${a.nom} : attaque ${a.att.f} ; dégâts ${a.groupes.map(g => g.n + "d" + g.f).join(" + ")}${a.bonusDeg.length ? " + " + formule(a.bonusDeg) : ""} ${a.groupes[0] ? a.groupes[0].type : "contondants"}` }, b0));
    if (k.sorts) { e("h4", { text: "Sorts" }, b0); e("p", { text: "DD des sorts : " + k.sorts.dd.f }, b0); e("p", { text: "Attaque de sort : " + k.sorts.att.f }, b0); }
    const b1 = bloc(c, "Compétences", false);
    const ul = e("ul", { class: "perso-liste-comp" }, b1);
    R.COMPETENCES.forEach(([id, nom, car]) => { const li = e("li", { class: k.comp[id].prof ? "maitrise" : "", title: k.comp[id].f }, ul); e("span", { text: `${nom} (${CAR[car].ab})${k.comp[id].exp ? " ★" : ""}` }, li); e("b", { text: signe(k.comp[id].v) }, li); e("small", { class: "perso-mini-formule", text: k.comp[id].f }, li); });
    if (k.ress.length) { const b = bloc(c, "Ressources de classe"); k.ress.forEach(([a, v, f]) => { const p2 = e("p", {}, b); e("b", { text: `${a} : ${v}` }, p2); p2.appendChild(document.createTextNode(" — " + f)); }); }
    if (k.sorts && !onglet) {
      const b = bloc(c, "Sorts", false);
      e("p", { class: "resume", text: `DD ${k.sorts.dd.v} · attaque ${signe(k.sorts.att.v)} · ${CAR[k.sorts.carac].nom}` + (k.sorts.empl.length ? " · emplacements : " + k.sorts.empl.map((n, i) => n ? `${n}×niv. ${i + 1}` : "").filter(Boolean).join(", ") : "") }, b);
      [["Sorts mineurs", F.mineurs], ["Sorts préparés", F.sorts]].forEach(([tit, ids]) => {
        const l = (ids || []).map(id => D.sortParId[id]).filter(Boolean); if (!l.length) return;
        e("h4", { text: tit }, b); const g = e("div", { class: "perso-puces" }, b);
        l.forEach(s => bouton(g, s.nom + (s.niveau ? " (" + s.niveau + ")" : ""), () => window.LC_SRD && LC_SRD.ficheSort(s), "puce"));
      });
    }
    const ds = dons(F);
    if (ds.length) { const b = bloc(c, "Dons et style"); ds.forEach(d => { e("h4", { text: `${d.nom} · ${d.origine}` }, b); const t2 = trouverDon(d.nom); if (t2) e("div", { class: "corps", html: md(t2) }, b); }); }
    const cw = classeWow(F);
    if (cw) article(c, cw.article, "Classe : " + cw.nom);
    if (F.ordre) { const b = bloc(c, (classeBase(F).ordre || {}).label + " : " + F.ordre); e("p", { text: ORDRES[F.ordre] || "" }, b); }
    const sc = F.sousClasse && sousClassesDispo(F).find(x => x.nom === F.sousClasse);
    if (sc && sc.phb) { const b = bloc(c, "Sous-classe : " + sc.nom); e("div", { class: "corps", html: md(sc.phb.corps || "") }, b); }
    if (sc && sc.srd) aptitudesSRD(c, sc.srd, k.n, "Sous-classe : " + sc.nom);
    aptitudesSRD(c, F.classe, k.n, "Aptitudes de classe");
    const esp = especeDe(F);
    if (esp && estWow(F)) article(c, esp.article, "Espèce : " + esp.nom);
    if (F.choixClasse) { const b = bloc(c, "Autres choix de classe"); e("div", { class: "corps", html: md(F.choixClasse) }, b); }
    const oe = classeBase(F).equip.find(x => x[0] === F.equipOption);
    const eq = [oe && "Classe (" + F.equipOption + ") : " + oe[1], histDe(F) && histDe(F).equip && "Historique : " + histDe(F).equip, F.equipNotes].filter(Boolean);
    if (eq.length && !onglet) { const b = bloc(c, "Équipement"); e("div", { class: "corps", html: md(eq.join("\n\n")) }, b); }
    const ident = [["Langues", F.langues], ["Apparence", F.apparence], ["Histoire et personnalité", F.histoireP], ["Note pour le MJ", F.notes]].filter(x => x[1]);
    if (ident.length) { const b = bloc(c, "Identité"); ident.forEach(([a, v]) => { e("h4", { text: a }, b); e("div", { class: "corps", html: md(v) }, b); }); }
  }
  const ORDRES = {
    "Protecteur": "Formé au combat : maîtrise des armes de guerre et des armures lourdes.",
    "Thaumaturge": "Un sort mineur de clerc en plus, et ton modificateur de Sagesse (minimum +1) s'ajoute à tes tests d'Intelligence (Arcanes ou Religion).",
    "Magicien": "Un sort mineur de druide en plus, et ton modificateur de Sagesse (minimum +1) s'ajoute à tes tests d'Intelligence (Arcanes ou Nature).",
    "Gardien": "Formé au combat : maîtrise des armes de guerre et des armures intermédiaires."
  };
  function choixClasseStructures(c, F) {
    const cb = classeBase(F); if (!cb) return;
    if (cb.ordre && F.niveau >= cb.ordre.niv) {
      const s = champ(c, cb.ordre.label, select(cb.ordre.choix.map(x => [x, `${x} : ${ORDRES[x]}`]), F.ordre, "— choisir —"));
      s.onchange = () => { F.ordre = s.value; rafraichir(); };
    }
    if (cb.style && F.niveau >= cb.style) {
      const styles = [...new Set(R.STYLES_SRD.concat(D.donsPHB.filter(d => d.categorie === "Style de combat").map(d => d.nom)))].sort((a, b) => a.localeCompare(b, "fr"));
      const s = champ(c, "Style de combat", select(styles, F.style, "— choisir —"));
      s.onchange = () => { F.style = s.value; rafraichir(); };
      const auto = { "Archerie": "+2 aux jets d'attaque à distance (calculé).", "Défense": "+1 à la CA avec une armure (calculé).", "Duel": "+2 aux dégâts avec une arme à une main (option dans tes jets).", "Combat à deux armes": "Modificateur ajouté aux dégâts de la main secondaire (option dans tes jets)." };
      if (auto[F.style]) e("p", { class: "aide", text: auto[F.style] }, c);
    } else F.style = "";
  }
  // ---------- états du personnage (table de jeu + saisis par le joueur) ----------
  const ETATS_LISTE = ["À terre", "Agrippé", "Aveuglé", "Charmé", "Effrayé", "Empoisonné", "Entravé", "Étourdi", "Inconscient", "Invisible", "Neutralisé", "Paralysé", "Pétrifié"];
  const TABLE = { etats: [], epuisement: 0, abo: null, pj: null };
  function suivreTable(pjId) {
    TABLE.pj = pjId;
    if (TABLE.abo || !D.info) return;
    window.claude.use("db").then(db => {
      TABLE.abo = db.doc(D.info.campagne + "/etat/table").onSnapshot(d => {
        const t = d.exists ? d.data() : {}; const moi = (t.combattants || []).find(c => c.ref && c.ref === TABLE.pj);
        const av = JSON.stringify(TABLE.etats);
        TABLE.etats = moi ? (moi.etats || []).filter(x => x !== "Concentration") : [];
        TABLE.pv = moi ? moi.pv : null; TABLE.combattants = t.combattants || [];
        if (JSON.stringify(TABLE.etats) !== av) { const z = document.querySelector(".perso-etats"); if (z) dessinerEtats(z); }
      }, () => {});
    });
  }
  const etatsLocaux = pj => { try { return JSON.parse(localStorage.getItem("lorecraft-etats-" + pj) || "{}"); } catch (x) { return {}; } };
  const etatsActifs = pj => { const l = etatsLocaux(pj); return { etats: [...new Set(TABLE.etats.concat(l.etats || []))], epuisement: Number(l.epuisement) || 0, table: TABLE.etats }; };
  function dessinerEtats(z) {
    const pj = z.dataset.pj; const loc = etatsLocaux(pj); const a = etatsActifs(pj);
    z.innerHTML = "";
    e("p", { class: "aide", text: a.table.length ? "États posés par le MJ à la table : " + a.table.join(", ") + ". Tu peux en cocher d'autres." : "Coche tes états actuels : ils changent l'avantage et le désavantage de tes jets." }, z);
    const g = e("div", { class: "perso-puces" }, z);
    ETATS_LISTE.forEach(nom => {
      const surTable = a.table.includes(nom); const actif = a.etats.includes(nom);
      const b = bouton(g, nom, () => { if (surTable) return; const l = etatsLocaux(pj); l.etats = actif ? (l.etats || []).filter(x => x !== nom) : (l.etats || []).concat(nom); localStorage.setItem("lorecraft-etats-" + pj, JSON.stringify(l)); dessinerEtats(z); }, "puce");
      b.setAttribute("aria-pressed", String(actif)); if (surTable) b.title = "Posé par le MJ";
    });
    const r = e("label", { class: "perso-champ rangee" }, z); e("span", { text: "Épuisement (niveau 0 à 5)" }, r);
    const i = e("input", { type: "number", min: 0, max: 5, value: loc.epuisement || 0, inputmode: "numeric", style: "width:80px" }, r);
    i.onchange = () => { const l = etatsLocaux(pj); l.epuisement = Math.max(0, Math.min(5, Number(i.value) || 0)); localStorage.setItem("lorecraft-etats-" + pj, JSON.stringify(l)); };
  }

  // ---------- avantage / désavantage ----------
  // Renvoie { auto: [[sens, raison]], options: [{id, sens, raison, ajout?}] } pour un jet donné.
  function sourcesAvantage(F, k, jet, pj) {
    const auto = [], options = [];
    const { etats, epuisement } = etatsActifs(pj);
    const a = (sens, r) => auto.push([sens, r]);
    const o = (id, sens, r, extra) => options.push({ id, sens, raison: r, ...extra });
    const has = x => etats.includes(x);
    const esp = especeDe(F) || {}; const espN = sansAcc(esp.nom || "");
    if (jet.kind === "attaque") {
      if (has("À terre")) a(-1, "tu es À terre");
      if (has("Aveuglé")) a(-1, "tu es Aveuglé");
      if (has("Effrayé")) a(-1, "tu es Effrayé (si la source de ta peur est en vue)");
      if (has("Empoisonné")) a(-1, "tu es Empoisonné");
      if (has("Entravé")) a(-1, "tu es Entravé");
      if (has("Invisible")) a(1, "tu es Invisible");
      if (has("Agrippé")) o("agrippe", -1, "tu es Agrippé et tu vises une autre créature que celle qui t'agrippe");
      if (jet.distance) { o("portee-longue", -1, "cible à longue portée"); o("ennemi-proche", -1, "un ennemi visible est à 1,50 m de toi"); o("cible-terre-dist", -1, "cible À terre (attaque à distance)"); }
      else o("cible-terre", 1, "cible À terre, à 1,50 m de toi");
      o("cible-vulnerable", 1, "cible Aveuglée, Entravée, Paralysée, Étourdie ou Inconsciente");
      o("cible-invisible", -1, "tu ne vois pas la cible");
      if (F.classe === "barbarian" && k.n >= 2 && jet.car === "for" && !jet.distance && jet.typeAtt === "arme") o("temeraire", 1, "Attaque téméraire (les ennemis auront l'avantage contre toi jusqu'à ton prochain tour)");
      if (F.classe === "rogue" && k.n >= 3) o("visee", 1, "Visée stable (action bonus, sans t'être déplacé ce tour)");
    }
    if (jet.kind === "test") {
      if (has("Empoisonné")) a(-1, "tu es Empoisonné");
      if (has("Effrayé")) a(-1, "tu es Effrayé (si la source de ta peur est en vue)");
      if (jet.comp === "discretion" && k.arm && k.arm.grants_stealth_disadvantage) a(-1, "ton armure (" + (NOMS_ARMURES[k.arm.id] || k.arm.name) + ") gêne la Discrétion");
      if (F.classe === "barbarian" && jet.car === "for") o("rage", 1, "tu es en Rage");
      if (jet.comp === "perception" || jet.comp === "investigation") o("sens", 1, "un trait ou un sort qui t'aide à percevoir (selon le MJ)");
    }
    if (jet.kind === "sauvegarde") {
      if (has("Entravé") && jet.car === "dex") a(-1, "tu es Entravé");
      if (["Paralysé", "Pétrifié", "Étourdi", "Inconscient"].some(has) && ["for", "dex"].includes(jet.car)) a(-9, "échec automatique (Paralysé, Pétrifié, Étourdi ou Inconscient)");
      if (/gnome/.test(espN) && ["int", "sag", "cha"].includes(jet.car)) a(1, "ruse gnome");
      if (F.classe === "barbarian" && k.n >= 2 && jet.car === "dex" && !has("Neutralisé")) a(1, "Sens du danger");
      if (F.classe === "barbarian" && jet.car === "for") o("rage", 1, "tu es en Rage");
      if (/^nain/.test(espN) || esp.id === "dwarf") o("poison", 1, "contre l'état Empoisonné (résilience naine)");
      if (/elfe/.test(espN) || esp.id === "elf") o("charme", 1, "contre l'état Charmé (ascendance féerique)");
      if (/halfelin/.test(espN)) o("brave", 1, "contre l'état Effrayé (brave)");
      if (/goliath/.test(espN)) o("agrippe-fin", 1, "pour mettre fin à l'état Agrippé");
      o("magie", 1, "un trait qui donne l'avantage contre ce sort ou cet effet (résistance à la magie…)");
    }
    if (jet.kind === "init") { if (has("Invisible")) a(1, "tu es Invisible"); if (has("Neutralisé")) a(-1, "tu es Neutralisé"); }
    if (aDon(F, "chanceux")) o("chanceux", 1, "dépenser un point de chance (don Chanceux)");
    o("mj-av", 1, "le MJ t'accorde l'avantage"); o("mj-des", -1, "le MJ impose le désavantage");
    return { auto, options, epuisement };
  }

  // ---------- fenêtre de jet ----------
  function fenetre(titre) {
    document.querySelectorAll(".perso-jet-fond").forEach(x => x.remove());
    const fond = e("div", { class: "lc-sort-fond perso-jet-fond" }, document.body);
    const box = e("div", { class: "lc-sort perso-jet", role: "dialog", "aria-modal": "true", "aria-label": titre }, fond);
    const x = bouton(box, "×", () => fond.remove(), "btn mini lc-sort-fermer"); x.setAttribute("aria-label", "Fermer");
    fond.addEventListener("click", ev => { if (ev.target === fond) fond.remove(); });
    e("h2", { text: titre }, box);
    return box;
  }
  function inputDe(parent, faces, valeur, oninput, label) {
    const i = e("input", { type: "number", min: 1, max: faces, inputmode: "numeric", class: "perso-de", "aria-label": label, placeholder: "d" + faces }, parent);
    if (valeur) i.value = valeur;
    i.oninput = () => { const v = Number(i.value); i.classList.toggle("invalide", !!i.value && (v < 1 || v > faces || !Number.isInteger(v))); oninput(); };
    return i;
  }
  // jet = { kind: "attaque"|"test"|"sauvegarde"|"init"|"libre", titre, parts (bonus), car, comp, distance, typeAtt, groupes, bonusDeg, dd, carJS, critMin }
  function ouvrirJet(F, k, pj, jet) {
    const box = fenetre(jet.titre);
    const etat = { choix: {}, d20: ["", ""], des: {}, extras: [], crit: false, poly: false };
    const zone = e("div", {}, box);
    const envoi = z => {
      if (!D.info || !code()) return;
      const b = e("div", { class: "perso-envoi" }, z);
      e("h3", { text: "Envoyer au MJ" }, b);
      const cibles = (TABLE.combattants || []).filter(x => !x.cache && x.ref !== pj);
      if (jet.kind === "attaque" || jet.kind === "libre") {
        const s = select(cibles.map(x => [x.id, x.nom + (x.camp === "pj" ? " (allié)" : "")]), etat.cible, cibles.length ? "— cible (facultatif) —" : "Pas de combat en cours");
        s.setAttribute("aria-label", "Cible"); b.appendChild(s); s.onchange = () => { etat.cible = s.value; };
      }
      const r = e("div", { class: "rangee" }, b);
      const msg = e("span", { class: "aide" }, r);
      const go = bouton(r, "📨 Envoyer le résultat au MJ", async () => {
        const avecD20 = jet.kind !== "libre" && jet.mode !== "sauvegarde";
        if (avecD20 && !etat.r20) { msg.textContent = "Entre d'abord ton d20."; return; }
        const deg = jet.kind === "attaque" || jet.kind === "libre";
        if (deg && (jet.groupes || []).length + etat.extras.length > 0 && !etat.rDeg && !(etat.r20 && etat.r20.nat1)) { if (!(await LC_UI.confirmer("Les dés de dégâts ne sont pas tous entrés. Envoyer seulement le jet d'attaque ?", { oui: "Envoyer l'attaque" }))) return; }
        const c = cibles.find(x => x.id === etat.cible);
        const p = { pj, nom: F.nom || "", titre: jet.titre, kind: jet.kind, mode: jet.mode || null, comp: jet.comp || null, car: jet.car || null,
          r20: avecD20 ? etat.r20 : null, degats: etat.rDeg, cible: c ? { id: c.id, nom: c.nom } : null,
          dd: jet.mode === "sauvegarde" && jet.dd ? jet.dd.v : null, carJS: jet.carJS || null };
        go.disabled = true; msg.textContent = "Envoi…";
        try { await rpc("joueur_publier_jet", { p_code: code(), p_jet: p }); msg.textContent = "Envoyé au MJ ✓"; }
        catch (x) { msg.textContent = "Envoi impossible : " + (x.message || "réseau"); go.disabled = false; }
      }, "btn or");
    };
    const dessiner = () => {
      const foc = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.cle : null;
      zone.innerHTML = "";
      let total20 = null;
      if (jet.kind !== "libre" && !(jet.kind === "attaque" && jet.mode === "sauvegarde")) {
        const src = sourcesAvantage(F, k, jet, pj);
        const parts = jet.parts.slice();
        if (src.epuisement) parts.push([-2 * src.epuisement, "épuisement " + src.epuisement]);
        const actifs = src.auto.map(([s, r]) => ({ s, r, auto: true })).concat(src.options.filter(x => etat.choix[x.id]).map(x => ({ s: x.sens, r: x.raison })));
        const echecAuto = actifs.some(x => x.s === -9);
        if (echecAuto) etat.r20 = { echec: true, raisons: actifs.map(x => x.r) };
        const av = actifs.some(x => x.s === 1), des = actifs.some(x => x.s === -1);
        const sens = echecAuto ? -9 : av && des ? 0 : av ? 1 : des ? -1 : 0;
        const bandeau = e("div", { class: "perso-avantage " + (sens === 1 ? "av" : sens === -1 ? "des" : sens === -9 ? "des" : "") }, zone);
        e("b", { text: echecAuto ? "Échec automatique" : sens === 1 ? "Avantage : lance 2d20, garde le plus haut" : sens === -1 ? "Désavantage : lance 2d20, garde le plus bas" : av && des ? "Avantage et désavantage s'annulent : lance 1d20" : "Jet normal : lance 1d20" }, bandeau);
        if (actifs.length) { const ul = e("ul", {}, bandeau); actifs.forEach(x => e("li", { text: (x.s === 1 ? "▲ " : "▼ ") + x.r }, ul)); }
        if (src.options.length) {
          const d = e("details", { class: "perso-options" }, zone); if (src.options.some(x => etat.choix[x.id])) d.open = true;
          e("summary", { text: `Options possibles (${src.options.length})` }, d);
          src.options.forEach(x => { const l = e("label", { class: "perso-comp" }, d); const i = e("input", { type: "checkbox" }, l); i.checked = !!etat.choix[x.id]; i.onchange = () => { etat.choix[x.id] = i.checked; dessiner(); }; e("span", { text: (x.sens === 1 ? "▲ Avantage : " : "▼ Désavantage : ") + x.raison }, l); });
        }
        e("p", { class: "perso-formule", text: "Bonus : " + formule(parts) }, zone);
        if (!echecAuto) {
          const nb = sens === 1 || sens === -1 ? 2 : 1;
          const r = e("div", { class: "perso-saisie" }, zone); e("span", { text: nb === 2 ? "Tes deux d20 :" : "Ton d20 :" }, r);
          for (let i = 0; i < nb; i++) { const inp = inputDe(r, 20, etat.d20[i], () => { etat.d20[i] = inp.value; maj(); }, "d20 n° " + (i + 1)); inp.dataset.cle = "d20-" + i; }
          const res = e("div", { class: "perso-resultat" }, zone);
          const maj = () => {
            const v = etat.d20.slice(0, nb).map(Number).filter(x => x >= 1 && x <= 20);
            if (v.length < nb) { res.innerHTML = ""; etat.r20 = null; return; }
            const garde = nb === 2 ? (sens === 1 ? Math.max(...v) : Math.min(...v)) : v[0];
            const tot = garde + somme(parts);
            const crit = jet.kind === "attaque" && garde >= (jet.critMin || 20);
            etat.r20 = { d20: v, garde, total: tot, sens, raisons: actifs.map(x => (x.s === 1 ? "▲ " : "▼ ") + x.r), crit, nat1: garde === 1, formule: formule([[garde, "d20"]].concat(parts), tot) };
            res.innerHTML = "";
            e("b", { class: "perso-total", text: String(tot) }, res);
            e("span", { text: (nb === 2 ? `d20 : ${v.join(" et ")}, ${sens === 1 ? "le plus haut" : "le plus bas"} est gardé. ` : "") + formule([[garde, "d20"]].concat(parts), tot) }, res);
            if (jet.kind === "attaque") e("p", { class: "aide", text: `Tu touches si ${tot} est égal ou supérieur à la CA de la cible.` }, res);
            if (v.includes(1) && (especeDe(F) || {}).id === "halfling") e("p", { class: "aide", text: "Chanceux (halfelin) : tu peux relancer un 1 au d20 et garder le nouveau résultat." }, res);
            if (garde === 20 && jet.kind === "attaque") e("p", { class: "perso-crit", text: "20 naturel : coup critique ! Les dés de dégâts sont lancés deux fois." }, res);
            else if (crit) e("p", { class: "perso-crit", text: `${garde} naturel : coup critique (Critique amélioré) ! Les dés de dégâts sont lancés deux fois.` }, res);
            else if (garde === 1 && jet.kind === "attaque") e("p", { class: "alerte-texte", text: "1 naturel : l'attaque rate automatiquement." }, res);
            if (jet.kind === "attaque" && etat.crit !== crit) { etat.crit = crit; dessinerDegats(); }
          };
          setTimeout(maj, 0);
          total20 = true;
        }
      } else if (jet.mode === "sauvegarde") {
        e("p", { class: "perso-avantage", html: `<b>Les cibles font un jet de sauvegarde de ${esc(CAR[jet.carJS] ? CAR[jet.carJS].nom : "?")} contre ton DD ${jet.dd.v}.</b>` }, zone);
        e("p", { class: "perso-formule", text: "DD : " + jet.dd.f }, zone);
      }
      const degZone = e("div", {}, zone);
      const dessinerDegats = () => {
        degZone.innerHTML = "";
        if (jet.kind !== "attaque" && jet.kind !== "libre") return;
        e("h3", { text: jet.kind === "libre" ? "Tes dés" : "Dégâts" + (etat.crit ? " (critique : dés doublés)" : "") }, degZone);
        const opts = optionsDegats(F, k, jet);
        if (opts.length) { const g = e("div", { class: "perso-options-deg" }, degZone); opts.forEach(x => { const l = e("label", { class: "perso-comp" }, g); const i = e("input", { type: "checkbox" }, l); i.checked = !!etat.choix["deg-" + x.id]; i.onchange = () => { etat.choix["deg-" + x.id] = i.checked; dessiner(); }; e("span", { text: x.label }, l); }); }
        const groupes = groupesActifs(F, k, jet, etat, opts);
        const tableau = e("div", { class: "perso-groupes" }, degZone);
        const totaux = {}; const lignes = []; let complet = true;
        groupes.forEach((g, gi) => {
          const nbDes = g.n * (etat.crit && !g.fixe ? 2 : 1);
          const r = e("div", { class: "perso-groupe" }, tableau);
          const t = e("div", { class: "perso-groupe-tete" }, r);
          e("b", { text: nbDes ? `${nbDes}d${g.f}` : "" }, t); e("span", { text: `${g.type}${g.source ? " · " + g.source : ""}` }, t);
          if (g.extra) bouton(t, "Retirer", () => { etat.extras.splice(g.extra - 1, 1); dessiner(); }, "btn mini");
          const ds = e("div", { class: "perso-saisie" }, r);
          const vals = [];
          for (let i = 0; i < nbDes; i++) { const cle = `g${gi}-${i}`; const inp = inputDe(ds, g.f, etat.des[cle], () => { etat.des[cle] = inp.value; calc(); }, `${g.type}, dé ${i + 1} sur ${nbDes} (d${g.f})`); inp.dataset.cle = cle; vals.push(cle); }
          g._cles = vals;
        });
        const res = e("div", { class: "perso-resultat" }, degZone);
        const calc = () => {
          res.innerHTML = ""; const parType = {}; const det = {}; let ok = true;
          groupes.forEach(g => {
            const v = g._cles.map(c => Number(etat.des[c])).filter(x => x >= 1 && x <= g.f);
            if (v.length < g._cles.length) ok = false;
            const sDes = v.reduce((a, b) => a + b, 0);
            parType[g.type] = (parType[g.type] || 0) + sDes + (g.bonus || []).reduce((a, [b]) => a + b, 0);
            det[g.type] = (det[g.type] || []).concat(g._cles.length ? [[sDes, `${g._cles.length}d${g.f}${g.source ? " " + g.source : ""} : ${v.join("+") || "?"}`]] : []).concat(g.bonus || []);
          });
          if (!ok) { etat.rDeg = null; e("p", { class: "aide", text: "Entre la valeur de chaque dé lancé." }, res); return; }
          let total = 0;
          etat.rDeg = { types: Object.entries(parType).map(([t, v]) => ({ type: t, valeur: Math.max(0, v), formule: formule(det[t], Math.max(0, v)) })), total: Object.values(parType).reduce((a, v) => a + Math.max(0, v), 0) };
          Object.entries(parType).forEach(([t, v]) => { const vv = Math.max(t === "soins" ? 0 : 0, v); total += vv; const p = e("p", { class: "perso-formule" }, res); e("b", { text: `${vv} ${t === "soins" ? "points de vie rendus" : "dégâts " + t}` }, p); p.appendChild(document.createTextNode(" : " + formule(det[t], vv))); });
          if (Object.keys(parType).length > 1) e("b", { class: "perso-total", text: `Total : ${total}` }, res);
          else if (Object.keys(parType).length === 1) e("b", { class: "perso-total", text: String(total) }, res);
          if (jet.mode === "sauvegarde") e("p", { class: "aide", text: "Une cible qui réussit sa sauvegarde ne subit en général que la moitié des dégâts (voir le sort)." }, res);
        };
        calc();
        // Ajouter des dés d'un autre type
        const f = e("form", { class: "perso-ajout" }, degZone);
        const nb = e("input", { type: "number", min: 1, max: 20, value: 1, inputmode: "numeric", "aria-label": "Nombre de dés" }, f);
        const fa = select([4, 6, 8, 10, 12, 20].map(x => [x, "d" + x]), 6); fa.setAttribute("aria-label", "Type de dé"); f.appendChild(fa);
        const ty = select(R.TYPES_DEGATS, jet.kind === "libre" ? "perforants" : "nécrotiques"); ty.setAttribute("aria-label", "Type de dégâts"); f.appendChild(ty);
        const bo = e("input", { type: "number", value: 0, inputmode: "numeric", "aria-label": "Bonus fixe", title: "Bonus fixe" }, f);
        e("button", { class: "btn", text: "+ Ajouter ces dés" }, f);
        f.onsubmit = ev => { ev.preventDefault(); etat.extras.push({ n: Math.max(1, Math.min(20, +nb.value || 1)), f: +fa.value, type: ty.value, bonus: +bo.value ? [[+bo.value, "bonus"]] : [], source: "ajouté" }); dessiner(); };
      };
      dessinerDegats();
      envoi(zone);
      if (foc) { const x = zone.querySelector(`[data-cle="${foc}"]`); if (x) x.focus(); }
    };
    dessiner();
  }
  function optionsDegats(F, k, jet) {
    const l = [];
    if (jet.typeAtt === "arme" && jet.polyvalente) l.push({ id: "poly", label: `Arme tenue à deux mains (polyvalente : ${jet.polyvalente})` });
    if (F.classe === "barbarian" && jet.typeAtt === "arme" && jet.car === "for") l.push({ id: "rage", label: `En Rage : +${bonusRage(k.n)} aux dégâts` });
    if (F.style === "Duel" && jet.typeAtt === "arme" && !jet.distance && !(jet.props || []).includes("deux mains")) l.push({ id: "duel", label: "Style Duel (arme à une main, rien dans l'autre) : +2 aux dégâts" });
    if (jet.typeAtt === "arme" && (jet.props || []).includes("légère")) l.push({ id: "secondaire", label: "Attaque de la main secondaire (pas de modificateur aux dégâts" + (F.style === "Combat à deux armes" ? ", sauf avec le style Combat à deux armes" : "") + ")" });
    if (F.classe === "rogue" && jet.typeAtt === "arme" && (jet.distance || (jet.props || []).includes("finesse"))) l.push({ id: "sournoise", label: `Attaque sournoise : +${Math.ceil(k.n / 2)}d6 (une fois par tour)` });
    if (F.classe === "paladin" && jet.typeAtt === "arme" && !jet.distance) l.push({ id: "chatiment", label: "Châtiment divin (emplacement niv. 1) : +2d8 radiants" }, { id: "chatiment-plus", label: "…emplacement plus haut ou cible fiélon/mort-vivant : +1d8 radiants" });
    if (F.classe === "ranger") l.push({ id: "marque", label: "Marque du chasseur : +1d6 de force" });
    return l;
  }
  function groupesActifs(F, k, jet, etat, opts) {
    const on = id => !!etat.choix["deg-" + id];
    let groupes = (jet.groupes || []).map(g => ({ ...g }));
    let bonus = (jet.bonusDeg || []).slice();
    if (on("poly") && jet.polyvalente && groupes[0]) { const [n, f] = jet.polyvalente.split("d").map(Number); groupes[0] = { ...groupes[0], n, f }; }
    if (on("secondaire") && !(F.style === "Combat à deux armes")) bonus = bonus.filter(([v]) => v < 0);
    if (on("rage")) bonus.push([bonusRage(k.n), "Rage"]);
    if (on("duel")) bonus.push([2, "style Duel"]);
    if (groupes.length) groupes[0].bonus = (groupes[0].bonus || []).concat(bonus); else if (bonus.length) groupes.push({ n: 0, f: 1, type: jet.typeDeg || "contondants", bonus, fixe: true });
    if (on("sournoise")) groupes.push({ n: Math.ceil(k.n / 2), f: 6, type: groupes[0] ? groupes[0].type : "perforants", source: "attaque sournoise" });
    if (on("chatiment")) groupes.push({ n: 2, f: 8, type: "radiants", source: "châtiment" });
    if (on("chatiment-plus")) groupes.push({ n: 1, f: 8, type: "radiants", source: "châtiment +" });
    if (on("marque")) groupes.push({ n: 1, f: 6, type: "force", source: "marque du chasseur" });
    return groupes.concat(etat.extras.map((x, i) => ({ ...x, extra: i + 1 })));
  }
  // Liste des jets disponibles sur la fiche.
  const paramsAttaque = (a, k) => ({ kind: "attaque", titre: a.nom, parts: a.att ? a.att.parts : [], car: a.car, distance: a.distance || (a.sort && /\d+\s*m/.test(a.sort.portee || "") && !/^1,5/.test(a.sort.portee || "")), typeAtt: a.type, mode: a.mode, carJS: a.carJS, dd: a.dd, groupes: a.groupes, bonusDeg: a.bonusDeg, polyvalente: a.polyvalente, props: a.props, critMin: a.type === "arme" ? k.critMin : 20, typeDeg: "contondants" });
  function sectionJets(c, F, k, pj) {
    suivreTable(pj.id);
    const b = bloc(c, "🎲 Jets (avec tes vrais dés)", true);
    e("p", { class: "aide", text: "Choisis un jet : l'app t'indique quoi lancer et si tu as l'avantage. Lance tes dés, entre les résultats, et elle fait le calcul." }, b);
    const ze = e("div", { class: "perso-etats" }, b); ze.dataset.pj = pj.id; dessinerEtats(ze);
    const g1 = e("div", { class: "perso-jets" }, b);
    e("h4", { text: "Attaques et sorts" }, g1);
    const la = e("div", { class: "perso-jets-liste" }, g1);
    k.attaques.forEach(a => {
      const sous = a.type === "sort" ? (a.mode === "attaque" ? `attaque ${signe(a.att.v)}` : a.mode === "sauvegarde" ? `DD ${a.dd.v} (${CAR[a.carJS] ? CAR[a.carJS].ab : "?"})` : "") + (a.groupes.length ? " · " + a.groupes.map(g => `${g.n}d${g.f} ${g.type}`).join(" + ") : "")
        : `${signe(a.att.v)} · ${a.groupes.length ? a.groupes.map(g => `${g.n}d${g.f}`).join(" + ") + (somme(a.bonusDeg) ? signe(somme(a.bonusDeg)) : "") : Math.max(0, somme(a.bonusDeg))} ${a.groupes[0] ? a.groupes[0].type : "contondants"}${a.prof ? "" : " · non maîtrisée"}${a.maitrise ? " · botte " + a.maitrise : ""}`;
      const bt = bouton(la, "", () => ouvrirJet(F, k, pj.id, paramsAttaque(a, k)), "perso-jet-btn");
      e("b", { text: a.nom }, bt); e("small", { text: sous }, bt);
    });
    e("h4", { text: "Tests de compétence" }, g1);
    const lc = e("div", { class: "perso-jets-liste compact" }, g1);
    R.COMPETENCES.forEach(([id, nom, car]) => { const x = k.comp[id]; const bt = bouton(lc, "", () => ouvrirJet(F, k, pj.id, { kind: "test", titre: `Test : ${nom}`, parts: x.parts, car, comp: id }), "perso-jet-btn" + (x.prof ? " maitrise" : "")); e("b", { text: nom }, bt); e("small", { text: signe(x.v) }, bt); });
    e("h4", { text: "Tests de caractéristique et sauvegardes" }, g1);
    const ls = e("div", { class: "perso-jets-liste compact" }, g1);
    R.CARACS.forEach(([id, nom, ab]) => {
      const bt = bouton(ls, "", () => ouvrirJet(F, k, pj.id, { kind: "test", titre: `Test de ${nom}`, parts: [[k.m[id], ab]], car: id }), "perso-jet-btn"); e("b", { text: nom }, bt); e("small", { text: "test " + signe(k.m[id]) }, bt);
      const bs = bouton(ls, "", () => ouvrirJet(F, k, pj.id, { kind: "sauvegarde", titre: `Sauvegarde de ${nom}`, parts: k.sauv[id].parts, car: id }), "perso-jet-btn" + (k.sauv[id].prof ? " maitrise" : "")); e("b", { text: "JS " + ab }, bs); e("small", { text: signe(k.sauv[id].v) }, bs);
    });
    const lo = e("div", { class: "perso-jets-liste compact" }, g1);
    const bi = bouton(lo, "", () => ouvrirJet(F, k, pj.id, { kind: "init", titre: "Initiative", parts: k.init.parts, car: "dex" }), "perso-jet-btn"); e("b", { text: "Initiative" }, bi); e("small", { text: signe(k.init.v) }, bi);
    const bl = bouton(lo, "", () => ouvrirJet(F, k, pj.id, { kind: "libre", titre: "Jet libre (dégâts, soins…)", groupes: [], bonusDeg: [] }), "perso-jet-btn"); e("b", { text: "Jet libre" }, bl); e("small", { text: "plusieurs types de dés" }, bl);
  }
  // ---------- fiche à onglets : jets, sorts, inventaire, fiche complète ----------
  const CLE_ONGLET = "lorecraft-fiche-onglet";
  function ficheAOnglets(c, p, ctx) {
    const F = p.fiche || {}; const k = F.classe ? calculer(F) : null;
    const liste = [["jets", "🎲", "Jets"], ["sorts", "✨", "Sorts"], ["inventaire", "🎒", "Inventaire"], ["memoire", "🧠", "Mémoire"], ["fiche", "📜", "Fiche"]].filter(([id]) => id !== "sorts" || (k && k.sorts));
    if (!k) liste.splice(0, liste.length, ["inventaire", "🎒", "Inventaire"], ["memoire", "🧠", "Mémoire"], ["fiche", "📜", "Fiche"]);
    let actif = localStorage.getItem(CLE_ONGLET) || "jets"; if (!liste.some(x => x[0] === actif)) actif = liste[0][0];
    const nav = e("div", { class: "perso-onglets", role: "tablist" }, c);
    const zone = e("div", { class: "perso-onglet-corps", role: "tabpanel" }, c);
    const dessiner = () => {
      nav.innerHTML = "";
      liste.forEach(([id, ic, lab]) => { const b = bouton(nav, "", () => { actif = id; try { localStorage.setItem(CLE_ONGLET, id); } catch (x) {} dessiner(); }, "perso-onglet"); e("span", { class: "ic", text: ic, "aria-hidden": "true" }, b); e("span", { text: lab }, b); b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(id === actif)); });
      zone.innerHTML = ""; dessinerFiche(zone, p, false, actif, { ...ctx, redessiner: dessiner });
    };
    dessiner();
  }
  // Sauvegarde différée (pour les clics rapides sur les emplacements ou les quantités).
  function sauvegardeur(ctx, F, statut) {
    let minuteur = null;
    return () => {
      if (!ctx || !ctx.ecrire) { if (statut) statut.textContent = "Lecture seule"; return; }
      if (statut) statut.textContent = "Enregistrement…";
      clearTimeout(minuteur);
      minuteur = setTimeout(async () => { try { await ctx.ecrire(F); if (statut) statut.textContent = "Enregistré ✓"; } catch (x) { if (statut) statut.textContent = "Échec de l'enregistrement, réessaie."; } }, 700);
    };
  }

  // ----- Sorts -----
  const NIV_SORT = n => n ? "Niveau " + n : "Sorts mineurs (à volonté)";
  function dessinerSorts(c, F, k, p, ctx) {
    const S = k.sorts; const pacte = (R.CLASSES[F.classe] && R.CLASSES[F.classe].sorts || {}).type === "pacte";
    const st = e("div", { class: "perso-stats" }, c);
    [["DD des sorts", S.dd.v, S.dd.f], ["Attaque de sort", signe(S.att.v), S.att.f], ["Caractéristique", CAR[S.carac].nom, ""]].forEach(([a, v, f]) => { const d = e("div", { class: "perso-tuile", title: f }, st); e("small", { text: a }, d); e("b", { text: v }, d); });
    const statut = e("p", { class: "aide perso-statut", "aria-live": "polite" }, c);
    const sauver = sauvegardeur(ctx, F, statut);
    F.suivi = F.suivi || {}; F.suivi.empl = F.suivi.empl || {};
    const U = F.suivi.empl;
    // Emplacements
    const niveaux = S.empl.map((n, i) => [i + 1, n]).filter(x => x[1]);
    const be = e("section", { class: "perso-empl" }, c);
    if (niveaux.length) {
      e("h3", { text: pacte ? "Emplacements de pacte" : "Emplacements de sorts" }, be);
      e("p", { class: "aide", text: "Touche un emplacement pour le marquer comme utilisé ; touche-le de nouveau pour le récupérer." }, be);
      const dessinerEmpl = () => {
        be.querySelectorAll(".perso-empl-ligne").forEach(x => x.remove());
        niveaux.forEach(([niv, n]) => {
          const used = Math.min(n, Number(U[niv]) || 0);
          const l = e("div", { class: "perso-empl-ligne" }, be);
          e("span", { class: "perso-empl-niv", text: "Niv. " + niv }, l);
          const g = e("div", { class: "perso-empl-pips" }, l);
          for (let j = 0; j < n; j++) {
            const dispo = j >= used;
            const b = bouton(g, "", () => { U[niv] = dispo ? used + 1 : used - 1; dessinerEmpl(); sauver(); }, "perso-pip" + (dispo ? " dispo" : ""));
            b.setAttribute("aria-label", `Niveau ${niv}, emplacement ${j + 1} : ${dispo ? "disponible" : "utilisé"}`);
          }
          e("small", { text: `${n - used} / ${n} disponible${n - used > 1 ? "s" : ""}` }, l);
        });
      };
      dessinerEmpl();
      const r = e("div", { class: "barre" }, be);
      bouton(r, pacte ? "Repos court ou long : tout récupérer" : "Repos long : tout récupérer", () => { Object.keys(U).forEach(x => delete U[x]); dessinerEmpl(); sauver(); }, "btn");
      be._redessiner = dessinerEmpl;
    }
    // Liste
    const tous = (F.mineurs || []).concat(F.sorts || []).map(id => D.sortParId[id]).filter(Boolean);
    if (!tous.length) { e("p", { class: "aide", text: "Aucun sort choisi. Utilise « Modifier / monter de niveau » pour en ajouter." }, c); return; }
    const rech = e("input", { type: "search", class: "perso-recherche", placeholder: `Chercher parmi tes ${tous.length} sorts`, "aria-label": "Chercher un sort" }, c);
    const zl = e("div", { class: "perso-sorts" }, c);
    const attaqueDe = sp => k.attaques.find(a => a.sort && a.sort.id === sp.id);
    const dessinerListe = () => {
      zl.innerHTML = ""; const q = sansAcc(rech.value.trim());
      const l = tous.filter(sp => !q || sansAcc(sp.nom + " " + (sp.trad || "") + " " + (sp.ecole || "")).includes(q));
      if (!l.length) { e("p", { class: "aide", text: "Aucun sort ne correspond." }, zl); return; }
      [...new Set(l.map(x => x.niveau))].sort((a, b) => a - b).forEach(niv => {
        e("h3", { text: NIV_SORT(niv) }, zl);
        l.filter(x => x.niveau === niv).forEach(sp => {
          const d = e("details", { class: "perso-sort" }, zl);
          const sm = e("summary", {}, d);
          const t = e("span", { class: "perso-sort-titre" }, sm); e("b", { text: sp.nom }, t);
          if (sp.concentration) e("span", { class: "badge", text: "C", title: "Concentration" }, t);
          if (sp.rituel) e("span", { class: "badge", text: "R", title: "Rituel" }, t);
          const a = attaqueDe(sp);
          const effet = a ? [a.mode === "attaque" ? `attaque ${signe(a.att.v)}` : a.mode === "sauvegarde" ? `DD ${a.dd.v} ${CAR[a.carJS] ? CAR[a.carJS].ab : ""}` : "", a.groupes.map(g => `${g.n}d${g.f} ${g.type}`).join(" + ")].filter(Boolean).join(" · ") : "";
          e("small", { text: [sp.temps, sp.portee, effet].filter(Boolean).join(" · ") }, sm);
          const corps = e("div", { class: "perso-sort-corps" }, d);
          e("p", { class: "aide", text: [sp.ecole, "Composantes : " + (sp.composantes || "—"), "Durée : " + (sp.duree || "—"), sp.trad && sp.trad !== sp.nom ? sp.trad : ""].filter(Boolean).join(" · ") }, corps);
          e("div", { class: "corps", html: md(sp.desc || "") }, corps);
          if (sp.superieur) e("div", { class: "corps", html: md("**Niveau supérieur.** " + sp.superieur) }, corps);
          const r = e("div", { class: "barre" }, corps);
          if (a) bouton(r, "🎲 Faire le jet", () => ouvrirJet(F, k, p.id, paramsAttaque(a, k)), "btn or");
          if (niv > 0 && niveaux.length) bouton(r, "Lancer : utiliser un emplacement", () => {
            const libre = niveaux.find(([nv, n]) => nv >= niv && (Number(U[nv]) || 0) < n);
            if (!libre) { statut.textContent = `Plus d'emplacement de niveau ${niv} ou plus.`; return; }
            U[libre[0]] = (Number(U[libre[0]]) || 0) + 1; be._redessiner && be._redessiner(); sauver();
            statut.textContent = `${sp.nom} lancé avec un emplacement de niveau ${libre[0]}.`;
          }, "btn");
          if (window.LC_SRD) bouton(r, "Fiche complète", () => LC_SRD.ficheSort(sp), "btn");
        });
      });
    };
    rech.oninput = dessinerListe; dessinerListe();
  }

  // ----- Inventaire -----
  const PIECES = [["pp", "Platine"], ["po", "Or"], ["pe", "Électrum"], ["pa", "Argent"], ["pc", "Cuivre"]];
  const majuscule = t => t ? t[0].toUpperCase() + t.slice(1) : t;
  function objetsDuTexte(txt) {
    const objets = [], pieces = {};
    String(txt || "").split(/,|\s+et\s+/).map(x => x.trim().replace(/\.$/, "")).filter(Boolean).forEach(x => {
      let m = x.match(/^(\d+)\s*(pp|po|pe|pa|pc)$/i);
      if (m) { pieces[m[2].toLowerCase()] = (pieces[m[2].toLowerCase()] || 0) + Number(m[1]); return; }
      m = x.match(/^(\d+)\s+(.+)$/);
      objets.push(m ? { nom: majuscule(m[2]), qte: Number(m[1]) } : { nom: majuscule(x), qte: 1 });
    });
    return { objets, pieces };
  }
  function optionsHistorique(txt) {
    const t = String(txt || ""); const m = t.match(/A\s*:\s*(.*?)\s*\/\s*B\s*:\s*(.*)$/);
    return m ? { A: m[1], B: m[2] } : { A: t };
  }
  function dessinerInventaire(c, F, k, p, ctx) {
    const statut = e("p", { class: "aide perso-statut", "aria-live": "polite" }, c);
    const sauver = sauvegardeur(ctx, F, statut);
    const lecture = !ctx || !ctx.ecrire;
    // Équipé
    const armes = (F.armes || []).map(id => ARMES().find(a => a.id === id)).filter(Boolean);
    if (F.armure || F.bouclier || armes.length) {
      e("h3", { text: "Équipé" }, c);
      const g = e("div", { class: "perso-equipe" }, c);
      if (F.armure) { const d = e("div", { class: "perso-objet-carte" }, g); e("b", { text: NOMS_ARMURES[F.armure] || F.armure }, d); e("small", { text: k ? `Armure · CA ${k.ca.v}` : "Armure" }, d); }
      if (F.bouclier) { const d = e("div", { class: "perso-objet-carte" }, g); e("b", { text: "Bouclier" }, d); e("small", { text: "+2 à la CA" }, d); }
      armes.forEach(a => { const at = k && k.attaques.find(x => x.type === "arme" && x.nom === a.nom); const d = e("div", { class: "perso-objet-carte" }, g); e("b", { text: a.nom }, d); e("small", { text: [at ? "attaque " + signe(at.att.v) : "", a.de + " " + a.type, a.maitrise && (F.maitrises || []).includes(a.id) ? "botte " + a.maitrise : ""].filter(Boolean).join(" · ") }, d); });
    }
    // Sac
    F.inventaire = F.inventaire || { objets: [], pieces: {} };
    const I = F.inventaire; I.objets = I.objets || []; I.pieces = I.pieces || {};
    e("h3", { text: "Mon sac" }, c);
    const bp = e("div", { class: "perso-pieces" }, c);
    PIECES.forEach(([cle, nom]) => {
      const l = e("label", { class: "perso-piece" }, bp); e("small", { text: nom }, l);
      const i = e("input", { type: "number", min: 0, inputmode: "numeric", value: String(Number(I.pieces[cle]) || 0), "aria-label": "Pièces de " + nom.toLowerCase() }, l);
      e("span", { text: cle }, l);
      if (lecture) i.disabled = true;
      i.onchange = () => { I.pieces[cle] = Math.max(0, parseInt(i.value, 10) || 0); i.value = String(I.pieces[cle]); sauver(); };
    });
    const zl = e("div", { class: "perso-objets" }, c);
    const dessinerObjets = () => {
      zl.innerHTML = "";
      if (!I.objets.length) e("p", { class: "aide", text: "Ton sac est vide." }, zl);
      I.objets.forEach((o, idx) => {
        const r = e("div", { class: "perso-objet" }, zl);
        const n = e("input", { type: "text", value: o.nom, "aria-label": "Nom de l'objet" }, r); if (lecture) n.disabled = true;
        n.onchange = () => { o.nom = n.value.trim() || o.nom; sauver(); };
        if (o.equipe) e("span", { class: "badge", text: "équipé" }, r);
        const q = e("div", { class: "perso-qte" }, r);
        const moins = bouton(q, "−", () => { o.qte = (Number(o.qte) || 1) - 1; if (o.qte <= 0) I.objets.splice(idx, 1); dessinerObjets(); sauver(); }, "btn mini"); moins.setAttribute("aria-label", "Retirer un " + o.nom);
        e("b", { text: String(Number(o.qte) || 1) }, q);
        const plus = bouton(q, "+", () => { o.qte = (Number(o.qte) || 1) + 1; dessinerObjets(); sauver(); }, "btn mini"); plus.setAttribute("aria-label", "Ajouter un " + o.nom);
        if (lecture) { moins.disabled = plus.disabled = true; }
      });
    };
    dessinerObjets();
    if (!lecture) {
      const f = e("form", { class: "perso-ajout-objet" }, c);
      const nn = e("input", { type: "text", placeholder: "Nouvel objet", "aria-label": "Nouvel objet", maxlength: 80 }, f);
      const qq = e("input", { type: "number", min: 1, value: "1", inputmode: "numeric", "aria-label": "Quantité" }, f);
      e("button", { class: "btn or", text: "Ajouter" }, f);
      f.onsubmit = ev => { ev.preventDefault(); const nom = nn.value.trim(); if (!nom) return; const ex = I.objets.find(o => sansAcc(o.nom) === sansAcc(nom)); if (ex) ex.qte = (Number(ex.qte) || 1) + (parseInt(qq.value, 10) || 1); else I.objets.push({ id: "o" + Date.now().toString(36), nom, qte: parseInt(qq.value, 10) || 1 }); nn.value = ""; qq.value = "1"; dessinerObjets(); sauver(); };
    }
    // Équipement de départ
    const cb = classeBase(F); const oe = cb && cb.equip.find(x => x[0] === F.equipOption);
    const h = histDe(F); const oh = h && h.equip ? optionsHistorique(h.equip) : null;
    if (oe || oh || F.equipNotes) {
      const d = e("details", { class: "perso-bloc", open: !I.objets.length && !I.importe }, c); e("summary", { text: "Équipement de départ" }, d);
      const b = e("div", { class: "perso-bloc-corps" }, d);
      if (oe) e("p", { text: `Classe (${F.equipOption}) : ${oe[1]}` }, b);
      if (oh) e("p", { text: "Historique : " + h.equip }, b);
      if (F.equipNotes) e("p", { text: "Notes : " + F.equipNotes }, b);
      if (!lecture) {
        let choixH = "A";
        if (oh && oh.B) { const s = e("select", { "aria-label": "Option d'équipement de l'historique" }, b); [["A", "Historique : option A"], ["B", "Historique : option B"]].forEach(([v, t]) => { const o = e("option", { value: v, text: t }, s); }); s.onchange = () => { choixH = s.value; }; }
        bouton(b, I.importe ? "Ajouter de nouveau au sac" : "Mettre cet équipement dans mon sac", () => {
          const sources = [oe && oe[1], oh && oh[choixH]].filter(Boolean).join(", ");
          const r = objetsDuTexte(sources);
          const nomsEquipes = new Set([...armes.map(a => sansAcc(a.nom)), F.armure && sansAcc(NOMS_ARMURES[F.armure] || ""), "bouclier"].filter(Boolean));
          r.objets.forEach(o => { const ex = I.objets.find(x => sansAcc(x.nom) === sansAcc(o.nom)); if (ex) ex.qte = (Number(ex.qte) || 1) + o.qte; else I.objets.push({ id: "o" + Date.now().toString(36) + I.objets.length, nom: o.nom, qte: o.qte, equipe: nomsEquipes.has(sansAcc(o.nom)) || undefined }); });
          Object.entries(r.pieces).forEach(([cle, v]) => { I.pieces[cle] = (Number(I.pieces[cle]) || 0) + v; });
          I.importe = true; sauver(); ctx.redessiner && ctx.redessiner();
        }, "btn or");
      }
    }
    // Groupe
    e("h3", { text: "Inventaire du groupe" }, c);
    e("p", { class: "aide", text: "Géré par le MJ ; mis à jour en direct." }, c);
    const zg = e("div", { class: "perso-groupe" }, c); zg.textContent = "Chargement…";
    if (!ctx || !ctx.campagne) { zg.textContent = "Indisponible."; return; }
    window.claude.use("db").then(db => {
      const abo = db.doc(ctx.campagne + "/etat/inventaire").onSnapshot(d => {
        if (!document.body.contains(zg)) { try { abo && abo(); } catch (x) {} return; }
        const g = d.exists ? d.data() : {}; zg.innerHTML = "";
        const pc = PIECES.filter(([cle]) => Number((g.pieces || {})[cle])).map(([cle]) => `${g.pieces[cle]} ${cle}`);
        e("p", { class: "resume", text: pc.length ? "Bourse commune : " + pc.join(" · ") : "Bourse commune vide." }, zg);
        const ob = g.objets || [];
        if (!ob.length) { e("p", { class: "aide", text: "Aucun objet commun." }, zg); return; }
        const ul = e("ul", { class: "perso-groupe-liste" }, zg);
        ob.forEach(o => { const li = e("li", {}, ul); e("b", { text: `${Number(o.qte) || 1} × ${o.nom}` }, li); if (o.note) e("small", { text: " — " + o.note }, li); });
      }, () => { zg.textContent = "Indisponible."; });
    });
  }
  // ---------- mémoire du personnage et du joueur ----------
  // Document privé …/campagnes/<c>/memoires/<pj> : { personnage: [entrée], joueur: [entrée] }.
  // Entrée : { id, texte, t, auteur: "joueur" | "mj" | "seance", seance? }.
  // Le joueur passe par joueur_lire_memoire / joueur_ecrire_memoire (il ne peut changer que ses entrées) ;
  // le MJ lit et écrit directement (zone privée).
  const MEM_TYPES = [["personnage", "Ce que sait le personnage", "Ce que ton personnage a appris en jeu : lieux, personnes, secrets, indices. Il ne sait que ce qu'il a vécu ou entendu dans l'histoire."], ["joueur", "Ce que le joueur sait (méta)", "Ce que toi, le joueur, sais hors du jeu : règles expliquées, informations entendues à la table que ton personnage ignore. Évite de t'en servir pour faire agir ton personnage."]];
  const nouvelIdMem = () => "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  function accesMemoire(p, ctx) {
    if (ctx && ctx.estJoueur) return { lire: () => rpc("joueur_lire_memoire", { p_code: code(), p_pj: p.id }), ecrire: d => rpc("joueur_ecrire_memoire", { p_code: code(), p_pj: p.id, p_data: d }), mj: false };
    if (ctx && ctx.campagne) { const ch = ctx.campagne + "/memoires/" + p.id; return { lire: async () => { const d = await (await window.claude.use("db")).doc(ch).get(); return d.exists ? d.data() : {}; }, ecrire: async d => (await window.claude.use("db")).doc(ch).set({ ...d, pj: p.id, maj: Date.now() }), mj: true }; }
    return null;
  }
  async function ajouterMemoire(campagne, pjId, quoi, texte, auteur, extra) {
    const db = await window.claude.use("db"); const ch = campagne + "/memoires/" + pjId;
    const d = await db.doc(ch).get(); const M = d.exists ? d.data() : {};
    const l = Array.isArray(M[quoi]) ? M[quoi] : [];
    l.push({ id: nouvelIdMem(), texte, t: Date.now(), auteur: auteur || "mj", ...(extra || {}) });
    await db.doc(ch).set({ ...M, [quoi]: l, pj: pjId, maj: Date.now() });
  }
  const sourceMem = x => x.auteur === "mj" ? "Ajouté par le MJ" : x.auteur === "seance" ? "Séance" + (x.seance ? " du " + x.seance : "") : "";
  async function dessinerMemoire(c, p, ctx) {
    const acc = accesMemoire(p, ctx);
    if (!acc) { e("p", { class: "aide", text: "Mémoire indisponible ici." }, c); return; }
    const statut = e("p", { class: "aide perso-statut", "aria-live": "polite" }, c); statut.textContent = "Chargement…";
    let M;
    try { M = await acc.lire() || {}; } catch (x) { statut.textContent = "Mémoire indisponible (connexion ?)."; return; }
    statut.textContent = "";
    MEM_TYPES.forEach(([cle]) => { if (!Array.isArray(M[cle])) M[cle] = []; });
    const peutModifier = x => acc.mj || (x.auteur || "joueur") === "joueur";
    const sauver = async () => { statut.textContent = "Enregistrement…"; try { await acc.ecrire({ personnage: M.personnage, joueur: M.joueur }); statut.textContent = "Enregistré ✓"; } catch (x) { statut.textContent = "Échec de l'enregistrement, réessaie."; } };
    if (!acc.mj) e("p", { class: "aide", text: "Privé : seuls toi et le MJ voyez cette mémoire." }, c);
    else e("p", { class: "aide", text: "Le joueur voit cette mémoire. Ce que tu ajoutes ici, il ne peut pas l'effacer." }, c);
    const rech = e("input", { type: "search", class: "perso-recherche", placeholder: "Chercher dans la mémoire", "aria-label": "Chercher dans la mémoire" }, c);
    const zones = [];
    MEM_TYPES.forEach(([cle, titre, aide]) => {
      const s = e("section", { class: "perso-memoire " + cle }, c);
      const h = e("h3", {}, s); h.textContent = cle === "personnage" ? `Ce que sait ${p.nom || "le personnage"}` : (acc.mj ? `Ce que sait ${p.joueur || "le joueur"} (méta)` : "Ce que je sais (méta)");
      e("p", { class: "aide", text: acc.mj ? (cle === "personnage" ? "Ce que le personnage a appris en jeu. Il ne sait que ce qu'il a vécu ou entendu dans l'histoire." : "Ce que le joueur sait hors du jeu et que son personnage ignore.") : aide }, s);
      const l = e("div", { class: "perso-mem-liste" }, s);
      const f = e("form", { class: "perso-mem-ajout" }, s);
      const ta = e("textarea", { rows: "2", maxlength: 2000, placeholder: cle === "personnage" ? "Ex. : Le prêtre Aldo cache une clé sous l'autel." : "Ex. : Le MJ a dit que la cloche est un objet maudit, mais mon personnage l'ignore.", "aria-label": "Nouvelle entrée : " + titre }, f);
      e("button", { class: "btn or", text: "Ajouter" }, f);
      f.onsubmit = ev => { ev.preventDefault(); const t = ta.value.trim(); if (!t) return; M[cle].push({ id: nouvelIdMem(), texte: t, t: Date.now(), auteur: acc.mj ? "mj" : "joueur" }); ta.value = ""; dessinerListes(); sauver(); };
      zones.push([cle, l]);
    });
    function dessinerListes() {
      const q = sansAcc(rech.value.trim());
      zones.forEach(([cle, l]) => {
        l.innerHTML = "";
        const items = M[cle].filter(x => !q || sansAcc(x.texte).includes(q)).sort((a, b) => (b.t || 0) - (a.t || 0));
        if (!items.length) { e("p", { class: "aide", text: q ? "Rien ne correspond." : "Rien pour l'instant." }, l); return; }
        items.forEach(x => {
          const d = e("div", { class: "perso-mem" + (x.auteur && x.auteur !== "joueur" ? " externe" : "") }, l);
          const tx = e("div", { class: "perso-mem-texte", html: md(x.texte) }, d);
          const pied = e("div", { class: "perso-mem-pied" }, d);
          e("small", { text: [x.t ? new Date(x.t).toLocaleDateString("fr-CA", { dateStyle: "medium" }) : "", sourceMem(x)].filter(Boolean).join(" · ") }, pied);
          if (peutModifier(x)) {
            bouton(pied, "Modifier", () => {
              tx.innerHTML = ""; const ed = e("textarea", { rows: "3", "aria-label": "Modifier l'entrée" }, tx); ed.value = x.texte; ed.focus();
              const r = e("div", { class: "barre" }, tx);
              bouton(r, "Enregistrer", () => { const v = ed.value.trim(); if (v) { x.texte = v; sauver(); } dessinerListes(); }, "btn or mini");
              bouton(r, "Annuler", () => dessinerListes(), "btn mini");
            }, "btn mini");
            const sup = bouton(pied, "Supprimer", () => { if (sup.dataset.c !== "1") { sup.dataset.c = "1"; sup.textContent = "Confirmer"; return; } M[cle] = M[cle].filter(y => y !== x); dessinerListes(); sauver(); }, "btn mini");
          }
        });
      });
    }
    rech.oninput = dessinerListes; dessinerListes();
  }
  // Vue MJ, page Campagne : la mémoire de tous les personnages.
  async function sectionMemoires(parent, campagne, pjs) {
    const s = e("section", { class: "perso-memoires-mj" }, parent);
    e("h2", { text: "Mémoire des personnages" }, s);
    e("p", { class: "aide", text: "Ce que chaque personnage sait en jeu, et ce que chaque joueur sait hors du jeu. Chaque joueur voit seulement sa propre mémoire." }, s);
    if (!pjs.length) { e("p", { class: "aide", text: "Aucun personnage joueur." }, s); return; }
    const db = await window.claude.use("db");
    const f = e("form", { class: "perso-mem-ajout mj" }, s);
    const qui = e("select", { "aria-label": "Personnage" }, f); e("option", { value: "*", text: "Tous les personnages" }, qui); pjs.forEach(p => e("option", { value: p.id, text: p.nom }, qui));
    const quoi = e("select", { "aria-label": "Type de mémoire" }, f); [["personnage", "Le personnage sait"], ["joueur", "Le joueur sait (méta)"]].forEach(([v, t]) => e("option", { value: v, text: t }, quoi));
    const ta = e("textarea", { rows: "2", maxlength: 2000, placeholder: "Ce qu'ils apprennent", "aria-label": "Nouvelle entrée de mémoire" }, f);
    e("button", { class: "btn or", text: "Ajouter" }, f);
    const l = e("div", { class: "perso-memoires-grille" }, s);
    const dessiner = async () => {
      l.textContent = "Chargement…";
      const docs = await Promise.all(pjs.map(p => db.doc(campagne + "/memoires/" + p.id).get().then(d => d.exists ? d.data() : {}).catch(() => ({}))));
      l.textContent = "";
      pjs.forEach((p, i) => {
        const M = docs[i]; const np = (M.personnage || []).length, nj = (M.joueur || []).length;
        const d = e("details", { class: "perso-bloc" }, l);
        e("summary", { text: `${p.nom}${p.joueur ? " (" + p.joueur + ")" : ""} · ${np} connaissance${np > 1 ? "s" : ""} · ${nj} en méta` }, d);
        const b = e("div", { class: "perso-bloc-corps" }, d);
        dessinerMemoire(b, p, { campagne });
      });
    };
    f.onsubmit = async ev => {
      ev.preventDefault(); const t = ta.value.trim(); if (!t) return;
      const cibles = qui.value === "*" ? pjs.map(p => p.id) : [qui.value];
      for (const id of cibles) await ajouterMemoire(campagne, id, quoi.value, t, "mj");
      ta.value = ""; dessiner();
    };
    dessiner();
  }
  // ---------- côté MJ ----------
  async function ficheModal(p, chemin) {
    document.querySelectorAll(".lc-sort-fond.perso-modal").forEach(x => x.remove());
    const fond = e("div", { class: "lc-sort-fond perso-modal" }, document.body);
    const box = e("div", { class: "lc-sort", role: "dialog", "aria-modal": "true", "aria-label": p.nom || "Personnage" }, fond);
    const x = bouton(box, "×", () => fond.remove(), "btn mini lc-sort-fermer"); x.setAttribute("aria-label", "Fermer");
    fond.addEventListener("click", ev => { if (ev.target === fond) fond.remove(); });
    const c = e("div", {}, box); c.textContent = "Chargement…";
    try { await chargerMJ(); } catch (er) {}
    c.textContent = "";
    const camp = chemin ? chemin.replace(/\/pj\/[^/]+$/, "") : null;
    ficheAOnglets(c, p, { ecrire: chemin ? async F => { await (await window.claude.use("db")).doc(chemin).set({ fiche: F, maj: Date.now() }, { merge: true }); p.fiche = F; } : null, campagne: camp });
  }
  async function sectionInvitations(parent, campagne) {
    const s = e("section", { class: "perso-invit" }, parent);
    e("h3", { text: "Joueurs invités" }, s);
    e("p", { class: "aide", text: "Seul le DM de la campagne invite des joueurs. Chaque joueur reçoit un lien personnel et secret ; en l'ouvrant, il se connecte avec Google et l'invitation est liée à son compte (le lien ne marche plus pour personne d'autre). Associe ici les personnages que tu as créés toi-même." }, s);
    const dmLigne = e("p", { class: "perso-dm" }, s);
    const l = e("div", {}, s);
    const c = await LORECRAFT.sb();
    const db = await window.claude.use("db");
    const dessiner = async () => {
      l.textContent = "Chargement…";
      const role = await LORECRAFT.dmCampagne(campagne).catch(() => null);
      dmLigne.textContent = "🎲 DM de la campagne : " + (role ? (role.dm === LORECRAFT.monId() ? "toi" + (role.dm_courriel ? " (" + role.dm_courriel + ")" : "") : role.dm_courriel || "un autre compte") : "non défini");
      const [{ data, error }, pjs] = await Promise.all([
        c.from("joueurs").select("id,code,nom,cree,courriel,user_id,lie_le").eq("campagne", campagne).order("cree"),
        db.collection(campagne + "/pj").get().then(sn => sn.docs.map(d => ({ id: d.id, ...d.data() }))).catch(() => [])
      ]);
      l.textContent = "";
      if (error) { e("p", { class: "aide", text: "Liste indisponible (connecte-toi comme MJ)." }, l); return; }
      if (!data.length) e("p", { class: "aide", text: "Aucun joueur invité pour l'instant." }, l);
      const ids = new Set(data.map(j => j.id));
      const libres = pjs.filter(p => !p.joueurId || !ids.has(p.joueurId));
      const associer = async (p, j) => {
        try { await db.doc(campagne + "/pj/" + p.id).set(j ? { joueurId: j.id, joueur: j.nom } : { joueurId: "", joueur: "" }, { merge: true }); signaler(j ? `${p.nom || "Personnage"} → ${j.nom}` : "Personnage détaché"); }
        catch (x) { alert("Association impossible : " + (x.message || x)); }
        dessiner();
      };
      data.forEach(j => {
        const lien = location.origin + location.pathname + "#perso=" + j.code;
        const bloc = e("div", { class: "perso-invite-bloc" }, l);
        const r = e("div", { class: "perso-invite" }, bloc);
        e("b", { text: j.nom }, r);
        if (j.user_id) {
          e("span", { class: "badge", style: "margin:0", title: "Lié le " + (j.lie_le ? new Date(j.lie_le).toLocaleDateString("fr-CA") : "?"), text: "✓ " + (j.courriel || "Google") }, r);
          const dl = bouton(r, "Délier", async () => {
            if (dl.dataset.c !== "1") { dl.dataset.c = "1"; dl.textContent = "Confirmer"; return; }
            const { error: er } = await c.from("joueurs").update({ user_id: null, courriel: null, lie_le: null }).eq("id", j.id);
            if (er) alert("Impossible : " + er.message); dessiner();
          }, "btn mini"); dl.title = "Le joueur pourra lier un autre compte Google avec son lien";
          if (!role || role.dm !== j.user_id) {
            const nd = bouton(r, "Nommer DM", async () => {
              if (nd.dataset.c !== "1") { nd.dataset.c = "1"; nd.textContent = `Confirmer : ${j.nom} devient DM`; return; }
              try { await LORECRAFT.passerDM(campagne, j.id); } catch (x) { alert("Passation impossible : " + (x.message || x)); dessiner(); return; }
              alert(`${j.nom} est maintenant le DM de cette campagne. Tu en deviens joueur.`); setTimeout(() => location.reload(), 2200);
            }, "btn mini"); nd.title = "Donner ton rôle de DM à ce joueur : tu deviens joueur de la campagne";
          }
        } else e("span", { class: "aide", text: "pas encore lié à Google" }, r);
        const ent = e("input", { type: "text", readonly: true, value: lien, "aria-label": "Lien de " + j.nom }, r); ent.onfocus = () => ent.select();
        bouton(r, navigator.share ? "Partager" : "Copier", async () => {
          try { if (navigator.share) await navigator.share({ title: "Lorecraft : ton lien joueur", text: `Lien personnel de ${j.nom} pour créer ton personnage`, url: lien }); else { await navigator.clipboard.writeText(lien); signaler("Lien copié"); } } catch (x) {}
        }, "btn mini");
        const sup = bouton(r, "Retirer", async () => {
          if (sup.dataset.c !== "1") { sup.dataset.c = "1"; sup.textContent = "Confirmer"; return; }
          await c.from("joueurs").delete().eq("id", j.id); dessiner();
        }, "btn mini");
        // Personnages du joueur
        const pr = e("div", { class: "perso-invite-pj" }, bloc);
        const siens = pjs.filter(p => p.joueurId === j.id);
        if (!siens.length) e("span", { class: "aide", text: "Aucun personnage" }, pr);
        siens.forEach(p => { const x = bouton(pr, (p.nom || "Sans nom") + " ×", () => associer(p, null), "puce"); x.setAttribute("aria-label", `Détacher ${p.nom || "ce personnage"} de ${j.nom}`); });
        if (libres.length) {
          const se = e("select", { class: "mini", "aria-label": "Associer un personnage à " + j.nom }, pr);
          e("option", { value: "", text: "+ Associer un personnage" }, se);
          libres.forEach(p => e("option", { value: p.id, text: p.nom || "Sans nom" }, se));
          se.onchange = () => { const p = libres.find(x => x.id === se.value); if (p) associer(p, j); };
        }
      });
    };
    const f = e("form", { class: "rangee" }, s);
    const i = e("input", { type: "text", placeholder: "Prénom du joueur", "aria-label": "Prénom du joueur", maxlength: 60, style: "flex:1;min-width:0" }, f);
    e("button", { class: "btn or", text: "+ Inviter" }, f);
    f.onsubmit = async ev => { ev.preventDefault(); const nom = i.value.trim(); if (!nom) return; const { error } = await c.from("joueurs").insert({ campagne, nom }); if (error) { alert("Invitation impossible : " + error.message); return; } i.value = ""; dessiner(); };
    dessiner();
  }

  window.LC_PERSO = { afficher, ficheModal, sectionInvitations, sectionMemoires, ajouterMemoire, calculer, code };
})();
