// Lorecraft : règles de création de personnage (D&D 2024).
// Mécaniques des classes et espèces d'après le System Reference Document 5.2 (CC-BY-4.0) ;
// les options du Manuel des joueurs et de D&D × World of Warcraft viennent des résumés privés (zone joueurs).
(function () {
  "use strict";
  const CARACS = [["for", "Force", "For"], ["dex", "Dextérité", "Dex"], ["con", "Constitution", "Con"], ["int", "Intelligence", "Int"], ["sag", "Sagesse", "Sag"], ["cha", "Charisme", "Cha"]];
  const COMPETENCES = [
    ["acrobaties", "Acrobaties", "dex", "Acrobatics"], ["arcanes", "Arcanes", "int", "Arcana"], ["athletisme", "Athlétisme", "for", "Athletics"],
    ["discretion", "Discrétion", "dex", "Stealth"], ["dressage", "Dressage", "sag", "Animal Handling"], ["escamotage", "Escamotage", "dex", "Sleight of Hand"],
    ["histoire", "Histoire", "int", "History"], ["intimidation", "Intimidation", "cha", "Intimidation"], ["intuition", "Intuition", "sag", "Insight"],
    ["investigation", "Investigation", "int", "Investigation"], ["medecine", "Médecine", "sag", "Medicine"], ["nature", "Nature", "int", "Nature"],
    ["perception", "Perception", "sag", "Perception"], ["persuasion", "Persuasion", "cha", "Persuasion"], ["religion", "Religion", "int", "Religion"],
    ["representation", "Représentation", "cha", "Performance"], ["survie", "Survie", "sag", "Survival"], ["tromperie", "Tromperie", "cha", "Deception"]
  ];
  const TOUTES = COMPETENCES.map(c => c[0]);

  // Emplacements des lanceurs complets, par niveau de personnage (index 1 à 20).
  const EMPL = [null, [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];
  const PACTE = n => { const nb = n >= 17 ? 4 : n >= 11 ? 3 : n >= 2 ? 2 : 1; const niv = n >= 9 ? 5 : n >= 7 ? 4 : n >= 5 ? 3 : n >= 3 ? 2 : 1; const t = Array(niv).fill(0); t[niv - 1] = nb; return t; };
  const palier = (n, a, b, c) => n >= 10 ? c : n >= 4 ? b : a;
  const PREP_COMPLET = [0, 4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22];
  const PREP_DEMI = [0, 2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15];

  const CLASSES = {
    barbarian: { nom: "Barbare", de: 12, princ: ["for"], sauv: ["for", "con"], nbComp: 2, comps: ["dressage", "athletisme", "intimidation", "nature", "perception", "survie"], armures: "Légères, intermédiaires, boucliers", armes: "Courantes et de guerre", nu: "con",
      equip: [["A", "Hache à deux mains, 4 hachettes, sac d'explorateur, 15 po", null, false], ["B", "75 po", null, false]] },
    bard: { nom: "Barde", de: 8, princ: ["cha"], sauv: ["dex", "cha"], nbComp: 3, comps: TOUTES, armures: "Légères", armes: "Courantes",
      sorts: { carac: "cha", liste: "Barde", type: "complet", mineurs: n => palier(n, 2, 3, 4), prep: n => PREP_COMPLET[n] },
      equip: [["A", "Armure de cuir, 2 dagues, instrument de musique, sac d'artiste, 19 po", "leather-armor", false], ["B", "90 po", null, false]] },
    cleric: { nom: "Clerc", de: 8, princ: ["sag"], sauv: ["sag", "cha"], nbComp: 2, comps: ["histoire", "intuition", "medecine", "persuasion", "religion"], armures: "Légères, intermédiaires, boucliers", armes: "Courantes",
      sorts: { carac: "sag", liste: "Clerc", type: "complet", mineurs: n => palier(n, 3, 4, 5), prep: n => PREP_COMPLET[n] },
      equip: [["A", "Chemise de mailles, bouclier, masse d'armes, symbole sacré, sac d'ecclésiastique, 7 po", "chain-shirt", true], ["B", "110 po", null, false]] },
    druid: { nom: "Druide", de: 8, princ: ["sag"], sauv: ["int", "sag"], nbComp: 2, comps: ["arcanes", "dressage", "intuition", "medecine", "nature", "perception", "religion", "survie"], armures: "Légères, boucliers", armes: "Courantes",
      sorts: { carac: "sag", liste: "Druide", type: "complet", mineurs: n => palier(n, 2, 3, 4), prep: n => PREP_COMPLET[n] },
      equip: [["A", "Armure de cuir, bouclier, serpe, focaliseur druidique (bâton), sac d'explorateur, matériel d'herboriste, 9 po", "leather-armor", true], ["B", "50 po", null, false]] },
    fighter: { nom: "Guerrier", de: 10, princ: ["for", "dex"], sauv: ["for", "con"], nbComp: 2, comps: ["acrobaties", "dressage", "athletisme", "histoire", "intuition", "intimidation", "persuasion", "perception", "survie"], armures: "Toutes, boucliers", armes: "Courantes et de guerre", asi: [4, 6, 8, 12, 14, 16, 19],
      equip: [["A", "Cotte de mailles, épée à deux mains, fléau d'armes, 8 javelines, sac d'exploration souterraine, 4 po", "chain-mail", false], ["B", "Armure de cuir clouté, cimeterre, épée courte, arc long, 20 flèches, carquois, sac d'exploration souterraine, 11 po", "studded-leather-armor", false], ["C", "155 po", null, false]] },
    monk: { nom: "Moine", de: 8, princ: ["dex", "sag"], sauv: ["for", "dex"], nbComp: 2, comps: ["acrobaties", "athletisme", "histoire", "intuition", "religion", "discretion"], armures: "Aucune", armes: "Courantes et de guerre légères", nu: "sag",
      equip: [["A", "Lance, 5 dagues, outils d'artisan ou instrument de musique, sac d'explorateur, 11 po", null, false], ["B", "50 po", null, false]] },
    paladin: { nom: "Paladin", de: 10, princ: ["for", "cha"], sauv: ["sag", "cha"], nbComp: 2, comps: ["athletisme", "intuition", "intimidation", "medecine", "persuasion", "religion"], armures: "Toutes, boucliers", armes: "Courantes et de guerre",
      sorts: { carac: "cha", liste: "Paladin", type: "demi", mineurs: () => 0, prep: n => PREP_DEMI[n] },
      equip: [["A", "Cotte de mailles, bouclier, épée longue, 6 javelines, symbole sacré, sac d'ecclésiastique, 9 po", "chain-mail", true], ["B", "150 po", null, false]] },
    ranger: { nom: "Rôdeur", de: 10, princ: ["dex", "sag"], sauv: ["for", "dex"], nbComp: 3, comps: ["dressage", "athletisme", "intuition", "investigation", "nature", "perception", "discretion", "survie"], armures: "Légères, intermédiaires, boucliers", armes: "Courantes et de guerre",
      sorts: { carac: "sag", liste: "Rôdeur", type: "demi", mineurs: () => 0, prep: n => PREP_DEMI[n] },
      equip: [["A", "Armure de cuir clouté, cimeterre, épée courte, arc long, 20 flèches, carquois, focaliseur druidique, sac d'explorateur, 7 po", "studded-leather-armor", false], ["B", "150 po", null, false]] },
    rogue: { nom: "Roublard", de: 8, princ: ["dex"], sauv: ["dex", "int"], nbComp: 4, comps: ["acrobaties", "athletisme", "tromperie", "intuition", "intimidation", "investigation", "perception", "persuasion", "escamotage", "discretion"], armures: "Légères", armes: "Courantes et de guerre (finesse ou légère)", asi: [4, 8, 10, 12, 16, 19],
      equip: [["A", "Armure de cuir, 2 dagues, épée courte, arc court, 20 flèches, carquois, outils de voleur, sac de cambrioleur, 8 po", "leather-armor", false], ["B", "100 po", null, false]] },
    sorcerer: { nom: "Ensorceleur", de: 6, princ: ["cha"], sauv: ["con", "cha"], nbComp: 2, comps: ["arcanes", "tromperie", "intuition", "intimidation", "persuasion", "religion"], armures: "Aucune", armes: "Courantes",
      sorts: { carac: "cha", liste: "Ensorceleur", type: "complet", mineurs: n => palier(n, 4, 5, 6), prep: n => [0, 2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22][n] },
      equip: [["A", "Lance, 2 dagues, focaliseur arcanique (cristal), sac d'exploration souterraine, 28 po", null, false], ["B", "50 po", null, false]] },
    warlock: { nom: "Occultiste", de: 8, princ: ["cha"], sauv: ["sag", "cha"], nbComp: 2, comps: ["arcanes", "tromperie", "histoire", "intimidation", "investigation", "nature", "religion"], armures: "Légères", armes: "Courantes",
      sorts: { carac: "cha", liste: "Occultiste", type: "pacte", mineurs: n => palier(n, 2, 3, 4), prep: n => [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15][n] },
      equip: [["A", "Armure de cuir, serpe, 2 dagues, focaliseur arcanique (orbe), livre (savoir occulte), sac d'érudit, 15 po", "leather-armor", false], ["B", "100 po", null, false]] },
    wizard: { nom: "Magicien", de: 6, princ: ["int"], sauv: ["int", "sag"], nbComp: 2, comps: ["arcanes", "histoire", "intuition", "investigation", "medecine", "nature", "religion"], armures: "Aucune", armes: "Courantes",
      sorts: { carac: "int", liste: "Magicien", type: "complet", mineurs: n => palier(n, 3, 4, 5), prep: n => [0, 4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25][n] },
      equip: [["A", "2 dagues, focaliseur arcanique (bâton), robe, grimoire, sac d'érudit, 5 po", null, false], ["B", "55 po", null, false]] }
  };
  const SOUS_SRD = { "path-of-the-berserker": "Voie du Berserker", "college-of-lore": "Collège du Savoir", "life-domain": "Domaine de la Vie", "circle-of-the-land": "Cercle de la Terre", "champion": "Champion", "warrior-of-the-open-hand": "Guerrier de la Paume", "oath-of-devotion": "Serment de dévotion", "hunter": "Chasseur", "thief": "Voleur", "draconic-sorcery": "Ensorcellement draconique", "fiend-patron": "Protecteur Fiélon", "evoker": "Évocateur" };

  function emplacements(cl, n) {
    const s = CLASSES[cl] && CLASSES[cl].sorts; if (!s || !n) return [];
    if (s.type === "pacte") return PACTE(n);
    if (s.type === "demi") return EMPL[Math.ceil(n / 2)] || [];
    return EMPL[n] || [];
  }

  // Espèces du SRD 5.2 (résumés en français ; texte complet des traits en anglais, SRD).
  const ESPECES = [
    { id: "dragonborn", nom: "Drakéide", tailles: ["Moyenne"], vitesse: 9, srd: "dragonborn", resume: "Descendant des dragons : souffle draconique, résistance à un type de dégâts, vol temporaire au niveau 5.", options: { label: "Ascendance draconique", choix: ["Airain (feu)", "Argent (froid)", "Blanc (froid)", "Bleu (foudre)", "Bronze (foudre)", "Cuivre (acide)", "Noir (acide)", "Or (feu)", "Rouge (feu)", "Vert (poison)"] } },
    { id: "dwarf", nom: "Nain", tailles: ["Moyenne"], vitesse: 9, srd: "dwarf", resume: "Vision dans le noir 36 m, résistance au poison, +1 PV par niveau, sens de la pierre.", pvParNiveau: 1 },
    { id: "elf", nom: "Elfe", tailles: ["Moyenne"], vitesse: 9, srd: "elf", resume: "Vision dans le noir, transe, avantage contre l'état charmé, lignée elfique magique.", options: { label: "Lignée elfique", choix: ["Drow", "Haut-elfe", "Elfe sylvestre"] }, competence: { label: "Sens aiguisés", choix: ["intuition", "perception", "survie"] } },
    { id: "gnome", nom: "Gnome", tailles: ["Petite"], vitesse: 9, srd: "gnome", resume: "Ruse gnome (avantage aux JS d'Int, de Sag et de Cha), lignée des forêts ou des roches.", options: { label: "Lignée gnome", choix: ["Gnome des forêts", "Gnome des roches"] } },
    { id: "goliath", nom: "Goliath", tailles: ["Moyenne"], vitesse: 10.5, srd: "goliath", resume: "Ascendance géante (pouvoir au choix), grande stature au niveau 5, carrure puissante.", options: { label: "Ascendance géante", choix: ["Géant des nuages", "Géant du feu", "Géant du givre", "Géant des collines", "Géant des pierres", "Géant des tempêtes"] } },
    { id: "halfling", nom: "Halfelin", tailles: ["Petite"], vitesse: 9, srd: "halfling", resume: "Brave, agile, chanceux (relance les 1 au d20), discret par nature." },
    { id: "human", nom: "Humain", tailles: ["Moyenne", "Petite"], vitesse: 9, srd: "human", resume: "Ingénieux (Inspiration héroïque après chaque repos long), une compétence et un don d'origine en plus.", competence: { label: "Compétent", choix: TOUTES }, donOrigine: true },
    { id: "orc", nom: "Orc", tailles: ["Moyenne"], vitesse: 9, srd: "orc", resume: "Poussée d'adrénaline, vision dans le noir 36 m, endurance implacable." },
    { id: "tiefling", nom: "Tieffelin", tailles: ["Moyenne", "Petite"], vitesse: 9, srd: "tiefling", resume: "Vision dans le noir, héritage fiélon (abyssal, chtonien ou infernal), présence d'outre-monde.", options: { label: "Héritage fiélon", choix: ["Abyssal", "Chtonien", "Infernal"] } }
  ];
  const HISTORIQUES_SRD = [
    { id: "acolyte", nom: "Acolyte", caracs: ["int", "sag", "cha"], comps: ["intuition", "religion"], don: "Initié à la magie (clerc)", outil: "Matériel de calligraphie", equip: "A : matériel de calligraphie, livre de prières, symbole sacré, parchemin (10 feuilles), robe, 8 po / B : 50 po", source: "SRD 5.2" },
    { id: "criminal", nom: "Criminel", caracs: ["dex", "con", "int"], comps: ["escamotage", "discretion"], don: "Vigilant", outil: "Outils de voleur", equip: "A : 2 dagues, outils de voleur, pied-de-biche, 2 bourses, tenue de voyageur, 16 po / B : 50 po", source: "SRD 5.2" },
    { id: "sage", nom: "Sage", caracs: ["con", "int", "sag"], comps: ["arcanes", "histoire"], don: "Initié à la magie (magicien)", outil: "Matériel de calligraphie", equip: "A : bâton, matériel de calligraphie, livre d'histoire, parchemin (8 feuilles), robe, 8 po / B : 50 po", source: "SRD 5.2" },
    { id: "soldier", nom: "Soldat", caracs: ["for", "dex", "con"], comps: ["athletisme", "intimidation"], don: "Agresseur sauvage", outil: "Un jeu au choix", equip: "A : lance, arc court, 20 flèches, jeu, trousse de soins, carquois, tenue de voyageur, 14 po / B : 50 po", source: "SRD 5.2" }
  ];
  const DONS_ORIGINE_SRD = { "Vigilant": "alert", "Initié à la magie": "magic-initiate", "Agresseur sauvage": "savage-attacker", "Doué": "skilled" };

  // ---------- Azeroth (D&D × World of Warcraft) ----------
  const WOW_CLASSES = [
    { id: "chevalier-de-la-mort", nom: "Chevalier de la mort", base: "paladin", heroique: true },
    { id: "chasseur-de-demons", nom: "Chasseur de démons", base: "ranger", heroique: true, especes: ["elfe"] },
    { id: "druide", nom: "Druide", base: "druid", renom: "Cercle cénarien +3" },
    { id: "evocateur", nom: "Évocateur", base: "sorcerer", heroique: true, especes: ["dracthyr"] },
    { id: "chasseur", nom: "Chasseur", base: "ranger" },
    { id: "mage", nom: "Mage", base: "wizard", renom: "Kirin Tor +3" },
    { id: "moine", nom: "Moine", base: "monk" },
    { id: "paladin", nom: "Paladin", base: "paladin" },
    { id: "pretre", nom: "Prêtre", base: "cleric" },
    { id: "voleur", nom: "Voleur", base: "rogue" },
    { id: "chaman", nom: "Chaman", base: "barbarian", renom: "Cercle terrestre +3" },
    { id: "demoniste", nom: "Démoniste", base: "warlock" },
    { id: "guerrier", nom: "Guerrier", base: "fighter" }
  ].map(c => ({ ...c, article: "regle-classe-" + c.id }));
  const WOW_ORIGINES = [
    { id: "dracthyr", nom: "Dracthyr", tailles: ["Moyenne"], camp: "Horde, Alliance ou Accord" },
    { id: "draenei", nom: "Draeneï", tailles: ["Moyenne"], camp: "Alliance" },
    { id: "nain", nom: "Nain", tailles: ["Moyenne"], camp: "Alliance", srd: "dwarf", pvParNiveau: 1 },
    { id: "terrestre", nom: "Terrestre", tailles: ["Moyenne"], camp: "Libre" },
    { id: "elfe", nom: "Elfe", tailles: ["Moyenne"], camp: "Selon la lignée", srd: "elf", options: { label: "Lignée", choix: ["Elfe de sang (sin'dorei)", "Elfe de la nuit (kaldorei)", "Sacrenuit (shal'dorei)", "Elfe du Vide (ren'dorei)", "Haut-elfe (quel'dorei)"] }, competence: { label: "Sens aiguisés", choix: ["intuition", "perception", "survie"] } },
    { id: "reprouve", nom: "Réprouvé", tailles: ["Moyenne", "Petite"], camp: "Horde" },
    { id: "gnome", nom: "Gnome", tailles: ["Petite"], camp: "Alliance", srd: "gnome" },
    { id: "gobelin", nom: "Gobelin", tailles: ["Petite"], camp: "Horde ou neutre" },
    { id: "haranir", nom: "Haranir", tailles: ["Moyenne"], camp: "Libre" },
    { id: "humain", nom: "Humain", tailles: ["Moyenne", "Petite"], camp: "Alliance", srd: "human", competence: { label: "Compétent", choix: TOUTES }, donOrigine: true },
    { id: "orc", nom: "Orc", tailles: ["Moyenne"], camp: "Horde", srd: "orc" },
    { id: "pandaren", nom: "Pandaren", tailles: ["Moyenne"], camp: "Horde ou Alliance" },
    { id: "tauren", nom: "Tauren", tailles: ["Moyenne"], camp: "Horde" },
    { id: "troll", nom: "Troll", tailles: ["Moyenne"], camp: "Horde" },
    { id: "vulpera", nom: "Vulpérin", tailles: ["Petite"], camp: "Horde" },
    { id: "worgen", nom: "Worgen", tailles: ["Moyenne"], camp: "Alliance" }
  ].map(o => ({ vitesse: 9, ...o, article: "regle-origine-" + o.id }));

  // Compléments mécaniques (règles 2024) utilisés pour les calculs automatiques.
  const EXTRA = {
    barbarian: { profArmes: "guerre", maitrises: n => n >= 10 ? 4 : n >= 4 ? 3 : 2 },
    bard: { profArmes: "courantes", expertise: n => n >= 9 ? 4 : n >= 2 ? 2 : 0 },
    cleric: { profArmes: "courantes", ordre: { niv: 1, label: "Ordre divin", choix: ["Protecteur", "Thaumaturge"] } },
    druid: { profArmes: "courantes", ordre: { niv: 1, label: "Ordre primitif", choix: ["Magicien", "Gardien"] } },
    fighter: { profArmes: "guerre", maitrises: n => n >= 16 ? 6 : n >= 10 ? 5 : n >= 4 ? 4 : 3, style: 1 },
    monk: { profArmes: "moine" },
    paladin: { profArmes: "guerre", maitrises: () => 2, style: 2 },
    ranger: { profArmes: "guerre", maitrises: () => 2, style: 2, expertise: n => n >= 9 ? 3 : n >= 2 ? 1 : 0 },
    rogue: { profArmes: "roublard", maitrises: () => 2, expertise: n => n >= 6 ? 4 : 2 },
    sorcerer: { profArmes: "courantes" }, warlock: { profArmes: "courantes" }, wizard: { profArmes: "courantes" }
  };
  Object.entries(EXTRA).forEach(([k, v]) => Object.assign(CLASSES[k], v));
  const STYLES_SRD = ["Archerie", "Défense", "Combat avec une arme à deux mains", "Combat à deux armes"];
  const TYPES_DEGATS = ["acide", "contondants", "feu", "force", "foudre", "froid", "nécrotiques", "perforants", "poison", "psychiques", "radiants", "tonnerre", "tranchants", "soins"];
  window.LC_REGLES = { EXTRA, STYLES_SRD, TYPES_DEGATS, CARACS, COMPETENCES, TOUTES, CLASSES, SOUS_SRD, ESPECES, HISTORIQUES_SRD, DONS_ORIGINE_SRD, WOW_CLASSES, WOW_ORIGINES, emplacements, PREP_COMPLET };
})();
