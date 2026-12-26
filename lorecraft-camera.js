// Lorecraft : suivi des figurines par caméra.
// Quatre marqueurs (A, B, C, D) délimitent la table ; chaque figurine a un marqueur numéroté.
// Deux modes : une grille d'essai (rien n'est enregistré) ou le vrai plateau de la campagne (les jetons suivent).
// Les images restent sur l'appareil : seules les cases des jetons sont envoyées.
(function () {
  "use strict";
  const e = (tag, attrs, parent) => el(tag, attrs || {}, parent);
  const btn = (parent, texte, fn, cls = "btn") => { const b = e("button", { class: cls, type: "button", text: texte }, parent); b.onclick = fn; return b; };
  const PDF = "marqueurs-lorecraft.pdf", COINS = ["A", "B", "C", "D"], PREMIER = 4, NB = 16;   // marqueurs 0 à 3 : coins ; 4 à 19 : figurines 1 à 16
  const STABLE = 450;        // ms dans la même case avant de déplacer le jeton (une main qui passe ne compte pas)
  const PERDU = 1500;        // ms sans voir un marqueur avant de le dire « caché » (sa position est gardée)

  if (typeof DICT_EN !== "undefined") Object.assign(DICT_EN, {
    "📷 Suivi par caméra": "📷 Camera tracking", "Suivi par caméra": "Camera tracking", "Grille d'essai": "Test grid", "Plateau de la campagne": "Campaign board", "Marqueurs à imprimer": "Markers to print",
    "Démarrer la caméra": "Start camera", "Remettre les jetons comme avant": "Put tokens back", "Qui a quel marqueur": "Who has which marker", "Aucun": "None", "Changer de caméra": "Switch camera",
    "Essai : rien n'est enregistré.": "Test: nothing is saved.", "Les jetons de la campagne suivent tes figurines.": "Campaign tokens follow your miniatures.", "Ouverture de la caméra…": "Opening camera…"
  });

  const style = document.createElement("style");
  style.textContent = `
.lc-cam { position: fixed; inset: 0; z-index: 10005; background: var(--nuit, #0e1122); color: var(--encre, #ebe8f4); display: flex; flex-direction: column; }
.lc-cam-tete { display: flex; align-items: center; gap: 8px; padding: calc(8px + env(safe-area-inset-top)) 12px 8px; border-bottom: 1px solid var(--trait, #2b3256); }
.lc-cam-tete h2 { font: 20px/1.2 var(--display, serif); margin: 0 auto 0 0; }
.lc-cam-tete .btn { min-height: 44px; min-width: 44px; }
.lc-cam-corps { flex: 1; overflow: auto; padding: 12px 12px calc(24px + env(safe-area-inset-bottom)); display: grid; gap: 12px; align-content: start; max-width: 1200px; width: 100%; margin: 0 auto; box-sizing: border-box; }
.lc-cam-modes { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; background: var(--voile, #161b33); border: 1px solid var(--trait, #2b3256); border-radius: 14px; padding: 4px; }
.lc-cam-modes button { min-height: 44px; border: 0; border-radius: 10px; background: none; color: var(--brume, #a2a5c2); font: inherit; font-weight: 600; cursor: pointer; }
.lc-cam-modes button[aria-pressed="true"] { background: var(--suno, #e9b949); color: #1b1606; }
.lc-cam-modes button:disabled { opacity: .45; cursor: default; }
.lc-cam p { margin: 0; } .lc-cam [hidden] { display: none !important; }
.lc-cam-vues { display: grid; gap: 12px; }
.lc-cam-video { position: relative; border-radius: 14px; overflow: hidden; background: #000; border: 1px solid var(--trait, #2b3256); min-height: 180px; display: grid; place-items: center; }
.lc-cam-video video { display: block; width: 100%; max-height: 56vh; object-fit: contain; }
.lc-cam-video canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
.lc-cam-depart { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 10px; padding: 16px; text-align: center; background: var(--voile, #161b33); }
.lc-cam-depart[hidden] { display: none; }
.lc-cam-depart .btn { min-height: 48px; font-size: 16px; }
.lc-cam-etat { padding: 10px 14px; border-radius: 12px; border: 1px solid var(--trait, #2b3256); background: var(--voile, #161b33); font-size: 15px; }
.lc-cam-etat.ok { border-color: #9ccc65; } .lc-cam-etat.alerte { border-color: var(--alerte, #ff8a7a); }
.lc-cam-etat small { display: block; color: var(--brume, #a2a5c2); font-size: 13px; }
.lc-cam-plan { width: 100%; height: auto; display: block; border-radius: 14px; border: 1px solid var(--trait, #2b3256); background: #070914; }
.lc-cam-liste { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; margin-top: 8px; }
.lc-cam-liste label { display: flex; align-items: center; gap: 8px; justify-content: space-between; padding: 6px 12px; border: 1px solid var(--trait, #2b3256); border-radius: 10px; background: var(--voile, #161b33); min-width: 0; }
.lc-cam-liste span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lc-cam-liste select { min-height: 40px; font-size: 16px; }
.lc-cam details summary { cursor: pointer; min-height: 40px; display: flex; align-items: center; font-weight: 600; color: var(--luno, #a9c6ff); }
.lc-cam ol { margin: 0; padding-left: 22px; line-height: 1.5; } .lc-cam li { margin: 4px 0; }
.lc-cam-bas { display: flex; flex-wrap: wrap; gap: 8px; } .lc-cam-bas .btn { min-height: 44px; display: inline-flex; align-items: center; text-decoration: none; color: inherit; }
@media (min-width: 860px) { .lc-cam-vues { grid-template-columns: 1fr 1fr; align-items: start; } }`;
  document.head.appendChild(style);

  // ---------- géométrie ----------
  // Homographie qui envoie les 4 points « de » sur les 4 points « vers » (élimination de Gauss, 8 inconnues).
  function homographie(de, vers) {
    const M = [];
    for (let i = 0; i < 4; i++) { const [x, y] = de[i], [u, v] = vers[i]; M.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-9) return null; [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 9; k++) M[r][k] -= f * M[c][k]; }
    }
    return [...M.map((l, i) => l[8] / l[i]), 1];
  }
  const appliquer = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
  // Vrai centre d'un marqueur vu de biais : le croisement de ses diagonales (la moyenne des coins serait décalée).
  function centre([a, b, c, d]) {
    const x1 = c[0] - a[0], y1 = c[1] - a[1], x2 = d[0] - b[0], y2 = d[1] - b[1], k = x1 * y2 - y1 * x2;
    if (Math.abs(k) < 1e-6) return [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    const t = ((b[0] - a[0]) * y2 - (b[1] - a[1]) * x2) / k; return [a[0] + x1 * t, a[1] + y1 * t];
  }
  // A, B, C, D doivent se suivre dans le sens des aiguilles d'une montre.
  const bonOrdre = q => q.every((p, i) => { const b = q[(i + 1) % 4], c = q[(i + 2) % 4]; return (b[0] - p[0]) * (c[1] - b[1]) - (b[1] - p[1]) * (c[0] - b[0]) > 0; });

  // ---------- fenêtre ----------
  // api : { plateau(), combattants(), campagne(), geo, image(id), deplacer([{ id, x, y }]), remettre(jetons), fin() }
  function ouvrir(api) {
    document.querySelectorAll(".lc-cam").forEach(x => x._fermer());
    const G = api.geo, retour = document.activeElement;
    const essaiPl = { image: "", w: 0, h: 0, case: 100, ox: 0, oy: 0, cols: 12, rows: 8, hex: true, jetons: {}, libres: [], reveles: [] };
    let mode = "essai", flux = null, worker = null, marche = false, occupe = false, largeur = 1920, lent = 0, verrou = null, avantJetons = null, face = "environment", minuteur = 0, ferme = false;
    let table = null, coinsCal = null, dimsImg = { w: 0, h: 0 }, coinsVus = {}, bouge = false, desordre = false, dernierMs = 0;
    let suivis = {};           // numéro → { px, pt, case, depuis, cand, vu }
    const pl = () => mode === "essai" ? essaiPl : api.plateau();

    // ----- qui a quel marqueur -----
    const CLE = () => "lorecraft-camera-" + (api.campagne() || "x");
    const cleDe = k => k.camp === "pj" && k.ref ? "pj:" + k.ref : k.id;
    function attributions() {     // combattant.id → numéro (0 = aucun) ; les choix faits à la main passent d'abord, puis PJ, puis les autres
      const l = [...api.combattants()].sort((a, b) => (b.camp === "pj") - (a.camp === "pj")), m = lire(CLE(), {}) || {}, out = {}, pris = new Set();
      l.forEach(k => { const n = m[cleDe(k)]; if (n !== undefined && (n === 0 || !pris.has(n))) { out[k.id] = n; if (n) pris.add(n); } });
      l.forEach(k => { if (out[k.id] !== undefined) return; let n = 1; while (pris.has(n)) n++; out[k.id] = n <= NB ? n : 0; if (n <= NB) pris.add(n); });
      return out;
    }
    const combattantDe = num => { const a = attributions(); return api.combattants().find(k => a[k.id] === num); };
    const nomDeNum = num => { if (mode === "essai") return "Figurine " + num; const k = combattantDe(num); return k ? k.nom : null; };

    // ----- écran -----
    const page = e("div", { class: "lc-cam", role: "dialog", "aria-modal": "true", "aria-label": "Suivi par caméra" }, document.body);
    const tete = e("div", { class: "lc-cam-tete" }, page); e("h2", { text: "Suivi par caméra" }, tete);
    const bf = btn(tete, "×", () => fermer(), "btn"); bf.setAttribute("aria-label", "Fermer");
    const corps = e("div", { class: "lc-cam-corps" }, page);
    const mo = e("div", { class: "lc-cam-modes", role: "group", "aria-label": "Mode" }, corps);
    const bEssai = btn(mo, "Grille d'essai", () => changerMode("essai"), ""), bReel = btn(mo, "Plateau de la campagne", () => changerMode("reel"), "");
    const note = e("p", { class: "aide" }, corps);
    const etatEl = e("div", { class: "lc-cam-etat", role: "status" }, corps), etatT = e("span", {}, etatEl), etatS = e("small", {}, etatEl);
    const vues = e("div", { class: "lc-cam-vues" }, corps), cadre = e("div", { class: "lc-cam-video" }, vues);
    const video = e("video", { playsinline: true, muted: true, autoplay: true }, cadre); video.muted = true;
    const cal = e("canvas", { "aria-hidden": "true" }, cadre);
    const dep = e("div", { class: "lc-cam-depart" }, cadre); const depT = e("p", { text: "Les images restent sur ton appareil." }, dep);
    const bDep = btn(dep, "Démarrer la caméra", () => demarrer(), "btn or");
    const plan = e("canvas", { class: "lc-cam-plan", role: "img", "aria-label": "Plan de la table" }, vues);
    const det = e("details", {}, corps); e("summary", { text: "Qui a quel marqueur" }, det); const liste = e("div", { class: "lc-cam-liste" }, det);
    const aide = e("details", { open: true }, corps); e("summary", { text: "Comment installer la table" }, aide); const ol = e("ol", {}, aide);
    const bas = e("div", { class: "lc-cam-bas" }, corps);
    e("a", { class: "btn", href: PDF, target: "_blank", rel: "noopener", text: "🖨 Marqueurs à imprimer" }, bas);
    btn(bas, "Changer de caméra", () => { face = face === "environment" ? "user" : "environment"; if (flux) demarrer(); }, "btn");
    const bRem = btn(bas, "↩ Remettre les jetons comme avant", () => { if (avantJetons) { const j = avantJetons; suspendre = true; api.remettre(j); changerMode("essai"); suspendre = false; etat("Jetons remis comme avant"); } }, "btn");
    let suspendre = false;

    function changerMode(m) {
      if (m === "reel" && !reelPossible()) m = "essai";
      if (m === "reel" && mode !== "reel") avantJetons = JSON.parse(JSON.stringify(api.plateau().jetons || {}));
      mode = m; suivis = {}; essaiPl.jetons = {}; table = null; coinsCal = null; image = null; imageSrc = "";
      dessinerMode();
    }
    const reelPossible = () => !!(api.campagne() && api.combattants().length);
    function dessinerMode() {
      const p = pl(), d = G.dimsPl(p), pas = G.pasCase(p), cm = x => Math.round(x / pas * 4), n = G.nbCases(p);
      bEssai.setAttribute("aria-pressed", String(mode === "essai")); bReel.setAttribute("aria-pressed", String(mode === "reel")); bReel.disabled = !reelPossible();
      note.textContent = mode === "essai" ? "Essai : rien n'est enregistré." + (reelPossible() ? "" : " Pour brancher le vrai plateau, lance d'abord un combat avec des combattants.") : "Les jetons de la campagne suivent tes figurines." + (api.plateau().visible ? " Les joueurs voient les déplacements." : "");
      bRem.hidden = !(mode === "reel" && avantJetons); det.hidden = mode === "essai";
      ol.innerHTML = "";
      const lignes = ["Imprime les marqueurs à 100 % (sans « ajuster à la page »), sur du papier mat, puis découpe en gardant la bordure blanche.",
        `Pose les coins A, B, C, D dans le sens des aiguilles d'une montre, A en haut à gauche. Leurs centres forment un rectangle d'environ ${cm(d.w)} × ${cm(d.h)} cm, pour des cases de 4 cm.`,
        "Fixe le téléphone au-dessus de la table, les quatre coins bien visibles, sans reflet.",
        "Pose les marqueurs numérotés à plat. Une figurine posée dessus le cache : place-la juste à côté pour l'essai."];
      if (n.c * 4 > 160 || n.r * 4 > 110) lignes.push(`Attention : cette carte a ${n.c} × ${n.r} cases. Elle est grande pour une table ; essaie d'abord une carte de combat plus petite.`);
      lignes.forEach(t => e("li", { text: t }, ol));
      dessinerListe(); dessinerPlan(); dessinerEtat();
    }
    function dessinerListe() {
      liste.innerHTML = ""; if (mode === "essai") return; const a = attributions();
      api.combattants().forEach(k => {
        const l = e("label", {}, liste); e("span", { text: k.nom, "data-brut": "" }, l); const s = e("select", { "aria-label": "Marqueur de " + k.nom }, l);
        e("option", { value: 0, text: "Aucun" }, s); for (let i = 1; i <= NB; i++) e("option", { value: i, text: "n° " + i }, s); s.value = String(a[k.id]);
        s.onchange = () => {
          const m = lire(CLE(), {}) || {}, n = +s.value, autre = n && api.combattants().find(x => x.id !== k.id && a[x.id] === n);
          // On fige l'attribution de tout le monde ; si le numéro était pris, les deux s'échangent.
          api.combattants().forEach(x => { m[cleDe(x)] = a[x.id]; }); m[cleDe(k)] = n; if (autre) m[cleDe(autre)] = a[k.id];
          ecrire(CLE(), m); suivis = {}; dessinerListe();
        };
      });
    }

    // ----- caméra -----
    const ERREURS = { NotAllowedError: "L'accès à la caméra est refusé. Autorise-la dans les réglages du site (icône à gauche de l'adresse), puis réessaie.", NotFoundError: "Aucune caméra trouvée sur cet appareil.", NotReadableError: "La caméra est déjà utilisée par une autre app. Ferme-la, puis réessaie." };
    function arreterFlux() { marche = false; clearTimeout(minuteur); if (flux) flux.getTracks().forEach(t => t.stop()); flux = null; }
    async function demarrer() {
      arreterFlux(); dep.hidden = false; bDep.disabled = true; depT.textContent = "Ouverture de la caméra…";
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw { name: "NotFoundError" };
        const f = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: face }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (ferme) { f.getTracks().forEach(t => t.stop()); return; }
        flux = f; const piste = f.getVideoTracks()[0];
        piste.onended = () => { if (flux === f) { arreterFlux(); dep.hidden = false; depT.textContent = "La caméra s'est arrêtée."; dessinerEtat(); } };
        const cap = piste.getCapabilities ? piste.getCapabilities() : {};
        if ((cap.focusMode || []).includes("continuous")) piste.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
        video.srcObject = f; await video.play();
        dep.hidden = true; aide.open = false; marche = true; table = null; coinsCal = null; occupe = false;
        if (!worker) { worker = new Worker("lorecraft-camera-worker.js"); worker.onmessage = recevoir; worker.onerror = () => { arreterFlux(); dep.hidden = false; depT.textContent = "Le lecteur de marqueurs n'a pas pu se charger. Vérifie ta connexion, puis réessaie."; worker = null; }; }
        garderAllume(); envoyer();
      } catch (er) { arreterFlux(); depT.textContent = ERREURS[er && er.name] || "Caméra impossible à ouvrir : " + ((er && er.message) || er); }
      bDep.disabled = false; dessinerEtat();
    }
    async function garderAllume() { try { if (navigator.wakeLock && !document.hidden) verrou = await navigator.wakeLock.request("screen"); } catch (er) { /* facultatif */ } }
    const visible = () => { if (!document.hidden && marche) { garderAllume(); video.play().catch(() => {}); } };
    document.addEventListener("visibilitychange", visible);

    const tampon = document.createElement("canvas"), tx = tampon.getContext("2d", { willReadFrequently: true });
    function envoyer() {
      clearTimeout(minuteur); if (!marche || !worker) return;
      if (occupe || document.hidden || !video.videoWidth) { minuteur = setTimeout(envoyer, 120); return; }
      const grand = Math.max(video.videoWidth, video.videoHeight), k = Math.min(1, largeur / grand), w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k);
      if (tampon.width !== w || tampon.height !== h) { tampon.width = w; tampon.height = h; }
      tx.drawImage(video, 0, 0, w, h); const d = tx.getImageData(0, 0, w, h).data.buffer;
      occupe = true; worker.postMessage({ w, h, data: d }, [d]);
    }
    function recevoir(ev) {
      occupe = false; if (!marche) return; const { w, h, marqueurs, ms } = ev.data;
      // Téléphone trop lent : image un peu plus petite.
      dernierMs = ms; lent = ms > 420 ? lent + 1 : 0; if (lent > 4 && largeur > 1280) { largeur = 1280; lent = 0; }
      if (dimsImg.w !== w || dimsImg.h !== h) { dimsImg = { w, h }; table = null; coinsCal = null; }
      analyser(marqueurs); dessinerVideo(marqueurs); dessinerPlan(); dessinerEtat();
      minuteur = setTimeout(envoyer, Math.max(30, 160 - ms));
    }

    // ----- des marqueurs aux cases -----
    function analyser(ms) {
      const p = pl(), d = G.dimsPl(p), t = performance.now(), n = G.nbCases(p);
      coinsVus = {}; ms.forEach(m => { if (m.id < 4) coinsVus[m.id] = centre(m.coins); });
      const nbV = Object.keys(coinsVus).length, ecart = coinsCal ? Math.max(0, ...Object.entries(coinsVus).map(([i, c]) => Math.hypot(c[0] - coinsCal[i][0], c[1] - coinsCal[i][1]))) / Math.max(dimsImg.w, dimsImg.h) : 0;
      desordre = false;
      if (nbV === 4) {
        const q = [0, 1, 2, 3].map(i => coinsVus[i]);
        if (bonOrdre(q)) { coinsCal = coinsCal && ecart < .01 ? coinsCal.map((c, i) => [c[0] * .7 + q[i][0] * .3, c[1] * .7 + q[i][1] * .3]) : q; bouge = false; }
        else { desordre = true; coinsCal = null; }
      } else if (coinsCal && ecart > .02) bouge = true;   // un coin caché ne gêne pas, mais une caméra déplacée oui
      const v = [[0, 0], [d.w, 0], [d.w, d.h], [0, d.h]];
      const H = coinsCal && homographie(coinsCal, v), I = coinsCal && homographie(v, coinsCal);
      table = H && I ? { H, I } : null;
      if (!table || bouge) return;
      const mouv = [];
      ms.forEach(m => {
        const num = m.id - PREMIER + 1; if (num < 1 || num > NB) return;
        const c = centre(m.coins), pt = appliquer(table.H, c[0], c[1]), s = suivis[num] || (suivis[num] = {}); s.pt = pt; s.vu = t;
        const pas = G.pasCase(p), marge = pas * .5;
        s.hors = pt[0] < -marge || pt[1] < -marge || pt[0] > d.w + marge || pt[1] > d.h + marge; if (s.hors) { s.cand = null; return; }
        let k = G.caseDuPoint(p, pt[0], pt[1]); k = { x: Math.max(0, Math.min(n.c - 1, k.x)), y: Math.max(0, Math.min(n.r - 1, k.y)) };
        // Sur la ligne entre deux cases, la figurine garde sa case (sinon le jeton sauterait sans arrêt).
        if (s.case) { const q = G.centreCase(p, s.case.x, s.case.y); if (Math.hypot(q.x - pt[0], q.y - pt[1]) < pas * .62) k = s.case; }
        const cle = k.x + ":" + k.y; if (s.cand !== cle) { s.cand = cle; s.depuis = t; }
        s.roche = !!(p.vision && !G.estSol(p, k.x, k.y, n)); if (s.roche) return;
        if (t - s.depuis >= STABLE && (!s.case || s.case.x !== k.x || s.case.y !== k.y)) { s.case = k; mouv.push([num, k]); }
      });
      if (!mouv.length || suspendre) return;
      if (mode === "essai") mouv.forEach(([num, k]) => { essaiPl.jetons[num] = k; });
      else {
        const l = mouv.map(([num, k]) => { const c = combattantDe(num), j = c && p.jetons[c.id]; return c && !(j && j.x === k.x && j.y === k.y) ? { id: c.id, x: k.x, y: k.y } : null; }).filter(Boolean);
        if (l.length) api.deplacer(l);
      }
    }

    // ----- dessin -----
    const cx = cal.getContext("2d");
    function dessinerVideo(ms) {
      const { w, h } = dimsImg, p = pl(), n = G.nbCases(p), u = Math.max(w, h) / 1000; if (cal.width !== w || cal.height !== h) { cal.width = w; cal.height = h; } cx.clearRect(0, 0, w, h);
      const poly = pts => { cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.closePath(); };
      const coins = (i, j) => p.hex ? G.coinsHex(p, i, j) : [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => [p.ox + (i + a) * p.case, p.oy + (j + b) * p.case]);
      if (table && !bouge) {
        // La grille se dessine sur l'image de la table : un avant-goût de ce que le projecteur montrera.
        cx.lineWidth = 1.2 * u; cx.strokeStyle = "rgba(169,198,255,.6)";
        if (n.c * n.r <= 1500) for (let j = 0; j < n.r; j++) for (let i = 0; i < n.c; i++) { poly(coins(i, j).map(q => appliquer(table.I, q[0], q[1]))); cx.stroke(); }
        Object.values(suivis).forEach(s => { if (!s.case) return; poly(coins(s.case.x, s.case.y).map(q => appliquer(table.I, q[0], q[1]))); cx.fillStyle = "rgba(233,185,73,.35)"; cx.fill(); cx.strokeStyle = "#e9b949"; cx.lineWidth = 3 * u; cx.stroke(); });
      }
      cx.font = `700 ${22 * u}px system-ui, sans-serif`; cx.textAlign = "center"; cx.textBaseline = "bottom"; cx.lineJoin = "round";
      ms.forEach(m => {
        const coin = m.id < 4, num = m.id - PREMIER + 1; if (!coin && num > NB) return; const nom = coin ? COINS[m.id] : nomDeNum(num) || "n° " + num;
        poly(m.coins); cx.strokeStyle = coin ? "#a9c6ff" : "#e9b949"; cx.lineWidth = 4 * u; cx.stroke();
        const x = centre(m.coins)[0], y = Math.max(26 * u, Math.min(...m.coins.map(q => q[1])) - 5 * u); cx.strokeStyle = "rgba(14,17,34,.9)"; cx.lineWidth = 6 * u; cx.strokeText(nom, x, y); cx.fillStyle = "#fff"; cx.fillText(nom, x, y);
      });
    }
    let image = null, imageSrc = "";
    function dessinerPlan() {
      const p = pl(), d = G.dimsPl(p), n = G.nbCases(p), k = Math.min(1, 1000 / d.w), t = performance.now(); if (plan.width !== Math.round(d.w * k) || plan.height !== Math.round(d.h * k)) { plan.width = Math.round(d.w * k); plan.height = Math.round(d.h * k); }
      if (p.image && imageSrc !== p.image) { imageSrc = p.image; const im = new Image(); im.onload = () => { if (!ferme && imageSrc === p.image) { image = im; dessinerPlan(); } }; im.src = api.image(p.image); }
      const x = plan.getContext("2d"); x.setTransform(k, 0, 0, k, 0, 0); x.fillStyle = "#1a1f38"; x.fillRect(0, 0, d.w, d.h); if (p.image && image) x.drawImage(image, 0, 0, d.w, d.h);
      x.strokeStyle = "rgba(235,232,244,.28)"; x.lineWidth = 1 / k;
      if (n.c * n.r <= 4000) { x.beginPath(); for (let j = 0; j < n.r; j++) for (let i = 0; i < n.c; i++) { if (p.hex) G.coinsHex(p, i, j).forEach((q, m) => m ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])), x.closePath(); else x.rect(p.ox + i * p.case, p.oy + j * p.case, p.case, p.case); } x.stroke(); }
      const r = Math.max(G.pasCase(p) * .4, 9 / k), pastille = (pos, texte, couleur, cache) => { const c = G.centreCase(p, pos.x, pos.y); x.globalAlpha = cache ? .45 : 1; x.beginPath(); x.arc(c.x, c.y, r, 0, 7); x.fillStyle = couleur; x.fill(); x.lineWidth = 2 / k; x.strokeStyle = "#0e1122"; x.stroke(); x.fillStyle = "#0e1122"; x.font = `700 ${r}px system-ui, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(texte, c.x, c.y); x.globalAlpha = 1; };
      const COUL = { pj: "#a9c6ff", allie: "#9ccc65", ennemi: "#ff6f91" };
      if (mode === "essai") Object.entries(p.jetons).forEach(([num, pos]) => pastille(pos, num, "#e9b949", t - ((suivis[num] || {}).vu || 0) > PERDU));
      else { const a = attributions(); api.combattants().forEach(c => { const pos = p.jetons[c.id]; if (pos) pastille(pos, a[c.id] ? String(a[c.id]) : "·", COUL[c.camp] || "#8e9bb5", !a[c.id] || !suivis[a[c.id]] || t - suivis[a[c.id]].vu > PERDU); }); }
    }
    function dessinerEtat() {
      let a = "", b = "", cls = ""; const manque = COINS.filter((c, i) => !coinsVus[i]), t = performance.now();
      if (!marche) { a = "Caméra arrêtée."; b = "Imprime les marqueurs, installe la table, puis démarre la caméra."; }
      else if (desordre) { a = "Les coins ne sont pas dans le bon ordre."; b = "Place A, B, C, D dans le sens des aiguilles d'une montre."; cls = "alerte"; }
      else if (bouge) { a = "La caméra ou un coin a bougé."; b = "Dégage les quatre coins pour repérer la table à nouveau."; cls = "alerte"; }
      else if (!table) { a = manque.length === 4 ? "Je cherche les coins de la table…" : "Coins à dégager : " + manque.join(", "); b = "Les quatre coins doivent être visibles en même temps, au début seulement."; }
      else {
        const l = Object.entries(suivis).filter(([num]) => mode === "essai" || nomDeNum(num | 0)), vus = l.filter(([, s]) => t - s.vu <= PERDU), caches = l.filter(([, s]) => t - s.vu > PERDU), roche = vus.filter(([, s]) => s.roche), hors = vus.filter(([, s]) => s.hors);
        a = vus.length ? `Table repérée. ${vus.length} figurine${vus.length > 1 ? "s" : ""} suivie${vus.length > 1 ? "s" : ""}.` : "Table repérée. Pose un marqueur numéroté sur la grille."; cls = "ok";
        const noms = x => x.map(([num]) => nomDeNum(num | 0)).join(", ");
        b = [caches.length && "Cachées (position gardée) : " + noms(caches), hors.length && "Hors de la grille : " + noms(hors), roche.length && "Sur de la roche, jeton non déplacé : " + noms(roche)].filter(Boolean).join(" · ") || `Lecture : ${Math.round(dernierMs)} ms par image`;
      }
      etatEl.className = "lc-cam-etat " + cls; if (etatT.textContent !== a) etatT.textContent = a; if (etatS.textContent !== b) etatS.textContent = b;
    }

    function fermer() {
      if (ferme) return; ferme = true; arreterFlux(); if (worker) worker.terminate(); if (verrou) verrou.release().catch(() => {});
      document.removeEventListener("visibilitychange", visible); document.removeEventListener("keydown", touche, true); page.remove(); api.fin(); if (retour && retour.isConnected) retour.focus();
    }
    const touche = ev => { if (ev.key === "Escape") { ev.stopPropagation(); fermer(); } };
    document.addEventListener("keydown", touche, true); page._fermer = fermer;
    dessinerMode(); bDep.focus();
  }
  window.LC_CAM = { ouvrir, homographie, appliquer };
})();
