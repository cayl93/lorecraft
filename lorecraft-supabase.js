// Lorecraft autonome : remplace les capacités de claude.ai (db, user, assets, downloads)
// par Supabase. Chargé avant le code de l'app, il expose window.claude.use(nom).
(function () {
  "use strict";
  const SB_URL = "https://vscsgfvajornplfmyjfp.supabase.co";
  const SB_KEY = "sb_publishable_MLyl9FJyKZu8aQdwjKZ2MA_tavPwuUI";
  const BUCKET = "images";
  const LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

  let sbPromise = null;
  function sb() {
    if (!sbPromise) sbPromise = import(LIB).then(m => m.createClient(SB_URL, SB_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
    }));
    return sbPromise;
  }

  // ---------- chemins ----------
  const parentDe = p => p.split("/").slice(0, -1).join("/");
  const idDe = p => p.split("/").pop();
  const estObjet = v => v && typeof v === "object" && !Array.isArray(v);
  function fusion(a, b) {
    const r = { ...(estObjet(a) ? a : {}) };
    for (const k in b) r[k] = estObjet(b[k]) && estObjet(r[k]) ? fusion(r[k], b[k]) : b[k];
    return r;
  }
  const propre = v => JSON.parse(JSON.stringify(v === undefined ? {} : v));

  // ---------- instantanés façon Firestore ----------
  function docSnap(path, data) {
    const ok = data !== undefined && data !== null;
    return { id: idDe(path), exists: ok, ref: docRef(path), data: () => (ok ? JSON.parse(JSON.stringify(data)) : undefined) };
  }
  function querySnap(list) {
    const docs = list.map(([p, d]) => docSnap(p, d));
    return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false }, forEach: f => docs.forEach(f) };
  }
  const val = (o, champ) => champ.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);
  function correspond(data, filtres) {
    return filtres.every(([f, op, v]) => {
      const x = val(data, f);
      switch (op) {
        case "==": return x === v;
        case "!=": return x !== v;
        case "<": return x < v;
        case "<=": return x <= v;
        case ">": return x > v;
        case ">=": return x >= v;
        case "in": return Array.isArray(v) && v.includes(x);
        case "not-in": return Array.isArray(v) && !v.includes(x);
        case "array-contains": return Array.isArray(x) && x.includes(v);
        default: return false;
      }
    });
  }

  // ---------- lecture ----------
  async function lireDoc(path) {
    const c = await sb();
    const { data, error } = await c.from("docs").select("data").eq("path", path).maybeSingle();
    if (error) throw { code: "unavailable", message: error.message };
    return data ? data.data : undefined;
  }
  async function lireCollection(parent) {
    const c = await sb(); const out = []; const pas = 1000;
    for (let i = 0; ; i += pas) {
      const { data, error } = await c.from("docs").select("path,data").eq("parent", parent).order("path").range(i, i + pas - 1);
      if (error) throw { code: "unavailable", message: error.message };
      data.forEach(r => out.push([r.path, r.data]));
      if (data.length < pas) break;
    }
    return out;
  }

  // ---------- temps réel ----------
  const abosDoc = new Map();   // path -> Set(listener)
  const abosCol = new Map();   // parent -> Set(listener)
  let canal = null, dejaConnecte = false;
  function ajouter(m, k, l) { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(l); }
  function retirer(m, k, l) { const s = m.get(k); if (s) { s.delete(l); if (!s.size) m.delete(k); } }
  function diffuser(path, data) {
    (abosDoc.get(path) || []).forEach(l => l.maj(data));
    (abosCol.get(parentDe(path)) || []).forEach(l => l.maj(path, data));
  }
  function toutRelire() {
    abosDoc.forEach(s => s.forEach(l => l.relire()));
    abosCol.forEach(s => s.forEach(l => l.relire()));
  }
  async function brancher() {
    if (canal) return;
    const c = await sb();
    if (canal) return;
    canal = c.channel("lorecraft-docs")
      .on("postgres_changes", { event: "*", schema: "public", table: "docs" }, p => {
        if (p.eventType === "DELETE") { const path = p.old && p.old.path; if (path) diffuser(path, undefined); }
        else if (p.new && p.new.path) diffuser(p.new.path, p.new.data);
      })
      .subscribe(st => {
        if (st === "SUBSCRIBED") { if (dejaConnecte) toutRelire(); dejaConnecte = true; }
      });
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && canal) toutRelire(); });

  function ecouterDoc(path, cb, err) {
    let actif = true;
    const l = {
      maj: d => { if (actif) cb(docSnap(path, d)); },
      relire: () => lireDoc(path).then(d => l.maj(d), e => { if (actif && err) err(e); })
    };
    ajouter(abosDoc, path, l); brancher(); l.relire();
    return () => { actif = false; retirer(abosDoc, path, l); };
  }
  function ecouterCollection(parent, filtres, cb, err) {
    let actif = true; const cache = new Map();
    const emettre = () => { if (actif) cb(querySnap([...cache].filter(([, d]) => correspond(d, filtres)))); };
    const l = {
      maj: (p, d) => { if (d === undefined) cache.delete(p); else cache.set(p, d); emettre(); },
      relire: () => lireCollection(parent).then(rows => { cache.clear(); rows.forEach(([p, d]) => cache.set(p, d)); emettre(); }, e => { if (actif && err) err(e); })
    };
    ajouter(abosCol, parent, l); brancher(); l.relire();
    return () => { actif = false; retirer(abosCol, parent, l); };
  }

  // ---------- écriture ----------
  async function ecrireDoc(path, data) {
    const c = await sb(); const d = propre(data);
    const { error } = await c.from("docs").upsert({ path, parent: parentDe(path), id: idDe(path), data: d, updated_at: new Date().toISOString() });
    if (error) throw { code: error.code === "42501" ? "permission-denied" : "unavailable", message: error.message };
    diffuser(path, d);
  }
  async function effacerDoc(path) {
    const c = await sb();
    const { error } = await c.from("docs").delete().eq("path", path);
    if (error) throw { code: "unavailable", message: error.message };
    diffuser(path, undefined);
  }

  // ---------- références ----------
  function docRef(path) {
    return {
      id: idDe(path), path,
      get: async () => docSnap(path, await lireDoc(path)),
      set: async (data, opts) => {
        if (opts && opts.merge) { const ancien = await lireDoc(path); return ecrireDoc(path, fusion(ancien, propre(data))); }
        return ecrireDoc(path, data);
      },
      update: async patch => { const ancien = await lireDoc(path); if (ancien === undefined) throw { code: "not-found", message: "Document absent" }; return ecrireDoc(path, fusion(ancien, propre(patch))); },
      delete: () => effacerDoc(path),
      onSnapshot: (cb, err) => ecouterDoc(path, cb, err),
      collection: sous => colRef(path + "/" + sous)
    };
  }
  function colRef(parent, filtres = []) {
    return {
      id: idDe(parent), path: parent,
      doc: id => docRef(parent + "/" + (id || Math.random().toString(36).slice(2) + Date.now().toString(36))),
      where: (f, op, v) => colRef(parent, [...filtres, [f, op, v]]),
      get: async () => querySnap((await lireCollection(parent)).filter(([, d]) => correspond(d, filtres))),
      onSnapshot: (cb, err) => ecouterCollection(parent, filtres, cb, err)
    };
  }
  const db = Object.freeze({ doc: p => docRef(p), collection: p => colRef(p) });

  // ---------- MJ ----------
  let mjPromise = null;
  function estMJ() {
    if (!mjPromise) mjPromise = sb().then(async c => {
      const { data } = await c.auth.getSession();
      if (!data || !data.session) return false;
      const r = await c.rpc("is_mj");
      return r.data === true;
    }).catch(() => false);
    return mjPromise;
  }
  const user = Object.freeze({ can: async quoi => (quoi === "data.write" ? estMJ() : false) });

  // ---------- rôles par campagne ----------
  // R.dm : campagnes dont la personne connectée est le DM. L'admin (estMJ) a tous les droits.
  const R = { pret: null, id: null, dm: new Set() };
  function roles(force) {
    if (!R.pret || force) R.pret = sb().then(async c => {
      const { data } = await c.auth.getSession(); const s = data && data.session;
      R.id = s ? s.user.id : null; R.dm = new Set();
      if (!s) return R;
      const r = await c.from("campagnes_roles").select("campagne").eq("dm", R.id);
      (r.data || []).forEach(x => R.dm.add(x.campagne));
      return R;
    }).catch(() => R);
    return R.pret;
  }
  const univDe = p => (String(p).startsWith("univers/") ? p.split("/")[1] : "shadraat");
  const dmDe = chemin => R.dm.has(chemin);
  const dmUnivers = u => [...R.dm].some(p => univDe(p) === u);
  async function creerCampagne(histoire, id, data) {
    const c = await sb();
    const { data: chemin, error } = await c.rpc("campagne_creer", { p_histoire: histoire, p_id: id, p_data: data });
    if (error) throw { code: error.code === "42501" ? "permission-denied" : "unavailable", message: error.message };
    R.dm.add(chemin); return chemin;
  }
  async function passerDM(campagne, joueurId) {
    const c = await sb();
    const { error } = await c.rpc("campagne_passer_dm", { p_campagne: campagne, p_joueur: joueurId });
    if (error) throw error;
    R.dm.delete(campagne);
  }
  async function dmCampagne(campagne) {
    const c = await sb();
    const { data } = await c.from("campagnes_roles").select("dm,dm_courriel").eq("campagne", campagne).maybeSingle();
    return data || null;
  }

  // ---------- images et fichiers ----------
  // Images venues de la version Claude : servies par GitHub Pages (dossier blobs/).
  const ANCIENNES = window.LORECRAFT_BLOBS || {};
  // Si une image récente du dépôt (blobs/) n'est pas encore dans la liste gardée en cache par le navigateur,
  // elle est d'abord cherchée chez Supabase ; en cas d'échec, on retente dans blobs/.
  document.addEventListener("error", e => {
    const t = e.target; if (!t || t.tagName !== "IMG" || t.dataset.repli) return;
    const m = /\/storage\/v1\/object\/public\/[^/]+\/([0-9a-f]{32})$/.exec(t.src || ""); if (!m) return;
    t.dataset.repli = "1"; t.src = "blobs/" + m[1] + ".jpg";
  }, true);
  const blobUrl = id => /^(data:|https?:)/.test(String(id || "")) ? id : ANCIENNES[id] ? `blobs/${id}.${ANCIENNES[id]}` : `${SB_URL}/storage/v1/object/public/${BUCKET}/${encodeURIComponent(id)}`;
  function nouvelIdFichier() { const a = new Uint8Array(16); crypto.getRandomValues(a); return [...a].map(x => x.toString(16).padStart(2, "0")).join(""); }
  const assets = Object.freeze({
    upload: async (fichier, idForce) => {
      const c = await sb(); const id = idForce || nouvelIdFichier();
      const { error } = await c.storage.from(BUCKET).upload(id, fichier, { contentType: fichier.type || "application/octet-stream", upsert: true, cacheControl: "31536000" });
      if (error) throw { code: "unavailable", message: error.message };
      return { id, url: blobUrl(id) };
    },
    delete: async id => { const c = await sb(); await c.storage.from(BUCKET).remove([id]); },
    url: blobUrl
  });
  const downloads = Object.freeze({
    save: async ({ filename, data }) => {
      const b = data instanceof Blob ? data : new Blob([data]);
      const u = URL.createObjectURL(b); const a = document.createElement("a");
      a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 30000);
      return { status: "saved" };
    }
  });

  const caps = { db, user, assets, downloads };
  window.claude = Object.freeze({ use: async nom => (nom === "db" ? (await sb(), db) : caps[nom] || null) });
  window.LORECRAFT = { blobUrl, sb, estMJ, ecrireDoc, assets, panneauImport: (...a) => panneauImport(...a), connexionGoogle: (...a) => connexionGoogle(...a), deconnexion: (...a) => deconnexion(...a), session: () => session(),
    roles, dmDe, dmUnivers, creerCampagne, passerDM, dmCampagne, monId: () => R.id, estDMQuelque: () => R.dm.size > 0 };

  // ---------- connexion (MJ et joueurs) ----------
  // Google : retour sur la même page ; le fragment voulu (#perso…) est mémorisé le temps de l'aller-retour.
  // options.scopes : accès supplémentaire demandé à Google (ex. lecture de Drive) ; options.courriel : compte proposé d'office.
  async function connexionGoogle(retour, options = {}) {
    try { sessionStorage.setItem("lc-retour", retour !== undefined ? retour : location.hash); sessionStorage.removeItem("lc-recharge"); } catch (x) {}
    const c = await sb();
    const { error } = await c.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname, ...(options.scopes ? { scopes: options.scopes } : {}), queryParams: options.courriel ? { login_hint: options.courriel, prompt: "consent" } : { prompt: "select_account" } } });
    if (error) alert("Connexion Google impossible : " + error.message);
  }
  async function connexionCourriel() {
    const courriel = await LC_UI.demander("Tu recevras un lien de connexion par courriel.", "", { titre: "Courriel du MJ", type: "email", placeholder: "nom@exemple.com", oui: "Envoyer le lien" });
    if (!courriel) return;
    const c = await sb();
    const { error } = await c.auth.signInWithOtp({ email: courriel.trim(), options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true } });
    alert(error ? "Envoi impossible : " + error.message : "Lien envoyé ! Ouvre le courriel sur cet appareil pour te connecter.");
  }
  function connexion() {
    const fond = document.createElement("div"); fond.className = "lc-import";
    fond.innerHTML = `<div class="lc-boite" role="dialog" aria-label="Connexion">
      <h2>Connexion</h2>
      <p class="aide" style="margin:0">Avec ton compte Google, tu retrouves tes personnages et tu peux lancer tes propres campagnes.</p>
      <button type="button" class="btn or" id="lc-google">Continuer avec Google</button>
      <button type="button" class="btn" id="lc-lien">Recevoir un lien par courriel</button>
      <button type="button" class="btn mini" id="lc-fermer">Annuler</button></div>`;
    document.body.appendChild(fond);
    fond.onclick = ev => { if (ev.target === fond) fond.remove(); };
    fond.querySelector("#lc-fermer").onclick = () => fond.remove();
    fond.querySelector("#lc-google").onclick = () => connexionGoogle("");
    fond.querySelector("#lc-lien").onclick = () => { fond.remove(); connexionCourriel(); };
  }
  async function session() { const c = await sb(); const { data } = await c.auth.getSession(); return (data && data.session) || null; }
  async function deconnexion(garder) { const c = await sb(); await c.auth.signOut(); if (!garder) location.hash = ""; location.reload(); }

  async function boutonMJ() {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn mini lc-mj"; b.textContent = "…";
    const h = document.querySelector("header") || document.body; h.appendChild(b);
    const mj = await estMJ();
    const c = await sb();
    const { data } = await c.auth.getSession();
    if (mj) { b.textContent = "MJ ✓"; b.title = "Connecté comme MJ · toucher pour se déconnecter"; b.setAttribute("aria-label", "Connecté comme MJ, se déconnecter"); b.onclick = async () => { if (await LC_UI.confirmer("Te déconnecter du mode MJ ?", { oui: "Me déconnecter" })) deconnexion(); }; }
    else if (data && data.session) { b.textContent = "Déconnexion"; b.classList.add("lc-connecte-btn"); b.title = "Connecté : " + ((data.session.user && data.session.user.email) || "compte"); b.onclick = () => deconnexion(); }
    else { b.textContent = "Connexion"; b.onclick = connexion; }
    if (!mj) { b.classList.add("lc-flottant"); document.body.appendChild(b); }
    // Retour du lien magique : recharger une fois pour ouvrir les droits d'écriture.
    c.auth.onAuthStateChange((ev, s) => {
      if (ev === "SIGNED_IN" && s && !sessionStorage.getItem("lc-recharge")) {
        sessionStorage.setItem("lc-recharge", "1");
        const r = sessionStorage.getItem("lc-retour") || ""; sessionStorage.removeItem("lc-retour");
        history.replaceState(null, "", location.pathname + location.search + r); location.reload();
      }
      if (ev === "SIGNED_OUT") sessionStorage.removeItem("lc-recharge");
    });
  }

  // ---------- import de la migration (une seule fois) ----------
  function lienMigration(h) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn mini lc-mj"; b.textContent = "Importer";
    b.onclick = panneauImport; h.appendChild(b);
  }
  function lireZip(buf) {
    // Lecteur ZIP minimal (fichiers « stockés », sans compression), via le répertoire central.
    const v = new DataView(buf); let fin = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) throw new Error("ZIP illisible");
    const n = v.getUint16(fin + 10, true); let p = v.getUint32(fin + 16, true); const out = [];
    const dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      const meth = v.getUint16(p + 10, true), taille = v.getUint32(p + 20, true);
      const ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), loc = v.getUint32(p + 42, true);
      const nom = dec.decode(new Uint8Array(buf, p + 46, ln));
      const debut = loc + 30 + v.getUint16(loc + 26, true) + v.getUint16(loc + 28, true);
      if (meth === 0) out.push({ nom, data: buf.slice(debut, debut + taille) });
      p += 46 + ln + le + lc;
    }
    return out;
  }
  const TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4" };
  function panneauImport() {
    const fond = document.createElement("div"); fond.className = "lc-import";
    fond.innerHTML = `<div class="lc-boite" role="dialog" aria-label="Importer la migration">
      <h2>Importer depuis Claude</h2>
      <p>1. Le fichier de données exporté depuis la version Claude (<b>.json</b>). Tu peux en importer plusieurs, un à la fois.</p>
      <input type="file" accept=".json,application/json" id="lc-json">
      <p>2. Le ou les fichiers <b>lorecraft-images-….zip</b>.</p>
      <input type="file" accept=".zip,application/zip" id="lc-zip" multiple>
      <p class="lc-etat" id="lc-etat" role="status"></p>
      <div class="rangee"><button type="button" class="btn" id="lc-fermer">Fermer</button></div>
    </div>`;
    document.body.appendChild(fond);
    const etat = t => { fond.querySelector("#lc-etat").textContent = t; };
    fond.querySelector("#lc-fermer").onclick = () => fond.remove();
    fond.querySelector("#lc-json").onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const j = JSON.parse(await f.text());
        let docs;
        if (j.format === "lorecraft-migration" && j.docs) docs = j.docs;
        else if (j.format === "lorecraft" && j.docs && j.univers) {
          // Sauvegarde d'un seul univers (bouton « Télécharger la sauvegarde »).
          const u = j.univers.id, P = u === "shadraat" ? "" : `univers/${u}/`; docs = {};
          for (const [k, v] of Object.entries(j.docs)) docs[P + k] = v;
          for (const [a, v] of Object.entries(j.secrets || {})) docs[`secrets/${u}~${a}`] = { univers: u, article: a, champs: v.champs || {}, notes: v.notes || "" };
          if (u !== "shadraat") {
            const m = await lireDoc("meta/univers"); const items = (m && m.items) || [];
            if (!items.some(x => x.id === u)) docs["meta/univers"] = { items: [...items, { id: u, nom: j.univers.nom || u }] };
          }
        } else throw new Error("Ce n'est pas un fichier Lorecraft.");
        const rows = Object.entries(docs).map(([path, data]) => ({ path, parent: parentDe(path), id: idDe(path), data, updated_at: new Date().toISOString() }));
        const c = await sb(); let fait = 0;
        for (let i = 0; i < rows.length; i += 100) {
          const { error } = await c.from("docs").upsert(rows.slice(i, i + 100));
          if (error) throw new Error(error.message);
          fait += Math.min(100, rows.length - i); etat(`Données : ${fait} / ${rows.length}`);
        }
        etat(`Données importées : ${rows.length} documents. Passe aux images, ou recharge la page.`);
      } catch (x) { etat("Import impossible : " + (x.message || x)); }
    };
    fond.querySelector("#lc-zip").onchange = async e => {
      const fs = [...e.target.files]; if (!fs.length) return;
      try {
        let total = 0, fait = 0, rates = 0; const lots = [];
        for (const f of fs) { const items = lireZip(await f.arrayBuffer()); lots.push(items); total += items.length; }
        for (const items of lots) for (const it of items) {
          const [id, ext] = it.nom.split("/").pop().split(".");
          try { await assets.upload(new Blob([it.data], { type: TYPES[(ext || "").toLowerCase()] || "application/octet-stream" }), id); }
          catch (x) { rates++; }
          fait++; etat(`Images : ${fait} / ${total}${rates ? ` (${rates} en échec)` : ""}`);
        }
        etat(`Images importées : ${fait - rates} / ${total}.${rates ? " Relance le même fichier pour réessayer les échecs." : " Tu peux recharger la page."}`);
      } catch (x) { etat("Import impossible : " + (x.message || x)); }
    };
  }

  const style = document.createElement("style");
  style.textContent = `.lc-mj{margin-left:6px;font-size:12px}
.lc-flottant{position:fixed;right:10px;bottom:10px;z-index:50;opacity:.55}.lc-flottant:hover,.lc-flottant:focus-visible{opacity:1}
.lc-import{position:fixed;inset:0;background:rgba(5,7,15,.75);display:grid;place-items:center;z-index:9999;padding:16px}
.lc-boite{background:var(--voile,#161b33);border:1px solid var(--trait,#2b3256);border-radius:12px;padding:20px;max-width:440px;width:100%;display:grid;gap:8px}
.lc-boite h2{margin:0;font-family:var(--display,serif)}.lc-boite p{margin:4px 0}.lc-etat{color:var(--suno,#e9b949);min-height:1.4em}`;
  document.head.appendChild(style);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boutonMJ); else boutonMJ();

  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
})();
