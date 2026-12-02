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

  // ---------- enregistrement ----------
  async function demarrer(campagne, nom) {
    if (!Reco) { alert("Ton navigateur ne permet pas la dictée. Utilise Chrome, Edge ou Safari."); return; }
    if (REC.actif) return;
    Object.assign(REC, { actif: true, pause: false, chemin: `${campagne}/seances/s-${Date.now().toString(36)}`, segments: [], debut: Date.now(), interim: "", campagneNom: nom || "" });
    await sauver("enregistrement");
    lancerReco();
    try { REC.wake = await navigator.wakeLock.request("screen"); } catch (x) {}
    REC.minuteur = setInterval(() => { majIndicateur(); if (Date.now() - REC.sauve > 20000) sauver("enregistrement"); }, 1000);
    majIndicateur();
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
    if (REC.pause) { try { REC.reco && REC.reco.stop(); } catch (x) {} sauver("enregistrement"); } else lancerReco();
    majIndicateur();
  }
  async function arreter() {
    if (!REC.actif) return;
    REC.actif = false; clearInterval(REC.minuteur);
    try { REC.reco && REC.reco.stop(); } catch (x) {}
    try { REC.wake && REC.wake.release(); } catch (x) {}
    await sauver("terminee");
    majIndicateur();
    try { etat(`Séance enregistrée : ${REC.segments.length} phrases. Tu peux l'analyser depuis la page Campagne.`); } catch (x) {}
  }
  async function sauver(statut) {
    REC.sauve = Date.now();
    try { (await db()).doc(REC.chemin).set({ debut: REC.debut, fin: Date.now(), statut, segments: REC.segments, campagne: REC.campagneNom }); } catch (x) {}
  }
  window.addEventListener("beforeunload", ev => { if (REC.actif) { sauver("enregistrement"); ev.preventDefault(); ev.returnValue = ""; } });
  function majIndicateur() {
    let b = document.querySelector(".lc-rec");
    if (!REC.actif) { if (b) b.remove(); return; }
    if (!b) { b = e("div", { class: "lc-rec", role: "status" }, document.body); }
    b.innerHTML = "";
    e("span", { class: "lc-rec-point" + (REC.pause ? " pause" : "") }, b);
    e("b", { text: (REC.pause ? "En pause " : "Enregistrement ") + duree(Date.now() - REC.debut) }, b);
    e("small", { text: `${REC.segments.length} phrases` }, b);
    if (REC.interim && !REC.pause) e("i", { class: "lc-rec-interim", text: REC.interim.slice(-60) }, b);
    btn(b, REC.pause ? "Reprendre" : "Pause", pause, "btn mini");
    btn(b, "Arrêter", async () => { if (await LC_UI.confirmer("Terminer l'enregistrement de la séance ?", { oui: "Terminer" })) arreter(); }, "btn mini");
  }

  // ---------- section dans la page Campagne ----------
  async function section(parent, ctx) {
    const s = e("section", { class: "seances" }, parent);
    e("h2", { text: "Séances enregistrées" }, s);
    e("p", { class: "aide", text: "Pendant la partie, l'app retranscrit ce qui se dit autour de la table. À la fin, l'analyse propose les mises à jour de la campagne et signale les écarts avec ce qui a été saisi. Tu valides tout. Préviens tes joueurs qu'ils sont enregistrés." }, s);
    if (!Reco) e("p", { class: "alerte-texte", text: "Ce navigateur ne permet pas la dictée : utilise Chrome, Edge ou Safari sur l'appareil qui enregistre." }, s);
    const r = e("div", { class: "barre" }, s);
    if (REC.actif && REC.chemin && REC.chemin.startsWith(ctx.campagne + "/")) e("span", { class: "badge", text: "● Enregistrement en cours" }, r);
    else if (Reco) btn(r, "🎙 Démarrer l'enregistrement de la séance", () => { demarrer(ctx.campagne, ctx.nom); ctx.rafraichir(); }, "btn or");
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
      e("small", { text: ` · ${duree((x.fin || x.debut) - x.debut)} · ${(x.segments || []).length} phrases · ${({ enregistrement: "en cours", terminee: "à analyser", analysee: "analysée" })[x.statut] || x.statut}` }, t);
      const a = e("div", { class: "barre" }, f);
      if (x.analyse) btn(a, "Voir l'analyse", () => revision(x, ctx), "btn or");
      if (x.statut !== "enregistrement" || !(REC.actif && REC.chemin === x.chemin)) {
        btn(a, x.analyse ? "Réanalyser" : "Analyser avec Claude", () => preparer(x, ctx), x.analyse ? "btn" : "btn or");
      }
      const d = e("details", { class: "seance-transcription" }, f); e("summary", { text: "Transcription" }, d);
      d.addEventListener("toggle", () => { if (d.open && d.children.length === 1) { const vc = lireVocab(ctx.vocabulaire ? ctx.vocabulaire() : ""); e("div", { class: "corps", text: (x.segments || []).map(s => `[${new Date(s.t).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })}] ${corriger(s.texte, vc)}`).join("\n") || "(vide)" }, d); } });
      const sup = btn(a, "Supprimer", async () => { if (sup.dataset.c !== "1") { sup.dataset.c = "1"; sup.textContent = "Confirmer"; return; } await (await db()).doc(x.chemin).delete(); ctx.rafraichir(); }, "btn mini");
    });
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

    e("h3", { text: "Joueurs présents" }, box);
    const lignes = [];
    if (!pjs.length) e("p", { class: "aide", text: "Aucun personnage joueur dans cette campagne. Ajoute les joueurs dans la case plus bas." }, box);
    pjs.forEach(p => {
      const d = e("div", { class: "seance-joueur" }, box);
      const l = e("label", { class: "perso-comp" }, d); const c = e("input", { type: "checkbox" }, l);
      c.checked = toutCoche || presents.has(p.id);
      e("b", { text: p.nom }, l);
      const j = e("input", { type: "text", placeholder: "Joué par…", value: presents.get(p.id) || p.joueur || "", "aria-label": "Joueur de " + p.nom }, d);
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
      go.disabled = true; go.textContent = "Analyse en cours… (1 à 2 min)"; msg.textContent = "";
      try { if (ctx.memoriserPrepa) await ctx.memoriserPrepa(t); } catch (er) {}
      const res = await analyser(x.chemin, t);
      if (res.ok) { fond.remove(); revision({ ...x, table: t, analyse: res.analyse, statut: "analysee" }, ctx); ctx.rafraichir(); }
      else { go.disabled = false; go.textContent = "Lancer l'analyse"; msg.textContent = res.message; }
    }, "btn or");
    btn(bas, "Annuler", () => fond.remove(), "btn");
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
