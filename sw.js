// Service worker de Lorecraft : l'app s'ouvre même hors ligne (les données restent en ligne).
const CACHE = "lorecraft-v61";
const COQUILLE = ["./", "index.html", "lorecraft-supabase.js", "lorecraft-ergo.js", "lorecraft-ergo.css", "lorecraft-srd.js", "lorecraft-perso-donnees.js", "lorecraft-perso.js", "lorecraft-seance.js", "lorecraft-import-audio.js", "lorecraft-salle.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon.svg", "apple-touch-icon.png", "lorecraft-logo.js", "lorecraft-menu.js", "lorecraft-ui.js", "lorecraft-ux.js", "lorecraft-ux.css", "lorecraft-3d-moteur.js", "lorecraft-figurine.js", "lorecraft-figurine.css", "lorecraft-camera.js", "lorecraft-ville.js", "lorecraft-ateliers.js", "lorecraft-ville.css", "lorecraft-a11y.js", "lorecraft-camera-worker.js", "lorecraft-aruco.js", "marqueurs-lorecraft.pdf"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(COQUILLE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  // Données et connexion Supabase : toujours en direct.
  if (u.hostname.endsWith("supabase.co") && !u.pathname.startsWith("/storage/v1/object/public/")) return;
  // Google Drive (import d'un enregistrement) : jamais en cache.
  if (u.hostname === "www.googleapis.com") return;
  // YouTube (musique de la télé) : toujours en direct.
  if (/(^|\.)(youtube\.com|youtube-nocookie\.com|ytimg\.com|googlevideo\.com)$/.test(u.hostname)) return;
  const images = u.pathname.startsWith("/storage/v1/object/public/") || (u.pathname.includes("/blobs/") && !u.pathname.endsWith(".js"));
  const externe = u.origin !== location.origin;
  if (images || externe) {
    // Images, polices et bibliothèque : cache d'abord.
    e.respondWith(caches.match(r).then(c => c || fetch(r).then(res => {
      if (res.ok || res.type === "opaque") { const cp = res.clone(); caches.open(CACHE).then(k => k.put(r, cp)); }
      return res;
    })));
    return;
  }
  // Fichiers de l'app : réseau d'abord, pour recevoir les mises à jour.
  // no-cache : le navigateur revérifie auprès du serveur, pour ne jamais garder une ancienne version de l'app.
  e.respondWith(fetch(r.url, { cache: "no-cache", credentials: "same-origin" }).then(res => {
    if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(k => k.put(r, cp)); }
    return res;
  }).catch(() => caches.match(r).then(c => c || caches.match("index.html"))));
});
