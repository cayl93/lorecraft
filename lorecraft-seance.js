// Lorecraft : enregistrement vocal d'une séance (reconnaissance vocale du navigateur),
// puis analyse par l'API Claude (fonction Supabase « analyser-seance ») et révision par le MJ.
// Rien n'est appliqué sans l'accord du MJ.
(function () {
  "use strict";
  const e = (tag, attrs, parent) => el(tag, attrs || {}, parent);
  const btn = (parent, texte, fn, cls = "btn") => { const b = el("button", { class: cls, type: "button", text: texte }, parent); b.onclick = fn; return b; };
  const Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
  const REC = { actif: false, pause: false, chemin: null, segments: [], debut: 0, reco: null, minuteur: null, sauve: 0, interim: "", wake: null, campagneNom: "" };
  const duree = ms => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(x => String(x).padStart(2, "0")).join(":"); };
  const db = () => window.claude.use("db");

  // ---------- vocabulaire de la campagne ----------
  // Une ligne par terme : « Terme = forme entendue, autre forme # note ». Même format que la fonction analyser-seance.
  function lireVocab(texte) {
    return String(texte || "").split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("//")).map(l => {
      const [avant, ...n] = l.split("#"); const [terme, reste] = avant.split("=");
      return { terme: (terme || "").trim(), variantes: (reste || "").split(",").map(v => v.trim()).filter(Boolean), note: n.join("#").trim() };
    }).filter(v => v.terme);
  }
  const echap = t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function corriger(texte, vocab) {
    let t = String(texte || "");
    for (const v of vocab) for (const f of v.variantes) { if (f.length >= 2) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${echap(f)}(?![\\p{L}\\p{N}])`, "giu"), v.terme); }
    return t;
  }
  function ecrireVocab(vocab) { return vocab.map(v => v.terme + (v.variantes.length ? " = " + v.variantes.join(", ") : "") + (v.note ? " # " + v.note : "")).join("\n"); }
  // Ajoute des formes entendues à des termes (nouveaux ou existants) sans doublon.
  function fusionnerVocab(texte, ajouts) {
    const vocab = lireVocab(texte);
    ajouts.forEach(a => {
      const terme = String(a.terme || "").trim(); if (!terme) return;
      let v = vocab.find(x => x.terme.toLowerCase() === terme.toLowerCase());
      if (!v) { v = { terme, variantes: [], note: "" }; vocab.push(v); }
      (a.entendu || []).map(f => String(f).trim()).filter(f => f && f.toLowerCase() !== terme.toLowerCase() && !v.variantes.some(x => x.toLowerCase() === f.toLowerCase())).forEach(f => v.variantes.push(f));
    });
    return ecrireVocab(vocab);
  }
  function sectionVocab(parent, ctx) {
    if (!ctx.vocabulaire) return;
    const texte = ctx.vocabulaire();
    const n = lireVocab(texte).length;
    const d = e("details", { class: "seance-vocab" }, parent);
    e("summary", { text: `📖 Vocabulaire de la campagne (${n} terme${n > 1 ? "s" : ""})` }, d);
    e("p", { class: "aide", text: "La dictée écorche les noms inventés. Écris un terme par ligne avec les formes sous lesquelles elle l'entend : elles sont corrigées dans la transcription, et Claude reçoit l'orthographe exacte. Les noms du wiki, des personnages et des PNJ lui sont déjà transmis." }, d);
    const ta = e("textarea", { rows: 6, class: "seance-vocab-texte", "aria-label": "Vocabulaire de la campagne", placeholder: "Sha-dra'at = chadrat, shadra\nAhn'kahet = ankahet, an kahette # cité nérubienne" }, d);
    ta.value = texte;
    const b = e("div", { class: "barre" }, d);
    const msg = e("span", { class: "aide" }, b);
    btn(b, "Enregistrer le vocabulaire", async () => {
      try { await ctx.memoriserVocabulaire(ta.value.trim()); const k = lireVocab(ta.value).length; msg.textContent = "Enregistré ✓"; d.querySelector("summary").textContent = `📖 Vocabulaire de la campagne (${k} terme${k > 1 ? "s" : ""})`; }
      catch (x) { msg.textContent = "Enregistrement impossible."; }
    }, "btn or");
    if (ctx.nomsConnus) btn(b, "+ Ajouter les noms de la campagne", () => {
      const deja = new Set(lireVocab(ta.value).map(v => v.terme.toLowerCase()));
      const nv = ctx.nomsConnus().filter(x => x && !deja.has(x.toLowerCase()));
      if (!nv.length) { msg.textContent = "Tous les noms sont déjà dans la liste."; return; }
      ta.value = (ta.value.trim() ? ta.value.trim() + "\n" : "") + nv.join(" = \n") + " = ";
      msg.textContent = `${nv.length} nom${nv.length > 1 ? "s" : ""} ajouté${nv.length > 1 ? "s" : ""} : complète les formes entendues après « = », puis enregistre.`;
    }, "btn");
  }

  // ---------- audio ----------
  // L'audio de la séance est enregistré en morceaux de 2 minutes, envoyés au fur et à mesure dans le
  // bucket privé « seances-audio » (rien n'est perdu si la page plante), puis réuni en un seul fichier.
  const BUCKET_AUDIO = "seances-audio";
  const AUDIO_OK = !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  function typeAudio() {
    for (const t of ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"]) { try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (x) {} }
    return "";
  }
  const extDe = t => /mp4|aac/.test(t) ? "m4a" : /ogg/.test(t) ? "ogg" : "webm";
  const numero = n => String(n).padStart(4, "0");
  async function stockage() { return (await LORECRAFT.sb()).storage.from(BUCKET_AUDIO); }
  async function televerser(chemin, blob) {
    const { error } = await (await stockage()).upload(chemin, blob, { contentType: (blob.type || "application/octet-stream").split(";")[0], upsert: true });
    if (error) throw new Error(error.message || "envoi impossible");
  }
  async function micro() {
    return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
  }
  async function fonction(nom, body) {
    try {
      const c = await LORECRAFT.sb();
      const { data, error } = await c.functions.invoke(nom, { body });
      if (error) { let m = error.message; try { const j = await error.context.json(); m = j.message || m; } catch (x) {} return { ok: false, message: m }; }
      return data && data.ok !== undefined ? data : { ok: false, message: (data && data.message) || "réponse vide" };
    } catch (x) { return { ok: false, message: x.message || "réseau" }; }
  }

  // ---------- enregistrement ----------
  async function demarrer(campagne, nom) {
    if (REC.actif) return;
    let flux = null;
    if (AUDIO_OK) { try { flux = await micro(); } catch (x) { if (!Reco) { alert("L'accès au micro a été refusé. Autorise le micro pour cette page, puis recommence."); return; } } }
    if (!flux && !Reco) { alert("Ce navigateur ne peut pas enregistrer. Utilise Chrome, Edge ou Safari."); return; }
    const chemin = `${campagne}/seances/s-${Date.now().toString(36)}`;
    Object.assign(REC, { actif: true, pause: false, chemin, segments: [], debut: Date.now(), interim: "", campagneNom: nom || "", audio: null });
    if (flux) {
      const mime = typeAudio();
      const rec = new MediaRecorder(flux, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24000 });
      const type = rec.mimeType || mime || "audio/webm";
      REC.audio = { flux, rec, mime: type, ext: extDe(type), dossier: chemin, morceaux: [], envoyes: 0, envoi: null, reperes: [{ a: 0, w: REC.debut }], cumul: 0, actifDepuis: REC.debut, erreur: "" };
      rec.ondataavailable = ev => { if (ev.data && ev.data.size) { REC.audio.morceaux.push(ev.data); envoyerMorceaux(); } };
      rec.start(120000);
    } else lancerReco();
    await sauver("enregistrement");
    try { REC.wake = await navigator.wakeLock.request("screen"); } catch (x) {}
    REC.minuteur = setInterval(() => { majIndicateur(); if (Date.now() - REC.sauve > 20000) sauver("enregistrement"); }, 1000);
    majIndicateur();
  }
  // Envoie les morceaux pas encore envoyés, un à la fois.
  function envoyerMorceaux() {
    const A = REC.audio; if (!A) return Promise.resolve();
    if (A.envoi) return A.envoi.then(() => A.envoyes < A.morceaux.length ? envoyerMorceaux() : null);
    A.envoi = (async () => {
      while (A.envoyes < A.morceaux.length) {
        try { await televerser(`${A.dossier}/piece-${numero(A.envoyes + 1)}.${A.ext}`, A.morceaux[A.envoyes]); A.envoyes++; A.erreur = ""; }
        catch (x) { A.erreur = "Envoi de l'audio en attente (réseau)"; break; }
      }
    })().finally(() => { A.envoi = null; });
    return A.envoi;
  }
  function metaAudio() {
    const A = REC.audio; if (!A) return null;
    const actif = REC.pause || !REC.actif ? 0 : Date.now() - A.actifDepuis;
    return { dossier: A.dossier, mime: A.mime, ext: A.ext, pieces: A.envoyes, reperes: A.reperes, minutes: Math.round((A.cumul + actif) / 6000) / 10, ...(A.fichier ? { fichier: A.fichier } : {}) };
  }
  function lancerReco() {
    const r = new Reco();
    r.lang = "fr-CA"; r.continuous = true; r.interimResults = true;
    r.onresult = ev => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) { const t = res[0].transcript.trim(); if (t) REC.segments.push({ t: Date.now(), texte: t }); }
        else interim += res[0].transcript;
      }
      REC.interim = interim; majIndicateur();
    };
    r.onerror = ev => { if (ev.error === "not-allowed" || ev.error === "service-not-allowed") { alert("L'accès au micro a été refusé. Autorise le micro pour cette page, puis recommence."); arreter(); } };
    r.onend = () => { if (REC.actif && !REC.pause) setTimeout(() => { if (REC.actif && !REC.pause) { try { lancerReco(); } catch (x) {} } }, 300); };
    REC.reco = r;
    try { r.start(); } catch (x) {}
  }
  function pause() {
    REC.pause = !REC.pause;
    const A = REC.audio;
    if (A) {
      if (REC.pause) { try { A.rec.pause(); } catch (x) {} A.cumul += Date.now() - A.actifDepuis; }
      else { try { A.rec.resume(); } catch (x) {} A.actifDepuis = Date.now(); A.reperes.push({ a: A.cumul, w: A.actifDepuis }); }
      sauver("enregistrement");
    } else if (REC.pause) { try { REC.reco && REC.reco.stop(); } catch (x) {} sauver("enregistrement"); } else lancerReco();
    majIndicateur();
  }
  async function arreter() {
    if (!REC.actif) return;
    REC.actif = false; clearInterval(REC.minuteur);
    try { REC.reco && REC.reco.stop(); } catch (x) {}
    try { REC.wake && REC.wake.release(); } catch (x) {}
    const A = REC.audio;
    let message = `Séance enregistrée : ${REC.segments.length} phrases. Tu peux l'analyser depuis la page Campagne.`;
    if (A) {
      if (!REC.pause) A.cumul += Date.now() - A.actifDepuis;
      REC.envoiFinal = true; majIndicateur();
      await new Promise(ok => { if (A.rec.state === "inactive") return ok(); A.rec.onstop = () => ok(); try { A.rec.stop(); } catch (x) { ok(); } });
      A.flux.getTracks().forEach(t => t.stop());
      await envoyerMorceaux();
      try {
        const fichier = `${A.dossier}/complet.${A.ext}`;
        await televerser(fichier, new Blob(A.morceaux, { type: A.mime }));
        A.fichier = fichier;
        message = `Séance enregistrée : ${Math.round(A.cumul / 60000)} min d'audio. Tu peux l'analyser depuis la page Campagne.`;
      } catch (x) {
        message = A.envoyes === A.morceaux.length ? "Séance enregistrée. Le fichier audio sera réuni au moment de l'analyse." : `Attention : ${A.morceaux.length - A.envoyes} morceau(x) d'audio n'ont pas pu être envoyés. Garde cette page ouverte et reconnecte-toi à Internet.`;
      }
      REC.envoiFinal = false;
    }
    await sauver("terminee");
    majIndicateur();
    try { etat(message); } catch (x) {}
  }
  async function sauver(statut) {
    REC.sauve = Date.now();
    const audio = metaAudio();
    try { (await db()).doc(REC.chemin).set({ debut: REC.debut, fin: Date.now(), statut, segments: REC.segments, campagne: REC.campagneNom, ...(audio ? { audio } : {}) }); } catch (x) {}
  }
  window.addEventListener("beforeunload", ev => { if (REC.actif || REC.envoiFinal) { if (REC.actif) sauver("enregistrement"); ev.preventDefault(); ev.returnValue = ""; } });
  function majIndicateur() {
    let b = document.querySelector(".lc-rec");
    if (!REC.actif && !REC.envoiFinal) { if (b) b.remove(); return; }
    if (!b) { b = e("div", { class: "lc-rec", role: "status" }, document.body); }
    b.innerHTML = "";
    if (REC.envoiFinal) { e("b", { text: "Envoi de l'audio… garde la page ouverte" }, b); return; }
    e("span", { class: "lc-rec-point" + (REC.pause ? " pause" : "") }, b);
    e("b", { text: (REC.pause ? "En pause " : "Enregistrement ") + duree(Date.now() - REC.debut) }, b);
    const A = REC.audio;
    e("small", { text: A ? (A.erreur || `🎙 audio · ${A.envoyes * 2} min envoyées`) : `${REC.segments.length} phrases` }, b);
    if (!A && REC.interim && !REC.pause) e("i", { class: "lc-rec-interim", text: REC.interim.slice(-60) }, b);
    btn(b, REC.pause ? "Reprendre" : "Pause", pause, "btn mini");
    btn(b, "Arrêter", async () => { if (await LC_UI.confirmer("Terminer l'enregistrement de la séance ?", { oui: "Terminer" })) arreter(); }, "btn mini");
  }

  // Si le fichier complet manque (page fermée avant la fin), on le reconstitue à partir des morceaux.
  async function assembler(x) {
    const A = x.audio; if (!A || A.fichier) return A && A.fichier;
    if (!A.pieces) throw new Error("aucun morceau d'audio n'a été envoyé");
    const st = await stockage(); const parts = [];
    for (let i = 1; i <= A.pieces; i++) {
      const { data, error } = await st.download(`${A.dossier}/piece-${numero(i)}.${A.ext}`);
      if (error || !data) throw new Error(`morceau ${i} introuvable`);
      parts.push(data);
    }
    const fichier = `${A.dossier}/complet.${A.ext}`;
    await televerser(fichier, new Blob(parts, { type: A.mime }));
    x.audio = { ...A, fichier };
    await (await db()).doc(x.chemin).set({ audio: x.audio }, { merge: true });
    return fichier;
  }

  // ---------- voix des joueurs (empreintes vocales) ----------
  const TEXTE_VOIX = "Lis ce texte à voix normale, seul, sans bruit autour : « Le vent se lève sur la vieille route du nord. Nous avons marché trois jours avant d'apercevoir les tours de la cité. L'aubergiste nous a promis un lit, un repas chaud et des nouvelles du royaume, mais il cachait quelque chose. Demain, nous partirons à l'aube. »";
  const slug = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "voix";
  const memeNom = (a, b) => slug(a) === slug(b);
  async function listeVoix() {
    try { const sn = await (await db()).collection("secrets/voix").get(); return sn.docs.map(d => ({ id: d.id, ...d.data() })).filter(v => v.voiceprint).sort((a, b) => (a.nom || "").localeCompare(b.nom || "", "fr")); }
    catch (x) { return []; }
  }
  async function enregistrerExtrait(secondes, chaqueSeconde) {
    const flux = await micro();
    const mime = typeAudio();
    const rec = new MediaRecorder(flux, mime ? { mimeType: mime } : {});
    const morceaux = []; rec.ondataavailable = ev => { if (ev.data && ev.data.size) morceaux.push(ev.data); };
    const fini = new Promise(ok => { rec.onstop = ok; });
    rec.start();
    for (let s = secondes; s > 0; s--) { chaqueSeconde(s); await new Promise(r => setTimeout(r, 1000)); }
    rec.stop(); await fini; flux.getTracks().forEach(t => t.stop());
    const type = rec.mimeType || mime || "audio/webm";
    return { blob: new Blob(morceaux, { type }), ext: extDe(type) };
  }
  function sectionVoix(parent, ctx) {
    const d = e("details", { class: "seance-vocab seance-voix" }, parent);
    const sum = e("summary", { text: "🗣 Voix des joueurs" }, d);
    e("p", { class: "aide", text: "Chaque personne enregistre 20 secondes de sa voix une seule fois. L'analyse reconnaît ensuite qui parle dans l'audio de la séance. Une empreinte vocale est une donnée personnelle : demande l'accord de chacun. Elle est gardée dans ta zone privée, et l'extrait audio est effacé dès que l'empreinte est créée." }, d);
    if (!AUDIO_OK) { e("p", { class: "alerte-texte", text: "Ce navigateur ne peut pas enregistrer de l'audio." }, d); return; }
    const liste = e("div", { class: "seance-voix-liste" }, d);
    async function remplir() {
      liste.textContent = "Chargement…";
      const vs = await listeVoix();
      liste.textContent = "";
      sum.textContent = `🗣 Voix des joueurs (${vs.length})`;
      if (!vs.length) e("p", { class: "aide", text: "Aucune voix enregistrée." }, liste);
      vs.forEach(v => {
        const r = e("div", { class: "seance-joueur" }, liste);
        e("b", { text: v.nom }, r);
        e("small", { text: "enregistrée le " + new Date(v.quand).toLocaleDateString("fr-CA") }, r);
        const sup = btn(r, "Supprimer", async () => { if (sup.dataset.c !== "1") { sup.dataset.c = "1"; sup.textContent = "Confirmer"; return; } await (await db()).doc("secrets/voix/" + v.id).delete(); remplir(); }, "btn mini");
      });
    }
    remplir();
    e("h3", { text: "Ajouter ou remplacer une voix" }, d);
    const T0 = ctx.table ? ctx.table() : {};
    const noms = [...new Set([T0.mj, ...((T0.prepa && T0.prepa.joueurs) || []).map(j => j.joueur), ...(ctx.pjs ? ctx.pjs().map(p => p.joueur) : [])].map(n => String(n || "").trim()).filter(Boolean))];
    const lab = e("label", { class: "champ" }, d); e("span", { text: "Nom de la personne (le même que dans « Qui était à la table ? »)" }, lab);
    const liste2 = "lc-noms-voix-" + Math.random().toString(36).slice(2, 7);
    const iNom = e("input", { type: "text", list: liste2, placeholder: "Marc" }, lab);
    const dl = e("datalist", { id: liste2 }, d); noms.forEach(n => e("option", { value: n }, dl));
    const lecture = e("p", { class: "seance-total", text: TEXTE_VOIX, hidden: true }, d);
    const b = e("div", { class: "barre" }, d); const msg = e("span", { class: "aide" }, b);
    const go = btn(b, "🎙 Enregistrer 20 secondes", async () => {
      const nom = iNom.value.trim(); if (!nom) { msg.textContent = "Écris d'abord le nom de la personne."; return; }
      go.disabled = true; lecture.hidden = false;
      try {
        const { blob, ext } = await enregistrerExtrait(20, s => { go.textContent = `● ${s} s… parle normalement`; });
        go.textContent = "Création de l'empreinte…"; lecture.hidden = true;
        const vs = await listeVoix(); const deja = vs.find(v => memeNom(v.nom, nom));
        const id = deja ? deja.id : slug(nom) + "-" + Date.now().toString(36).slice(-4);
        const fichier = `voix/${id}.${ext}`;
        await televerser(fichier, blob);
        const r = await fonction("audio-seance", { action: "empreinte", id, nom, fichier });
        msg.textContent = r.ok ? `Voix de ${nom} enregistrée ✓` : "Empreinte impossible : " + r.message;
        if (r.ok) { iNom.value = ""; remplir(); }
      } catch (x) { msg.textContent = "Enregistrement impossible : " + (x.message || "micro refusé"); }
      lecture.hidden = true; go.disabled = false; go.textContent = "🎙 Enregistrer 20 secondes";
    }, "btn or");
  }

  // ---------- section dans la page Campagne ----------
  async function section(parent, ctx) {
    const s = e("section", { class: "seances" }, parent);
    e("h2", { text: "Séances enregistrées" }, s);
    e("p", { class: "aide", text: AUDIO_OK
      ? "Pose le téléphone au centre de la table, branché, écran allumé et cette page ouverte. L'app enregistre l'audio ; à l'analyse, elle reconnaît qui parle (voix des joueurs ci-dessous), retranscrit, puis propose les mises à jour de la campagne. Tu valides tout. Préviens tes joueurs qu'ils sont enregistrés."
      : "Pendant la partie, l'app retranscrit ce qui se dit autour de la table. À la fin, l'analyse propose les mises à jour de la campagne et signale les écarts avec ce qui a été saisi. Tu valides tout. Préviens tes joueurs qu'ils sont enregistrés." }, s);
    if (!Reco && !AUDIO_OK) e("p", { class: "alerte-texte", text: "Ce navigateur ne peut pas enregistrer : utilise Chrome, Edge ou Safari sur l'appareil qui enregistre." }, s);
    const r = e("div", { class: "barre" }, s);
    if (REC.actif && REC.chemin && REC.chemin.startsWith(ctx.campagne + "/")) e("span", { class: "badge", text: "● Enregistrement en cours" }, r);
    else if (Reco || AUDIO_OK) btn(r, "🎙 Démarrer l'enregistrement de la séance", async () => { await demarrer(ctx.campagne, ctx.nom); ctx.rafraichir(); }, "btn or");
    if (window.LC_IMPORT_AUDIO) {
      const outils = { televerser, preparer, effacer: async f => { try { await (await stockage()).remove([f]); } catch (x) {} } };
      btn(r, "⬆ Importer un enregistrement", () => LC_IMPORT_AUDIO.ouvrir(ctx, outils), "btn");
      LC_IMPORT_AUDIO.reprendre(ctx, outils);
    }
    sectionVoix(s, ctx);
    sectionVocab(s, ctx);
    const l = e("div", { class: "seances-liste" }, s);
    l.textContent = "Chargement…";
    const sn = await (await db()).collection(ctx.campagne + "/seances").get();
    const items = sn.docs.map(d => ({ chemin: ctx.campagne + "/seances/" + d.id, ...d.data() })).sort((a, b) => b.debut - a.debut);
    l.textContent = "";
    if (!items.length) e("p", { class: "aide", text: "Aucune séance enregistrée." }, l);
    items.forEach(x => {
      const f = e("div", { class: "seance" }, l);
      const t = e("div", {}, f);
      e("b", { text: new Date(x.debut).toLocaleString("fr-CA", { dateStyle: "medium", timeStyle: "short" }) }, t);
      const enCours = REC.actif && REC.chemin === x.chemin;
      const statutX = x.statut === "enregistrement" && !enCours && x.audio ? "terminee" : x.statut;
      e("small", { text: ` · ${duree((x.fin || x.debut) - x.debut)}${x.audio ? ` · 🎙 ${x.audio.minutes || "?"} min d'audio` : ""} · ${(x.segments || []).length} phrases${x.audio && x.audio.transcrit ? " · voix identifiées" : ""} · ${({ enregistrement: "en cours", terminee: "à analyser", transcription: "transcription en cours", transcrite: "à analyser", analysee: "analysée" })[statutX] || statutX}` }, t);
      const a = e("div", { class: "barre" }, f);
      if (x.analyse) btn(a, "Voir l'analyse", () => revision(x, ctx), "btn or");
      if (x.statut !== "enregistrement" || !(REC.actif && REC.chemin === x.chemin)) {
        btn(a, x.analyse ? "Réanalyser" : "Analyser avec Claude", () => preparer(x, ctx), x.analyse ? "btn" : "btn or");
      }
      const d = e("details", { class: "seance-transcription" }, f); e("summary", { text: "Transcription" }, d);
      d.addEventListener("toggle", () => { if (d.open && d.children.length === 1) vueTranscription(d, x, ctx); });
      const sup = btn(a, "Supprimer", async () => { if (sup.dataset.c !== "1") { sup.dataset.c = "1"; sup.textContent = "Confirmer"; return; } await (await db()).doc(x.chemin).delete(); ctx.rafraichir(); }, "btn mini");
    });
  }
  // ---------- transcription : qui parle, et filtre par nature du passage ----------
  const hhmm = t => new Date(t).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit", hour12: false });
  const NATURES = { jeu: "En jeu", meta: "Méta", blague: "Blagues", hors_sujet: "Hors sujet", pause: "Pause" };
  function natureDe(seg, A) {
    const h = hhmm(seg.t);
    const p = ((A && A.hors_jeu) || []).find(x => x.debut && h >= x.debut && h <= (x.fin || x.debut));
    return p ? p.nature : "jeu";
  }
  function nomVoix(qui, A) {
    const v = ((A && A.voix_inconnues) || []).find(x => x.etiquette === qui);
    if (!v) return qui;
    return `${v.attribution}${v.personnages && v.personnages.length ? " (" + v.personnages.join(", ") + ")" : ""}`;
  }
  function vueTranscription(d, x, ctx) {
    const vc = lireVocab(ctx.vocabulaire ? ctx.vocabulaire() : "");
    const segs = x.segments || [];
    const A = x.analyse;
    let filtre = "tout";
    if (A && (A.hors_jeu || []).length) {
      const b = e("div", { class: "barre seance-filtres" }, d);
      const boutons = {};
      ["tout", ...Object.keys(NATURES)].forEach(k => {
        const n = k === "tout" ? segs.length : segs.filter(sg => natureDe(sg, A) === k).length;
        if (k !== "tout" && !n) return;
        boutons[k] = btn(b, `${k === "tout" ? "Tout" : NATURES[k]} (${n})`, () => { filtre = k; Object.entries(boutons).forEach(([j, bb]) => bb.classList.toggle("or", j === k)); afficher(); }, "btn mini" + (k === "tout" ? " or" : ""));
      });
    } else if (segs.length) e("p", { class: "aide", text: "Après l'analyse, tu pourras filtrer les passages en jeu, méta, blagues et hors sujet." }, d);
    const corps = e("div", { class: "corps seance-texte" }, d);
    function afficher() {
      corps.innerHTML = "";
      const vis = segs.filter(sg => filtre === "tout" || natureDe(sg, A) === filtre);
      if (!vis.length) { corps.textContent = "(vide)"; return; }
      vis.forEach(sg => {
        const l = e("div", { class: "seance-ligne" + (A && natureDe(sg, A) !== "jeu" ? " hors" : "") }, corps);
        e("time", { text: hhmm(sg.t) }, l);
        if (sg.qui) e("b", { class: "seance-qui", text: nomVoix(sg.qui, A) + " : " }, l);
        l.appendChild(document.createTextNode(corriger(sg.texte, vc)));
      });
    }
    afficher();
  }

  // ---------- préparation : composition de la table avant l'analyse ----------
  function preparer(x, ctx) {
    const pjs = ctx.pjs ? ctx.pjs() : [], pnj = ctx.pnj ? ctx.pnj() : [];
    const T0 = ctx.table ? ctx.table() : {};
    const avant = x.table || T0.prepa || {};
    const presents = new Map((avant.joueurs || []).filter(j => j.pjId).map(j => [j.pjId, j.joueur]));
    const toutCoche = !avant.joueurs;
    document.querySelectorAll(".seance-fond").forEach(n => n.remove());
    const fond = e("div", { class: "lc-sort-fond seance-fond" }, document.body);
    const box = e("div", { class: "lc-sort seance-revision seance-prepa", role: "dialog", "aria-modal": "true", "aria-label": "Préparer l'analyse" }, fond);
    btn(box, "×", () => fond.remove(), "btn mini lc-sort-fermer").setAttribute("aria-label", "Fermer");
    e("h2", { text: "Avant l'analyse : qui était à la table ?" }, box);
    e("p", { class: "aide", text: "Ces informations aident Claude à savoir qui parle : chaque joueur joue seulement son personnage, et tous les PNJ sont joués par toi. Il écarte aussi les discussions hors partie, la méta et les blagues." }, box);

    const lm = e("label", { class: "champ" }, box); e("span", { text: "Maître du jeu" }, lm);
    const iMj = e("input", { type: "text", placeholder: "Ton prénom (facultatif)", value: avant.mj || T0.mj || "" }, lm);
    // Indique, pour chaque nom, si une empreinte vocale existe (même orthographe que dans « Voix des joueurs »).
    let VOIX = [];
    const marques = [];
    const marque = (input, parent) => { const m = e("small", { class: "seance-voix-ok" }, parent); marques.push([input, m]); input.addEventListener("input", majMarques); return m; };
    function majMarques() { marques.forEach(([i, m]) => { const n = i.value.trim(); const ok = n && VOIX.some(v => memeNom(v.nom, n)); m.textContent = !x.audio || !n ? "" : ok ? "🗣 voix connue" : "pas de voix enregistrée"; m.classList.toggle("non", !ok); }); }
    marque(iMj, lm);

    e("h3", { text: "Joueurs présents" }, box);
    const lignes = [];
    if (!pjs.length) e("p", { class: "aide", text: "Aucun personnage joueur dans cette campagne. Ajoute les joueurs dans la case plus bas." }, box);
    pjs.forEach(p => {
      const d = e("div", { class: "seance-joueur" }, box);
      const l = e("label", { class: "perso-comp" }, d); const c = e("input", { type: "checkbox" }, l);
      c.checked = toutCoche || presents.has(p.id);
      e("b", { text: p.nom }, l);
      const j = e("input", { type: "text", placeholder: "Joué par…", value: presents.get(p.id) || p.joueur || "", "aria-label": "Joueur de " + p.nom }, d);
      marque(j, d);
      c.onchange = () => { j.disabled = !c.checked; compte(); }; j.disabled = !c.checked;
      lignes.push({ p, c, j });
    });
    const lx = e("label", { class: "champ" }, box); e("span", { text: "Autres joueurs présents dont le personnage n'est pas dans l'app (un par ligne : Joueur — Personnage)" }, lx);
    const tx = e("textarea", { rows: "2", placeholder: "Julie — Thoren" }, lx);
    tx.value = (avant.joueurs || []).filter(j => !j.pjId).map(j => `${j.joueur || ""} — ${j.personnage || ""}`).join("\n");
    tx.oninput = () => compte();
    const la = e("label", { class: "champ" }, box); e("span", { text: "Personnes présentes qui ne jouent pas" }, la);
    const ia = e("input", { type: "number", min: "0", value: String(avant.autres || 0) }, la); ia.oninput = () => compte();
    const total = e("p", { class: "seance-total" }, box);
    let refaire = null;
    if (x.audio) {
      e("h3", { text: "Audio de la séance" }, box);
      e("p", { class: "aide", text: x.audio.transcrit
        ? "La transcription avec les voix est déjà faite. Refais-la seulement si tu as ajouté des voix ou corrigé les noms des joueurs."
        : "L'audio sera d'abord transcrit et chaque réplique attribuée à une personne (quelques minutes pour une longue séance), puis analysé. Les voix inconnues sont le plus souvent toi qui joues un PNJ : Claude les attribue." }, box);
      if (x.audio.transcrit) { const l = e("label", { class: "perso-comp" }, box); refaire = e("input", { type: "checkbox" }, l); e("span", { text: "Refaire la transcription audio" }, l); }
      listeVoix().then(v => { VOIX = v; majMarques(); });
    }

    e("h3", { text: "PNJ (tous joués par toi)" }, box);
    const dp = e("details", {}, box); e("summary", { text: `${pnj.length} PNJ de l'histoire ${pnj.length > 1 ? "seront transmis" : "sera transmis"}` }, dp);
    e("p", { class: "aide", text: pnj.map(n => n.nom).join(", ") || "Aucun PNJ dans l'histoire." }, dp);
    const lp = e("label", { class: "champ" }, box); e("span", { text: "PNJ improvisés ou absents de l'app (un par ligne)" }, lp);
    const tp = e("textarea", { rows: "2", placeholder: "L'aubergiste borgne" }, lp); tp.value = (avant.pnjExtra || []).join("\n");

    const ln = e("label", { class: "champ" }, box); e("span", { text: "Précisions pour l'analyse (facultatif)" }, ln);
    const tn = e("textarea", { rows: "2", placeholder: "Ex. : la première demi-heure était une discussion d'organisation ; Marc parle souvent avec la voix de son personnage." }, ln); tn.value = avant.note || "";

    function extras() { return tx.value.split("\n").map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^(.*?)\s*(?:—|–|:|\s-\s)\s*(.*)$/); return m ? { joueur: m[1].trim(), personnage: m[2].trim() } : { joueur: l, personnage: "" }; }); }
    function lire() {
      return {
        mj: iMj.value.trim(),
        joueurs: [...lignes.filter(L => L.c.checked).map(L => ({ pjId: L.p.id, personnage: L.p.nom, joueur: L.j.value.trim() })), ...extras()],
        autres: Math.max(0, parseInt(ia.value, 10) || 0),
        pnjExtra: tp.value.split("\n").map(l => l.trim()).filter(Boolean),
        note: tn.value.trim()
      };
    }
    function compte() { const t = lire(); const n = t.joueurs.length; total.textContent = `${n} joueur${n > 1 ? "s" : ""} + le MJ = ${n + 1} personnes qui jouent` + (t.autres ? `, et ${t.autres} autre${t.autres > 1 ? "s" : ""} personne${t.autres > 1 ? "s" : ""} présente${t.autres > 1 ? "s" : ""} qui ne joue${t.autres > 1 ? "nt" : ""} pas` : ""); }
    compte();

    const bas = e("div", { class: "barre seance-bas" }, box);
    const msg = e("span", { class: "aide" }, bas);
    const go = btn(bas, "Lancer l'analyse", async () => {
      const t = lire();
      if (!t.joueurs.length) { msg.textContent = "Indique au moins un joueur présent."; return; }
      go.disabled = true; msg.textContent = "";
      try { if (ctx.memoriserPrepa) await ctx.memoriserPrepa(t); } catch (er) {}
      if (x.audio && (!x.audio.transcrit || (refaire && refaire.checked))) {
        const tr = await transcrire(x, t, texte => { go.textContent = texte; });
        if (!tr.ok) { go.disabled = false; go.textContent = "Lancer l'analyse"; msg.textContent = tr.message; ctx.rafraichir(); return; }
      }
      go.textContent = "Analyse en cours… (1 à 2 min)";
      const res = await analyser(x.chemin, t);
      if (res.ok) { fond.remove(); revision({ ...x, table: t, analyse: res.analyse, statut: "analysee" }, ctx); ctx.rafraichir(); }
      else { go.disabled = false; go.textContent = "Lancer l'analyse"; msg.textContent = res.message; }
    }, "btn or");
    btn(bas, "Annuler", () => fond.remove(), "btn");
  }

  // Transcription audio : envoi aux services, puis vérification toutes les 10 s jusqu'à la fin.
  async function transcrire(x, table, progres) {
    try {
      if (!x.audio.fichier) { progres("Réunion des morceaux d'audio…"); await assembler(x); }
    } catch (er) { return { ok: false, message: "Audio incomplet : " + er.message }; }
    const enCours = x.statut === "transcription" && x.audio.jobs && !x.audio.transcrit && Date.now() - x.audio.jobs.lance < 3 * 3600000;
    if (!enCours || x.audio.transcrit) {
      progres("Envoi de l'audio…");
      const r = await fonction("audio-seance", { action: "lancer", seance: x.chemin, table });
      if (!r.ok) return { ok: false, message: "Transcription impossible : " + r.message };
      x.statut = "transcription"; x.audio = { ...x.audio, jobs: { lance: Date.now() }, transcrit: null };
    }
    const depart = Date.now();
    while (Date.now() - depart < 45 * 60000) {
      await new Promise(ok => setTimeout(ok, 10000));
      const r = await fonction("audio-seance", { action: "etat", seance: x.chemin });
      if (!r.ok) { if (r.fini) x.statut = "terminee"; return { ok: false, message: "Transcription impossible : " + r.message }; }
      if (r.fini) { x.audio.transcrit = Date.now(); return { ok: true }; }
      const m = Math.round((Date.now() - depart) / 60000);
      progres(`Transcription… ${r.etapes && r.etapes.voix ? "voix ✓" : "voix en cours"} · ${r.etapes && r.etapes.texte ? "texte ✓" : "texte en cours"}${m ? ` · ${m} min` : ""}`);
    }
    return { ok: false, message: "La transcription prend plus de 45 minutes. Reviens plus tard et relance l'analyse : elle reprendra où elle en est." };
  }

  async function analyser(chemin, table) {
    try {
      const c = await LORECRAFT.sb();
      const { data, error } = await c.functions.invoke("analyser-seance", { body: { seance: chemin, table } });
      if (error) { let m = error.message; try { const j = await error.context.json(); m = j.message || m; } catch (x) {} return { ok: false, message: "Analyse impossible : " + m }; }
      return data && data.ok ? data : { ok: false, message: "Analyse impossible : " + ((data && data.message) || "réponse vide") };
    } catch (x) { return { ok: false, message: "Analyse impossible : " + (x.message || "réseau") }; }
  }

  // ---------- révision par le MJ ----------
  const LIB_TYPES = { journal: "Journal", quete: "Quête", inventaire_objet: "Inventaire", inventaire_pieces: "Argent", renommee: "Renommée", note_campagne: "Notes de campagne", memoire: "Mémoire", pnj: "PNJ", autre: "Autre" };
  const APPLICABLE = new Set(["journal", "quete", "inventaire_objet", "inventaire_pieces", "renommee", "note_campagne", "memoire"]);
  function revision(x, ctx) {
    const A = x.analyse; const fait = new Set(A.appliques || []); const vus = new Set(A.vus || []);
    document.querySelectorAll(".seance-fond").forEach(n => n.remove());
    const fond = e("div", { class: "lc-sort-fond seance-fond" }, document.body);
    const box = e("div", { class: "lc-sort seance-revision", role: "dialog", "aria-modal": "true", "aria-label": "Analyse de la séance" }, fond);
    btn(box, "×", () => fond.remove(), "btn mini lc-sort-fermer").setAttribute("aria-label", "Fermer");
    e("h2", { text: "Analyse de la séance du " + new Date(x.debut).toLocaleDateString("fr-CA", { dateStyle: "long" }) }, box);
    e("p", { class: "aide", text: `Proposé par Claude (${A.modele || ""}). Rien n'est appliqué sans ton accord : coche ce que tu acceptes, puis « Appliquer la sélection ».` }, box);
    const choix = {};
    if (x.table && x.table.joueurs) {
      const n = x.table.joueurs.length;
      e("p", { class: "seance-total", text: `Table : ${x.table.mj || "MJ"} (MJ, joue tous les PNJ) + ${n} joueur${n > 1 ? "s" : ""} : ` + x.table.joueurs.map(j => `${j.joueur || "?"} (${j.personnage || "?"})`).join(", ") }, box);
    }
    // Voix inconnues attribuées par Claude
    const vi = A.voix_inconnues || [];
    if (vi.length) {
      const dv = e("details", { class: "seance-horsjeu" }, box);
      e("summary", { text: `🗣 Voix inconnues attribuées (${vi.length})` }, dv);
      const ul = e("ul", {}, dv);
      vi.forEach(v => { const li = e("li", {}, ul); e("b", { text: `${v.etiquette} → ${v.attribution}` }, li); li.appendChild(document.createTextNode((v.personnages && v.personnages.length ? " · joue " + v.personnages.join(", ") : "") + (v.raison ? " · " + v.raison : ""))); });
    }
    // Alertes
    const al = A.alertes || [];
    e("h3", { text: al.length ? `⚠ Écarts à vérifier (${al.length})` : "✓ Aucun écart repéré" }, box);
    al.sort((a, b) => ["important", "attention", "info"].indexOf(a.gravite) - ["important", "attention", "info"].indexOf(b.gravite)).forEach(a => {
      const d = e("div", { class: "seance-alerte " + (a.gravite || "info") + (vus.has(a.id) ? " vue" : "") }, box);
      e("b", { text: a.description }, d);
      if (a.saisi || a.entendu) { const t = e("div", { class: "seance-compare" }, d); if (a.saisi) e("span", { text: "Dans l'app : " + a.saisi }, t); if (a.entendu) e("span", { text: "Entendu : " + a.entendu }, t); }
      if (a.extrait) e("q", { text: a.extrait }, d);
      const l = e("label", { class: "perso-comp" }, d); const i = e("input", { type: "checkbox" }, l); i.checked = vus.has(a.id); e("span", { text: "Vérifié" }, l);
      i.onchange = () => { i.checked ? vus.add(a.id) : vus.delete(a.id); d.classList.toggle("vue", i.checked); enregistrer(); };
    });
    // Résumé
    e("h3", { text: "Résumé" }, box);
    e("div", { class: "corps", html: md(A.resume || "") }, box);
    const lr = e("label", { class: "perso-comp" }, box); const ir = e("input", { type: "checkbox" }, lr); ir.checked = !fait.has("resume"); ir.disabled = fait.has("resume"); e("span", { text: fait.has("resume") ? "Résumé déjà ajouté aux notes" : "Ajouter le résumé aux notes de campagne" }, lr);
    choix.resume = ir;
    if (ctx.recits) blocRecit(box, x, A, ctx);
    // Histoire et lore
    const lo = A.lore || [];
    if (lo.length) {
      e("h3", { text: `Progression de l'histoire et du lore (${lo.length})` }, box);
      e("p", { class: "aide", text: "Faits établis en jeu. Coche ceux à ajouter aux notes de campagne." }, box);
      const CAT = { histoire: "Histoire", lore: "Lore", personnage: "Personnage", lieu: "Lieu", faction: "Faction", objet: "Objet" };
      lo.forEach(L => {
        const d = e("div", { class: "seance-prop" }, box);
        const l = e("label", { class: "perso-comp" }, d); const c = e("input", { type: "checkbox" }, l);
        c.checked = !fait.has(L.id); c.disabled = fait.has(L.id);
        const sp = e("span", {}, l); e("span", { class: "badge", text: CAT[L.categorie] || L.categorie }, sp); sp.appendChild(document.createTextNode(" " + L.texte + (fait.has(L.id) ? " (ajouté)" : "")));
        if (L.extrait) e("q", { text: L.extrait }, d);
        choix[L.id] = c;
      });
    }
    // Journal
    if ((A.journal || []).length) {
      e("h3", { text: "Entrées de journal proposées" }, box);
      A.journal.forEach((t, i) => { const id = "j" + i; const l = e("label", { class: "perso-comp" }, box); const c = e("input", { type: "checkbox" }, l); c.checked = !fait.has(id); c.disabled = fait.has(id); e("span", { text: t + (fait.has(id) ? " (ajouté)" : "") }, l); choix[id] = c; });
    }
    // Propositions
    const ps = A.propositions || [];
    e("h3", { text: `Mises à jour proposées (${ps.length})` }, box);
    if (!ps.length) e("p", { class: "aide", text: "Aucune." }, box);
    ps.forEach(p => {
      const d = e("div", { class: "seance-prop" }, box);
      const l = e("label", { class: "perso-comp" }, d); const c = e("input", { type: "checkbox" }, l);
      const ok = APPLICABLE.has(p.type) && verifierProp(p, ctx);
      c.checked = ok && !fait.has(p.id) && p.confiance !== "basse"; c.disabled = !ok || fait.has(p.id);
      const s = e("span", {}, l); e("span", { class: "badge", text: LIB_TYPES[p.type] || p.type }, s); s.appendChild(document.createTextNode(" " + p.description + (fait.has(p.id) ? " (appliqué)" : "")));
      e("small", { class: "seance-conf " + p.confiance, text: "Confiance " + p.confiance + (ok ? "" : " · à faire à la main") }, d);
      if (p.extrait) e("q", { text: p.extrait }, d);
      choix[p.id] = c;
    });
    // Vocabulaire repéré par Claude
    if (ctx.vocabulaire) {
      const deja = lireVocab(ctx.vocabulaire());
      const connu = (t, f) => deja.some(v => v.terme.toLowerCase() === t.toLowerCase() && v.variantes.some(y => y.toLowerCase() === f.toLowerCase()));
      const vp = (A.vocabulaire_propose || []).map(v => ({ terme: v.terme, entendu: (v.entendu || []).filter(f => f && !connu(v.terme, f)) })).filter(v => v.terme && v.entendu.length);
      if (vp.length) {
        e("h3", { text: `📖 Noms mal entendus (${vp.length})` }, box);
        e("p", { class: "aide", text: "Coche ceux à ajouter au vocabulaire de la campagne : la dictée les corrigera aux prochaines séances." }, box);
        const cases = vp.map(v => { const l = e("label", { class: "perso-comp" }, box); const c = e("input", { type: "checkbox" }, l); c.checked = true; e("span", { text: `${v.terme} ← « ${v.entendu.join(" », « ")} »` }, l); return [c, v]; });
        const bv = e("div", { class: "barre" }, box); const mv = e("span", { class: "aide" }, bv);
        btn(bv, "Ajouter au vocabulaire", async () => {
          const choisis = cases.filter(([c]) => c.checked).map(([, v]) => v); if (!choisis.length) return;
          try { await ctx.memoriserVocabulaire(fusionnerVocab(ctx.vocabulaire(), choisis)); mv.textContent = `${choisis.length} ajouté${choisis.length > 1 ? "s" : ""} au vocabulaire ✓`; cases.forEach(([c]) => { c.disabled = true; }); }
          catch (er) { mv.textContent = "Enregistrement impossible."; }
        }, "btn");
      }
    }
    // Passages écartés
    const hj = A.hors_jeu || [];
    if (hj.length) {
      const NAT = { hors_sujet: "Hors sujet", meta: "Méta", blague: "Blague", pause: "Pause" };
      const dh = e("details", { class: "seance-horsjeu" }, box);
      e("summary", { text: `Passages écartés de l'analyse (${hj.length}) : méta, blagues, hors sujet` }, dh);
      const ul = e("ul", {}, dh);
      hj.forEach(h => { const li = e("li", {}, ul); e("span", { class: "badge", text: NAT[h.nature] || h.nature }, li); li.appendChild(document.createTextNode(` ${h.debut || ""}${h.fin && h.fin !== h.debut ? "–" + h.fin : ""} ${h.resume || ""}`)); });
    }
    const bas = e("div", { class: "barre seance-bas" }, box);
    const msg = e("span", { class: "aide" }, bas);
    btn(bas, "Appliquer la sélection", async () => {
      const faits = [];
      try {
        if (choix.resume.checked && !choix.resume.disabled) { await ctx.appliquer.note("**Séance du " + new Date(x.debut).toLocaleDateString("fr-CA") + "**\n\n" + (A.resume || "")); faits.push("resume"); }
        const faitsLore = lo.filter(L => choix[L.id] && choix[L.id].checked && !choix[L.id].disabled);
        if (faitsLore.length) { await ctx.appliquer.note("**Histoire et lore (séance du " + new Date(x.debut).toLocaleDateString("fr-CA") + ")**\n\n" + faitsLore.map(L => "- " + L.texte).join("\n")); faitsLore.forEach(L => faits.push(L.id)); }
        const entrees = (A.journal || []).map((t, i) => ["j" + i, t]).filter(([id]) => choix[id] && choix[id].checked && !choix[id].disabled);
        if (entrees.length) { await ctx.appliquer.journal(entrees.map(([, t]) => t)); entrees.forEach(([id]) => faits.push(id)); }
        for (const p of ps) { if (!choix[p.id] || !choix[p.id].checked || choix[p.id].disabled) continue; await appliquerProp(p, ctx, x); faits.push(p.id); }
      } catch (er) { msg.textContent = "Erreur : " + (er.message || er); return; }
      faits.forEach(f => fait.add(f)); await enregistrer();
      msg.textContent = `${faits.length} mise${faits.length > 1 ? "s" : ""} à jour appliquée${faits.length > 1 ? "s" : ""} ✓`;
      setTimeout(() => { fond.remove(); revision({ ...x, analyse: { ...A, appliques: [...fait], vus: [...vus] } }, ctx); }, 900);
    }, "btn or");
    btn(bas, "Fermer", () => fond.remove(), "btn");
    async function enregistrer() { A.appliques = [...fait]; A.vus = [...vus]; try { await (await db()).doc(x.chemin).set({ analyse: A }, { merge: true }); } catch (er) {} }
  }
  // ---------- récap pour les joueurs ----------
  // Publié dans <campagne>/recits/<id de la séance> : hors de la zone privée, donc lisible dans l'espace joueur.
  function blocRecit(box, x, A, ctx) {
    const id = x.chemin.split("/").pop(), chemin = ctx.campagne + "/recits/" + id;
    const date = new Date(x.debut).toLocaleDateString("fr-CA", { dateStyle: "long" });
    const zone = e("div", { class: "seance-recit" }, box);
    e("h3", { text: "📜 Récap pour les joueurs" }, zone);
    const statut = e("p", { class: "aide", text: "Relis et ajuste avant de publier : tes joueurs le verront dans leur espace joueur. Retire tout ce que leurs personnages ne doivent pas savoir." }, zone);
    const lt = e("label", { class: "champ" }, zone); e("span", { text: "Titre" }, lt);
    const ti = e("input", { type: "text", value: "Séance du " + date }, lt);
    const lx = e("label", { class: "champ" }, zone); e("span", { text: "Texte" }, lx);
    const tx = e("textarea", { rows: 8 }, lx);
    tx.value = A.recit_joueurs || A.resume || "";
    if (!A.recit_joueurs) e("p", { class: "aide", text: "Cette analyse date d'avant le récap automatique : le texte part du résumé du MJ. « Réanalyser » produit un récap écrit pour les joueurs." }, zone);
    const imgs = ctx.imagesScenes ? ctx.imagesScenes() : [];
    let sel = null, apercu = null;
    if (imgs.length) {
      const li = e("label", { class: "champ" }, zone); e("span", { text: "Image (facultatif)" }, li);
      sel = e("select", {}, li); e("option", { value: "", text: "Aucune" }, sel);
      imgs.forEach(m => e("option", { value: m.image, text: m.titre }, sel));
      apercu = e("img", { class: "seance-recit-img", alt: "", hidden: true }, zone);
      sel.onchange = () => { apercu.hidden = !sel.value; if (sel.value) apercu.src = LORECRAFT.blobUrl(sel.value); };
    }
    const b = e("div", { class: "barre" }, zone);
    const msg = e("span", { class: "aide" }, b);
    const pub = btn(b, "Publier pour les joueurs", async () => {
      const d = { titre: ti.value.trim() || "Séance du " + date, texte: tx.value.trim(), image: sel ? sel.value : "", date: x.debut, seance: id, publie: Date.now() };
      if (!d.texte) { msg.textContent = "Le texte est vide."; return; }
      try { await (await db()).doc(chemin).set(d); msg.textContent = "Publié ✓ Tes joueurs le voient dans leur espace."; pub.textContent = "Mettre à jour le récap"; ret.hidden = false; statut.textContent = "Publié le " + new Date(d.publie).toLocaleString("fr-CA", { dateStyle: "medium", timeStyle: "short" }) + ". Tu peux le modifier et le republier."; }
      catch (er) { msg.textContent = "Publication impossible."; }
    }, "btn or");
    const ret = btn(b, "Retirer", async () => {
      if (ret.dataset.c !== "1") { ret.dataset.c = "1"; ret.textContent = "Confirmer le retrait"; return; }
      try { await (await db()).doc(chemin).delete(); ret.hidden = true; ret.dataset.c = ""; ret.textContent = "Retirer"; pub.textContent = "Publier pour les joueurs"; msg.textContent = "Récap retiré."; } catch (er) { msg.textContent = "Retrait impossible."; }
    }, "btn mini");
    ret.hidden = true;
    if (ctx.afficherTele) btn(b, "📺 Montrer sur la télé", async () => { await ctx.afficherTele(ti.value.trim(), tx.value.trim(), sel ? sel.value : ""); msg.textContent = "Affiché sur la vue joueurs ✓"; }, "btn");
    // Récap déjà publié : on reprend sa version.
    (async () => {
      try {
        const sn = await (await db()).doc(chemin).get(); if (!sn.exists) return;
        const r = sn.data(); ti.value = r.titre || ti.value; tx.value = r.texte || tx.value;
        if (sel && r.image) { sel.value = r.image; sel.onchange(); }
        pub.textContent = "Mettre à jour le récap"; ret.hidden = false;
        statut.textContent = "Publié le " + new Date(r.publie).toLocaleString("fr-CA", { dateStyle: "medium", timeStyle: "short" }) + ". Tu peux le modifier et le republier.";
      } catch (er) {}
    })();
  }

  function verifierProp(p, ctx) {
    const d = p.details || {};
    if (p.type === "quete") return !!ctx.quetes().find(q => q.id === d.queteId) && ["ouverte", "cours", "resolue", "abandon"].includes(d.etat);
    if (p.type === "inventaire_objet") return !!d.nom;
    if (p.type === "inventaire_pieces") return ["pp", "po", "pe", "pa", "pc"].some(k => Number(d[k]));
    if (p.type === "renommee") return !!d.factionId && Number(d.delta) && ctx.factions().some(f => f.id === d.factionId);
    if (p.type === "note_campagne" || p.type === "journal") return !!(d.texte || p.description);
    if (p.type === "memoire") return !!ctx.appliquer.memoire && !!(d.texte || p.description) && (d.pjId === "groupe" || (ctx.pjs ? ctx.pjs() : []).some(x => x.id === d.pjId));
    return false;
  }
  async function appliquerProp(p, ctx, x) {
    const d = p.details || {};
    if (p.type === "journal") return ctx.appliquer.journal([d.texte || p.description]);
    if (p.type === "note_campagne") return ctx.appliquer.note(d.texte || p.description);
    if (p.type === "quete") return ctx.appliquer.quete(d.queteId, d.etat);
    if (p.type === "inventaire_objet") return ctx.appliquer.objet(d.nom, Math.max(1, Number(d.qte) || 1), d.action === "retrait" ? "retrait" : "ajout");
    if (p.type === "inventaire_pieces") return ctx.appliquer.pieces(Object.fromEntries(["pp", "po", "pe", "pa", "pc"].map(k => [k, Number(d[k]) || 0])));
    if (p.type === "renommee") return ctx.appliquer.renommee(d.pjId || "groupe", d.factionId, Number(d.delta));
    if (p.type === "memoire") {
      const presents = x && x.table && x.table.joueurs ? x.table.joueurs.map(j => j.pjId).filter(Boolean) : [];
      const cibles = d.pjId === "groupe" ? (presents.length ? presents : (ctx.pjs ? ctx.pjs().map(q => q.id) : [])) : [d.pjId];
      const date = x ? new Date(x.debut).toLocaleDateString("fr-CA") : "";
      for (const id of cibles) await ctx.appliquer.memoire(id, d.quoi, d.texte || p.description, date);
    }
  }

  window.LC_SEANCE = { section, demarrer, arreter, etat: () => ({ ...REC }), lireVocab, corriger };
})();
