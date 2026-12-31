// Lorecraft : atelier de villes en 10 étapes (méthode par couches, « effet domino »).
// Chaque étape découle des précédentes ; les règles sont vérifiées par l'app (clichés, liens de cause à effet, champs jouables).
// La fiche est privée : document secrets/<univers>~ville~<article> = { univers, villePour, ville, maj }.
// Seul le texte public de l'article (taille, flux, quartiers, ambiance) est visible des joueurs.
(function () {
  "use strict";

  // ---------- la méthode ----------
  const T3 = [0, 1, 2];
  const PARAMS = [
    ["nom", "Nom de la ville", "Ex. : Val-d'Ombres"],
    ["taille", "Taille ou population", "Ex. : 15 000 habitants"],
    ["ambiance", "Ambiance, niveau de magie ou de technologie", "Ex. : low-fantasy, magie omniprésente"],
    ["geo", "Particularité géographique ou contrainte majeure", "Ex. : bâtie sur une faille, ville verticale"],
    ["ton", "Tonalité recherchée", "Ex. : intrigue politique, survie, enquête urbaine"]
  ];
  // champ : [clé, libellé, question]
  const ETAPES = [
    { id: "eau", titre: "Goutte d'eau", sous: "Logistique et flux", champs: [
      ["eau", "Eau", "D'où vient-elle, qui l'apporte, qui en manque ?"], ["nourriture", "Nourriture", "Produite où, livrée comment, stockée par qui ?"],
      ["dechets", "Déchets", "Où vont-ils, et qui en vit ?"], ["flux1", "Premier grand flux", "Route, canal, ascenseur ou quai qui structure la carte"],
      ["flux2", "Deuxième grand flux", "Un autre trajet, qui doit croiser le premier"], ["friction", "Zone de friction", "Là où les deux flux se croisent : qui se gêne, à quelle heure ?"]] },
    { id: "magie", titre: "Empreinte magique ou technologique", sous: "Contre-mesures", champs: [
      ["defenses", "Défenses concrètes", "Ex. : anti-téléportation, serments, fer froid, brouilleurs"], ["metier", "Métier ordinaire qui s'est adapté", "Quel geste de tous les jours a changé ?"]] },
    { id: "quartiers", titre: "Les 3 quartiers clés", sous: "Trois couches chacun", liste: "Quartier", champs: [
      ["nom", "Nom", "Un nom propre au lieu, pas « le quartier marchand »"], ["fonction", "Fonction ordinaire", "Ce qu'on y produit ou entretient vraiment"],
      ["regle", "Règle locale implicite", "Ce que tout le monde sait sans que ce soit écrit"], ["tension", "Tension de voisinage", "Un conflit quotidien concret entre deux groupes"]] },
    { id: "temoin", titre: "Le fil rouge", sous: "Un immeuble ou une rue témoin", champs: [
      ["nom", "Immeuble ou rue", "Un lieu ordinaire : buanderie, grenier, bureau d'embauche…"], ["rdc", "Rez-de-chaussée (public)", "Qui entre, pour quoi faire ?"],
      ["etages", "Étages (privé)", "Qui y habite, avec quel souci ?"], ["cache", "Sous-sols ou toits (caché)", "Ce qui s'y fait sans être dit"]] },
    { id: "factions", titre: "Dette politique", sous: "3 factions en mouvement", liste: "Faction", champs: [
      ["nom", "Nom", "Nom de la faction"], ["controle", "Ce qu'elle contrôle", "Une ressource, un passage, un savoir"],
      ["doit", "Ce qu'elle doit", "Quoi, et à qui ?"], ["craint", "Ce qu'elle craint de perdre", "Si le statu quo se brise"]] },
    { id: "ombre", titre: "Écosystème des ruelles", sous: "Micro-économie de l'ombre", champs: [
      ["acte", "Qui commet l'acte ou fournit les outils", "Un métier, un lieu, un tarif"], ["blanchit", "Qui transforme ou blanchit le butin", "Sous quelle couverture ?"],
      ["protection", "Protection ou impôt de rue", "Ce qui remplace la garde dans un secteur négligé"]] },
    { id: "sejour", titre: "Temps et séjour", sous: "Rythme en jeu", champs: [
      ["heure", "Première heure", "Douane, péage, quarantaine, grève : ce qui accueille les PJ"], ["source1", "Première source d'information", "Qui, où, et ce qu'elle sait"],
      ["prix1", "Son prix", "Argent, faveur ou risque légal"], ["source2", "Deuxième source d'information", "Qui, où, et ce qu'elle sait"], ["prix2", "Son prix (deuxième source)", "Argent, faveur ou risque légal"]] },
    { id: "reperes", titre: "Repères sensoriels", sous: "Pour improviser vite", liste: "Quartier", champs: [
      ["odeur", "Odeur dominante", "Ce qu'on sent en arrivant"], ["bruit", "Bruit de fond", "Ce qu'on entend sans y penser"], ["vue", "Contrainte visuelle", "Ce qui gêne ou coupe la vue"]] },
    { id: "poursuite", titre: "Bouleversement en 3 temps", sous: "Fuite ou embuscade", champs: [
      ["scene", "La scène", "Qui poursuit qui, et où ?"], ["goulot", "Goulot d'étranglement", "Lié à une règle locale de l'étape 3"],
      ["raccourci", "Raccourci à risque", "Ce qu'on gagne, ce qu'on risque"], ["temoin", "Témoin gênant", "Qui a tout vu, et ce qu'il veut"]] },
    { id: "horloge", titre: "Horloge hors champ", sous: "Si les PJ s'absentent deux semaines", champs: [
      ["un", "Première évolution", "Ce qui arrive sans eux, et ce qu'ils verront au retour"], ["deux", "Deuxième évolution", "De préférence chez une autre faction"]] }
  ];
  const REGLES = [
    ["Zéro cliché", "Pas de « quartier pauvre » ou de « bas-fonds » sans fonction économique précise."],
    ["Effet domino", "Chaque étape découle des précédentes, et on écrit pourquoi."],
    ["Au ras du sol", "Des buanderies, des greniers et des cuisines avant le palais et la cathédrale."],
    ["Prêt à jouer", "Chaque élément donne un coût, une contrainte, un témoin ou un conflit."]
  ];

  // ---------- données ----------
  const vide = () => {
    const v = { param: {}, ebauche: "", domino: {} };
    PARAMS.forEach(([k]) => v.param[k] = "");
    ETAPES.forEach(e => { const f = () => Object.fromEntries(e.champs.map(c => [c[0], ""])); v[e.id] = e.liste ? T3.map(f) : f(); });
    return v;
  };
  const txt = x => typeof x === "string" ? x.trim() : typeof x === "number" ? String(x) : Array.isArray(x) ? x.map(txt).filter(Boolean).join(" ; ") : "";
  // Ne garde que les champs connus, en texte : une réponse d'IA ou une vieille fiche ne peut rien ajouter d'autre.
  function normaliser(src, base) {
    const v = base ? JSON.parse(JSON.stringify(base)) : vide(); const s = src && typeof src === "object" ? src : {};
    const prendre = (dest, o, cles) => { if (o && typeof o === "object") cles.forEach(k => { const x = txt(o[k]); if (x) dest[k] = x; }); };
    prendre(v.param, s.param, PARAMS.map(p => p[0]));
    if (txt(s.ebauche)) v.ebauche = txt(s.ebauche);
    prendre(v.domino, s.domino, ETAPES.slice(1).map(e => e.id));
    ETAPES.forEach(e => { const cles = e.champs.map(c => c[0]); if (e.liste) T3.forEach(i => prendre(v[e.id][i], (Array.isArray(s[e.id]) ? s[e.id] : [])[i], cles)); else prendre(v[e.id], s[e.id], cles); });
    return v;
  }
  function lireObjet(t) {
    const a = t.indexOf("{"), b = t.lastIndexOf("}"); if (a < 0 || b <= a) return null;
    const j = t.slice(a, b + 1);
    for (const x of [j, j.replace(/,\s*([}\]])/g, "$1")]) { try { const o = JSON.parse(x); if (o && typeof o === "object") return o; } catch (e) {} }
    return null;
  }
  const lireReponse = t => { const o = lireObjet(t); return o && ETAPES.some(e => o[e.id]) ? o : null; };
  const valeurs = (v, e) => (e.liste ? v[e.id].flatMap(x => e.champs.map(c => x[c[0]])) : e.champs.map(c => v[e.id][c[0]]));
  const avance = (v, e) => { const l = valeurs(v, e); return { n: l.filter(Boolean).length, total: l.length }; };
  const complete = (v, e) => { const a = avance(v, e); return a.n === a.total && (e === ETAPES[0] || !!v.domino[e.id]); };

  // ---------- vérification des règles ----------
  const CLICHE = /^(le |la |les |l'|the )?(quartier |ville |cite |zone |secteur )?(des |du |de la |de l'|de |aux? )?(pauvres?|riches?|marchands?|marchande|commercant|commerces?|nobles?|noblesse|artisans?|artisanal|portuaire|port|docks?|temples?|religieux|bas-fonds|bas fonds|taudis|bidonville|vieille ville|haute|basse|haute ville|basse ville|centre|centre-ville|market|slums?|poor district|noble district|merchant district|market district|old town)$/;
  const nomEtape = i => `${i + 1}. ${tr(ETAPES[i].titre)}`;
  function verifier(v) {
    const r = [];
    v.quartiers.forEach(q => { if (q.nom && CLICHE.test(sansAccent(q.nom).trim())) r.push({ e: 2, t: `« ${q.nom} » est un nom générique : donne-lui une identité propre.` }); });
    ETAPES.forEach((e, i) => {
      const a = avance(v, e);
      if (a.n < a.total) r.push({ e: i, t: a.n ? `Champs encore vides : ${a.total - a.n}.` : "Étape encore vide." });
      if (i && a.n && !v.domino[e.id]) r.push({ e: i, t: "Effet domino manquant : de quoi cette étape découle-t-elle ?" });
    });
    return r;
  }

  // ---------- invites pour Claude ou Gemini ----------
  function contexte() {
    const poids = { lieux: 0, peuples: 1, factions: 1 };
    const l = Object.values(ART).filter(a => a.resume && a.cat !== "textes" && !/^regle-/.test(a.id)).sort((a, b) => (poids[a.cat] ?? 2) - (poids[b.cat] ?? 2)).map(a => `- ${a.nom} : ${a.resume}`);
    let s = ""; for (const x of l) { if (s.length + x.length > 6000) break; s += x + "\n"; }
    return `Univers : ${nomUnivers()}.` + (s ? `\nExtraits du wiki (reste cohérent avec eux) :\n${s}` : "");
  }
  const langue = () => LANGUE === "en" ? "Write everything in English." : "Écris en français, mais garde en anglais les noms des règles de D&D (sorts, conditions, saving throw, DC).";
  const paramsTexte = v => PARAMS.map(([k, lab]) => `- ${lab} : ${v.param[k] || "à proposer"}`).join("\n");
  const ENTETE = v => `Tu es concepteur de mondes et maître de jeu expert (D&D 5e). Conçois une ville crédible, vivante et jouable tout de suite, par couches qui découlent les unes des autres (effet domino).\n\n${contexte()}\n\nParamètres de la ville :\n${paramsTexte(v)}\n\nRègles strictes :\n${REGLES.map(([a, b], i) => `${i + 1}. ${a} : ${b}`).join("\n")}\n`;
  const inviteEbauche = v => `${ENTETE(v)}\nPour l'instant, propose seulement une ébauche de 5 lignes : la logistique et les deux grands flux (étape 1), l'empreinte magique ou technologique (étape 2) et les trois factions avec leurs dettes (étape 5). Je veux valider le concept et le ton avant la suite. ${langue()}`;
  function inviteComplete(v) {
    const forme = { param: { nom: "nom de la ville", taille: "…" } };
    ETAPES.forEach(e => { const o = Object.fromEntries(e.champs.map(c => [c[0], `${c[1]} : ${c[2]}`])); forme[e.id] = e.liste ? [o, "… (3 éléments en tout" + (e.id === "reperes" ? ", dans le même ordre que les quartiers)" : ")")] : o; });
    forme.domino = Object.fromEntries(ETAPES.slice(1).map((e, i) => [e.id, `ce qui, dans ${i ? `les étapes 1 à ${i + 1}` : "l'étape 1"}, cause l'étape ${i + 2} (${e.titre}), en une phrase`]));
    const deja = {}; ETAPES.forEach(e => { if (avance(v, e).n) deja[e.id] = v[e.id]; });
    return `${ENTETE(v)}${v.ebauche ? `\nÉbauche validée, à respecter :\n${v.ebauche}\n` : ""}${Object.keys(deja).length ? `\nDéjà écrit, à garder tel quel et à compléter :\n${JSON.stringify(deja)}\n` : ""}\nRemplis les 10 étapes. Chaque valeur est un texte d'une à trois phrases courtes, concret, avec des noms propres et des prix quand c'est utile. ${langue()}\n\nRéponds uniquement avec un objet JSON valide, sans commentaire, avec exactement ces clés :\n${JSON.stringify(forme, null, 1)}`;
  }

  async function copier(t, p, msg) {
    try { await navigator.clipboard.writeText(t); LC_UI.toast(msg || "Invite copiée : colle-la dans Claude ou Gemini."); }
    catch (e) { const z = el("textarea", { rows: 8, readonly: true, "aria-label": "Invite à copier" }, p); z.value = t; z.focus(); z.select(); LC_UI.toast("Copie automatique impossible : copie le texte sélectionné."); }
  }

  // ---------- lecture et écriture ----------
  const FICHES = {};
  const chemin = id => `secrets/${uid}~ville~${id}`;
  async function charger(id, frais) {
    const c = uid + "~" + id; if (!frais && FICHES[c] !== undefined) return FICHES[c];
    const d = await db.doc(chemin(id)).get(); const x = d.exists ? d.data() : null;
    return FICHES[c] = x && x.ville ? normaliser(x.ville) : null;
  }
  const cleBrouillon = id => `lorecraft-ville-${uid}-${id || "nouvelle"}`;
  const point = s => /[.!?…]$/.test(s) ? s : s + ".";
  // Texte de l'article : seulement ce qu'un voyageur verrait. Aucun secret, aucune dette, aucune horloge.
  function textePublic(v) {
    const L = [], en = LANGUE === "en"; const flux = [v.eau.flux1, v.eau.flux2].filter(Boolean);
    if (flux.length) L.push(en ? "## Getting around" : "## Circuler en ville", flux.map(f => "- " + f.replace(/\n+/g, " ")).join("\n"));
    const q = v.quartiers.map((x, i) => {
      if (!x.nom) return ""; const r = v.reperes[i], sens = [[en ? "Smell" : "Odeur", r.odeur], [en ? "Sound" : "Bruit", r.bruit], [en ? "Sight" : "Vue", r.vue]].filter(y => y[1]).map(y => `${y[0]} : ${y[1]}`).join(" · ");
      return `- **${x.nom}.** ${x.fonction ? point(x.fonction.replace(/\n+/g, " ")) : ""}${sens ? ` *${sens.replace(/\n+/g, " ")}*` : ""}`;
    }).filter(Boolean);
    if (q.length) L.push(en ? "## Districts" : "## Quartiers", q.join("\n"));
    return L.join("\n\n");
  }
  const idLibre = n => { const s = slug(n); let id = s, k = 2; while (ART[id]) id = s + "-" + k++; return id; };
  const cat = c => CATS[c] ? c : catIds[0];
  async function enregistrer(id, v, publier) {
    const n = v.param.nom, nouveau = !id;
    if (nouveau) id = idLibre(n);
    const a = ART[id], corps = publier && !(a && (a.corps || "").trim()) ? textePublic(v) : "";
    // La fiche privée d'abord : si elle échoue, aucun article vide ne reste derrière.
    const ok = await sauver(() => db.doc(chemin(id)).set({ univers: uid, villePour: id, ville: v, maj: Date.now() }), "Ville enregistrée");
    if (!ok) return null;
    FICHES[uid + "~" + id] = v;
    if (nouveau || corps) {
      const d = nouveau ? { nom: n, cat: cat("lieux"), trad: "", resume: [v.param.taille, v.param.geo].filter(Boolean).map(point).join(" "), corps, tags: ["ville"], champs: v.param.taille ? { population: v.param.taille } : {} } : { ...sansIdArt(a), corps };
      if (!(await sauver(() => db.collection(CH("articles")).doc(id).set(d), "Ville enregistrée"))) return null;
      if (!nouveau) archiver(a);
      ART[id] = { id, ...d }; noterModif(id, d.nom, nouveau ? "créé" : "modifié");
    }
    return id;
  }
  // Un article par quartier et par faction, relié à la ville ; ce qui est sensible va dans les notes secrètes.
  async function creerArticles(id, v) {
    const liens = []; let n = 0; const vus = new Set([id]);
    const un = async (nom, d, notes, rel) => {
      if (!nom) return; let x = trouverArticle(nom);
      if (!x) {
        x = idLibre(nom); const data = { nom, trad: "", corps: "", tags: [], ...d };
        if (!(await sauver(() => db.collection(CH("articles")).doc(x).set(data), ""))) throw new Error("refus");
        ART[x] = { id: x, ...data }; if (notes) await ecrireSecrets(x, {}, notes); n++;
      }
      if (vus.has(x)) return; vus.add(x);
      if (!LIENS.some(l => (l.de === x && l.vers === id) || (l.de === id && l.vers === x))) liens.push({ de: x, vers: id, rel });
    };
    const notes = l => l.filter(y => y[1]).map(([k, t]) => `**${k}.** ${t}`).join("\n\n");
    try {
      for (const q of v.quartiers) await un(q.nom, { cat: cat("lieux"), resume: q.fonction, champs: { region: id } }, notes([["Règle locale", q.regle], ["Tension", q.tension]]), "quartier de");
      for (const f of v.factions) await un(f.nom, { cat: cat("factions"), resume: "", champs: { siege: id } }, notes([["Contrôle", f.controle], ["Doit", f.doit], ["Craint", f.craint]]), "faction de");
    } catch (e) { return; }
    if (liens.length) await ecrireLiens([...LIENS, ...liens]);
    LC_UI.toast(n ? `Articles créés : ${n}` : "Tous les articles existent déjà.");
  }

  // ---------- affichage dans l'article ----------
  const ORDRE = ["sejour", "reperes", "poursuite", "quartiers", "eau", "magie", "temoin", "factions", "ombre", "horloge"];
  function rendreEtape(p, v, e, ouvert) {
    if (!avance(v, e).n) return;
    const d = el("details", { class: "lc-ville-bloc", open: ouvert }, p);
    const s = el("summary", {}, d); el("b", { text: e.titre }, s); el("small", { text: e.sous }, s);
    const puce = (ul, lab, t) => { if (!t) return; const li = el("li", {}, ul); if (lab) el("b", { text: lab }, li); el("div", { class: "corps", html: md(t) }, li); };
    if (e.id === "reperes") {
      const t = el("table", {}, el("div", { class: "lc-ville-table" }, d)), h = el("tr", {}, el("thead", {}, t)); ["Quartier", "Odeur", "Bruit", "Vue"].forEach(x => el("th", { text: x, scope: "col" }, h));
      const b = el("tbody", {}, t); v.reperes.forEach((r, i) => { const l = el("tr", {}, b); el("th", { scope: "row", "data-brut": "", text: v.quartiers[i].nom || String(i + 1) }, l); [r.odeur, r.bruit, r.vue].forEach(x => el("td", { class: "corps", html: enLigne(x) }, l)); });
    } else if (e.liste) v[e.id].forEach(x => { if (!Object.values(x).some(Boolean)) return; el("h4", { "data-brut": "", text: x.nom || "?" }, d); const ul = el("ul", {}, d); e.champs.slice(1).forEach(c => puce(ul, c[1], x[c[0]])); });
    else { const ul = el("ul", {}, d); e.champs.forEach(c => puce(ul, c[1], v[e.id][c[0]])); }
    if (v.domino[e.id]) { const x = el("p", { class: "lc-ville-domino" }, d); el("b", { text: "Effet domino" }, x); el("span", { class: "corps", html: enLigne(v.domino[e.id]) }, x); }
  }
  async function section(id, p) {
    if (!db || !voirSecrets() || !ART[id] || ART[id].cat !== "lieux") return;
    const z = el("div", {}, p); let v; try { v = await charger(id); } catch (e) { return; }
    if (!v || !z.isConnected) return;
    z.className = "notes-mj lc-ville"; el("h3", { text: "🏙 Fiche de ville (MJ seulement)" }, z);
    ORDRE.forEach((k, i) => rendreEtape(z, v, ETAPES.find(e => e.id === k), i < 2));
    if (!peutEcrire) return;
    const b = el("div", { class: "barre" }, z);
    el("button", { class: "btn mini", type: "button", text: "Modifier la fiche de ville" }, b).onclick = () => ouvrir(id);
    const c = el("button", { class: "btn mini", type: "button", text: "Créer les articles des quartiers et factions" }, b);
    c.onclick = async () => {
      if (!(await LC_UI.confirmer("Un article par quartier et par faction, relié à la ville. Le nom des quartiers et des factions, ainsi que la fonction des quartiers, seront visibles des joueurs ; règles, tensions et dettes iront dans tes notes secrètes. Les articles qui existent déjà ne changent pas.", { titre: "Créer les articles ?", oui: "Créer" }))) return;
      c.disabled = true; await creerArticles(id, v); c.disabled = false;
    };
  }
  function bouton(p, a) { if (a.cat !== "lieux") return; el("button", { class: "btn ecriture", type: "button", text: "🏙 Fiche de ville" }, p).onclick = () => ouvrir(a.id); }

  // ---------- atelier ----------
  async function ouvrir(id) {
    if (!peutEcrire || !db || document.querySelector(".lc-ville-fond")) return;
    id = id || null; const univ = uid, cle = cleBrouillon(id);
    let garde = null; if (id) { try { garde = await charger(id, true); } catch (e) { etat("La fiche de ville n'a pas pu être lue.", true); return; } }
    const br = lire(cle, null); let v = normaliser(br || garde || {}); if (id && !v.param.nom) v.param.nom = ART[id].nom;
    let page = 0, publier = true, minuteur = 0;       // page 0 = départ, 1 à 10 = étapes, 11 = vérification
    const noter = () => { clearTimeout(minuteur); minuteur = setTimeout(() => ecrire(cle, v), 300); };
    const fond = el("div", { class: "lc-ville-fond" }, document.body), d = el("div", { class: "lc-ville-atelier", role: "dialog", "aria-modal": "true", "aria-label": "Atelier de ville" }, fond);
    const avant = document.activeElement;
    const fermer = () => { clearTimeout(minuteur); if (br || JSON.stringify(v) !== depart) ecrire(cle, v); document.removeEventListener("keydown", clavier); fond.remove(); if (avant && avant.focus) avant.focus(); };
    const clavier = ev => { if (ev.key === "Escape" && !document.querySelector(".lc-dialogue-fond")) fermer(); };
    const depart = JSON.stringify(v); document.addEventListener("keydown", clavier);
    const tete = el("div", { class: "lc-ville-tete" }, d), h = el("h2", { text: "🏙 Atelier de ville" }, tete);
    h.tabIndex = -1;
    el("button", { class: "btn", type: "button", text: "Fermer", title: "Ton brouillon reste sur cet appareil" }, tete).onclick = fermer;
    const nav = el("div", { class: "lc-ville-pas", role: "group", "aria-label": "Étapes" }, d), c = el("div", { class: "lc-ville-page" }, d), pied = el("div", { class: "lc-ville-pied" }, d);

    const saisie = (p, lab, aide, val, poser, lignes) => {
      const l = el("label", {}, p); el("span", { text: lab }, l);
      const i = lignes ? el("textarea", { rows: lignes, placeholder: aide }, l) : el("input", { type: "text", placeholder: aide }, l);
      i.value = val || ""; i.oninput = () => { poser(i.value.trim()); noter(); pas(); }; return i;
    };
    function pas() {
      if (!nav.children.length) for (let i = 0; i < 12; i++) el("button", { type: "button", text: i === 0 ? "Départ" : i === 11 ? "Vérifier" : String(i) }, nav).onclick = () => aller(i);
      [...nav.children].forEach((b, i) => {
        if (i === page) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
        if (i && i < 11) { const e = ETAPES[i - 1], ok = complete(v, e); b.classList.toggle("fait", ok); b.setAttribute("aria-label", `${nomEtape(i - 1)}${ok ? " ✓" : ""}`); b.title = tr(e.titre); }
      });
    }
    function aller(i) { page = i; dessiner(); c.scrollTop = 0; h.focus({ preventScroll: true }); const b = nav.children[i]; nav.scrollLeft = b.offsetLeft - nav.clientWidth / 2 + b.offsetWidth / 2; }
    function pageDepart() {
      el("p", { class: "aide", text: "Dix étapes, chacune causée par les précédentes. Remplis-les à la main, ou fais-les écrire par Claude ou Gemini puis colle la réponse ici." }, c);
      const f = el("div", { class: "formulaire" }, c); PARAMS.forEach(([k, lab, aide]) => saisie(f, lab, aide, v.param[k], x => v.param[k] = x));
      el("h3", { text: "Les 4 règles" }, c); const ul = el("ul", { class: "lc-ville-regles" }, c);
      REGLES.forEach(([a, b]) => { const li = el("li", {}, ul); el("b", { text: a }, li); el("span", { text: b }, li); });
      el("h3", { text: "Avec Claude ou Gemini" }, c);
      const g = el("div", { class: "formulaire" }, c);
      el("p", { class: "aide", text: "1. Demande une ébauche de 5 lignes pour valider le ton." }, g);
      el("button", { class: "btn", type: "button", text: "📋 Copier l'invite de l'ébauche" }, g).onclick = () => copier(inviteEbauche(v), g);
      saisie(g, "Ébauche validée", "Colle ici l'ébauche qui te plaît, corrigée au besoin", v.ebauche, x => v.ebauche = x, 4);
      el("p", { class: "aide", text: "2. Demande ensuite la ville complète, puis colle la réponse." }, g);
      el("button", { class: "btn", type: "button", text: "📋 Copier l'invite de la ville complète" }, g).onclick = () => copier(inviteComplete(v), g);
      const l = el("label", {}, g); el("span", { text: "Réponse de l'IA" }, l); const r = el("textarea", { rows: 4, placeholder: "Colle ici toute la réponse" }, l);
      el("button", { class: "btn or", type: "button", text: "Remplir les 10 étapes" }, g).onclick = async () => {
        const o = lireReponse(r.value); if (!o) { LC_UI.toast("Réponse illisible : il faut tout le bloc entre { et }.", { erreur: true }); return; }
        if (ETAPES.some(e => avance(v, e).n) && !(await LC_UI.confirmer("La réponse remplacera ce qui est déjà écrit dans les étapes qu'elle contient.", { titre: "Remplacer ?", oui: "Remplacer" }))) return;
        const nom = v.param.nom; v = normaliser(o, v); if (nom) v.param.nom = nom; ecrire(cle, v); aller(11);
      };
    }
    function pageEtape(i) {
      const e = ETAPES[i]; el("h3", { text: nomEtape(i) }, c); el("p", { class: "aide", text: e.sous }, c);
      if (i) {
        const rap = el("details", { class: "lc-ville-rappel" }, c); el("summary", { text: "Revoir les étapes précédentes" }, rap); let rempli = false;
        ETAPES.slice(0, i).forEach(x => { if (avance(v, x).n) { rempli = true; rendreEtape(rap, v, x, false); } });
        if (!rempli) el("p", { class: "aide", text: "Rien d'écrit pour l'instant." }, rap);
        saisie(el("div", { class: "formulaire lc-ville-cause" }, c), "Effet domino", "Cette étape découle de quoi ? Ex. : parce que l'eau arrive la nuit…", v.domino[e.id], x => v.domino[e.id] = x, 2);
      }
      const bloc = (o, p) => e.champs.forEach(([k, lab, aide]) => saisie(p, lab, aide, o[k], x => o[k] = x, k === "nom" ? 0 : 2));
      if (e.liste) v[e.id].forEach((o, j) => { const s = el("fieldset", { class: "formulaire" }, c), nom = e.id === "reperes" && v.quartiers[j].nom; el("legend", nom ? { text: nom, "data-brut": "" } : { text: `${tr(e.liste)} ${j + 1}` }, s); bloc(o, s); });
      else bloc(v[e.id], el("div", { class: "formulaire" }, c));
    }
    function pageVerifier() {
      el("h3", { text: "Vérifier" }, c); const pb = verifier(v);
      el("p", { class: "aide", text: pb.length ? "Rien n'est bloquant : tu peux enregistrer et compléter plus tard." : "Les 10 étapes sont complètes et reliées. La ville est prête à jouer." }, c);
      const ul = el("ul", { class: "lc-ville-alertes" }, c);
      pb.forEach(x => { const li = el("li", {}, ul); el("button", { class: "btn mini", type: "button", text: nomEtape(x.e) }, li).onclick = () => aller(x.e + 1); el("span", { text: x.t }, li); });
      if (!(id && (ART[id].corps || "").trim())) {
        const l = el("label", { class: "lc-ville-coche" }, c), k = el("input", { type: "checkbox" }, l); k.checked = publier; k.onchange = () => { publier = k.checked; ap.hidden = !publier; };
        el("span", { text: "Écrire aussi l'article du wiki, visible des joueurs" }, l);
        const ap = el("details", { class: "lc-ville-rappel" }, c); ap.hidden = !publier; el("summary", { text: "Voir ce que les joueurs liront" }, ap); el("div", { class: "corps", html: md(textePublic(v)) }, ap);
      }
      el("p", { class: "aide", text: "Tout le reste (règles, dettes, ruelles, poursuite, horloge) reste privé." }, c);
    }
    async function finir(b) {
      if (uid !== univ) { etat("Tu as changé d'univers : rouvre l'atelier.", true); return; }
      if (!v.param.nom) { LC_UI.toast("Donne d'abord un nom à la ville.", { erreur: true }); aller(0); return; }
      let cible = id; const ex = !id && trouverArticle(v.param.nom);
      if (ex) {
        if (ART[ex].cat !== "lieux") { LC_UI.toast("Un article d'une autre catégorie porte déjà ce nom : choisis-en un autre.", { erreur: true }); return; }
        let deja; try { deja = await charger(ex, true); } catch (e) { etat("La fiche de ville n'a pas pu être lue.", true); return; }
        if (!(await LC_UI.confirmer(deja ? "Ce lieu a déjà une fiche de ville : elle sera remplacée." : "La fiche sera ajoutée à cet article. Son texte actuel ne change pas.", { titre: `« ${ART[ex].nom} » existe déjà`, oui: deja ? "Remplacer" : "Ajouter", danger: !!deja }))) return;
        cible = ex;
      }
      b.disabled = true; const r = await enregistrer(cible, v, publier); b.disabled = false; if (!r) return;
      clearTimeout(minuteur); document.removeEventListener("keydown", clavier); fond.remove(); try { localStorage.removeItem(cle); } catch (e) {}
      if (location.hash === "#a-" + r) afficherWiki(); else location.hash = "#a-" + r;
    }
    function dessiner() {
      c.innerHTML = ""; pied.innerHTML = ""; pas();
      if (!page) pageDepart(); else if (page === 11) pageVerifier(); else pageEtape(page - 1);
      if (page) el("button", { class: "btn", type: "button", text: "← Précédent" }, pied).onclick = () => aller(page - 1);
      const g = el("button", { class: "btn" + (page === 11 ? " or" : ""), type: "button", text: "Enregistrer la ville" }, pied); g.onclick = () => finir(g);
      if (page < 11) el("button", { class: "btn or", type: "button", text: "Suivant →" }, pied).onclick = () => aller(page + 1);
    }
    dessiner(); h.focus();
    if (br) LC_UI.toast("Brouillon repris.", { action: "Repartir à zéro", onAction: () => { if (!fond.isConnected) return; v = normaliser(garde || {}); if (id && !v.param.nom) v.param.nom = ART[id].nom; try { localStorage.removeItem(cle); } catch (e) {} aller(0); } });
  }

  // ---------- anglais ----------
  Object.assign(DICT_EN, {
    "+ Nouvelle ville": "+ New city", "Ville": "City", "🏙 Fiche de ville": "🏙 City sheet", "🏙 Fiche de ville (MJ seulement)": "🏙 City sheet (GM only)", "🏙 Atelier de ville": "🏙 City workshop", "Atelier de ville": "City workshop",
    
    "Étapes": "Steps", "Départ": "Start", "Vérifier": "Check", "Fermer": "Close", "← Précédent": "← Previous", "Suivant →": "Next →", "Enregistrer la ville": "Save city", "Ville enregistrée": "City saved",
    "Nom de la ville": "City name", "Taille ou population": "Size or population", "Ambiance, niveau de magie ou de technologie": "Mood, level of magic or technology", "Particularité géographique ou contrainte majeure": "Geographic feature or major constraint", "Tonalité recherchée": "Tone",
    "Goutte d'eau": "Drop of water", "Logistique et flux": "Logistics and flows", "Eau": "Water", "Nourriture": "Food", "Déchets": "Waste", "Premier grand flux": "First main flow", "Deuxième grand flux": "Second main flow", "Zone de friction": "Friction point",
    "Empreinte magique ou technologique": "Magical or technological footprint", "Contre-mesures": "Countermeasures", "Défenses concrètes": "Concrete defenses", "Métier ordinaire qui s'est adapté": "Ordinary trade that adapted",
    "Les 3 quartiers clés": "The 3 key districts", "Trois couches chacun": "Three layers each", "Quartier": "District", "Fonction ordinaire": "Everyday function", "Règle locale implicite": "Unwritten local rule", "Tension de voisinage": "Neighborhood tension",
    "Le fil rouge": "The common thread", "Un immeuble ou une rue témoin": "One telling building or street", "Immeuble ou rue": "Building or street", "Rez-de-chaussée (public)": "Ground floor (public)", "Étages (privé)": "Upper floors (private)", "Sous-sols ou toits (caché)": "Cellars or roofs (hidden)",
    "Dette politique": "Political debt", "3 factions en mouvement": "3 factions in motion", "Faction": "Faction", "Ce qu'elle contrôle": "What it controls", "Ce qu'elle doit": "What it owes", "Ce qu'elle craint de perdre": "What it fears losing",
    "Écosystème des ruelles": "Back-alley ecosystem", "Micro-économie de l'ombre": "Shadow micro-economy", "Qui commet l'acte ou fournit les outils": "Who does the deed or supplies the tools", "Qui transforme ou blanchit le butin": "Who reworks or launders the loot", "Protection ou impôt de rue": "Protection or street tax",
    "Temps et séjour": "Time and stay", "Rythme en jeu": "Pacing at the table", "Première heure": "First hour", "Première source d'information": "First information source", "Son prix": "Its price", "Deuxième source d'information": "Second information source", "Son prix (deuxième source)": "Its price (second source)",
    "Repères sensoriels": "Sensory cues", "Pour improviser vite": "For quick improvisation", "Odeur dominante": "Dominant smell", "Bruit de fond": "Background noise", "Contrainte visuelle": "Visual constraint", "Odeur": "Smell", "Bruit": "Sound", "Vue": "Sight",
    "Bouleversement en 3 temps": "Upheaval in 3 beats", "Fuite ou embuscade": "Chase or ambush", "La scène": "The scene", "Goulot d'étranglement": "Bottleneck", "Raccourci à risque": "Risky shortcut", "Témoin gênant": "Awkward witness",
    "Horloge hors champ": "Offscreen clock", "Si les PJ s'absentent deux semaines": "If the PCs leave for two weeks", "Première évolution": "First development", "Deuxième évolution": "Second development",
    "Les 4 règles": "The 4 rules", "Zéro cliché": "No clichés", "Effet domino": "Domino effect", "Au ras du sol": "Street level", "Prêt à jouer": "Ready to play",
    "Avec Claude ou Gemini": "With Claude or Gemini", "📋 Copier l'invite de l'ébauche": "📋 Copy the outline prompt", "Ébauche validée": "Approved outline", "📋 Copier l'invite de la ville complète": "📋 Copy the full city prompt", "Réponse de l'IA": "AI response", "Colle ici toute la réponse": "Paste the whole response here", "Remplir les 10 étapes": "Fill in the 10 steps",
    "Dix étapes, chacune causée par les précédentes. Remplis-les à la main, ou fais-les écrire par Claude ou Gemini puis colle la réponse ici.": "Ten steps, each caused by the ones before. Fill them in by hand, or have Claude or Gemini write them and paste the response here.",
    "1. Demande une ébauche de 5 lignes pour valider le ton.": "1. Ask for a 5-line outline to approve the tone.", "2. Demande ensuite la ville complète, puis colle la réponse.": "2. Then ask for the full city and paste the response.",
    "Revoir les étapes précédentes": "Review the previous steps", "Rien d'écrit pour l'instant.": "Nothing written yet.", "Étape encore vide.": "Step still empty.", "Effet domino manquant : de quoi cette étape découle-t-elle ?": "Missing domino effect: what causes this step?",
    "Rien n'est bloquant : tu peux enregistrer et compléter plus tard.": "Nothing is blocking: you can save and finish later.", "Les 10 étapes sont complètes et reliées. La ville est prête à jouer.": "All 10 steps are complete and connected. The city is ready to play.",
    "Écrire aussi l'article du wiki, visible des joueurs": "Also write the wiki article, visible to players", "Voir ce que les joueurs liront": "See what players will read", "Tout le reste (règles, dettes, ruelles, poursuite, horloge) reste privé.": "Everything else (rules, debts, alleys, chase, clock) stays private.",
    "Modifier la fiche de ville": "Edit city sheet", "Créer les articles des quartiers et factions": "Create district and faction articles", "Brouillon repris.": "Draft restored.", "Repartir à zéro": "Start over"
  });

  document.getElementById("nouvelle-ville").onclick = () => ouvrir();
  window.LC_VILLE = { ouvrir, section, bouton, charger, outils: { txt, contexte, langue, lireObjet, copier, idLibre }, _test: { normaliser, lireReponse, verifier, textePublic, inviteComplete, ETAPES } };
})();
