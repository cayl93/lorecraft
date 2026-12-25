// Lorecraft : importer l'enregistrement d'une séance fait ailleurs (téléphone, enregistreur),
// depuis l'appareil ou depuis Google Drive. L'audio est allégé dans le navigateur (mono, Opus) pour
// tenir dans le bucket privé « seances-audio » (50 Mo max), puis suit le même chemin qu'une séance
// enregistrée dans l'app : transcription, voix, analyse.
(function () {
  "use strict";
  const e = (tag, attrs, parent) => el(tag, attrs || {}, parent);
  const btn = (parent, texte, fn, cls = "btn") => { const b = el("button", { class: cls, type: "button", text: texte }, parent); b.onclick = fn; return b; };
  const MO = 1048576, CIBLE = 44 * MO, DIRECT = 45 * MO;
  const DRIVE = "https://www.googleapis.com/drive/v3/files";
  const PORTEE = "https://www.googleapis.com/auth/drive.readonly";
  const CLE_RETOUR = "lc-import-drive";
  const TYPES = { m4a: "audio/mp4", mp4: "audio/mp4", mp3: "audio/mpeg", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", webm: "audio/webm" };
  const extension = nom => ((/\.([a-z0-9]{2,4})$/i.exec(nom || "") || [])[1] || "").toLowerCase();
  const taille = o => o >= MO ? (o / MO).toFixed(o < 10 * MO ? 1 : 0).replace(".", ",") + " Mo" : Math.max(1, Math.round(o / 1024)) + " ko";
  const dureeTexte = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : m ? `${m} min` : `${Math.round(s)} s`; };
  class Annule extends Error {}

  // Heure de début lue dans le nom du fichier : « Voice 261222_184540 », « 20261222-1845 », « 2026-12-22 18.45.40 »…
  function debutDuNom(nom) {
    const m = /(?<!\d)(20\d{2}|\d{2})[-_. ]?(\d{2})[-_. ]?(\d{2})[-_. T]+(\d{2})[-_.:h ]?(\d{2})(?:[-_.: ]?(\d{2}))?(?!\d)/.exec(nom || "");
    if (!m) return null;
    const [a, mo, j, h, mi, s] = [m[1].length === 2 ? 2000 + +m[1] : +m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0)];
    if (mo < 1 || mo > 12 || j < 1 || j > 31 || h > 23 || mi > 59 || s > 59) return null;
    const d = new Date(a, mo - 1, j, h, mi, s);
    return d.getMonth() === mo - 1 && d.getTime() < Date.now() + 86400000 ? d.getTime() : null;
  }
  const pourChamp = t => { const d = new Date(t - new Date(t).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 19); };

  // ---------- allègement ----------
  let mbPromise = null;
  const mb = () => mbPromise || (mbPromise = import("./lorecraft-mediabunny.min.mjs").catch(x => { mbPromise = null; throw x; }));
  async function lireInfos(blob) {
    const M = await mb();
    const input = new M.Input({ formats: M.ALL_FORMATS, source: new M.BlobSource(blob) });
    try {
      const piste = await input.getPrimaryAudioTrack();
      if (!piste) throw new Error("aucune piste audio");
      return { duree: await piste.computeDuration() };
    } finally { input.dispose(); }
  }
  async function alleger(blob, secondes, progres, jeton) {
    const M = await mb();
    const debit = Math.max(8000, Math.min(24000, Math.floor(CIBLE * 8 / Math.max(1, secondes) * 0.94)));
    const input = new M.Input({ formats: M.ALL_FORMATS, source: new M.BlobSource(blob) });
    const cible = new M.BufferTarget();
    const output = new M.Output({ format: new M.OggOutputFormat(), target: cible });
    try {
      const conv = await M.Conversion.init({ input, output, tracks: "primary", video: { discard: true }, audio: { codec: "opus", numberOfChannels: 1, sampleRate: 48000, bitrate: debit, forceTranscode: true }, showWarnings: false });
      if (!conv.isValid) throw new Error("ce navigateur ne sait pas convertir ce fichier. Essaie avec Chrome sur un ordinateur");
      conv.onProgress = p => progres(p);
      jeton.arreter = () => conv.cancel();
      await conv.execute();
      return new Blob([cible.buffer], { type: "audio/ogg" });
    } catch (x) { if (jeton.annule) throw new Annule(); throw x; }
    finally { jeton.arreter = null; input.dispose(); }
  }

  // ---------- Google Drive ----------
  async function jetonDrive() { const s = await LORECRAFT.session(); return (s && s.provider_token) || null; }
  async function autoriserDrive(ctx) {
    const s = await LORECRAFT.session();
    try { sessionStorage.setItem(CLE_RETOUR, JSON.stringify({ campagne: ctx.campagne, t: Date.now() })); } catch (x) {}
    await LORECRAFT.connexionGoogle("#jdr", { scopes: PORTEE, courriel: s && s.user && s.user.email });
  }
  function retourDrive() {
    try { const r = JSON.parse(sessionStorage.getItem(CLE_RETOUR) || "null"); return r && Date.now() - r.t < 15 * 60000 ? r : null; } catch (x) { return null; }
  }
  const oublierRetour = () => { try { sessionStorage.removeItem(CLE_RETOUR); } catch (x) {} };
  async function appelDrive(url, options = {}) {
    const t = await jetonDrive();
    if (!t) { const x = new Error("autorisation"); x.autoriser = true; throw x; }
    const r = await fetch(url, { ...options, headers: { ...(options.headers || {}), Authorization: "Bearer " + t } });
    if (r.ok) return r;
    let d = {}; try { d = (await r.json()).error || {}; } catch (x) {}
    const texte = String(d.message || ""), raison = JSON.stringify(d);
    const x = new Error(texte || "Google Drive a répondu " + r.status); x.statut = r.status;
    if (/SERVICE_DISABLED|accessNotConfigured|has not been used in project/i.test(raison)) {
      x.lien = (/https:\/\/console\.[^\s"\\]+/.exec(raison) || ["https://console.cloud.google.com/apis/library/drive.googleapis.com"])[0];
      if (!/^https:\/\/console\.(cloud|developers)\.google\.com\//.test(x.lien)) x.lien = "https://console.cloud.google.com/apis/library/drive.googleapis.com";
      x.message = "Google Drive n'est pas encore activé pour Lorecraft dans Google Cloud. Active l'API, attends une minute, puis réessaie.";
    } else if (r.status === 401 || /insufficient|ACCESS_TOKEN_SCOPE/i.test(raison)) x.autoriser = true;
    else if (r.status === 404) x.message = "Fichier ou dossier introuvable avec ton compte Google. Demande à la personne de te le partager.";
    throw x;
  }
  const CHAMPS = "id,name,mimeType,size,createdTime,modifiedTime,shortcutDetails";
  const estAudio = f => /^audio\//.test(f.mimeType) || f.mimeType === "video/mp4" || !!TYPES[extension(f.name)];
  async function listerDrive(q) {
    const p = new URLSearchParams({ q, orderBy: "modifiedTime desc", pageSize: "50", fields: `files(${CHAMPS})`, supportsAllDrives: "true", includeItemsFromAllDrives: "true" });
    return ((await (await appelDrive(`${DRIVE}?${p}`)).json()).files || []);
  }
  const DOSSIER = "application/vnd.google-apps.folder";
  // Un lien collé peut mener à un fichier ou à un dossier.
  function idDuLien(t) { const m = /\/(?:folders|d)\/([\w-]{15,})|[?&]id=([\w-]{15,})|^([\w-]{25,})$/.exec(String(t || "").trim()); return m ? m[1] || m[2] || m[3] : null; }
  async function ouvrirLien(t) {
    const id = idDuLien(t); if (!id) throw new Error("Ce lien Google Drive n'est pas reconnu.");
    const f = await (await appelDrive(`${DRIVE}/${id}?fields=${encodeURIComponent(CHAMPS)}&supportsAllDrives=true`)).json();
    if (f.mimeType !== DOSSIER) { if (!estAudio(f)) throw new Error("Ce fichier n'est pas un enregistrement audio."); return { fichier: f }; }
    return { liste: (await listerDrive(`'${id}' in parents and trashed = false`)).filter(estAudio), nom: f.name };
  }
  async function telechargerDrive(f, progres, jeton) {
    const total = Number(f.size), pas = 8 * MO, parts = [];
    if (!total) throw new Error("Ce fichier est vide.");
    const ctl = new AbortController(); jeton.arreter = () => ctl.abort();
    try {
      for (let a = 0; a < total; a += pas) {
        const fin = Math.min(total, a + pas) - 1;
        for (let essai = 0; ; essai++) {
          if (jeton.annule) throw new Annule();
          try {
            const r = await appelDrive(`${DRIVE}/${f.id}?alt=media&supportsAllDrives=true`, { headers: { Range: `bytes=${a}-${fin}` }, signal: ctl.signal, cache: "no-store" });
            const b = await r.blob();
            if (b.size === total && fin - a + 1 !== total) { progres(1); return new File([b], f.name, { type: f.mimeType }); }
            if (b.size !== fin - a + 1) throw new Error("téléchargement incomplet");
            parts.push(b); break;
          } catch (x) {
            if (jeton.annule) throw new Annule();
            if (x.autoriser || x.lien || x.statut === 404 || x.statut === 403 || essai >= 3) throw x;
            await new Promise(ok => setTimeout(ok, 1000 * 2 ** essai));
          }
        }
        progres((fin + 1) / total);
      }
      return new File(parts, f.name, { type: f.mimeType });
    } finally { jeton.arreter = null; }
  }

  // ---------- fenêtre ----------
  function ouvrir(ctx, outils, depart) {
    document.querySelectorAll(".seance-fond").forEach(n => n.remove());
    const fond = e("div", { class: "lc-sort-fond seance-fond" }, document.body);
    const box = e("div", { class: "lc-sort seance-revision seance-prepa seance-import", role: "dialog", "aria-modal": "true", "aria-label": "Importer un enregistrement" }, fond);
    let jeton = { annule: false, arreter: null }, travail = false, veille = null;
    const garde = ev => { if (travail) { ev.preventDefault(); ev.returnValue = ""; } };
    window.addEventListener("beforeunload", garde);
    const stop = () => { jeton.annule = true; if (jeton.arreter) try { jeton.arreter(); } catch (x) {} };
    async function fermer() {
      if (travail && !(await LC_UI.confirmer("Arrêter l'importation ?", { oui: "Arrêter", non: "Continuer" }))) return;
      stop(); nettoyer();
    }
    function nettoyer() { travail = false; window.removeEventListener("beforeunload", garde); try { veille && veille.release(); } catch (x) {} fond.remove(); }
    btn(box, "×", fermer, "btn mini lc-sort-fermer").setAttribute("aria-label", "Fermer");
    e("h2", { text: "Importer un enregistrement" }, box);
    const corps = e("div", {}, box);
    const vider = () => { corps.innerHTML = ""; };

    function choix(message) {
      vider();
      e("p", { class: "aide", text: "Choisis l'audio de la séance. Il est allégé sur cet appareil avant d'être envoyé dans ta zone privée." }, corps);
      const g = e("div", { class: "seance-sources" }, corps);
      const f = e("input", { type: "file", accept: "audio/*,video/mp4,.m4a,.mp3,.ogg,.opus,.wav,.webm", hidden: true }, corps);
      f.onchange = () => { if (f.files[0]) details({ nom: f.files[0].name, taille: f.files[0].size, fichier: f.files[0] }); };
      const source = (icone, titre, sous, fn) => { const b = btn(g, "", fn, "btn seance-source"); e("span", { class: "seance-emoji", text: icone, "aria-hidden": "true" }, b); e("b", { text: titre }, b); e("small", { text: sous }, b); };
      source("📁", "Cet appareil", "Un fichier déjà téléchargé", () => f.click());
      source("☁", "Google Drive", "Tes fichiers et ceux partagés avec toi", () => drive());
      if (message) e("p", { class: "alerte-texte", role: "alert", text: message }, corps);
    }

    function erreurDrive(x, parent, refaire) {
      parent.innerHTML = "";
      if (x.autoriser) {
        e("p", { class: "aide", text: "Lorecraft a besoin de ton accord pour lire tes fichiers Google Drive (lecture seule). Google peut afficher un avertissement, parce que l'app n'est pas validée par Google. Tu reviendras ici ensuite." }, parent);
        btn(parent, "Autoriser Google Drive", () => autoriserDrive(ctx), "btn or"); return;
      }
      e("p", { class: "alerte-texte", role: "alert", text: x.message || "Google Drive ne répond pas." }, parent);
      const b = e("div", { class: "barre" }, parent);
      if (x.lien) e("a", { class: "btn or", href: x.lien, target: "_blank", rel: "noopener", text: "Activer Google Drive" }, b);
      btn(b, "Réessayer", refaire, "btn");
    }
    async function drive() {
      vider();
      const h = e("div", { class: "barre" }, corps); btn(h, "← Retour", () => choix(), "btn mini");
      const form = e("form", { class: "barre seance-lien" }, corps);
      const i = e("input", { type: "text", placeholder: "Coller un lien Drive (fichier ou dossier)", "aria-label": "Lien Google Drive" }, form);
      e("button", { class: "btn", text: "Ouvrir" }, form);
      const titre = e("h3", { text: "Enregistrements récents" }, corps);
      const z = e("div", { class: "seance-drive" }, corps);
      let tour = 0;
      const montrer = fs => {
        z.innerHTML = "";
        if (!fs.length) { e("p", { class: "aide", text: "Aucun enregistrement trouvé. Colle le lien du fichier ou du dossier qu'on t'a partagé." }, z); return; }
        fs.forEach(f => {
          const b = btn(z, "", () => details({ nom: f.name, taille: Number(f.size), drive: f }), "btn seance-fichier");
          e("b", { text: f.name }, b);
          e("small", { text: `${taille(Number(f.size) || 0)} · ${new Date(f.modifiedTime).toLocaleDateString("fr-CA", { dateStyle: "medium" })}` }, b);
        });
      };
      const charger = async fn => {
        const n = ++tour; z.textContent = "Chargement…";
        try { const r = await fn(); if (n === tour && z.isConnected) montrer(r); }
        catch (x) { if (n === tour && z.isConnected) erreurDrive(x, z, () => charger(fn)); }
      };
      form.onsubmit = ev => {
        ev.preventDefault(); if (!i.value.trim()) return;
        charger(async () => { const r = await ouvrirLien(i.value); titre.textContent = r.nom ? "Dossier : " + r.nom : "Fichier"; return r.liste || [r.fichier]; });
      };
      charger(() => listerDrive("trashed = false and (mimeType contains 'audio/' or mimeType = 'video/mp4')"));
    }

    function details(src) {
      vider();
      const devine = debutDuNom(src.nom);
      const c = e("div", { class: "seance-total" }, corps); c.textContent = `${src.nom} · ${taille(src.taille)}`;
      const l = e("label", { class: "champ" }, corps); e("span", { text: "Début de l'enregistrement" }, l);
      const i = e("input", { type: "datetime-local", step: "1", value: devine ? pourChamp(devine) : "" }, l);
      e("p", { class: "aide", text: devine ? "Lu dans le nom du fichier. Cette heure sert à comparer l'audio avec ce qui a été saisi dans l'app." : "Indique la date et l'heure réelles : elles servent à comparer l'audio avec ce qui a été saisi dans l'app." }, corps);
      const msg = e("p", { class: "alerte-texte", role: "alert", hidden: true }, corps);
      const b = e("div", { class: "barre seance-bas" }, corps);
      btn(b, "Importer", () => {
        const t = new Date(i.value).getTime();
        if (!t) { msg.hidden = false; msg.textContent = "Indique la date et l'heure du début."; i.focus(); return; }
        importer(src, t);
      }, "btn or");
      btn(b, "Changer de fichier", () => src.drive ? drive() : choix(), "btn");
    }

    async function importer(src, debut) {
      vider(); jeton = { annule: false, arreter: null }; travail = true;
      try { veille = await navigator.wakeLock.request("screen"); } catch (x) {}
      const J = jeton;
      e("p", { class: "aide", text: "Garde cette page ouverte et l'écran allumé." }, corps);
      const etape = e("p", { class: "seance-total", role: "status" }, corps);
      const barre = e("progress", { max: "1", value: "0", "aria-label": "Avancement" }, corps);
      const b = e("div", { class: "barre" }, corps); btn(b, "Annuler", fermer, "btn");
      const phase = texte => { etape.textContent = texte; barre.value = 0; return p => { barre.value = p; etape.textContent = `${texte} ${Math.round(p * 100)} %`; }; };
      const verifier = () => { if (J.annule) throw new Annule(); };
      try {
        const brut = src.fichier || (src.fichier = await telechargerDrive(src.drive, phase("Téléchargement depuis Google Drive…"), J));
        verifier(); phase("Lecture du fichier…"); barre.removeAttribute("value");
        const { duree } = await lireInfos(brut);
        if (!(duree > 0)) throw new Error("durée illisible");
        verifier();
        const ext = extension(brut.name), type = TYPES[ext];
        let blob, sortie;
        if (type && brut.size <= DIRECT && !/^video\//.test(brut.type)) { blob = new Blob([brut], { type }); sortie = ext; }
        else { blob = await alleger(brut, duree, phase("Allègement de l'audio…"), J); sortie = "ogg"; }
        verifier();
        if (blob.size > 50 * MO) throw new Error("l'audio reste trop lourd. Coupe l'enregistrement en deux");
        phase(`Envoi de l'audio (${taille(blob.size)})…`); barre.removeAttribute("value");
        const chemin = `${ctx.campagne}/seances/s-${Date.now().toString(36)}`;
        const fichier = `${chemin}/complet.${sortie}`;
        await outils.televerser(fichier, blob);
        if (J.annule) { outils.effacer(fichier); throw new Annule(); }
        const seance = { debut, fin: Math.round(debut + duree * 1000), statut: "terminee", segments: [], campagne: ctx.nom || "", audio: { dossier: chemin, mime: blob.type, ext: sortie, pieces: 0, reperes: [{ a: 0, w: debut }], minutes: Math.round(duree / 6) / 10, fichier, importe: src.nom } };
        await (await window.claude.use("db")).doc(chemin).set(seance);
        nettoyer(); ctx.rafraichir();
        LC_UI.toast(`Enregistrement importé : ${dureeTexte(duree)} ✓`);
        outils.preparer({ chemin, ...seance }, ctx);
      } catch (x) {
        travail = false; try { veille && veille.release(); } catch (y) {}
        if (x instanceof Annule || J.annule || !fond.isConnected) return;
        vider();
        if (x.autoriser || x.lien) { erreurDrive(x, corps, () => importer(src, debut)); return; }
        e("p", { class: "alerte-texte", role: "alert", text: "Importation impossible : " + (x.message || "erreur inconnue") + "." }, corps);
        const r = e("div", { class: "barre" }, corps);
        btn(r, "Réessayer", () => importer(src, debut), "btn or"); btn(r, "Changer de fichier", () => choix(), "btn");
      }
    }
    if (depart === "drive") drive(); else choix();
  }

  // Au retour de Google, on rouvre la fenêtre là où elle en était.
  function reprendre(ctx, outils) {
    const r = retourDrive(); if (!r || r.campagne !== ctx.campagne) return;
    oublierRetour(); ouvrir(ctx, outils, "drive");
  }
  function amener() {
    if (!retourDrive() || location.hash !== "#jdr") return;
    let n = 0;
    const t = setInterval(() => {
      if (!retourDrive() || ++n > 60) { clearInterval(t); return; }
      const j = window.JDR && JDR.etat ? JDR.etat() : null;
      if (j && j.hid && j.cid && j.onglet !== "campagne") JDR.allerA("campagne");
    }, 500);
  }
  amener();

  window.LC_IMPORT_AUDIO = { ouvrir, reprendre, debutDuNom, idDuLien, alleger, lireInfos };
})();
