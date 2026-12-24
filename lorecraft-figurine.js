// Lorecraft : impression 3D des personnages (PJ, PNJ, articles du wiki).
// Trois façons de faire, dans une même fenêtre :
//   1. Figurine : corps modulaire (espèce, tenue, armes) construit par lorecraft-3d-moteur.js, prérempli depuis la fiche.
//   2. Portrait en relief : l'image du personnage devient une lithophanie, avec son pied.
//   3. Figurine détaillée : prépare l'image et l'invite pour un outil « image → 3D » (MakerLab, de Bambu Lab).
// Tout est calculé sur l'appareil ; seuls les réglages sont retenus (localStorage).
(function () {
  "use strict";
  const e = (tag, attrs, parent) => el(tag, attrs || {}, parent);
  const btn = (parent, texte, fn, cls = "btn") => { const b = e("button", { class: cls, type: "button", text: texte }, parent); b.onclick = fn; return b; };
  const M3 = () => window.LC_3D;
  const PLATEAU = 256;                                         // Bambu Lab A1 : 256 × 256 × 256 mm
  const PLA = 1.24;                                            // g/cm³
  const LIEN_IA = "https://makerworld.com/makerlab/aimia/landingPage";
  const sans = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const nomFichier = t => sans(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "personnage";
  const nb = (v, d = 0) => v.toLocaleString("fr-CA", { maximumFractionDigits: d, minimumFractionDigits: d });

  // Traductions (mode anglais de l'app).
  if (typeof DICT_EN !== "undefined") Object.assign(DICT_EN, {
    "Impression 3D": "3D printing", "🖨 Impression 3D": "🖨 3D print", "Figurine": "Miniature", "Portrait en relief": "Relief portrait", "Figurine détaillée": "Detailed miniature",
    "Espèce": "Species", "Tenue": "Outfit", "Coiffe": "Headgear", "Cheveux": "Hair", "Main droite": "Right hand", "Main gauche": "Left hand", "Socle": "Base", "Échelle": "Scale", "Carrure": "Build", "Exemplaires": "Copies",
    "Cape": "Cape", "Barbe": "Beard", "Ailes": "Wings", "Mince": "Slim", "Normale": "Regular", "Costaude": "Broad", "Télécharger pour Bambu Studio (3MF)": "Download for Bambu Studio (3MF)", "Télécharger en STL": "Download as STL",
    "32 mm · table de jeu": "32 mm · tabletop", "54 mm · à peindre": "54 mm · for painting", "75 mm · vitrine": "75 mm · display", "100 mm · étagère": "100 mm · shelf", "Reprendre la fiche": "Reset from sheet",
    "Réglages conseillés pour la Bambu Lab A1": "Recommended settings for the Bambu Lab A1", "Largeur": "Width", "Cadrage": "Framing", "Image entière": "Whole image", "Haut de l'image": "Top of the image", "Contraste": "Contrast",
    "Télécharger le portrait": "Download portrait", "Copier l'invite pour Gemini": "Copy the Gemini prompt", "Ouvrir MakerLab": "Open MakerLab", "Glisse pour tourner la figurine.": "Drag to rotate the miniature."
  });

  // ---------- lecture de la fiche ----------
  const REGLES_ESPECE = [["demon", /demon hunter|chasseur(?:se)? de demons/], ["draenei", /draenei/], ["dracthyr", /dracthyr|sangdragon|drakeide|dragonborn/], ["worgen", /worgen|loup-garou|lycanthrope/], ["vulpera", /vulper/], ["pandaren", /pandaren/], ["tauren", /tauren|minotaur/], ["troll", /\btroll/], ["gobelin", /gobelin|goblin/], ["gnome", /gnome/], ["halfelin", /halfelin|halfling/], ["nain", /\bnaine?s?\b|dwarf|terrestre|earthen/], ["orc", /\borcs?\b|orque/], ["tieffelin", /tieffelin|tiefling/], ["reprouve", /reprouve|forsaken|mort-vivant|undead|squelette|skeleton|zombie|liche/], ["elfe", /\belfes?\b|\belf\b|\belves\b|haranir|drow/], ["humain", /humain|human/]];
  const R_CLASSE = [
    [/demon hunter|chasseur(?:se)? de demons/, { tenue: "cuir", droite: "epee", gauche: "epee" }],
    [/death knight|chevalier de la mort/, { tenue: "plate", droite: "espadon", gauche: "rien", cape: true }],
    [/evoker|evocat/, { tenue: "cuir", droite: "rien", gauche: "livre" }],
    [/priest|pretre/, { tenue: "robe", droite: "baton", gauche: "livre" }],
    [/warlock|demoniste|occultiste/, { tenue: "robe", droite: "baton", gauche: "livre", coiffe: "capuche" }],
    [/wizard|magicien|\bmage\b|sorcerer|ensorceleu/, { tenue: "robe", droite: "baton", gauche: "livre" }],
    [/paladin/, { tenue: "plate", droite: "marteau", gauche: "ecu", cape: true }],
    [/cleric|\bclerc/, { tenue: "maille", droite: "masse", gauche: "ecu" }],
    [/monk|\bmoine/, { tenue: "cuir", droite: "baton", gauche: "rien" }],
    [/druid/, { tenue: "cuir", droite: "baton", gauche: "rien" }],
    [/rogue|voleu|roublard|assassin/, { tenue: "cuir", droite: "dague", gauche: "dague", coiffe: "capuche" }],
    [/hunter|chasseu|ranger|rodeu/, { tenue: "cuir", droite: "arc", gauche: "rien", coiffe: "capuche" }],
    [/shaman|chaman/, { tenue: "maille", droite: "marteau", gauche: "rond" }],
    [/barbar/, { tenue: "cuir", droite: "hache", gauche: "rien" }],
    [/bard/, { tenue: "cuir", droite: "epee", gauche: "rien", cape: true }],
    [/warrior|guerri|fighter|gladiat|soldat|garde\b/, { tenue: "plate", droite: "epee", gauche: "ecu" }]
  ];
  const R_ARME = [["espadon", /epee a deux mains|greatsword|espadon/], ["faux", /hallebarde|coutille|glaive|halberd/], ["hache", /hache|\w*axe\b/], ["marteau", /marteau|hammer|\bmaul/], ["masse", /\bmasse|\bmace|fleau|flail|morgenstern|morningstar|gourdin|\w*club\b/], ["baton", /\bbaton|staff/], ["lance", /\blance|\bpique|\bpike|trident|spear|javelin/], ["arc", /\barc\b|\barc (?:long|court)|\w*bow\b|arbalete/], ["dague", /\bdagues?\b|dagger/], ["epee", /epee|sword|cimeterre|scimitar|rapiere|rapier/]];
  const arme = t => { let m = null, pos = 1e9; R_ARME.forEach(([id, re]) => { const x = re.exec(t); if (x && x.index < pos) { pos = x.index; m = id; } }); return m; };
  function deviner(p) {
    const F = p.fiche || {}, base = sans([p.classe, p.genre, F.espece, F.lignee].filter(Boolean).join(" · ")), art = sans([p.nom, (p.tags || []).join(" "), p.resume, Object.values(p.champs || {}).filter(v => typeof v === "string").join(" ")].filter(Boolean).join(" · "));
    const t = base || art, c = { ...M3().DEFAUT }, esp = REGLES_ESPECE.find(([, re]) => re.test(t));
    if (esp) c.espece = esp[0];
    const cl = R_CLASSE.find(([re]) => re.test(t)); if (cl) Object.assign(c, cl[1]);
    // L'équipement réel l'emporte sur la classe.
    const ca = sans(p.ca), armure = sans(F.armure), DEUX = ["espadon", "faux", "arc", "lance", "baton"];
    if (/plate|splint/.test(armure) || /plates|harnois|clibanion|plate/.test(ca)) c.tenue = "plate"; else if (/chain|scale|ring/.test(armure) || /maille|ecaille|broigne|chain|scale/.test(ca)) c.tenue = "maille"; else if (/leather|hide|padded/.test(armure) || /cuir|peaux|leather/.test(ca)) c.tenue = "cuir";
    const a = (F.armes && F.armes.length) ? arme(sans(F.armes.join(" ")).replace(/-/g, "")) : p.actions ? arme(sans(p.actions)) : null;
    if (a) { c.droite = a; if (a !== "dague" && c.gauche === "dague") c.gauche = "rien"; if (DEUX.includes(a) && ["epee", "hache", "ecu", "rond", "dague"].includes(c.gauche)) c.gauche = "rien"; }
    if ((F.bouclier || /bouclier|shield/.test(ca)) && !["espadon", "faux", "arc"].includes(c.droite)) c.gauche = c.gauche === "rond" ? "rond" : "ecu";
    if (/barbe/.test(sans(p.nom))) c.barbe = true;
    // Créatures qui n'ont pas la forme d'un personnage debout.
    const creature = !esp && /dragon|aberration|monstruosite|bete\b|vase\b|plante\b|elementaire|golem|artificiel|araignee|nerubien|taille g\b|grande taille|gigantesque|fielon/.test(t) || /nerubien|fal'?dorei|elfe-araignee|aranasi|dragonnet|dracogen/.test(t);
    return { conf: c, creature, reconnu: !!esp };
  }

  // ---------- vue 3D (WebGL 2, sans bibliothèque) ----------
  function vue3D(canvas) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: true }); if (!gl) return null;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, `#version 300 es
      in vec3 p; in vec3 n; uniform vec2 r; uniform vec2 ech; uniform vec3 c; uniform float prof; out vec3 N; out float H;
      void main(){ vec3 q=p-c; float a=cos(r.x),b=sin(r.x),u=cos(r.y),v=sin(r.y);
        vec3 w=vec3(q.x*a+q.y*b,-q.x*b+q.y*a,q.z); vec3 k=vec3(w.x,w.z*u+w.y*v,w.y*u-w.z*v);
        vec3 m=vec3(n.x*a+n.y*b,-n.x*b+n.y*a,n.z); N=vec3(m.x,m.z*u+m.y*v,-(m.y*u-m.z*v)); H=k.y;
        gl_Position=vec4(k.x*ech.x,k.y*ech.y,k.z/prof,1.); }`));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec3 N; out vec4 o;
      void main(){ vec3 n=normalize(N); float d=max(0.,dot(n,normalize(vec3(-.55,.65,.6)))),e=max(0.,dot(n,normalize(vec3(.8,.1,.35)))),s=pow(max(0.,dot(n,normalize(vec3(-.3,.4,1.)))),24.);
        vec3 k=vec3(.80,.79,.84)*(.17+.72*d)+vec3(.55,.66,1.)*.20*e+s*.10; o=vec4(pow(k,vec3(.92)),1.); }`));
    gl.linkProgram(pr); gl.useProgram(pr); const U = n => gl.getUniformLocation(pr, n), u = { r: U("r"), ech: U("ech"), c: U("c"), prof: U("prof") };
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const bp = gl.createBuffer(), bn = gl.createBuffer(), bi = gl.createBuffer();
    [["p", bp], ["n", bn]].forEach(([n, b]) => { const l = gl.getAttribLocation(pr, n); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bi); gl.enable(gl.DEPTH_TEST);
    let n = 0, dims = null, centre = [0, 0, 0], rx = .4, ry = .16, zoom = 1, prevu = false;
    const dessiner = () => {
      prevu = false; const W = canvas.clientWidth, Hh = canvas.clientHeight, dp = Math.min(2, devicePixelRatio || 1); if (!W || !Hh) return;
      if (canvas.width !== Math.round(W * dp) || canvas.height !== Math.round(Hh * dp)) { canvas.width = Math.round(W * dp); canvas.height = Math.round(Hh * dp); }
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); if (!n) return;
      const L = Math.hypot(dims[0], dims[1]), s = Math.min(W / (L * 1.06), Hh / (dims[2] * 1.06 + L * .2)) * zoom;
      gl.uniform2f(u.r, rx, ry); gl.uniform2f(u.ech, 2 * s / W, 2 * s / Hh); gl.uniform3f(u.c, ...centre); gl.uniform1f(u.prof, Math.hypot(...dims)); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0);
    };
    const redessiner = () => { if (!prevu) { prevu = true; requestAnimationFrame(dessiner); } };
    const doigts = new Map(); let ecart = 0;
    canvas.addEventListener("pointerdown", ev => { canvas.setPointerCapture(ev.pointerId); doigts.set(ev.pointerId, [ev.clientX, ev.clientY]); ecart = 0; });
    canvas.addEventListener("pointermove", ev => {
      const a = doigts.get(ev.pointerId); if (!a) return;
      if (doigts.size === 1) { rx -= (ev.clientX - a[0]) * .01; ry = Math.max(-.5, Math.min(1.35, ry + (ev.clientY - a[1]) * .008)); }
      doigts.set(ev.pointerId, [ev.clientX, ev.clientY]);
      if (doigts.size === 2) { const [p, q] = [...doigts.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (ecart) zoom = Math.max(.7, Math.min(6, zoom * d / ecart)); ecart = d; }
      redessiner();
    });
    ["pointerup", "pointercancel"].forEach(t => canvas.addEventListener(t, ev => { doigts.delete(ev.pointerId); ecart = 0; }));
    canvas.addEventListener("wheel", ev => { ev.preventDefault(); zoom = Math.max(.7, Math.min(6, zoom * Math.exp(-ev.deltaY * .0015))); redessiner(); }, { passive: false });
    canvas.addEventListener("keydown", ev => { const d = { ArrowLeft: [.2, 0], ArrowRight: [-.2, 0], ArrowUp: [0, -.12], ArrowDown: [0, .12] }[ev.key]; if (!d) return; ev.preventDefault(); rx += d[0]; ry = Math.max(-.5, Math.min(1.35, ry + d[1])); redessiner(); });
    const ro = new ResizeObserver(redessiner); ro.observe(canvas);
    return {
      montrer: (m, angle) => {
        const P = m.positions, T = m.triangles, N = new Float32Array(P.length);
        for (let i = 0; i < T.length; i += 3) { const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } }
        const k = M3().mesures(m); dims = k.dims; centre = k.min.map((v, i) => (v + k.max[i]) / 2);
        gl.bindBuffer(gl.ARRAY_BUFFER, bp); gl.bufferData(gl.ARRAY_BUFFER, P, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, bn); gl.bufferData(gl.ARRAY_BUFFER, N, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, T, gl.STATIC_DRAW);
        n = T.length; if (angle !== undefined) { rx = angle; ry = .1; zoom = 1; } redessiner();
      },
      fermer: () => { ro.disconnect(); const x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); }
    };
  }

  // ---------- calcul en arrière-plan ----------
  function calculateur() {
    let w = null, n = 0; const att = new Map();
    const lancer = () => { w = new Worker("lorecraft-3d-moteur.js"); w.onmessage = ({ data: d }) => { const a = att.get(d.n); if (!a) return; if (d.progres !== undefined) { if (a.progres) a.progres(d.progres); return; } att.delete(d.n); if (d.erreur) a.non(new Error(d.erreur)); else a.oui(d.mesh); }; w.onerror = () => { att.forEach(a => a.non(new Error("calcul impossible"))); att.clear(); w = null; }; };
    return {
      // Un nouveau calcul remplace le précédent, qui est abandonné.
      mailler: (conf, pas, progres) => new Promise((oui, non) => { if (att.size && w) { w.terminate(); w = null; att.forEach(a => a.non(new Error("remplacé"))); att.clear(); } if (!w) lancer(); const i = ++n; att.set(i, { oui, non, progres }); w.postMessage({ n: i, conf, pas }); }),
      fermer: () => { if (w) w.terminate(); w = null; att.clear(); }
    };
  }

  // ---------- fichiers ----------
  async function enregistrer(nom, octets, type) {
    const d = await window.claude.use("downloads");
    if (!d) throw new Error("téléchargement indisponible");
    await d.save({ filename: nom, data: new Blob([octets], { type }) });
  }
  const T3MF = "model/3mf", TSTL = "model/stl";
  // Places sur le plateau pour n exemplaires de dimensions données (mesh centré sur son origine).
  function places(k, n) {
    const px = k.dims[0] + 5, py = k.dims[1] + 5, cols = Math.max(1, Math.floor((PLATEAU - 16) / px)), max = cols * Math.max(1, Math.floor((PLATEAU - 16) / py));
    const N = Math.min(n, max), c = Math.min(cols, Math.ceil(Math.sqrt(N))), r = Math.ceil(N / c), out = [], mx = (k.min[0] + k.max[0]) / 2, my = (k.min[1] + k.max[1]) / 2;
    for (let i = 0; i < N; i++) out.push([PLATEAU / 2 + (i % c - (c - 1) / 2) * px - mx, PLATEAU / 2 + (Math.floor(i / c) - (r - 1) / 2) * py - my]);
    return out;
  }
  async function chargerImage(id) {
    const u = LORECRAFT.blobUrl(id), abs = /^(data|blob):/.test(u) ? u : u + (u.includes("?") ? "&" : "?") + "3d=1"; // adresse à part : le cache peut contenir une copie illisible par le canevas
    const b = await (await fetch(abs)).blob(); return { blob: b, bitmap: await createImageBitmap(b) };
  }
  function luminance(bmp, cols, cadrage, contraste) {
    const haut = cadrage === "haut", sh = haut ? Math.min(bmp.height, bmp.width * 1.1) : bmp.height, rows = Math.max(2, Math.round(cols * sh / bmp.width));
    const c = document.createElement("canvas"); c.width = cols; c.height = rows; const x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#fff"; x.fillRect(0, 0, cols, rows); x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, 0, bmp.width, sh, 0, 0, cols, rows);
    const d = x.getImageData(0, 0, cols, rows).data, L = new Float32Array(cols * rows); for (let i = 0; i < L.length; i++) L[i] = (.2126 * d[i * 4] + .7152 * d[i * 4 + 1] + .0722 * d[i * 4 + 2]) / 255;
    // Étalement automatique (1 % à 99 %), puis éclaircissement des images sombres et contraste choisi.
    const t = Float32Array.from(L).sort(), a = t[Math.floor(t.length * .01)], b = Math.max(a + .05, t[Math.floor(t.length * .99)]), med = Math.min(.95, Math.max(.05, (t[t.length >> 1] - a) / (b - a))), g = Math.max(.5, Math.min(1.4, Math.log(.45) / Math.log(med)));
    for (let i = 0; i < L.length; i++) { let v = Math.min(1, Math.max(0, (L[i] - a) / (b - a))) ** g; v = .5 + (v - .5) * contraste; L[i] = Math.min(1, Math.max(0, v)); }
    return { L, cols, rows };
  }

  // ---------- fenêtre ----------
  function ouvrir(p) {
    document.querySelectorAll(".fig3d-fond").forEach(x => x._fermer ? x._fermer() : x.remove());
    const retour = document.activeElement, nom = p.nom || "Personnage";
    const fond = e("div", { class: "lc-sort-fond fig3d-fond" }, document.body), box = e("div", { class: "lc-sort fig3d", role: "dialog", "aria-modal": "true", "aria-label": "Impression 3D" }, fond);
    const calc = calculateur(); let vue = null, onglet = "figurine", tour = 0;
    const fermer = () => { calc.fermer(); if (vue) vue.fermer(); document.removeEventListener("keydown", touche, true); fond.remove(); if (retour && retour.focus) retour.focus(); };
    const touche = ev => { if (ev.key === "Escape") { ev.stopPropagation(); fermer(); } };
    document.addEventListener("keydown", touche, true); fond._fermer = fermer; fond.addEventListener("click", ev => { if (ev.target === fond) fermer(); });
    const x = btn(box, "×", fermer, "btn mini lc-sort-fermer"); x.setAttribute("aria-label", "Fermer");
    e("p", { class: "trad", text: "Impression 3D" }, box); e("h2", { text: nom, "data-brut": "" }, box);
    const nav = e("div", { class: "perso-onglets", role: "tablist" }, box), corps = e("div", { class: "fig3d-corps", role: "tabpanel" }, box);
    const ONG = [["figurine", "♟", "Figurine"], ["relief", "🖼", "Portrait en relief"], ["ia", "✨", "Figurine détaillée"]];
    const dessiner = () => {
      nav.innerHTML = ""; ONG.forEach(([id, ic, t]) => { const b = btn(nav, "", () => { onglet = id; dessiner(); }, "perso-onglet"); e("span", { class: "ic", text: ic, "aria-hidden": "true" }, b); e("span", { text: t }, b); b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(id === onglet)); });
      if (vue) { vue.fermer(); vue = null; } corps.innerHTML = ""; tour++;
      ({ figurine: pageFigurine, relief: pageRelief, ia: pageIA })[onglet](corps, tour);
    };
    const scene = (c, texte) => {
      const g = e("div", { class: "fig3d-scene" }, c), cv = e("canvas", { tabindex: "0", role: "img", "aria-label": "Aperçu 3D" }, g), info = e("p", { class: "fig3d-info", "aria-live": "polite" }, g);
      vue = vue3D(cv); if (!vue) { cv.remove(); e("p", { class: "aide", text: "Aperçu 3D indisponible sur cet appareil ; le téléchargement fonctionne quand même." }, g); }
      else e("p", { class: "fig3d-aide", text: texte }, g);
      return { info, g };
    };
    const choix = (c, label, opts, val, fn) => { const l = e("label", { class: "groupe" }, c); l.appendChild(document.createTextNode(label)); const s = e("select", {}, l); opts.forEach(([k, t]) => { const o = e("option", { value: k, text: t }, s); if (String(k) === String(val)) o.selected = true; }); s.onchange = () => fn(s.value); return s; };
    const actions = c => { const a = e("div", { class: "fig3d-actions" }, c), st = e("p", { class: "aide", "aria-live": "polite" }, c); return { a, st }; };
    const conseils = (c, lignes) => { const d = e("details", { class: "fig3d-conseils" }, c); e("summary", { text: "Réglages conseillés pour la Bambu Lab A1" }, d); const u = e("ul", {}, d); lignes.forEach(t => e("li", { text: t }, u)); };
    const exporter = async (st, boutons, fn) => { boutons.forEach(b => b.disabled = true); try { await fn(); } catch (er) { if (er && er.message !== "remplacé" && !(er && er.code === "declined")) st.textContent = "Fichier impossible à créer : " + (er.message || er); } boutons.forEach(b => b.disabled = false); };

    // ----- 1. figurine modulaire -----
    function pageFigurine(c, t) {
      const CLE = "lorecraft-fig3d-" + (p.id || nomFichier(nom)), dev = deviner(p);
      let conf = { ...dev.conf, ...(lire(CLE, null) || {}) }, copies = 1, minuteur = null, dims = null;
      if (dev.creature) e("p", { class: "fig3d-avis", text: "Cette créature n'a pas la forme d'un personnage debout : la figurine modulaire ne lui ressemblera pas. Essaie plutôt « Portrait en relief » ou « Figurine détaillée »." }, c);
      const deux = e("div", { class: "fig3d-deux" }, c), { info } = scene(deux, "Glisse pour tourner la figurine."), r = e("div", { class: "fig3d-reglages" }, deux);
      const O = M3().OPTIONS;
      const maj = async () => {
        info.textContent = "Calcul de l'aperçu…";
        try {
          const m = await calc.mailler(conf, conf.echelle / 125); if (t !== tour) return;
          const k = M3().mesures(m); dims = k; if (vue) vue.montrer(m);
          info.textContent = `${nb(k.dims[0])} × ${nb(k.dims[1])} × ${nb(k.dims[2])} mm · ${nb(k.volume / 1000 * PLA, 1)} g de PLA au maximum`;
        } catch (er) { if (er.message !== "remplacé" && t === tour) info.textContent = "Aperçu impossible : " + er.message; }
      };
      const change = (k, v) => { conf[k] = v; ecrire(CLE, conf); clearTimeout(minuteur); minuteur = setTimeout(maj, 120); };
      const formulaire = () => {
        r.innerHTML = "";
        const g = e("div", { class: "fig3d-champs" }, r);
        choix(g, "Espèce", O.espece, conf.espece, v => change("espece", v)); choix(g, "Tenue", O.tenue, conf.tenue, v => change("tenue", v));
        choix(g, "Main droite", O.droite, conf.droite, v => { change("droite", v); if (v === "espadon") sg.disabled = true; else sg.disabled = false; });
        const sg = choix(g, "Main gauche", O.gauche, conf.gauche, v => change("gauche", v)); sg.disabled = conf.droite === "espadon";
        choix(g, "Coiffe", O.coiffe, conf.coiffe, v => change("coiffe", v)); choix(g, "Cheveux", O.cheveux, conf.cheveux, v => change("cheveux", v));
        choix(g, "Carrure", [[.88, "Mince"], [1, "Normale"], [1.14, "Costaude"]], conf.carrure, v => change("carrure", +v)); choix(g, "Socle", O.socle, conf.socle, v => change("socle", v));
        const z = e("div", { class: "fig3d-cases" }, r);
        [["cape", "Cape"], ["barbe", "Barbe"], ["ailes", "Ailes"]].forEach(([k, n]) => { const l = e("label", {}, z), i = e("input", { type: "checkbox" }, l); i.checked = !!conf[k]; i.onchange = () => change(k, i.checked); e("span", { text: n }, l); });
        const h = e("div", { class: "fig3d-champs" }, r);
        choix(h, "Échelle", [[32, "32 mm · table de jeu"], [54, "54 mm · à peindre"], [75, "75 mm · vitrine"], [100, "100 mm · étagère"]], conf.echelle, v => change("echelle", +v));
        choix(h, "Exemplaires", [1, 2, 3, 4, 5, 6, 8, 10, 12].map(v => [v, String(v)]), copies, v => { copies = +v; });
        btn(r, "Reprendre la fiche", () => { conf = { ...dev.conf }; try { localStorage.removeItem(CLE); } catch (er) {} formulaire(); maj(); }, "btn mini secondaire");
      };
      formulaire(); maj();
      const { a, st } = actions(c); let boutons = [];
      const fin = async genre => exporter(st, boutons, async () => {
        clearTimeout(minuteur); st.textContent = "Calcul du modèle détaillé…"; const cf = { ...conf };
        const m = await calc.mailler(cf, Math.max(.17, Math.min(.42, cf.echelle / 175)), q => { st.textContent = `Calcul du modèle détaillé… ${Math.round(q * 100)} %`; });
        const f = `figurine-${nomFichier(nom)}-${cf.echelle}mm`; st.textContent = "Création du fichier…";
        if (genre === "3mf") { const pl = places(M3().mesures(m), copies); await enregistrer(f + ".3mf", await M3().m3mf([{ nom, mesh: m, places: pl }], nom), T3MF); st.textContent = pl.length < copies ? `Fichier enregistré avec ${pl.length} exemplaires : c'est ce que le plateau de l'A1 peut contenir.` : "Fichier enregistré. Ouvre-le dans Bambu Studio, puis « Découper »."; }
        else { await enregistrer(f + ".stl", M3().stl([m], nom), TSTL); st.textContent = "Fichier enregistré (un exemplaire, en millimètres)."; }
      });
      boutons = [btn(a, "Télécharger pour Bambu Studio (3MF)", () => fin("3mf"), "btn or"), btn(a, "Télécharger en STL", () => fin("stl"), "btn")];
      conseils(c, ["PLA, plateau texturé, debout sur son socle, avec une bordure (brim) pour les petites tailles.", "Buse de 0,4 mm : couche de 0,08 à 0,12 mm. Buse de 0,2 mm : couche de 0,06 à 0,08 mm, nettement mieux à 32 mm.", "Supports : l'arme et le bouclier reposent sur le socle pour en limiter le besoin. Si l'aperçu de Bambu Studio signale des zones en surplomb (menton, cornes, museau), active les supports arborescents.", "Il faut Bambu Studio sur un ordinateur (Windows, Mac ou Linux) pour découper le fichier : Bambu Handy ne découpe pas un fichier 3MF ou STL."]);
    }

    // ----- 2. portrait en relief -----
    function pageRelief(c, t) {
      if (!p.image) { e("p", { class: "aide", text: "Ce personnage n'a pas encore d'image. Ajoutes-en une dans sa fiche pour créer un portrait en relief." }, c); return; }
      e("p", { class: "aide", text: "Le portrait devient une plaque de plastique blanc : placée devant une lumière, l'image apparaît. Le pied est dans le même fichier." }, c);
      const deux = e("div", { class: "fig3d-deux" }, c), { info } = scene(deux, "Glisse pour tourner la plaque."), r = e("div", { class: "fig3d-reglages" }, deux);
      const R = { largeur: 90, cadrage: "entier", contraste: 1 }; let img = null, premier = true;
      const plaque = fin => {
        const cols = Math.min(fin ? 340 : 200, Math.round(R.largeur / .3)), q = luminance(img.bitmap, cols, R.cadrage, R.contraste);
        return M3().lithophanie(q.L, q.cols, q.rows, { largeur: R.largeur, min: .8, max: 3, bord: 2.5, cadre: 3.4 });
      };
      const maj = () => { if (!img || t !== tour) return; const m = plaque(false), k = M3().mesures(m); if (vue) vue.montrer(m, premier ? .35 : undefined); premier = false; const trop = k.dims[2] > PLATEAU - 6; info.textContent = `${nb(k.dims[0])} × ${nb(k.dims[2])} mm, 0,8 à 3 mm d'épaisseur · environ ${nb(k.volume / 1000 * PLA)} g` + (trop ? " · trop haut pour l'A1 : réduis la largeur" : ""); boutons.forEach(b => b.disabled = trop); };
      const g = e("div", { class: "fig3d-champs" }, r);
      choix(g, "Largeur", [60, 75, 90, 110, 130, 150].map(v => [v, v + " mm"]), R.largeur, v => { R.largeur = +v; maj(); });
      choix(g, "Cadrage", [["entier", "Image entière"], ["haut", "Haut de l'image"]], R.cadrage, v => { R.cadrage = v; maj(); });
      choix(g, "Contraste", [[.8, "Doux"], [1, "Normal"], [1.3, "Fort"]], R.contraste, v => { R.contraste = +v; maj(); });
      const { a, st } = actions(c); let boutons = [];
      const fin = genre => exporter(st, boutons, async () => {
        st.textContent = "Création du fichier…"; await new Promise(q => setTimeout(q, 30));
        const m = plaque(true), pi = M3().pied(Math.min(R.largeur * .7, 90), 3.4), f = `portrait-${nomFichier(nom)}-${R.largeur}mm`;
        if (genre === "3mf") await enregistrer(f + ".3mf", await M3().m3mf([{ nom, mesh: m, places: [[128, 118]] }, { nom: "Pied", mesh: pi, places: [[128, 158]] }], nom), T3MF);
        else { const P = pi.positions.slice(); for (let i = 1; i < P.length; i += 3) P[i] += 40; await enregistrer(f + ".stl", M3().stl([m, { positions: P, triangles: pi.triangles }], nom), TSTL); }
        st.textContent = "Fichier enregistré : la plaque et son pied.";
      });
      boutons = [btn(a, "Télécharger pour Bambu Studio (3MF)", () => fin("3mf"), "btn or"), btn(a, "Télécharger en STL", () => fin("stl"), "btn")]; boutons.forEach(b => b.disabled = true);
      conseils(c, ["PLA blanc, plaque debout (comme dans le fichier), avec une bordure (brim) d'au moins 5 mm.", "Remplissage à 100 %, couche de 0,12 mm, sans support.", "L'A1 déplace son plateau : pour une plaque haute, ralentis la paroi extérieure (50 mm/s ou moins).", "Glisse ensuite la plaque dans le pied et place une lumière derrière."]);
      info.textContent = "Chargement de l'image…";
      chargerImage(p.image).then(i => { img = i; boutons.forEach(b => b.disabled = false); maj(); }).catch(() => { if (t === tour) info.textContent = "Image inaccessible pour l'instant. Vérifie ta connexion et réessaie."; });
    }

    // ----- 3. figurine détaillée par IA -----
    function pageIA(c) {
      e("p", { text: "Pour une vraie sculpture à l'image du personnage, un outil d'IA transforme une illustration en modèle 3D. MakerLab, de Bambu Lab, le fait dans le navigateur et donne un fichier pour Bambu Studio." }, c);
      const o = e("ol", { class: "fig3d-etapes" }, c), li = t => { const l = e("li", {}, o); e("p", { text: t }, l); return l; }, st = e("p", { class: "aide", "aria-live": "polite" });
      const c0 = deviner(p), O = M3().OPTIONS, N = (k, v) => (O[k].find(q => q[0] === v) || [, ""])[1].toLowerCase(), desc = (p.classe || p.genre || (c0.reconnu ? N("espece", c0.conf.espece) : "")).split(" — ")[0];
      const invite = `À partir de l'image jointe, crée une illustration de référence pour une figurine imprimée en 3D : ${nom}${desc ? `, ${desc}` : ""}. Un seul personnage, en pied, de face, debout, des pieds à la tête, centré, sur fond blanc uni. Garde son visage, ses couleurs, sa tenue et son équipement. Pose stable, jambes légèrement écartées, bras et armes près du corps, cape et cheveux en masses épaisses. Aucun élément flottant, aucune fumée, aucun effet lumineux, aucun texte, aucun socle. Lumière douce et uniforme, sans ombre portée.`;
      const l1 = li("Prépare une image nette : personnage en pied, fond uni, rien qui flotte. Les portraits avec un décor donnent de mauvais résultats. Joins le portrait à Gemini avec cette invite.");
      e("textarea", { readonly: true, rows: 6, "aria-label": "Invite pour Gemini", "data-brut": "" }, l1).value = invite; const r1 = e("div", { class: "fig3d-actions" }, l1);
      btn(r1, "Copier l'invite pour Gemini", async () => { try { await navigator.clipboard.writeText(invite); st.textContent = "Invite copiée."; } catch (er) { const ta = l1.querySelector("textarea"); ta.focus(); ta.select(); st.textContent = "Copie l'invite sélectionnée."; } }, "btn or");
      if (p.image) btn(r1, "Télécharger le portrait", async () => { try { const { blob } = await chargerImage(p.image); await enregistrer(`portrait-${nomFichier(nom)}.${/png/.test(blob.type) ? "png" : /webp/.test(blob.type) ? "webp" : "jpg"}`, blob, blob.type); st.textContent = "Portrait enregistré."; } catch (er) { st.textContent = "Image inaccessible pour l'instant."; } }, "btn");
      const l2 = li("Dépose l'image de Gemini dans Aimia, le studio IA de MakerLab. Il faut un compte MakerWorld ; après les essais gratuits, chaque génération coûte des crédits (le prix est affiché avant de lancer).");
      e("a", { class: "btn", href: LIEN_IA, target: "_blank", rel: "noopener", text: "Ouvrir MakerLab" }, e("div", { class: "fig3d-actions" }, l2));
      li("Exporte en 3MF ou en STL, ouvre le fichier dans Bambu Studio et active les supports arborescents.");
      c.appendChild(st);
    }
    dessiner(); x.focus();
  }

  const bouton = (parent, p, cls = "btn") => { const b = btn(parent, "🖨 Impression 3D", () => ouvrir(p), cls); return b; };
  window.LC_FIG = { ouvrir, bouton, deviner };
})();
