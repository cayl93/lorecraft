// Lorecraft : moteur 3D des figurines imprimables (sans dépendance).
// Fonctionne dans la page, dans un Web Worker (new Worker("lorecraft-3d-moteur.js")) et dans Node (tests).
//
// Principe : le personnage est décrit par des formes simples (champs de distance), fondues ensemble, puis
// converties en un seul maillage fermé par « marching cubes ». Le résultat est toujours étanche, donc imprimable.
// La pose est pensée pour une imprimante à filament : l'arme et le bouclier reposent sur le socle, les bras
// descendent vers eux, et rien ne commence dans le vide.
//
// Repère : x vers la droite de l'image, y vers l'arrière (le personnage regarde vers −y), z vers le haut, en mm.
// Tables de marching cubes : three.js (MIT, © three.js authors), d'après Paul Bourke et Cory Gene Bloyd.
(function (G) {
  "use strict";
  const TRI = "|083|019|183981|12a|08312a|92a029|2832a8a98|3b2|0b28b0|19023b|1b219b98b|3a1ba3|0a108a8ba|3903b9ba9|98aa8b|478|430734|019847|419471731|12a847|34730412a|92a902847|2a9297273794|8473b2|b47b24204|90184723b|47b94b9b2921|3a13ba784|1ba14b1047b4|47890b9bab03|47b4b99ba|954|954083|054150|854835315|12a954|30812a495|52a542402|2a5325354348|95423b|0b208b495|05401523b|21525828b485|a3ba13954|4950818a18ba|54050b5bab03|54858aa8b|978579|930953573|078017157|153357|978957a12|a12950530573|802825857a52|2a5253357|7957893b2|95797292027b|23b018178157|b21b17715|958857a13a3b|5705097b010aba0|ba0b03a50807570|ba57b5|a65|0835a6|9015a6|1831985a6|165261|165126308|965906026|598582526328|23ba65|b08b20a65|01923b5a6|5a61929b298b|63b653513|08b0b50515b6|3b6036065059|65969bb98|5a6478|43047365a|1905a6847|a65197173794|612651478|125526304347|847905065026|739794329596269|3b2784a65|5a647242027b|01947823b5a6|9219b294b7b45a6|8473b53515b6|51b5b610b7b404b|059065036b63847|65969b4797b9|a4964a|4a649a083|a01a60640|83181686461a|149124264|308129249264|024426|832824426|a49a64b23|08228b49a4a6|3b201606461a|64161a48121b8b1|964936913b63|8b1810b61914641|3b6360064|648b68|7a678a89a|0730a709a67a|a671a7178180|a67a71173|126168189867|269291679093739|780706602|732672|23ba68a89867|20727b09767a9a7|1801781a767a23b|b21b17a61671|896867916b63136|091b67|7807063b0b60|7b6|76b|308b76|019b76|819831b76|a126b7|12a3086b7|2902a96b7|6b72a3a83a98|723627|708760620|276237019|162186198876|a76a17137|a7617a187108|03707a0a96a7|76a7a88a9|684b86|36b306046|86b846901|946963931b36|6846b82a1|12a30b06b046|4b846b0292a9|a93a32943b36463|823842462|042462|190234246438|194142246|8138618466a1|a10a06604|4634386a3039a93|a946a4|49576b|083495b76|50154076b|b76834354315|954a1276b|6b712a083495|76b54a42a402|348354325a52b76|723762549|954086062687|362376150540|628687218485158|954a16176137|16a176107870954|40a4a503a6a737a|76a7a854a48a|6956b9b89|36b063056095|0b805b01556b|6b3635531|12a95b9b8b56|0b306b09656912a|b85b56805a52025|6b36352a3a53|589528562382|956960062|158180568382628|156216|13616a386569896|a10a06950560|03856a|a56|b5a75b|b5ab75830|5b75ab190|a75ab7981831|b12b71751|08312717572b|9759279022b7|75272b592328982|25a235375|820852875a25|9015a35373a2|982921872a25752|135375|087071175|903935537|987597|5845a8ab8|5045b05abb30|01984a8aba45|ab4a45b34941314|2512852b8458|04b0b345b2b151b|0250592b5458b85|9452b3|25a352345384|5a2524420|3a235a385458019|5a2524192942|845853351|045105|845853905035|945|4b749b9ab|0834979b79ab|1ab1b414074b|3143481a474bab4|4b79b492b912|9749b791b2b1083|b74b42240|b74b42834324|29a279237749|9a7974a27870207|37a3a274a1a040a|1a2874|491417713|491417081871|403743|487|9a8ab8|30939bb9a|01a0a88ab|31ab3a|12b1b99b8|30939b1292b9|02b80b|32b|23828aa89|9a2092|23828a0181a8|1a2|138918|091|038|".split("|").map(s => Array.from(s, c => parseInt(c, 16)));
  // Coins du cube (numérotation de Bourke) et arêtes [coin a, coin b].
  const COIN = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const ARETE = [[0, 1], [1, 2], [3, 2], [0, 3], [4, 5], [5, 6], [7, 6], [4, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

  // ---------- formes : chaque forme est une fonction (x, y, z) → distance signée ----------
  const hyp = Math.hypot, mx = Math.max, mn = Math.min, ab = Math.abs;
  const ellipse = (cx, cy, cz, a, b, c) => (x, y, z) => {
    x -= cx; y -= cy; z -= cz;
    const k0 = Math.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2), k1 = Math.sqrt((x / (a * a)) ** 2 + (y / (b * b)) ** 2 + (z / (c * c)) ** 2);
    return k1 < 1e-9 ? -mn(a, b, c) : k0 * (k0 - 1) / k1;
  };
  // Capsule conique : segment a → b, rayon ra → rb.
  const tige = (a, b, ra, rb = ra) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz || 1e-9;
    return (x, y, z) => { x -= a[0]; y -= a[1]; z -= a[2]; let t = (x * dx + y * dy + z * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; return hyp(x - dx * t, y - dy * t, z - dz * t) - (ra + (rb - ra) * t); };
  };
  // Courbe de Bézier (3 points) en tiges coniques.
  const courbe = (p, q, r, ra, rb, n = 6) => {
    const pt = t => [0, 1, 2].map(i => (1 - t) * (1 - t) * p[i] + 2 * t * (1 - t) * q[i] + t * t * r[i]), out = [];
    for (let i = 0; i < n; i++) out.push(tige(pt(i / n), pt((i + 1) / n), ra + (rb - ra) * i / n, ra + (rb - ra) * (i + 1) / n));
    return out;
  };
  const boite = (cx, cy, cz, a, b, c, r = 0) => (x, y, z) => { x = ab(x - cx) - a + r; y = ab(y - cy) - b + r; z = ab(z - cz) - c + r; return hyp(mx(x, 0), mx(y, 0), mx(z, 0)) + mn(mx(x, y, z), 0) - r; };
  // Tronc de cône elliptique entre z0 et z1 (rayons en x ; rapport y/x = e).
  const jupe = (cx, cy, z0, z1, r0, r1, e = 1, plis = 0, nb = 9) => (x, y, z) => {
    x -= cx; y = (y - cy) / e; const t = mx(0, mn(1, (z - z0) / (z1 - z0))); let r = r0 + (r1 - r0) * t;
    if (plis) r += plis * (1 - t) * Math.cos(Math.atan2(y, x) * nb);
    const pente = (r0 - r1) / (z1 - z0), d = (hyp(x, y) - r) / Math.sqrt(1 + pente * pente) * mn(1, e);
    return mx(d, z0 - z, z - z1);
  };
  const tore = (cx, cy, cz, R, r, e = 1) => (x, y, z) => { x -= cx; y = (y - cy) / e; return hyp(hyp(x, y) - R, z - cz) - r; };
  // Polygone du plan xz, extrudé selon y (demi-épaisseur h).
  const plaque = (pts, y0, h, arrondi = 0) => (x, y, z) => {
    let d = Infinity, s = 1;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const ex = pts[j][0] - pts[i][0], ez = pts[j][1] - pts[i][1], wx = x - pts[i][0], wz = z - pts[i][1];
      const t = mx(0, mn(1, (wx * ex + wz * ez) / (ex * ex + ez * ez))), bx = wx - ex * t, bz = wz - ez * t;
      d = mn(d, bx * bx + bz * bz);
      const c1 = z >= pts[i][1], c2 = z < pts[j][1], c3 = ex * wz > ez * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    const a = s * Math.sqrt(d), b = ab(y - y0) - h;
    return mn(mx(a, b), 0) + hyp(mx(a, 0), mx(b, 0)) - arrondi;
  };
  // Rotation autour de l'axe vertical passant par (cx, cy).
  const tourne = (f, cx, cy, ang) => { const c = Math.cos(ang), s = Math.sin(ang); return (x, y, z) => { x -= cx; y -= cy; return f(cx + x * c + y * s, cy - x * s + y * c, z); }; };
  const miroir = f => (x, y, z) => f(-x, y, z);

  // ---------- choix proposés ----------
  // j jambes, t torse, w largeur, h tête, f taille générale.
  const ESPECES = {
    humain: { nom: "Humain", f: 1 },
    elfe: { nom: "Elfe", f: 1.03, w: .92, oreilles: "elfe", cheveux: "longs" },
    nain: { nom: "Nain", f: .92, j: .62, t: .92, w: 1.28, h: 1.12, barbe: true },
    gnome: { nom: "Gnome", f: .8, j: .6, t: .75, w: 1, h: 1.35, cheveux: "crete" },
    halfelin: { nom: "Halfelin", f: .82, j: .68, t: .8, w: 1, h: 1.2 },
    gobelin: { nom: "Gobelin", f: .82, j: .62, t: .75, w: .95, h: 1.3, oreilles: "gobelin", nez: 1.7, cheveux: "aucun" },
    orc: { nom: "Orc", f: 1.05, w: 1.28, h: 1, defenses: .8, oreilles: "pointues", cheveux: "queue" },
    troll: { nom: "Troll", f: 1.12, j: 1.05, w: 1.02, defenses: 1.7, oreilles: "elfe", nez: 1.4, cheveux: "crete" },
    draenei: { nom: "Draeneï", f: 1.1, w: 1.12, cornes: "arriere", tentacules: true, queue: "lisse", sabots: true, cheveux: "longs" },
    tieffelin: { nom: "Tieffelin", f: 1, cornes: "enroulees", queue: "lisse", cheveux: "longs" },
    demon: { nom: "Chasseur de démons", f: 1.05, w: 1.08, oreilles: "elfe", cornes: "enroulees", cheveux: "longs", bandeau: true },
    tauren: { nom: "Tauren", f: 1.18, w: 1.42, h: 1.12, museau: "bovin", cornes: "taureau", queue: "lisse", sabots: true, cheveux: "aucun" },
    worgen: { nom: "Worgen", f: 1.08, w: 1.25, h: 1.05, museau: "loup", oreilles: "loup", cheveux: "criniere" },
    vulpera: { nom: "Vulpérin", f: .82, j: .7, t: .78, w: .9, h: 1.25, museau: "renard", oreilles: "renard", queue: "touffue", cheveux: "aucun" },
    pandaren: { nom: "Pandaren", f: 1.02, j: .82, w: 1.4, h: 1.25, ventre: 1, museau: "ours", oreilles: "ours", cheveux: "aucun" },
    dracthyr: { nom: "Dracthyr, sangdragon", f: 1.12, w: 1.15, museau: "dragon", cornes: "arriere", queue: "epaisse", ailes: true, cheveux: "aucun" },
    reprouve: { nom: "Réprouvé, mort-vivant", f: .98, w: .86, maigre: true, cheveux: "crete" }
  };
  const OPTIONS = {
    espece: Object.entries(ESPECES).map(([k, v]) => [k, v.nom]),
    tenue: [["robe", "Robe"], ["cuir", "Cuir ou tunique"], ["maille", "Cotte de mailles"], ["plate", "Armure de plates"]],
    coiffe: [["espece", "Tête nue"], ["capuche", "Capuche"], ["heaume", "Heaume"], ["chapeau", "Chapeau de mage"]],
    cheveux: [["auto", "Selon l'espèce"], ["aucun", "Aucun"], ["courts", "Courts"], ["longs", "Longs"], ["queue", "Queue de cheval"], ["crete", "En crête"]],
    droite: [["rien", "Rien (main sur la hanche)"], ["epee", "Épée"], ["espadon", "Épée à deux mains"], ["hache", "Hache"], ["marteau", "Marteau"], ["masse", "Masse"], ["baton", "Bâton"], ["lance", "Lance"], ["faux", "Hallebarde ou glaive"], ["arc", "Arc"], ["dague", "Dague"]],
    gauche: [["rien", "Rien (main sur la hanche)"], ["ecu", "Bouclier (écu)"], ["rond", "Bouclier rond"], ["epee", "Épée"], ["hache", "Hache"], ["dague", "Dague"], ["livre", "Livre"]],
    socle: [["hex", "Hexagone"], ["rond", "Rond"]]
  };
  const DEFAUT = { espece: "humain", tenue: "cuir", coiffe: "espece", cheveux: "auto", droite: "epee", gauche: "rien", socle: "hex", cape: false, barbe: false, ailes: false, carrure: 1, echelle: 32 };

  // ---------- construction du personnage ----------
  // Renvoie des groupes { k, f: [formes], sub: [formes creusées] } en mm, plus les dimensions.
  function figurine(conf) {
    const C = { ...DEFAUT, ...conf }, E = ESPECES[C.espece] || ESPECES.humain;
    const S = C.echelle / 32 * (E.f || 1);                    // mm par unité (humain = 32 unités de haut)
    const fin = .62 / S;                                      // rayon minimal imprimable à la buse de 0,4 mm
    const e = r => mx(r, fin);
    const J = E.j || 1, W = (E.w || 1) * (C.carrure || 1), H = 1.17 * mn(1.18, E.h || 1), T = E.t || 1, maigre = E.maigre ? .82 : 1;
    const zs = mx(2.2, 2.4 * C.echelle / 32) / S;             // épaisseur du socle, en unités
    const pied = 0, hanche = 15 * J, taille = hanche + 3 * T, epaule = hanche + 9.6 * T, cou = epaule + .9, tz = epaule + 1.0 + 2.5 * H;
    const eW = 3.7 * W, robe = C.tenue === "robe", plate = C.tenue === "plate", maille = C.tenue === "maille";
    const Gs = []; const grp = (k, f, sub, bruit) => { if (f.length) Gs.push({ k, f, sub: sub || [], bruit }); };
    const deux = f => [f, miroir(f)];

    // Jambes
    if (robe) {
      grp(.5, [jupe(0, .3, pied, taille, 4.5 * mx(1, W * .92), 2.5 * W, .86, .38, 11)]);
      grp(.3, deux(ellipse(1.7 * W, -4.0 * mx(1, W * .92) * .86, .5, 1.1, 1.5, .95)));
    } else {
      const lx = 1.95 * W, gx = 2.25 * W, px = 2.5 * W, ep = plate ? .28 : 0;
      grp(.8, deux(tige([lx * .8, .1, hanche], [gx, -.45, hanche * .52], 1.95 * W * maigre, 1.4 * W * maigre)).concat(deux(tige([gx, -.45, hanche * .52], [px, .3, 1.2], 1.45 * W * maigre + ep, 1.15 * W + ep))));
      if (E.sabots) grp(.3, deux(jupe(px, 0, 0, 2.4, 1.75 * W, 1.15 * W, 1.15)));
      else { grp(.35, deux(tige([px * 1.02, .5, .9], [px * 1.16, -2.1, .75], 1.25 * W, 1.05 * W))); grp(.15, deux(jupe(px, .25, hanche * .33, hanche * .4, 1.62 * W + ep, 1.78 * W + ep))); }
      if (plate) grp(.2, deux(ellipse(gx, -1.3, hanche * .53, 1.25 * W, 1, 1.35)));
    }
    // Torse
    const tor = [ellipse(0, .15, hanche + .4, 3.0 * W * maigre, 2.25 * mx(1, W * .9), 2.5), ellipse(0, .1, taille + .4, 2.65 * W * maigre, 2.0 * mx(1, W * .9) * maigre, 3 * T), ellipse(0, .1, epaule - 2.6 * T, 3.75 * W * maigre, 2.45 * mx(1, W * .88), 3.5 * T), tige([-eW * .8, .3, epaule - .9], [eW * .8, .3, epaule - .9], 1.35)];
    if (E.ventre) tor.push(ellipse(0, -1.4, taille + .7, 3.7 * W * .82, 3.1, 3.8 * T));
    grp(1.1, tor, [], maille ? .13 : 0);
    grp(.5, [tige([0, .3, epaule - .8], [0, .05, cou + 1.2], 1.35 * mx(1, W * .9), 1.2 * mx(1, W * .85))]);
    if (plate) {
      grp(.35, [ellipse(0, -.25, epaule - 2.7 * T, 3.95 * W, 2.65 * mx(1, W * .88), 3.2 * T)], [tige([0, -3.6 * mx(1, W * .88), epaule - 5 * T], [0, -2.9 * mx(1, W * .88), epaule - .4], .28)]);
      grp(.15, [jupe(0, .1, epaule - .3, epaule + 1.0, 2.2, 1.9)]);
      { const X = 1.95 * W, l = 1.55 * W, h0 = hanche; [0, 1].forEach(i => grp(.1, deux(tourne(plaque([[X, h0 - 3.3 + i * 1.6], [X + l * .8, h0 - 2.3 + i * 1.6], [X + l, h0 - .2 + i * 1.4], [X + l * .8, h0 + 1.9], [X - l * .8, h0 + 1.9], [X - l, h0 - .2 + i * 1.4], [X - l * .8, h0 - 2.3 + i * 1.6]], -1.95 * mx(1, W * .9) - i * .22, .3, .25), X, -1.9, .25)))); }
    }
    if (!robe && !plate) { const fz = mx(hanche - 4.2, hanche * .55); grp(.4, [jupe(0, .1, fz, taille, 3.55 * W, 2.5 * W, .82, .22, 10)], [], maille ? .13 : 0); }
    if (robe) { const y0 = -3.15 * mx(1, W * .92); grp(.12, [tige([0, y0 * 1.27, .8], [0, y0 * .74, taille], .8, .55)]); }
    // Ceinture
    const by = 2.12 * mx(1, W * .9) + (E.ventre ? 1.7 : 0), cz = taille - .9;
    grp(.12, [jupe(0, E.ventre ? -.7 : .1, cz - .55, cz + .55, 3.05 * W + .1, 3.05 * W + .1, by / (3.05 * W) + .06), boite(0, -by - (E.ventre ? .8 : .05), cz, .75, .5, .75, .2)]);
    if (C.tenue === "cuir") grp(.1, [tige([-eW * .72, -1.9, epaule - 1.2], [2.3 * W, -2.0 * mx(1, W * .9), cz + .4], .5)].concat(E.ventre ? [] : [boite(2.5 * W, -1.5, cz - 1.3, .8, .75, .95, .3)]));

    // Bras : la main est toujours le point le plus bas et touche quelque chose qui repose sur le socle.
    const mz = hanche + 2.2 * mx(.7, T), ax = 6.1 * W + .5, ay = -2.9;
    const deuxMains = C.droite === "espadon";
    const manche = robe ? 1.5 : plate ? 1.32 : 1.12;
    const bras = (cote, but, coude, r = 1) => {
      const m = p => [p[0] * cote, p[1], p[2]], ep = [eW, .35, epaule - 1.1];
      grp(.5, [tige(m(ep), m(coude), 1.3 * mx(.9, W * .92) * maigre, 1.12 * mx(.9, W * .92) * maigre), tige(m(coude), m(but), 1.1 * mx(.9, W * .92) * maigre, manche * mx(.85, W * .85) * r)]);
      grp(.25, [ellipse(but[0] * cote, but[1], but[2], 1.12 * mx(1, W * .85), 1.15 * mx(1, W * .85), 1.1)]);
      if (plate) { grp(.2, [ellipse(ep[0] * 1.12 * cote, .25, epaule - .35, 2.05 * mx(1, W * .85), 2.15 * mx(1, W * .85), 1.75)], [tore(ep[0] * 1.12 * cote, .25, epaule - .55, 2.12 * mx(1, W * .85), .2)]); }
      else if (C.tenue === "cuir" || maille) grp(.2, [ellipse(ep[0] * 1.06 * cote, .3, epaule - .75, 1.6 * mx(1, W * .85), 1.65 * mx(1, W * .85), 1.4)]);
    };
    const coudeTenir = [6.0 * W + .25, .1, mz + (epaule - mz) * .46];
    const hancheMain = cote => bras(cote, [3.35 * W, -.9, hanche + 1.1], [6.6 * W, .7, hanche + 1.1 + (epaule - hanche) * .42]);
    const cuisseMain = cote => bras(cote, [3.7 * W + .4, -1.9, hanche + .6], [5.6 * W, .3, hanche + (epaule - hanche) * .5]);

    // Armes (x, y : position de la main ; elles partent du socle).
    const lame = (x, y, long, larg, poi) => {
      const g = mz - 1.6, l = mx(larg, fin * 1.7);
      grp(.05, [plaque([[x - l * .3, -.4], [x + l * .3, -.4], [x + l, 2.2], [x + l * .95, g], [x - l * .95, g], [x - l, 2.2]], y, e(.34)), plaque([[x - .22, 1.5], [x + .22, 1.5], [x + .22, g], [x - .22, g]], y, e(.34) + .16)]);
      grp(.25, [tige([x - poi, y, g + .55], [x, y, g], e(.42)), tige([x + poi, y, g + .55], [x, y, g], e(.42)), tige([x, y, g], [x, y, mz + 1.9 + long], e(.5)), ellipse(x, y, mz + 2.1 + long, e(.85), e(.85), e(.8))]);
    };
    const haut = mx(tz + 3.4 * H, 26);
    const arme = (type, cote) => {
      const x = ax * cote, y = ay, hampe = (z, r = .5) => tige([x, y, -.3], [x, y, z], e(r));
      if (type === "epee") return lame(x, y, 0, .95, 1.9);
      if (type === "hache") {
        const z = mz + 8.5, o = cote;
        grp(.2, [hampe(z + 1.6), ellipse(x, y, z + 1.8, e(.75), e(.75), .8)]);
        grp(.05, [plaque([[x - .7 * o, z - 1.1], [x + 1.4 * o, z - .7], [x + 3.4 * o, z - 2.6], [x + 4.1 * o, z], [x + 3.4 * o, z + 2.4], [x + 1.4 * o, z + .8], [x - .7 * o, z + .9]], y, e(.5), .05)]);
        grp(.1, [plaque([[x - .3 * o, z - 1], [x - 1.9 * o, z + .7], [x - .3 * o, z + .7]], y, e(.45))]);
      }
      if (type === "marteau") {
        const z = mz + 8;
        grp(.2, [hampe(z + 2.6, .55)]);
        grp(.1, [plaque([[x - .8, z - 1.7], [x + .8, z - 1.7], [x + 2.1, z - .5], [x + 2.9, z - .5], [x + 2.9, z + 1.9], [x - 2.9, z + 1.9], [x - 2.9, z - .5], [x - 2.1, z - .5]], y, 1.45, .12)], [-1, 1].flatMap(s => [-1, 1].map(c => boite(x + 1.95 * s, y + 1.75 * c, z + .7, .2, .5, 3))));
      }
      if (type === "masse") {
        const z = mz + 7, a = []; for (let i = 0; i < 6; i++) a.push(tourne(plaque([[x + .3, z - 1.9], [x + 1.75, z - .3], [x + 1.75, z + .5], [x + .3, z + 1.7]], y, e(.3)), x, y, i * Math.PI / 3));
        grp(.12, [hampe(z + 2.2, .5), ellipse(x, y, z, 1.15, 1.15, 1.7)].concat(a));
      }
      if (type === "baton") {
        const z = haut; grp(.3, [hampe(z - 1.5, .55), ellipse(x, y, z - 1.6, .95, .95, .7)].concat(courbe([x, y, z - 1.4], [x - 2.6, y, z - .2], [x - 1.1, y, z + 2.3], e(.5), e(.36), 5), courbe([x, y, z - 1.4], [x + 2.6, y, z - .2], [x + 1.1, y, z + 2.3], e(.5), e(.36), 5)));
        grp(.1, [ellipse(x, y, z + .55, 1.15, 1.15, 1.35), tige([x, y, z - 1.4], [x, y, z], .6, .75)]);
      }
      if (type === "lance") { const z = haut; grp(.15, [hampe(z, .48)]); grp(.05, [plaque([[x - .35, z - 1.6], [x + .35, z - 1.6], [x + 1.2, z + .3], [x, z + 4], [x - 1.2, z + .3]], y, e(.36))]); }
      if (type === "faux") { const z = haut - 1; grp(.15, [hampe(z + .5, .5)]); grp(.05, [plaque([[x - .3 * cote, z - 2], [x + 1.8 * cote, z - .3], [x + 2.4 * cote, z + 1.8], [x + 1.6 * cote, z + 4], [x + .1 * cote, z + 5.4], [x - .5 * cote, z + 1.2], [x - 1.7 * cote, z + .9], [x - .5 * cote, z - .5]], y, e(.4))]); }
      if (type === "arc") { const h = haut - 1; grp(.2, courbe([x + 1.6 * cote * -1, y, -.3], [x + 2.1 * cote, y, h * .28], [x, y, mz], e(.5), e(.62), 8).concat(courbe([x, y, mz], [x + 2.1 * cote, y, h * .78], [x - 1.6 * cote, y, h], e(.62), e(.45), 8))); carquois(); }
      if (type === "dague") {
        const X = (3.7 * W + .4) * cote, Y = -2.15, z = hanche + .6;
        grp(.08, [tige([X, Y, z], [X * .93, Y + .55, z - 4.6], .75, .3)]); grp(.15, [tige([X - .95, Y - .1, z - .85], [X + .95, Y - .1, z - .85], e(.36)), tige([X, Y, z], [X, Y - .1, z + 1.9], e(.42)), ellipse(X, Y - .1, z + 2, e(.6), e(.6), e(.55))]);
      }
    };
    function carquois() {
      const y = 2.6 * mx(1, W * .88) + (C.cape ? 1.1 : 0), a = [1.6, y + .1, epaule - 6.2 * T], b = [-1.9 * W, y + .5, epaule + .7];
      grp(.2, [tige([a[0] * .9, y - 1.4, a[2] - 1.2], a, .7, 1.1), tige(a, b, 1.1, 1.3)]);
      grp(.05, [[-.5, .2], [.45, .4], [0, -.4]].map(([u, v]) => tige([b[0] + u, b[1] + v, b[2]], [b[0] + u * 1.4 - .7, b[1] + v * 1.3, b[2] + 2.7], e(.4))));
    }
    if (deuxMains) {
      const y = -5.1 * mx(1, W * .85), b = z => [.35, y + .1, z], c = [5.3 * W, -1.4, mz + (epaule - mz) * .42];
      bras(-1, b(mz + 1.4), c); bras(1, b(mz + .1), c);
      const g = mz - 1.6, l = mx(1.35, fin * 1.8);
      grp(.05, [plaque([[-l * .3, -.4], [l * .3, -.4], [l, 2.6], [l, g], [-l, g], [-l, 2.6]], y, e(.42)), plaque([[-.28, 1.8], [.28, 1.8], [.28, g], [-.28, g]], y, e(.42) + .18)]);
      grp(.25, [tige([-2.7, y, g + .8], [0, y, g], e(.5)), tige([2.7, y, g + .8], [0, y, g], e(.5)), tige([0, y, g], [0, y, mz + 3.4], e(.55)), ellipse(0, y, mz + 3.7, 1, 1, .95)]);
    } else {
      [["droite", -1], ["gauche", 1]].forEach(([main, cote]) => {
        const t = C[main];
        if (t === "rien") return hancheMain(cote);
        if (t === "dague") { cuisseMain(cote); return arme(t, cote); }
        if (t === "livre") {
          bras(cote, [2.6 * W * .9, -2.7 * mx(1, W * .9) - (E.ventre ? 1.6 : 0), hanche + 1.7], [5.4 * W, .1, hanche + (epaule - hanche) * .46]);
          const y = -3.0 * mx(1, W * .9) - (E.ventre ? 1.9 : 0), z = hanche + 3.3, X = 1.5 * cote;
          const los = (r, dy, ep) => tourne(plaque([[X, z - r], [X + r * .8, z], [X, z + r], [X - r * .8, z]], y + dy, ep, .06), X, y, .15 * cote);
          return grp(.04, [los(2.5, 0, .6), los(2.9, -.75, .22), los(2.9, .75, .22)]);
        }
        if (t === "ecu" || t === "rond") {
          const X = (ax + .3) * cote, Y = ay - .5, r = mn(5.3, mz * .57), ang = .32 * cote, hb = mz + 1.3;
          bras(cote, [ax * .97, ay + .75, t === "rond" ? mn(mz - .1, 2 * r - 1.1) : mz - .1], coudeTenir);
          let f, b, u;
          if (t === "rond") { f = plaqueRonde(X, Y, r - .35, r, .55); b = plaqueRonde(X, Y - .5, r - .35, r - .2, .35, r - .95); u = ellipse(X, Y - .55, r - .35, 1.25, .95, 1.25); }
          else {
            const w = mn(3.9, 3.4 * mx(1, W * .9)), p = k => [[X, -.5 + k * 1.6], [X + (w * .55 - k), 1.9 + k * .4], [X + w - k, hb * .52], [X + w - k, hb - k], [X, hb + .8 - k], [X - w + k, hb - k], [X - w + k, hb * .52], [X - (w * .55 - k), 1.9 + k * .4]];
            f = plaque(p(0), Y, .55, .1); const cr = plaque(p(.75), Y - .75, .4); u = tige([X, Y - .55, hb * .3], [X, Y - .55, hb * .85], .42);
            grp(.08, [tourne(f, X, Y, ang)], [tourne(cr, X, Y, ang)]); grp(.15, [tourne(u, X, Y, ang), tourne(tige([X - w * .55, Y - .55, hb * .64], [X + w * .55, Y - .55, hb * .64], .42), X, Y, ang)]); return;
          }
          grp(.1, [f, b, u].map(q => tourne(q, X, Y, ang))); return;
        }
        bras(cote, [ax, ay, mz], coudeTenir); arme(t, cote);
      });
    }
    function plaqueRonde(cx, cy, cz2, r, h, creux) { return (x, y, z) => { const q = hyp(x - cx, z - cz2), a = creux ? mx(q - r, creux - q) : q - r, b = ab(y - cy) - h; return mn(mx(a, b), 0) + hyp(mx(a, 0), mx(b, 0)); }; }

    // Cape : de la nuque au socle.
    if (C.cape) {
      const r0 = 5.2 * mx(1, W * .85), r1 = eW * .98;
      const ext = jupe(0, .2, 0, epaule + .2, r0, r1, .95, .5, 12), int = jupe(0, .2, -1, epaule + 1, r0 - 1.25, r1 - 1.15, .95, .35, 12);
      grp(.3, [(x, y, z) => mx(ext(x, y, z), -int(x, y, z), 1.35 - y - ab(x) * .12)]);
      grp(.4, [tige([-eW * .8, .5, epaule + .1], [0, 1.3, epaule + .65], .95), tige([eW * .8, .5, epaule + .1], [0, 1.3, epaule + .65], .95)]);
    }

    // Tête
    const h = H, casque = C.coiffe, ch = C.cheveux === "auto" ? (E.cheveux || "courts") : C.cheveux, bete = !!E.museau;
    const X = v => v * h, Y = v => v * h, Z = v => tz + v * h;
    const El = (x, y, z, a, b, c) => ellipse(X(x), Y(y), Z(z), a * h, b * h, c * h);
    const Ti = (a, b, r, s = r) => tige([X(a[0]), Y(a[1]), Z(a[2])], [X(b[0]), Y(b[1]), Z(b[2])], mx(r * h, fin * .8), mx(s * h, fin * .8));
    const Co = (a, b, c, r, s, n) => courbe([X(a[0]), Y(a[1]), Z(a[2])], [X(b[0]), Y(b[1]), Z(b[2])], [X(c[0]), Y(c[1]), Z(c[2])], mx(r * h, fin * .9), mx(s * h, fin * .75), n);
    if (casque !== "heaume" || bete) {
      const t = [El(0, .15, .35, 2.05, 2.3, 2.3), El(0, -.55, -.95, 1.55 * (E.maigre ? .85 : 1), 1.65, 1.5)], sub = [];
      if (!bete) {
        const nz = E.nez || 1;
        grp(.35, t.concat([Ti([0, -2.2, .4], [0, -2.35 - .45 * nz, -.35], .3, .42 * mn(1.25, nz)), Ti([-1.1, -1.85, .85], [1.1, -1.85, .85], .42)]), E.bandeau ? [] : deux(El(.85, -2.45, .25, .52, .55, .36)).concat([Ti([-.6, -2.35, -1.35], [.6, -2.35, -1.35], .16)]));
        if (!E.bandeau) grp(.02, deux(El(.85, -1.95, .22, .34, .4, .24)));
        else grp(.1, [(x, y, z) => mx(ellipse(0, Y(.1), Z(.3), 2.3 * h, 2.6 * h, 2.5 * h)(x, y, z), ab(z - Z(.35)) - .6 * h)]);
      } else {
        const m = { loup: [[0, -1.3, -.2], [0, -4.1, -.75], 1.35, .72], renard: [[0, -1.2, -.35], [0, -3.7, -.95], 1.25, .5], ours: [[0, -1.5, -.5], [0, -2.55, -.75], 1.35, .95], bovin: [[0, -1.2, -.3], [0, -3.5, -1.3], 1.5, 1.2], dragon: [[0, -1.2, -.1], [0, -4.2, -.85], 1.45, .85] }[E.museau];
        const bout = m[1], s2 = deux(El(1.0, -2.0, .75, .42, .55, .34)).concat([Ti([-1.3, bout[1] * .6, bout[2] - .5], [0, bout[1] - .7, bout[2] - .25], .13), Ti([1.3, bout[1] * .6, bout[2] - .5], [0, bout[1] - .7, bout[2] - .25], .13)]);
        if (E.museau === "bovin" || E.museau === "dragon") s2.push(...deux(El(.5, bout[1] - 1, bout[2] + .35, .24, .4, .22)));
        grp(.55, t.concat([Ti(m[0], m[1], m[2], m[3]), Ti([-1.05, -1.6, 1.15], [1.05, -1.6, 1.15], .5)]), s2);
        if (E.museau !== "bovin" && E.museau !== "dragon") grp(.05, [El(0, bout[1] - m[3] * .75, bout[2] + .35, .5, .4, .36)]);
        if (E.museau === "dragon") grp(.1, [[-1.9, 1.75], [-.6, 2.65], [.8, 2.7]].map(([y, z]) => Ti([0, y, z - .5], [0, y + .7, z + .75], .55, .2)));
        grp(.02, deux(El(1.0, -1.72, .72, .32, .4, .26)));
      }
    }
    if (casque === "heaume") {
      const vis = bete ? null : [boite(0, Y(-2.7), Z(.35), 1.45 * h, 1.1 * h, mx(.24 * h, .3 / S), .1), boite(0, Y(-2.7), Z(-1.1), mx(.2 * h, .26 / S), 1.1 * h, 1.1 * h, .08)];
      if (!bete) grp(.2, [El(0, 0, .35, 2.45, 2.65, 2.55), jupe(0, 0, Z(-2.6), Z(.5), 2.15 * h, 2.45 * h, 1.08)], vis);
      grp(.15, [Ti([0, -2.3, 1.9], [0, -.2, 3.05], .3, .42), Ti([0, -.2, 3.05], [0, 2.5, 1.7], .42, .4), ...(bete ? [El(0, .5, 1.1, 2.3, 2.2, 2.1)] : [])]);
    } else if (casque === "capuche") {
      const o = ellipse(0, Y(-2.6), Z(-.1), 1.75 * h, 2.6 * h, 2.35 * h);
      grp(.3, [(x, y, z) => mx(mn(El(0, .5, .45, 2.75, 2.85, 2.85)(x, y, z), tige([0, Y(.9), Z(1.7)], [0, Y(3.2), Z(1.6)], 1.6 * h, .5 * h)(x, y, z)), -o(x, y, z)), jupe(0, .35, epaule - 1.2, Z(-.9), eW * .98, 2.2 * h, .72)], [o]);
    } else if (casque === "chapeau") {
      grp(.25, [jupe(0, .2, Z(1.0), Z(1.9), 2.9 * h, 4.4 * h, 1), jupe(0, .2, Z(1.3), Z(5), 2.5 * h, 1.1 * h), Ti([0, .2, 4.6], [.3, 1.3, 7.3], 1.15, .4)]);
      grp(.05, [tore(0, .2, Z(2.35), 2.25 * h, .32 * h)]);
    }
    const nue = casque === "espece";
    if (nue && !(bete && ch === "aucun") && ch !== "aucun") {
      const visage = (x, y, z) => mx(y - Y(-.55), z - Z(1.45));
      const calotte = (x, y, z) => mx(El(0, .35, .55, 2.4, 2.55, 2.5)(x, y, z), -visage(x, y, z), Z(-1.5) - z);
      const meche = (x, y, z) => .1 * h * Math.sin(Math.atan2(x, y) * 14 + z * .8 / h);
      if (ch !== "criniere" && ch !== "crete") grp(.25, [(x, y, z) => calotte(x, y, z) - meche(x, y, z)]);
      if (ch === "longs") grp(.5, [(x, y, z) => mx(ellipse(0, Y(1.5), Z(-1.9), 2.5 * h, 1.5 * h, 4 * h)(x, y, z) - meche(x, y, z), Y(-.3) - y)]);
      if (ch === "queue") grp(.25, [El(0, 2.5, 1.6, .85, .85, .85)].concat(Co([0, 2.6, 1.6], [0, 4.6, .6], [0, 2.1, -4.3], .7, .75, 6)));
      if (ch === "crete") { const a = []; for (let i = 0; i < 6; i++) { const t = i / 5, an = -1.0 + t * 2.7; a.push(Ti([0, Math.sin(an) * 1.9 + .15, Math.cos(an) * 1.9 + .35], [0, Math.sin(an + .25) * 4.0 + .15, Math.cos(an + .12) * (4.6 - t) + .35], .8, .32)); } grp(.45, a); }
      if (ch === "criniere") grp(.6, [El(0, 1.3, -.2, 2.35, 1.9, 2.9), ellipse(0, 1.5, epaule - .2, 2.7 * mx(1, W * .8), 1.6, 2.6)]);
    }
    if (casque !== "capuche" || E.oreilles === "renard" || E.oreilles === "loup") {
      const o = E.oreilles || (bete ? "" : "rondes");
      if (o === "rondes" && casque !== "heaume" && (ch !== "longs" || !nue)) grp(.1, deux(El(2.1, .2, 0, .4, .55, .75)));
      if (o === "pointues") grp(.2, deux(Ti([1.8, .1, 0], [3.1, .7, 1.2], .62, .28)));
      if (o === "elfe") grp(.2, deux(Ti([1.8, .1, .1], [4.4, 1.5, 2.6], .68, .26)));
      if (o === "gobelin") grp(.2, deux(Ti([1.8, .1, -.2], [5.0, .7, 2.2], 1.0, .3)));
      if (o === "loup") grp(.2, deux(Ti([1.25, .4, 1.8], [1.8, .7, 4.3], .85, .26)));
      if (o === "renard") grp(.2, deux(Ti([1.3, .3, 1.5], [2.8, .8, 5.2], 1.15, .26)), deux(Ti([1.5, -.75, 2.3], [2.6, -.2, 4.4], .5, .2)));
      if (o === "ours") grp(.2, deux(El(1.75, .4, 2.15, .95, .6, .95)));
    }
    if (E.cornes === "arriere") grp(.15, [].concat(...[1, -1].map(s => Co([1.35 * s, -.7, 1.9], [2.3 * s, 1.2, 4.2], [2.0 * s, 4.2, 4.6], .78, .3, 7))));
    if (E.cornes === "enroulees") grp(.15, [].concat(...[1, -1].map(s => Co([1.3 * s, -.6, 1.9], [3.6 * s, .2, 3.4], [3.7 * s, 2.0, 1.4], .78, .5, 7).concat(Co([3.7 * s, 2.0, 1.4], [3.8 * s, 2.4, .2], [3.5 * s, .7, .0], .5, .3, 5)))));
    if (E.cornes === "taureau") grp(.15, [].concat(...[1, -1].map(s => Co([1.6 * s, .1, 1.3], [4.6 * s, -.2, 1.9], [4.5 * s, -1.0, 4.8], .85, .3, 8))));
    if (E.defenses && casque !== "heaume") grp(.1, [].concat(...[1, -1].map(s => Co([.75 * s, -1.95, -1.5], [(.9 + .5 * E.defenses) * s, -2.3 - .7 * E.defenses, -1.5], [(.8 + .45 * E.defenses) * s, -2.3 - .55 * E.defenses, -1.3 + 1.1 * E.defenses], .42, .24, 5))));
    if (E.tentacules) grp(.15, [[.55, 1], [1.35, .75]].flatMap(([x, l]) => [1, -1].flatMap(s => Co([x * s, -1.7, -1.7], [x * 1.2 * s, -2.7, -2.8], [x * 1.35 * s, -2.55, -2.2 - 2.6 * l], .5, .32, 5))));
    if ((C.barbe || E.barbe) && !bete) {
      const l = E.barbe ? 1 : .55, by2 = -2.0;
      const tresse = (x, y, z) => .1 * h * Math.sin(x * 5 / h);
      grp(.4, [El(0, -1.35, -1.75, 1.75, 1.3, 1.1), Ti([0, by2, -2], [0, -2.5, -2.2 - 3.6 * l], 1.35, .5), Ti([-1, -2.35, -1.0], [1, -2.35, -1.0], .42)].map(f => (x, y, z) => f(x, y, z) - tresse(x, y, z)));
    }
    // Queue : descend jusqu'au socle.
    if (E.queue) {
      const r = { lisse: [.85, .42], epaisse: [1.9, .5], touffue: [.8, 1.5] }[E.queue], y0 = robe ? 2.4 : 1.6, a = [0, y0, hanche + .2], b = [0, C.cape ? 6 : 5.2, hanche * .72], c = [1.2, 6.0, hanche * .2];
      const s = courbe(a, b, c, r[0], (r[0] + r[1]) / 2, 7).concat(courbe(c, [2.0, 6.2, .5], [4.2, 5.4, .55], (r[0] + r[1]) / 2, e(r[1] * (E.queue === "touffue" ? .55 : 1)), 6));
      grp(.9, s);
    }
    // Ailes repliées : tout le contour monte à partir du dos, aucun support.
    if (E.ailes || C.ailes) {
      const y = 2.5 * mx(1, W * .88) + (C.cape ? 1.2 : 0), z = epaule, m = x => x;
      const p = [[.4, z - 7.5], [3.5, z - 5], [7.4, z - .6], [10.2, z + 4.2], [10.4, z + 9.5], [7.6, z + 7], [4.6, z + 3.2], [.4, z - .5]];
      const os = [[.8, z - 1.6], [5.0, z + 3.4], [10.3, z + 9.4]];
      grp(.3, [1, -1].flatMap(s => { const T = f => s > 0 ? f : miroir(f); return [T(tourne(plaque(p, y, e(.45)), 0, y, .22)), ...[[os[0], os[1], .85, .7], [os[1], os[2], .7, .35], [os[0], [3.5, z - 5], .55, .4], [os[0], [7.3, z - .8], .55, .4], [os[0], [10, z + 4.2], .55, .4]].map(([a, b, ra, rb]) => T(tourne(tige([a[0], y, a[1]], [b[0], y, b[1]], e(ra), e(rb)), 0, y, .22)))]; }));
      grp(.4, [tige([0, 1, z - 4], [0, y, z - 4], 1.2, .9)]);
    }

    // Socle : hexagone (25,4 mm entre plats à l'échelle 32) ou disque, dessus en dalles.
    const rs = 12.7 * C.echelle / 32 / S;
    const c30 = Math.cos(Math.PI / 6), socleD = C.socle === "rond" ? (x, y) => hyp(x, y) - rs : (x, y) => { x = ab(x); y = ab(y); return mx(x, x * .5 + y * c30) - rs; };
    const joint = (x, y) => { const q = 4.4; const r = Math.round(y / q), xx = x + (r & 1 ? 2.6 : 0) + Math.sin(r * 5.3) * .8, w = 5.6; return mn(ab(((y / q + 500.5) % 1) - .5 + 0) * q, 9) < 0 ? 0 : mn(q * (.5 - ab(y / q - r)), w * (.5 - ab(xx / w - Math.round(xx / w)))); };
    const prof = mx(.32, .5 / S * .8), lj = mx(.3, .42 / S);
    const socle = (x, y, z) => {
      const d = socleD(x, y), t = z; // z = 0 : dessus du socle
      const biseau = d + mx(0, z + .9) * .55;
      let top = t; const j = joint(x, y); if (j < lj && d < -1) top = t + prof * (1 - j / lj);
      return mx(biseau * .87, top, -zs - z);
    };
    grp(0, [socle]);
    return { groupes: Gs, S, zs, haut: haut + 9, C, rayon: rs };
  }

  // ---------- champ de distance → grille → maillage ----------
  const sminK = (a, b, k) => { if (k <= 0) return a < b ? a : b; const h = k - ab(a - b); return (a < b ? a : b) - (h > 0 ? h * h / (4 * k) : 0); };
  function champ(M) {
    const { groupes, S, zs } = M;
    const valeur = (gs, x, y, z) => {
      let d = 1e6;
      for (let i = 0; i < gs.length; i++) {
        const g = gs[i]; let q = 1e6;
        for (let j = 0; j < g.f.length; j++) q = sminK(q, g.f[j](x, y, z), g.k);
        if (g.bruit) q += g.bruit * Math.sin(x * 5.2 + (Math.floor(z * 1.1) & 1) * 1.57) * Math.sin(z * 6.9);
        for (let j = 0; j < g.sub.length; j++) { const s = -g.sub[j](x, y, z); if (s > q) q = s; }
        if (q < d) d = q;
      }
      return d;
    };
    return { valeur, S, zs, groupes };
  }
  // pas : taille d'une case en mm. progres : fonction (0 → 1).
  function mailler(M, pas, progres, garderGrille) {
    const F = champ(M), S = M.S;
    // Boîte englobante : exploration grossière.
    const lim = 24, g0 = 1.0; let b = [1e9, 1e9, -1e9, -1e9, -1e9];
    for (let z = -M.zs; z < M.haut + 6; z += g0) for (let y = -lim; y <= lim; y += g0) for (let x = -lim; x <= lim; x += g0)
      if (F.valeur(F.groupes, x, y, z) < g0) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; if (z > b[4]) b[4] = z; }
    const m = 1.2, ox = (b[0] - m) * S, oy = (b[1] - m) * S, etendue = [(b[2] - b[0] + 2 * m) * S, (b[3] - b[1] + 2 * m) * S, (b[4] + m + M.zs) * S];
    pas = Math.max(pas, Math.cbrt(etendue[0] * etendue[1] * etendue[2] / 9e6));
    const nx = Math.ceil(etendue[0] / pas) + 2, ny = Math.ceil(etendue[1] / pas) + 2, nz = Math.ceil(etendue[2] / pas) + 3;
    const oz = -pas * .5, V = new Float32Array(nx * ny * nz).fill(1);
    const B = 8, dem = pas * B * .5 * 1.7321 / S;
    for (let k0 = 0; k0 < nz; k0 += B) {
      for (let j0 = 0; j0 < ny; j0 += B) for (let i0 = 0; i0 < nx; i0 += B) {
        const cx = (ox + (i0 + B / 2) * pas) / S, cy = (oy + (j0 + B / 2) * pas) / S, cz = (oz + (k0 + B / 2) * pas) / S - M.zs;
        const pres = [], marge = dem * 1.35 + .25;
        for (const g of F.groupes) { const f = g.f.filter(q => q(cx, cy, cz) < marge + g.k); if (f.length) pres.push({ ...g, f }); }
        if (!pres.length) continue;
        const i1 = mn(nx, i0 + B), j1 = mn(ny, j0 + B), k1 = mn(nz, k0 + B);
        for (let k = k0; k < k1; k++) { const zm = oz + k * pas, z = zm / S - M.zs; for (let j = j0; j < j1; j++) { const y = (oy + j * pas) / S; let p = (k * ny + j) * nx + i0; for (let i = i0; i < i1; i++, p++) { let v = F.valeur(pres, (ox + i * pas) / S, y, z) * S; if (-zm > v) v = -zm; if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) v = Math.max(v, pas); V[p] = ab(v) < 3e-3 * pas ? (v < 0 ? -3e-3 : 3e-3) * pas : v; } } }
      }
      if (progres) progres(.75 * k0 / nz);
    }
    const mesh = garderPrincipal(cubes(V, nx, ny, nz, ox, oy, oz, pas));
    // Recentrer sur le plateau.
    const P = mesh.positions; for (let i = 2; i < P.length; i += 3) if (P[i] < 1e-5) P[i] = 0;
    if (garderGrille) mesh.grille = { V, nx, ny, nz, pas };
    mesh.pas = pas; return mesh;
  }
  function cubes(V, nx, ny, nz, ox, oy, oz, pas) {
    let pos = new Float32Array(300000), np = 0, tri = new Uint32Array(600000), nt = 0;
    const plan = nx * ny; let X0 = new Int32Array(plan), Y0 = new Int32Array(plan), X1 = new Int32Array(plan), Y1 = new Int32Array(plan); const Zs = new Int32Array(plan);
    X0.fill(-1); Y0.fill(-1); const v = new Float64Array(8), id = new Int32Array(12);
    const sommet = (i, j, k, axe, a, b2) => {
      if (np + 3 > pos.length) { const q = new Float32Array(pos.length * 2); q.set(pos); pos = q; }
      const t = a / (a - b2); pos[np] = ox + (i + (axe === 0 ? t : 0)) * pas; pos[np + 1] = oy + (j + (axe === 1 ? t : 0)) * pas; pos[np + 2] = oz + (k + (axe === 2 ? t : 0)) * pas; np += 3; return np / 3 - 1;
    };
    for (let k = 0; k < nz - 1; k++) {
      X1.fill(-1); Y1.fill(-1); Zs.fill(-1);
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const p = (k * ny + j) * nx + i; let c = 0;
        v[0] = V[p]; v[1] = V[p + 1]; v[2] = V[p + 1 + nx]; v[3] = V[p + nx]; v[4] = V[p + plan]; v[5] = V[p + 1 + plan]; v[6] = V[p + 1 + nx + plan]; v[7] = V[p + nx + plan];
        for (let q = 0; q < 8; q++) if (v[q] < 0) c |= 1 << q;
        if (c === 0 || c === 255) continue;
        const T = TRI[c];
        for (let q = 0; q < T.length; q++) {
          const a = T[q], [c0, c1] = ARETE[a], [di, dj, dk] = COIN[c0]; const s = (j + dj) * nx + i + di;
          const axe = a >= 8 ? 2 : (a & 1) ? 1 : 0, tab = axe === 2 ? Zs : axe === 0 ? (dk ? X1 : X0) : (dk ? Y1 : Y0);
          if (tab[s] < 0) tab[s] = sommet(i + di, j + dj, k + dk, axe, v[c0], v[c1]);
          id[q % 3] = tab[s];
          if (q % 3 === 2) { if (nt + 3 > tri.length) { const w = new Uint32Array(tri.length * 2); w.set(tri); tri = w; } tri[nt++] = id[0]; tri[nt++] = id[2]; tri[nt++] = id[1]; }
        }
      }
      let t = X0; X0 = X1; X1 = t; t = Y0; Y0 = Y1; Y1 = t;
    }
    return { positions: pos.slice(0, np), triangles: tri.slice(0, nt) };
  }
  // Ne garde que le morceau principal (rien ne flotte dans le vide).
  function garderPrincipal(m) {
    const n = m.positions.length / 3, par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
    const r = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }, T = m.triangles;
    for (let i = 0; i < T.length; i += 3) { const a = r(T[i]); par[r(T[i + 1])] = a; par[r(T[i + 2])] = r(a); }
    const nb = new Map(); for (let i = 0; i < T.length; i += 3) { const a = r(T[i]); nb.set(a, (nb.get(a) || 0) + 1); }
    if (nb.size < 2) return { ...m, morceaux: 1, ecartes: 0 };
    const [pr, max] = [...nb].sort((a, b) => b[1] - a[1])[0], num = new Int32Array(n).fill(-1), P = [], Q = new Uint32Array(max * 3); let k = 0;
    for (let i = 0; i < T.length; i += 3) if (r(T[i]) === pr) for (let j = 0; j < 3; j++) { const a = T[i + j]; if (num[a] < 0) { num[a] = P.length / 3; P.push(m.positions[a * 3], m.positions[a * 3 + 1], m.positions[a * 3 + 2]); } Q[k++] = num[a]; }
    return { positions: new Float32Array(P), triangles: Q, morceaux: nb.size, ecartes: T.length / 3 - max };
  }

  // ---------- portrait en relief (lithophanie) ----------
  // lum : luminosité 0 → 1, ligne par ligne depuis le haut, cols × rows. Plus c'est foncé, plus c'est épais.
  function lithophanie(lum, cols, rows, o) {
    const pas = o.largeur / (cols - 1), L = o.largeur, Ht = pas * (rows - 1), bord = o.bord, eb = o.cadre;
    const P = [], T = [], id = (i, j) => j * cols + i;
    // Plaque debout : x en largeur, z en hauteur, relief vers −y, dos plat à y = 0.
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = i * pas, z = Ht - j * pas, d = mn(x, L - x, z, Ht - z);
      P.push(x - L / 2, -(d < bord ? eb : o.min + (o.max - o.min) * (1 - lum[id(i, j)])), z);
    }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1); T.push(a, c, b, b, c, d); }
    const tour = []; for (let i = 0; i < cols - 1; i++) tour.push(id(i, 0)); for (let j = 0; j < rows - 1; j++) tour.push(id(cols - 1, j)); for (let i = cols - 1; i > 0; i--) tour.push(id(i, rows - 1)); for (let j = rows - 1; j > 0; j--) tour.push(id(0, j));
    const base = P.length / 3; tour.forEach(a => P.push(P[a * 3], 0, P[a * 3 + 2])); const centre = P.length / 3; P.push(0, 0, Ht / 2);
    tour.forEach((a, n) => { const m = (n + 1) % tour.length, b = tour[m]; T.push(a, b, base + m, a, base + m, base + n, base + n, base + m, centre); });
    return { positions: new Float32Array(P), triangles: new Uint32Array(T), dims: [L, eb, Ht] };
  }
  // Pied rainuré : profil extrudé en x.
  function pied(largeur, epais, jeu = .35) {
    const f = (epais + jeu) / 2, a = f + 9, h = 9, c = [[-a, 0], [a, 0], [a, 2.5], [f + 3, h], [f, h], [f, 3], [-f, 3], [-f, h], [-f - 3, h], [-a, 2.5]], n = c.length, x = largeur / 2;
    const P = []; [-x, x].forEach(q => c.forEach(([y, z]) => P.push(q, y, z)));
    const T = [], cap = [[0, 1, 2], [0, 2, 5], [2, 3, 5], [3, 4, 5], [0, 5, 6], [0, 6, 9], [6, 7, 8], [6, 8, 9]];
    cap.forEach(([p, q, r]) => { T.push(p + n, q + n, r + n, p, r, q); });
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; T.push(i, j, j + n, i, j + n, i + n); }
    return { positions: new Float32Array(P), triangles: new Uint32Array(T) };
  }

  // ---------- mesures et exports ----------
  function mesures(m) {
    const P = m.positions, T = m.triangles, a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; let vol = 0;
    for (let i = 0; i < P.length; i++) { const c = i % 3; if (P[i] < a[c]) a[c] = P[i]; if (P[i] > b[c]) b[c] = P[i]; }
    for (let i = 0; i < T.length; i += 3) { const p = T[i] * 3, q = T[i + 1] * 3, r = T[i + 2] * 3; vol += (P[p] * (P[q + 1] * P[r + 2] - P[q + 2] * P[r + 1]) + P[p + 1] * (P[q + 2] * P[r] - P[q] * P[r + 2]) + P[p + 2] * (P[q] * P[r + 1] - P[q + 1] * P[r])) / 6; }
    return { min: a, max: b, dims: a.map((v, i) => b[i] - v), volume: vol, triangles: T.length / 3 };
  }
  function stl(meshes, nom) {
    const n = meshes.reduce((s, m) => s + m.triangles.length / 3, 0), buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf); let o = 84;
    ("Lorecraft " + (nom || "")).normalize("NFD").replace(/[^\x20-\x7e]/g, "").slice(0, 79).split("").forEach((c, i) => dv.setUint8(i, c.charCodeAt(0))); dv.setUint32(80, n, true);
    meshes.forEach(({ positions: P, triangles: T }) => {
      for (let i = 0; i < T.length; i += 3) {
        const p = T[i] * 3, q = T[i + 1] * 3, r = T[i + 2] * 3, ux = P[q] - P[p], uy = P[q + 1] - P[p + 1], uz = P[q + 2] - P[p + 2], wx = P[r] - P[p], wy = P[r + 1] - P[p + 1], wz = P[r + 2] - P[p + 2];
        const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = hyp(x, y, z) || 1;
        [x / l, y / l, z / l].forEach(v => { dv.setFloat32(o, v, true); o += 4; }); [p, q, r].forEach(s => { for (let c = 0; c < 3; c++) { dv.setFloat32(o, P[s + c], true); o += 4; } }); o += 2;
      }
    });
    return new Uint8Array(buf);
  }
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  async function degonfler(u) { // compression (repli : sans compression)
    try { const s = new Blob([u]).stream().pipeThrough(new CompressionStream("deflate-raw")); return new Uint8Array(await new Response(s).arrayBuffer()); } catch (e) { return null; }
  }
  async function zip(fichiers) {
    const te = new TextEncoder(), parts = [], cd = []; let off = 0;
    for (const [nom, contenu] of fichiers) {
      const n = te.encode(nom), u = typeof contenu === "string" ? te.encode(contenu) : contenu, z = await degonfler(u), d = z || u, crc = crc32(u);
      const ent = (sig, central) => { const h = new DataView(new ArrayBuffer(central ? 46 : 30)); let o = 0; const s = v => { h.setUint16(o, v, true); o += 2; }, l = v => { h.setUint32(o, v, true); o += 4; }; l(sig); if (central) s(20); s(20); s(0); s(z ? 8 : 0); s(0); s(0x5A21); l(crc); l(d.length); l(u.length); s(n.length); s(0); if (central) { s(0); s(0); s(0); l(0); l(off); } return new Uint8Array(h.buffer); };
      cd.push(ent(0x02014b50, true), n); const l = ent(0x04034b50, false); parts.push(l, n, d); off += l.length + n.length + d.length;
    }
    const tc = cd.reduce((s, x) => s + x.length, 0), f = new DataView(new ArrayBuffer(22)); f.setUint32(0, 0x06054b50, true); f.setUint16(8, fichiers.length, true); f.setUint16(10, fichiers.length, true); f.setUint32(12, tc, true); f.setUint32(16, off, true);
    const tout = parts.concat(cd, [new Uint8Array(f.buffer)]), out = new Uint8Array(tout.reduce((s, x) => s + x.length, 0)); let o = 0; tout.forEach(x => { out.set(x, o); o += x.length; }); return out;
  }
  const xml = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // objets : [{ nom, mesh, places: [[x, y], …] }] ; places = centres sur le plateau (256 × 256 mm pour l'A1).
  async function m3mf(objets, titre) {
    const r3 = v => +v.toFixed(5), r = r3, morceaux = ['<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="fr-CA" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n<metadata name="Title">' + xml(titre) + '</metadata>\n<metadata name="Application">Lorecraft</metadata>\n<resources>\n'];
    objets.forEach(({ nom, mesh }, n) => {
      const P = mesh.positions, T = mesh.triangles, a = []; for (let i = 0; i < P.length; i += 3) a.push(`<vertex x="${r(P[i])}" y="${r(P[i + 1])}" z="${r(P[i + 2])}"/>`);
      const b = []; for (let i = 0; i < T.length; i += 3) b.push(`<triangle v1="${T[i]}" v2="${T[i + 1]}" v3="${T[i + 2]}"/>`);
      morceaux.push(`<object id="${n + 1}" type="model" name="${xml(nom)}"><mesh><vertices>`, a.join(""), "</vertices><triangles>", b.join(""), "</triangles></mesh></object>\n");
    });
    morceaux.push("</resources>\n<build>\n"); objets.forEach(({ places }, n) => places.forEach(q => morceaux.push(`<item objectid="${n + 1}" transform="1 0 0 0 1 0 0 0 1 ${r3(q[0])} ${r3(q[1])} 0"/>\n`))); morceaux.push("</build>\n</model>\n");
    return zip([["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
      ["_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
      ["3D/3dmodel.model", morceaux.join("")]]);
  }

  G.LC_3D = { ESPECES, OPTIONS, DEFAUT, figurine, mailler, lithophanie, pied, mesures, stl, m3mf };
  // Dans un Web Worker : { n, conf, pas } → { n, positions, triangles, … }
  if (typeof WorkerGlobalScope !== "undefined" && G instanceof WorkerGlobalScope) G.onmessage = ev => {
    const { n, conf, pas } = ev.data;
    try { const m = mailler(figurine(conf), pas, p => G.postMessage({ n, progres: p })); G.postMessage({ n, mesh: m }, [m.positions.buffer, m.triangles.buffer]); }
    catch (x) { G.postMessage({ n, erreur: String(x && x.message || x) }); }
  };
})(typeof self !== "undefined" ? self : globalThis);
