// Lorecraft : lecture des marqueurs dans les images de la caméra, à part de l'affichage pour garder l'app fluide.
importScripts("lorecraft-aruco.js");
const detecteur = new AR.Detector({ dictionaryName: "LC_4X4_50" });
self.onmessage = ev => {
  const { w, h, data } = ev.data, t = performance.now();
  let marqueurs = [];
  try { marqueurs = detecteur.detect({ width: w, height: h, data: new Uint8ClampedArray(data) }).map(m => ({ id: m.id, coins: m.corners.map(c => [c.x, c.y]) })); } catch (e) { /* image illisible : on passe à la suivante */ }
  self.postMessage({ w, h, marqueurs, ms: performance.now() - t });
};
