// Lorecraft : salle des cartes.
// Le MJ partage des cartes du monde avec une campagne et peint un brouillard de guerre à trois niveaux :
//   0 = inexploré (rien n'est visible), 1 = exploré (relief, routes, villes, mais pas les unités),
//   2 = sous observation (les unités présentes sont visibles).
// Il place des unités (armées, patrouilles, navires…) et leurs déplacements ; une unité « repérée par les
// éclaireurs » reste visible à sa dernière position connue, même hors de la zone observée.
//
// Données :
//   <campagne>/salle-mj/<carte>  (zone privée, MJ seulement) : { partagee, etat, unites, reperesMasques }
//   <campagne>/salle/<carte>     (lisible par les joueurs)  : uniquement ce que les joueurs ont le droit de voir.
// La version joueurs est recalculée par l'app du MJ à chaque modification, et supprimée si la carte n'est plus partagée.
(function () {
  "use strict";
  const e = (tag, attrs, parent) => el(tag, attrs || {}, parent);
  const btn = (parent, texte, fn, cls = "btn") => { const b = el("button", { class: cls, type: "button", text: texte }, parent); b.onclick = fn; return b; };
  const db = () => window.claude.use("db");
  const NS = "http://www.w3.org/2000/svg";
  const COLS = 80; // largeur de la grille du brouillard, en cases
  const TYPES = [["armee", "⚔️", "Armée"], ["cavalerie", "🐎", "Cavalerie"], ["patrouille", "👣", "Patrouille, éclaireurs"], ["navire", "⛵", "Navire, flotte"], ["volant", "🦅", "Unité volante"], ["creature", "🐉", "Créature"], ["caravane", "🛒", "Caravane, convoi"], ["camp", "⛺", "Campement"], ["inconnu", "❓", "Inconnu"]];
  const ICONE = Object.fromEntries(TYPES.map(([k, i]) => [k, i]));
  const NOM_TYPE = Object.fromEntries(TYPES.map(([k, , n]) => [k, n]));
  const CAMPS = { allie: ["Allié", "#4caf50"], ennemi: ["Ennemi", "#e5484d"], neutre: ["Neutre", "#e9b949"], inconnu: ["Inconnu", "#9aa3b5"] };
  const couleurCamp = c => (CAMPS[c] || CAMPS.inconnu)[1];
  const dateCourte = t => t ? new Date(t).toLocaleString("fr-CA", { dateStyle: "medium", timeStyle: "short" }) : "";
  const nid = () => "u-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  // ---------- grille du brouillard ----------
  const grille = c => { const cols = COLS, rows = Math.max(1, Math.round(COLS * (c.h || 1) / (c.w || 1))); return { cols, rows }; };
  const etatVide = g => "0".repeat(g.cols * g.rows);
  function normaliser(et, g) { const n = g.cols * g.rows; et = String(et || ""); return et.length === n ? et : (et + etatVide(g)).slice(0, n); }
  function niveau(et, g, x, y) {
    const i = Math.floor(x * g.cols), j = Math.floor(y * g.rows);
    if (i < 0 || j < 0 || i >= g.cols || j >= g.rows) return 0;
    return +et[j * g.cols + i] || 0;
  }
  // Peint un disque de rayon r (en cases) autour du point (x, y) normalisé ; renvoie le nouvel état.
  function peindre(et, g, x, y, r, val) {
    const a = et.split(""), ci = x * g.cols, cj = y * g.rows, v = String(val);
    for (let j = Math.max(0, Math.floor(cj - r)); j <= Math.min(g.rows - 1, Math.ceil(cj + r)); j++)
      for (let i = Math.max(0, Math.floor(ci - r)); i <= Math.min(g.cols - 1, Math.ceil(ci + r)); i++)
        if (Math.hypot(i + .5 - ci, j + .5 - cj) <= r + .35) a[j * g.cols + i] = v;
    return a.join("");
  }
  function compter(et) { let n0 = 0, n1 = 0, n2 = 0; for (const ch of et) ch === "2" ? n2++ : ch === "1" ? n1++ : n0++; return { n0, n1, n2 }; }

  // Ce que les joueurs ont le droit de voir.
  function projection(carte, P, ctx) {
    const g = grille(carte), et = normaliser(P.etat, g), masques = new Set(P.reperesMasques || []);
    const reperes = (carte.reperes || []).filter(r => !masques.has(r.id) && niveau(et, g, r.x, r.y) >= 1).map(r => {
      const a = r.article && ctx.article ? ctx.article(r.article) : null;
      return { id: r.id, x: r.x, y: r.y, nom: ctx.nomRepere ? ctx.nomRepere(r) : (r.label || "Lieu"), couleur: ctx.couleurRepere ? ctx.couleurRepere(r) : "#ebe8f4", resume: a && a.resume ? String(a.resume).slice(0, 600) : "" };
    });
    const unites = (P.unites || []).filter(u => niveau(et, g, u.x, u.y) === 2 || u.reperee).map(u => {
      const observee = niveau(et, g, u.x, u.y) === 2;
      return { id: u.id, nom: u.nomJoueurs || u.nom || NOM_TYPE[u.type] || "Unité", type: u.type || "inconnu", camp: u.camp || "inconnu", x: u.x, y: u.y, effectif: u.effectifVisible ? (u.effectif || "") : "", trajet: (u.trajet || []).slice(-8), observee, vuLe: observee ? null : (u.vuLe || null) };
    });
    return { partagee: true, nom: carte.nom || "Carte", image: carte.image, w: carte.w, h: carte.h, cols: g.cols, rows: g.rows, etat: et, reperes, unites, maj: Date.now() };
  }

  // ---------- visionneuse (pan, zoom, brouillard, marques) ----------
  function visionneuse(parent, carte, opts) {
    const scene = e("div", { class: "salle-scene" }, parent);
    const monde = e("div", { class: "salle-monde", style: `width:${carte.w}px;height:${carte.h}px` }, scene);
    e("img", { src: LORECRAFT.blobUrl(carte.image), alt: carte.nom || "Carte", draggable: "false" }, monde);
    const cv = e("canvas", { class: "salle-brouillard" }, monde);
    const svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "salle-traces"); svg.setAttribute("viewBox", `0 0 ${carte.w} ${carte.h}`); svg.setAttribute("preserveAspectRatio", "none"); monde.appendChild(svg);
    const marques = e("div", { class: "salle-marques" }, monde);
    const z = e("div", { class: "zoom" }, scene);
    btn(z, "+", () => zoomer(1.3), "").setAttribute("aria-label", "Zoomer");
    btn(z, "−", () => zoomer(1 / 1.3), "").setAttribute("aria-label", "Dézoomer");
    btn(z, "⤢", () => cadrer(), "").setAttribute("aria-label", "Recadrer");
    const vue = { x: 0, y: 0, s: 1 };
    function appliquer() { monde.style.transform = `translate(${vue.x}px,${vue.y}px) scale(${vue.s})`; monde.style.setProperty("--inv", 1 / vue.s); }
    function cadrer() {
      const W = scene.clientWidth, H = scene.clientHeight, k = opts.cadre ? opts.cadre() : null;
      if (k && k.w > 0 && k.h > 0) { vue.s = Math.min(W / (k.w * carte.w), H / (k.h * carte.h)) || 1; vue.x = W / 2 - (k.x + k.w / 2) * carte.w * vue.s; vue.y = H / 2 - (k.y + k.h / 2) * carte.h * vue.s; }
      else { vue.s = Math.min(W / carte.w, H / carte.h) || 1; vue.x = (W - carte.w * vue.s) / 2; vue.y = (H - carte.h * vue.s) / 2; }
      appliquer();
    }
    // Partie de la carte visible à l'écran, en coordonnées normalisées.
    function cadreVisible() {
      const W = scene.clientWidth, H = scene.clientHeight;
      const x0 = Math.max(0, -vue.x / vue.s / carte.w), y0 = Math.max(0, -vue.y / vue.s / carte.h);
      const x1 = Math.min(1, (W - vue.x) / vue.s / carte.w), y1 = Math.min(1, (H - vue.y) / vue.s / carte.h);
      return { x: x0, y: y0, w: Math.max(.01, x1 - x0), h: Math.max(.01, y1 - y0) };
    }
    function zoomer(f, cx, cy) {
      const r = scene.getBoundingClientRect(); if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
      const ns = Math.min(10, Math.max(0.03, vue.s * f)), k = ns / vue.s;
      vue.x = cx - (cx - vue.x) * k; vue.y = cy - (cy - vue.y) * k; vue.s = ns; appliquer();
    }
    const versCarte = ev => { const b = scene.getBoundingClientRect(); return { x: (ev.clientX - b.left - vue.x) / vue.s / carte.w, y: (ev.clientY - b.top - vue.y) / vue.s / carte.h }; };
    const doigts = new Map(); let tire = null, pince = null, bouge = false, peint = false;
    scene.addEventListener("pointerdown", ev => {
      if (ev.target.closest(".zoom, .salle-marque")) return;
      scene.setPointerCapture(ev.pointerId); doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (doigts.size === 1) {
        bouge = false; tire = { x: ev.clientX, y: ev.clientY, vx: vue.x, vy: vue.y };
        peint = !!(opts.pinceau && opts.pinceau());
        if (peint) opts.peindre(versCarte(ev), true);
      }
      if (doigts.size === 2) { const [a, b] = [...doigts.values()]; pince = { d: Math.hypot(a.x - b.x, a.y - b.y), s: vue.s }; bouge = true; if (peint) { peint = false; opts.peindre(null, false); } }
    });
    scene.addEventListener("pointermove", ev => {
      if (!doigts.has(ev.pointerId)) return; doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (doigts.size === 2 && pince) { const [a, b] = [...doigts.values()], r = scene.getBoundingClientRect(); zoomer((pince.s * Math.hypot(a.x - b.x, a.y - b.y) / pince.d) / vue.s, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); return; }
      if (peint) { opts.peindre(versCarte(ev), false); return; }
      if (tire) { const dx = ev.clientX - tire.x, dy = ev.clientY - tire.y; if (Math.abs(dx) + Math.abs(dy) > 5) bouge = true; if (bouge) { vue.x = tire.vx + dx; vue.y = tire.vy + dy; appliquer(); scene.classList.add("glisse"); } }
    });
    const fin = ev => {
      if (!doigts.has(ev.pointerId)) return; doigts.delete(ev.pointerId);
      if (doigts.size < 2) pince = null;
      if (doigts.size === 0) {
        scene.classList.remove("glisse");
        if (peint) { peint = false; opts.peindre(null, false); }
        else if (tire && !bouge && ev.type === "pointerup" && opts.toucher) { const p = versCarte(ev); if (p.x >= 0 && p.y >= 0 && p.x <= 1 && p.y <= 1) opts.toucher(p); }
        tire = null;
      }
    };
    scene.addEventListener("pointerup", fin); scene.addEventListener("pointercancel", fin);
    scene.addEventListener("wheel", ev => { ev.preventDefault(); const r = scene.getBoundingClientRect(); zoomer(ev.deltaY < 0 ? 1.15 : 1 / 1.15, ev.clientX - r.left, ev.clientY - r.top); }, { passive: false });
    requestAnimationFrame(cadrer);
    return { scene, monde, cv, svg, marques, cadrer, appliquer, vue, cadreVisible };
  }

  // Dessine le brouillard. alphas = [inexploré, exploré, observé] (0 à 255).
  function dessinerBrouillard(cv, carte, et, g, alphas) {
    const k = Math.min(1, 2048 / Math.max(carte.w, carte.h)), W = Math.max(1, Math.round(carte.w * k)), H = Math.max(1, Math.round(carte.h * k));
    if (cv.width !== W) cv.width = W; if (cv.height !== H) cv.height = H;
    // Petite image d'une case par pixel, avec une bordure d'une case qui recopie le bord :
    // le flou ne laisse ainsi pas de liseré clair au bord de la carte.
    const PC = g.cols + 2, PR = g.rows + 2;
    const p = document.createElement("canvas"); p.width = PC; p.height = PR;
    const pc = p.getContext("2d"), im = pc.createImageData(PC, PR);
    for (let j = 0; j < PR; j++) for (let i = 0; i < PC; i++) {
      const si = Math.min(g.cols - 1, Math.max(0, i - 1)), sj = Math.min(g.rows - 1, Math.max(0, j - 1));
      const v = +et[sj * g.cols + si] || 0, k = (j * PC + i) * 4;
      im.data[k] = 10; im.data[k + 1] = 11; im.data[k + 2] = 22; im.data[k + 3] = alphas[v];
    }
    pc.putImageData(im, 0, 0);
    const c = cv.getContext("2d"); c.clearRect(0, 0, W, H);
    const cw = W / g.cols, ch = H / g.rows;
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
    try { c.filter = `blur(${Math.max(1, Math.min(cw, ch) * .45)}px)`; } catch (x) {}
    c.drawImage(p, -cw, -ch, W + 2 * cw, H + 2 * ch);
    try { c.filter = "none"; } catch (x) {}
  }

  function dessinerTraces(svg, carte, unites) {
    svg.innerHTML = "";
    const defs = document.createElementNS(NS, "defs"); svg.appendChild(defs);
    unites.forEach(u => {
      const pts = [...(u.trajet || []), { x: u.x, y: u.y }]; if (pts.length < 2) return;
      const id = "fl-" + u.id, col = couleurCamp(u.camp);
      const m = document.createElementNS(NS, "marker"); m.setAttribute("id", id); m.setAttribute("viewBox", "0 0 10 10"); m.setAttribute("refX", "8"); m.setAttribute("refY", "5"); m.setAttribute("markerWidth", "5"); m.setAttribute("markerHeight", "5"); m.setAttribute("orient", "auto-start-reverse");
      const pa = document.createElementNS(NS, "path"); pa.setAttribute("d", "M0,0 L10,5 L0,10 z"); pa.setAttribute("fill", col); m.appendChild(pa); defs.appendChild(m);
      const pl = document.createElementNS(NS, "polyline");
      pl.setAttribute("points", pts.map(p => `${p.x * carte.w},${p.y * carte.h}`).join(" "));
      pl.setAttribute("stroke", col); pl.setAttribute("marker-end", `url(#${id})`); pl.setAttribute("class", "salle-trajet");
      svg.appendChild(pl);
    });
  }

  function marqueUnite(parent, u, mj, choisie, onclick) {
    const b = e("button", { class: "salle-marque salle-unite" + (choisie ? " choisie" : "") + (u.vuLe ? " ancienne" : "") + (mj && !u.visible ? " cachee" : ""), type: "button", style: `left:${u.x * 100}%;top:${u.y * 100}%;--c:${couleurCamp(u.camp)}`, "aria-label": u.nom }, parent);
    e("i", { text: ICONE[u.type] || "❓" }, b);
    e("span", { text: u.nom + (u.effectif ? " · " + u.effectif : "") }, b);
    b.onclick = ev => { ev.stopPropagation(); onclick(u); };
    return b;
  }
  function marqueLieu(parent, r, masque, onclick) {
    const b = e("button", { class: "salle-marque salle-lieu" + (masque ? " cachee" : ""), type: "button", style: `left:${r.x * 100}%;top:${r.y * 100}%;--c:${r.couleur || "#ebe8f4"}`, "aria-label": r.nom }, parent);
    e("i", {}, b); e("span", { text: r.nom }, b);
    b.onclick = ev => { ev.stopPropagation(); onclick(r); };
    return b;
  }
  function fiche(parent, titre, lignes, actions) {
    parent.innerHTML = ""; parent.hidden = false;
    btn(parent, "×", () => { parent.hidden = true; }, "btn mini salle-fiche-fermer").setAttribute("aria-label", "Fermer");
    e("b", { text: titre }, parent);
    lignes.filter(Boolean).forEach(l => typeof l === "string" ? e("p", { text: l }, parent) : parent.appendChild(l));
    if (actions) actions(parent);
  }

  // =====================================================================
  // MJ : section dans la page Campagne
  // =====================================================================
  async function sectionMJ(parent, ctx) {
    const s = e("section", { class: "seances salle-section" }, parent);
    e("h2", { text: "🗺 Salle des cartes" }, s);
    e("p", { class: "aide", text: "Partage des cartes du monde avec cette campagne. Tu peins ce que le groupe a exploré (relief et lieux visibles) et ce qui est sous observation (les unités y sont visibles). Une unité repérée par des éclaireurs reste visible à sa dernière position connue." }, s);
    let cs = [];
    try { cs = await ctx.cartes(); } catch (x) {}
    if (!cs.length) { e("p", { class: "aide", text: "Aucune carte du monde dans cet univers : importe-en une dans l'onglet Carte." }, s); return; }
    const l = e("div", { class: "seances-liste" }, s); l.textContent = "Chargement…";
    const base = await db();
    const etats = await Promise.all(cs.map(c => base.doc(`${ctx.campagne}/salle-mj/${c.id}`).get().then(x => x.exists ? x.data() : null).catch(() => null)));
    l.textContent = "";
    cs.forEach((c, i) => {
      const P = etats[i] || {}, g = grille(c), n = compter(normaliser(P.etat, g)), tot = g.cols * g.rows;
      const f = e("div", { class: "seance" }, l);
      const t = e("div", {}, f);
      e("b", { text: c.nom || "Carte" }, t);
      e("small", { text: ` · ${P.partagee ? "partagée avec les joueurs" : "non partagée"} · ${Math.round((n.n1 + n.n2) / tot * 100)} % explorée · ${(P.unites || []).length} unité${(P.unites || []).length > 1 ? "s" : ""}` }, t);
      const a = e("div", { class: "barre" }, f);
      btn(a, "Ouvrir", () => editeur(c, ctx, () => { s.remove(); sectionMJ(parent, ctx); }), "btn or");
    });
  }

  // =====================================================================
  // MJ : éditeur plein écran
  // =====================================================================
  async function editeur(carte, ctx, apresFermeture) {
    const base = await db();
    const cheminMJ = `${ctx.campagne}/salle-mj/${carte.id}`, cheminJ = `${ctx.campagne}/salle/${carte.id}`;
    const g = grille(carte);
    let P = {};
    try { const x = await base.doc(cheminMJ).get(); if (x.exists) P = x.data() || {}; } catch (er) {}
    P = { partagee: false, unites: [], reperesMasques: [], ...P }; P.etat = normaliser(P.etat, g);
    let outil = "voir", rayon = +(localStorage.getItem("lorecraft-salle-rayon") || 2.5), apercu = false, choix = null, deplacer = null, minuteur = null, attente = false;

    const fond = e("div", { class: "salle-ed", role: "dialog", "aria-modal": "true", "aria-label": "Salle des cartes : " + (carte.nom || "Carte") }, document.body);
    document.documentElement.classList.add("salle-ouverte");
    const haut = e("div", { class: "salle-haut" }, fond);
    e("b", { class: "salle-titre", text: "🗺 " + (carte.nom || "Carte") }, haut);
    const statut = e("span", { class: "aide salle-statut", role: "status" }, haut);
    const part = btn(haut, "", () => { P.partagee = !P.partagee; if (!P.partagee && ctx.tele && ctx.tele.actif(carte.id)) ctx.tele.retirer(); majBoutons(); sauver(); }, "btn");
    const tv = ctx.tele ? btn(haut, "", () => {
      if (ctx.tele.actif(carte.id)) ctx.tele.retirer();
      else { if (!P.partagee) { P.partagee = true; sauver(); } ctx.tele.montrer(carte.id, null); }
      setTimeout(majBoutons, 50);
    }, "btn") : null;
    const tvc = ctx.tele ? btn(haut, "📐 Cadrer la télé sur ma vue", () => {
      if (!P.partagee) { P.partagee = true; sauver(); }
      ctx.tele.montrer(carte.id, V.cadreVisible()); statut.textContent = "La télé montre maintenant ce que tu vois."; setTimeout(majBoutons, 50);
    }, "btn") : null;
    btn(haut, "Fermer", fermer, "btn");
    const outils = e("div", { class: "salle-outils" }, fond);
    const modes = e("div", { class: "puces", role: "group", "aria-label": "Outil" }, outils);
    const MODES = [["voir", "✋ Naviguer"], ["explorer", "🌫 Exploré"], ["observer", "👁 Observé"], ["masquer", "☾ Inexploré"], ["unite", "+ Unité"]];
    const bm = MODES.map(([m, t]) => { const b = btn(modes, t, () => { outil = outil === m && m !== "voir" ? "voir" : m; deplacer = null; majBoutons(); }, "puce"); b.dataset.m = m; return b; });
    const pz = e("div", { class: "puces", role: "group", "aria-label": "Taille du pinceau" }, outils);
    const bp = [[1, "Petit"], [2.5, "Moyen"], [5, "Grand"]].map(([r, t]) => { const b = btn(pz, t, () => { rayon = r; localStorage.setItem("lorecraft-salle-rayon", r); majBoutons(); }, "puce"); b.dataset.r = r; return b; });
    const plus = e("details", { class: "salle-plus" }, outils); e("summary", { text: "Plus" }, plus);
    const pm = e("div", { class: "barre" }, plus);
    btn(pm, "Fin d'observation (👁 → 🌫)", () => { P.etat = P.etat.replace(/2/g, "1"); redessiner(); sauver(); }, "btn mini").title = "Les éclaireurs se retirent : les zones observées redeviennent explorées, les unités n'y sont plus visibles";
    btn(pm, "Tout explorer", () => { P.etat = P.etat.replace(/0/g, "1"); redessiner(); sauver(); }, "btn mini");
    const rz = btn(pm, "Tout remettre inexploré", () => { if (rz.dataset.c !== "1") { rz.dataset.c = "1"; rz.textContent = "Confirmer"; return; } rz.dataset.c = ""; rz.textContent = "Tout remettre inexploré"; P.etat = etatVide(g); redessiner(); sauver(); }, "btn mini danger");
    const ap = btn(outils, "", () => { apercu = !apercu; majBoutons(); redessiner(); }, "puce");
    const zone = e("div", { class: "salle-zone" }, fond);
    const V = visionneuse(zone, carte, { pinceau: () => ["explorer", "observer", "masquer"].includes(outil), peindre: peindreA, toucher });
    const info = e("div", { class: "salle-fiche", hidden: true }, zone);
    const aide = e("div", { class: "salle-aide aide" }, fond);

    function majBoutons() {
      part.textContent = P.partagee ? "📡 Partagée avec les joueurs" : "📡 Partager avec les joueurs";
      part.className = "btn" + (P.partagee ? " or" : ""); part.setAttribute("aria-pressed", String(!!P.partagee));
      if (tv) { const on = ctx.tele.actif(carte.id); tv.textContent = on ? "📺 Sur la télé" : "📺 Montrer sur la télé"; tv.className = "btn" + (on ? " or" : ""); tv.setAttribute("aria-pressed", String(on)); tv.title = on ? "Touche pour retirer la carte de la télé" : "Affiche la vue des joueurs de cette carte sur l'écran des joueurs (partage la carte au besoin)"; }
      bm.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.m === outil)));
      bp.forEach(b => { b.setAttribute("aria-pressed", String(+b.dataset.r === rayon)); b.hidden = !["explorer", "observer", "masquer"].includes(outil); });
      ap.textContent = apercu ? "👁 Aperçu joueurs : activé" : "👁 Aperçu joueurs"; ap.setAttribute("aria-pressed", String(apercu));
      V.scene.classList.toggle("peinture", ["explorer", "observer", "masquer"].includes(outil));
      aide.textContent = deplacer ? "Touche la nouvelle position de l'unité. L'ancienne position s'ajoute à son trajet." :
        outil === "unite" ? "Touche la carte pour placer une unité." :
        outil === "explorer" ? "Peins les zones explorées : les joueurs y voient le relief et les lieux, mais pas les unités." :
        outil === "observer" ? "Peins les zones sous observation (éclaireurs, guetteurs, sort) : les joueurs y voient aussi les unités." :
        outil === "masquer" ? "Peins pour remettre des zones dans le brouillard complet." :
        "Glisse pour te déplacer, pince ou molette pour zoomer. Touche une unité ou un lieu pour le modifier. Deux doigts pour zoomer pendant que tu peins.";
    }
    function peindreA(p, debut) {
      if (!p) { sauver(); return; }
      const val = outil === "observer" ? 2 : outil === "explorer" ? 1 : 0;
      if (!debut && peindreA.der) { // interpolation entre deux points pour un trait continu
        const d = peindreA.der, pas = Math.max(1, Math.ceil(Math.hypot((p.x - d.x) * g.cols, (p.y - d.y) * g.rows) / Math.max(.5, rayon / 2)));
        for (let k = 1; k <= pas; k++) P.etat = peindre(P.etat, g, d.x + (p.x - d.x) * k / pas, d.y + (p.y - d.y) * k / pas, rayon, val);
      } else P.etat = peindre(P.etat, g, p.x, p.y, rayon, val);
      peindreA.der = p;
      if (!attente) { attente = true; requestAnimationFrame(() => { attente = false; redessiner(); }); }
    }
    function toucher(p) {
      if (deplacer) {
        const u = P.unites.find(x => x.id === deplacer); deplacer = null;
        if (u) { u.trajet = [...(u.trajet || []), { x: u.x, y: u.y, t: Date.now() }].slice(-12); u.x = p.x; u.y = p.y; if (u.reperee) u.vuLe = Date.now(); choix = u.id; }
        majBoutons(); redessiner(); sauver(); if (u) ficheUnite(u); return;
      }
      if (outil === "unite") {
        const u = { id: nid(), nom: "Unité", type: "armee", camp: "ennemi", x: p.x, y: p.y, trajet: [], reperee: false, cree: Date.now() };
        P.unites.push(u); choix = u.id; outil = "voir"; majBoutons(); redessiner(); sauver(); ficheUnite(u, true); return;
      }
      choix = null; info.hidden = true; redessiner();
    }
    function redessiner() {
      const pj = projection(carte, P, ctx);
      dessinerBrouillard(V.cv, carte, P.etat, g, apercu ? [255, 115, 0] : [170, 80, 0]);
      V.marques.innerHTML = "";
      const masques = new Set(P.reperesMasques || []);
      if (apercu) {
        pj.reperes.forEach(r => marqueLieu(V.marques, r, false, () => {}));
        pj.unites.forEach(u => marqueUnite(V.marques, u, false, false, () => {}));
        dessinerTraces(V.svg, carte, pj.unites);
      } else {
        (carte.reperes || []).forEach(r => {
          const rr = { id: r.id, x: r.x, y: r.y, nom: ctx.nomRepere ? ctx.nomRepere(r) : (r.label || "Lieu"), couleur: ctx.couleurRepere ? ctx.couleurRepere(r) : "#ebe8f4" };
          marqueLieu(V.marques, rr, masques.has(r.id) || niveau(P.etat, g, r.x, r.y) < 1, () => ficheLieu(r, rr));
        });
        const vis = new Set(pj.unites.map(u => u.id));
        P.unites.forEach(u => marqueUnite(V.marques, { ...u, visible: vis.has(u.id), vuLe: null }, true, u.id === choix, () => { choix = u.id; redessiner(); ficheUnite(u); }));
        dessinerTraces(V.svg, carte, P.unites);
      }
      const n = compter(P.etat), tot = g.cols * g.rows;
      statut.textContent = `${Math.round((n.n1 + n.n2) / tot * 100)} % exploré · ${Math.round(n.n2 / tot * 100)} % observé · ${pj.unites.length}/${P.unites.length} unités visibles`;
    }
    function ficheLieu(r, rr) {
      const masque = (P.reperesMasques || []).includes(r.id), explore = niveau(P.etat, g, r.x, r.y) >= 1;
      fiche(info, rr.nom, [masque ? "Caché aux joueurs." : explore ? "Visible par les joueurs (zone explorée)." : "Invisible tant que la zone n'est pas explorée."], b => {
        const a = e("div", { class: "barre" }, b);
        btn(a, masque ? "Montrer aux joueurs" : "Cacher aux joueurs", () => {
          P.reperesMasques = masque ? P.reperesMasques.filter(x => x !== r.id) : [...(P.reperesMasques || []), r.id];
          redessiner(); sauver(); ficheLieu(r, rr);
        }, "btn mini");
        if (!explore) btn(a, "Explorer autour", () => { P.etat = peindre(P.etat, g, r.x, r.y, rayon, 1); redessiner(); sauver(); ficheLieu(r, rr); }, "btn mini");
      });
    }
    function ficheUnite(u, nouvelle) {
      info.innerHTML = ""; info.hidden = false;
      btn(info, "×", () => { info.hidden = true; choix = null; redessiner(); }, "btn mini salle-fiche-fermer").setAttribute("aria-label", "Fermer");
      const f = e("div", { class: "salle-form" }, info);
      const champ = (lab, node) => { const l = e("label", {}, f); e("span", { text: lab }, l); l.appendChild(node); return node; };
      const nom = champ("Nom (pour toi)", e("input", { type: "text", value: u.nom || "" }));
      const nomJ = champ("Nom vu par les joueurs (facultatif)", e("input", { type: "text", value: u.nomJoueurs || "", placeholder: "ex. Troupes non identifiées" }));
      const r1 = e("div", { class: "rangee" }, f);
      const ty = e("select", { "aria-label": "Type" }, r1); TYPES.forEach(([k, i, n]) => { const o = e("option", { value: k, text: i + " " + n }, ty); if (k === (u.type || "inconnu")) o.selected = true; });
      const ca = e("select", { "aria-label": "Camp" }, r1); Object.entries(CAMPS).forEach(([k, [n]]) => { const o = e("option", { value: k, text: n }, ca); if (k === (u.camp || "inconnu")) o.selected = true; });
      const eff = champ("Effectif (ex. ~200 fantassins)", e("input", { type: "text", value: u.effectif || "" }));
      const le = e("label", { class: "perso-comp" }, f); const ce = e("input", { type: "checkbox" }, le); ce.checked = !!u.effectifVisible; e("span", { text: "Les joueurs voient l'effectif" }, le);
      const lr = e("label", { class: "perso-comp" }, f); const cr = e("input", { type: "checkbox" }, lr); cr.checked = !!u.reperee;
      e("span", { text: "Repérée par des éclaireurs : visible à sa dernière position connue, même hors de la zone observée" }, lr);
      const note = champ("Note du MJ (jamais montrée)", e("textarea", { rows: 2 })); note.value = u.note || "";
      const etatU = niveau(P.etat, g, u.x, u.y);
      e("p", { class: "aide", text: (etatU === 2 ? "Dans une zone observée : visible par les joueurs." : u.reperee ? `Repérée : les joueurs la voient ici${u.vuLe ? " (vue le " + dateCourte(u.vuLe) + ")" : ""}.` : "Hors de la zone observée : invisible pour les joueurs.") + ((u.trajet || []).length ? ` Trajet : ${u.trajet.length} position${u.trajet.length > 1 ? "s" : ""} précédente${u.trajet.length > 1 ? "s" : ""}.` : "") }, f);
      const lire = () => {
        const avant = !!u.reperee;
        Object.assign(u, { nom: nom.value.trim() || "Unité", nomJoueurs: nomJ.value.trim(), type: ty.value, camp: ca.value, effectif: eff.value.trim(), effectifVisible: ce.checked, reperee: cr.checked, note: note.value.trim() });
        if (u.reperee && !avant) u.vuLe = Date.now();
        redessiner(); sauver();
      };
      [nom, nomJ, eff, note].forEach(x => { x.onchange = lire; }); [ty, ca, ce, cr].forEach(x => { x.onchange = () => { lire(); ficheUnite(u); }; });
      const a = e("div", { class: "barre" }, f);
      btn(a, "↗ Déplacer", () => { lire(); deplacer = u.id; outil = "voir"; info.hidden = true; majBoutons(); }, "btn or");
      if ((u.trajet || []).length) btn(a, "Effacer le trajet", () => { u.trajet = []; redessiner(); sauver(); ficheUnite(u); }, "btn mini");
      if (u.reperee) btn(a, "Nouveau repérage maintenant", () => { u.vuLe = Date.now(); redessiner(); sauver(); ficheUnite(u); }, "btn mini");
      const sup = btn(a, "Supprimer", () => { if (sup.dataset.c !== "1") { sup.dataset.c = "1"; sup.textContent = "Confirmer"; return; } P.unites = P.unites.filter(x => x.id !== u.id); choix = null; info.hidden = true; redessiner(); sauver(); }, "btn mini danger");
      if (nouvelle) { nom.focus(); nom.select(); }
    }
    function sauver() {
      clearTimeout(minuteur); statut.dataset.attente = "1";
      minuteur = setTimeout(ecrire, 600);
    }
    async function ecrire() {
      minuteur = null;
      const d = { partagee: !!P.partagee, etat: P.etat, unites: P.unites, reperesMasques: P.reperesMasques || [], maj: Date.now() };
      try {
        await base.doc(cheminMJ).set(d);
        if (P.partagee) await base.doc(cheminJ).set(projection(carte, P, ctx));
        else await base.doc(cheminJ).delete().catch(() => {});
        delete statut.dataset.attente;
      } catch (er) { statut.textContent = "Enregistrement impossible : réessaie dans un instant."; }
    }
    async function fermer() {
      if (minuteur) { clearTimeout(minuteur); await ecrire(); }
      fond.remove(); document.documentElement.classList.remove("salle-ouverte"); document.removeEventListener("keydown", clavier);
      if (apresFermeture) apresFermeture();
    }
    const clavier = ev => { if (ev.key === "Escape") { if (!info.hidden) { info.hidden = true; choix = null; redessiner(); } else fermer(); } };
    document.addEventListener("keydown", clavier);
    majBoutons(); redessiner();
    // Republie la vue des joueurs à l'ouverture (noms de lieux ou image de la carte modifiés entre-temps).
    if (P.partagee) sauver();
  }

  // =====================================================================
  // Joueurs : salle des cartes
  // =====================================================================
  let abo = null;
  async function pageJoueur(racine, campagne) {
    if (abo) { try { abo(); } catch (x) {} abo = null; }
    const corps = e("div", { class: "perso-corps salle-joueur" }, racine);
    const base = await db();
    let cartes = [];
    try { cartes = (await base.collection(campagne + "/salle").get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.partagee && c.image).sort((a, b) => (a.nom || "").localeCompare(b.nom || "", "fr")); } catch (x) {}
    if (!cartes.length) { e("p", { class: "aide", text: "Ton MJ n'a encore partagé aucune carte." }, corps); return; }
    const cle = "lorecraft-salle-carte-" + campagne;
    let cid = localStorage.getItem(cle); if (!cartes.some(c => c.id === cid)) cid = cartes[0].id;
    const barre = e("div", { class: "barre salle-barre" }, corps);
    if (cartes.length > 1) {
      const s = e("select", { "aria-label": "Carte" }, barre);
      cartes.forEach(c => { const o = e("option", { value: c.id, text: c.nom }, s); if (c.id === cid) o.selected = true; });
      s.onchange = () => { cid = s.value; localStorage.setItem(cle, cid); ouvrir(); };
    } else e("b", { text: cartes[0].nom }, barre);
    const leg = e("details", { class: "salle-legende" }, barre); e("summary", { text: "Légende" }, leg);
    const lg = e("div", {}, leg);
    e("p", { html: "<span class='salle-l0'></span> Inexploré · <span class='salle-l1'></span> Exploré : relief et lieux, pas les troupes · <span class='salle-l2'></span> Sous observation : troupes visibles" }, lg);
    e("p", { text: Object.values(CAMPS).map(([n]) => n).join(" · ") + " (couleur du cercle). Une unité en pointillé a été repérée plus tôt : elle a pu bouger depuis." }, lg);
    const zone = e("div", { class: "salle-zone salle-zone-joueur" }, corps);
    function ouvrir() {
      if (abo) { try { abo(); } catch (x) {} abo = null; }
      zone.innerHTML = "";
      let C = cartes.find(c => c.id === cid); if (!C) return;
      let V = null;
      const info = e("div", { class: "salle-fiche", hidden: true }, zone);
      const rendre = () => {
        if (!V || V.monde.style.width !== C.w + "px") { const ancien = V; if (ancien) ancien.scene.remove(); V = visionneuse(zone, C, { toucher: () => { info.hidden = true; } }); zone.appendChild(info); }
        dessinerBrouillard(V.cv, C, C.etat || "", { cols: C.cols, rows: C.rows }, [255, 115, 0]);
        V.marques.innerHTML = "";
        (C.reperes || []).forEach(r => marqueLieu(V.marques, r, false, () => fiche(info, r.nom, [r.resume ? null : "Lieu connu.", r.resume ? (() => { const d = document.createElement("div"); d.className = "corps"; d.innerHTML = md(r.resume); return d; })() : null])));
        (C.unites || []).forEach(u => marqueUnite(V.marques, u, false, false, () => fiche(info, (ICONE[u.type] || "") + " " + u.nom, [
          `${NOM_TYPE[u.type] || "Unité"} · ${(CAMPS[u.camp] || CAMPS.inconnu)[0]}`, u.effectif ? "Effectif : " + u.effectif : null,
          u.observee ? "Sous observation en ce moment." : u.vuLe ? "Repérée par des éclaireurs le " + dateCourte(u.vuLe) + ". Elle a pu bouger depuis." : "Repérée par des éclaireurs.",
          (u.trajet || []).length ? "La ligne montre ses déplacements repérés." : null
        ])));
        dessinerTraces(V.svg, C, C.unites || []);
      };
      rendre();
      abo = base.doc(campagne + "/salle/" + cid).onSnapshot(sn => {
        if (!sn.exists) { zone.innerHTML = ""; e("p", { class: "aide", text: "Cette carte n'est plus partagée." }, zone); return; }
        const d = sn.data(); if (!d || !d.partagee) return;
        if (d.maj === C.maj) return; C = { id: cid, ...d }; rendre();
      }, () => {});
    }
    ouvrir();
  }
  function quitterJoueur() { if (abo) { try { abo(); } catch (x) {} abo = null; } }
  async function nbCartesJoueur(campagne) {
    try { return (await (await db()).collection(campagne + "/salle").get()).docs.filter(d => (d.data() || {}).partagee).length; } catch (x) { return 0; }
  }

  // =====================================================================
  // Télé : vue des joueurs d'une carte, cadrée par le MJ
  // =====================================================================
  const abosTele = {}, CACHE = {};
  function tele(box, campagne, S, opts) {
    const cle = opts && opts.apercu ? "apercu" : "tele";
    if (abosTele[cle]) { try { abosTele[cle](); } catch (x) {} delete abosTele[cle]; }
    if (!S || !S.carte) { e("div", { class: "tele-vide", text: "Aucune carte" }, box); return; }
    const chemin = campagne + "/salle/" + S.carte;
    const zone = e("div", { class: "salle-zone salle-tele" }, box);
    const titre = e("div", { class: "salle-tele-titre" }, box);
    let C = CACHE[chemin] || null, V = null;
    const rendre = () => {
      if (!C) return;
      titre.textContent = "🗺 " + (C.nom || "");
      if (!V || V.monde.style.width !== C.w + "px") { zone.innerHTML = ""; V = visionneuse(zone, C, { cadre: () => S.cadre || null }); }
      dessinerBrouillard(V.cv, C, C.etat || "", { cols: C.cols, rows: C.rows }, [255, 115, 0]);
      V.marques.innerHTML = "";
      (C.reperes || []).forEach(r => marqueLieu(V.marques, r, false, () => {}));
      (C.unites || []).forEach(u => marqueUnite(V.marques, u, false, false, () => {}));
      dessinerTraces(V.svg, C, C.unites || []);
    };
    rendre();
    db().then(base => {
      if (!box.isConnected && C) return;
      abosTele[cle] = base.doc(chemin).onSnapshot(sn => {
        if (!box.isConnected) { if (abosTele[cle]) { try { abosTele[cle](); } catch (x) {} delete abosTele[cle]; } return; }
        if (!sn.exists || !(sn.data() || {}).partagee) { zone.innerHTML = ""; V = null; titre.textContent = "Cette carte n'est pas partagée avec les joueurs."; return; }
        const d = sn.data(); CACHE[chemin] = d;
        if (C && V && d.maj === C.maj) return;
        C = d; rendre();
      }, () => {});
    });
  }

  window.LC_SALLE = { tele, sectionMJ, editeur, pageJoueur, quitterJoueur, nbCartesJoueur, _test: { grille, peindre, niveau, projection, normaliser } };
})();
