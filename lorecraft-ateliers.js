// Lorecraft : ateliers rattachés à un article (facultatifs) : pègre, mer et voyages, conflits, magie, règles dures.
// Un seul moteur ; chaque atelier est une entrée de KITS (sections, champs, règles, angles morts, suivi en partie).
// Privé : document secrets/<univers>~<atelier>~<article> = { univers, villePour, fiche, maj }.
// Suivis en partie : « horloge » (pression criminelle), « points » (préparation d'un casse), « voyage » (jour, météo, ressources), « paliers » (escalade), « axes » (budget d'un sort).
(function () {
  "use strict";
  const V = LC_VILLE.outils, { txt } = V;
  const NIVEAUX = ["Non découvert", "+1 discret", "+2 bruyant", "+3 preuve grave"];
  const METEOS = ["Vent favorable", "Accalmie", "Courant contraire", "Grain", "Tempête"];
  const RESERVES = [["eau", "Eau douce (jours)", 99, 10], ["vivres", "Vivres (jours)", 99, 14], ["moral", "Moral", 10, 7], ["coque", "Coque et gréement", 10, 10]];
  const PALIERS = ["Friction froide", "Incidents par procuration", "Rupture ouverte", "Point de bascule"];
  const MEDIAS = [["mj", "Maître de jeu", "pour un MJ : improvisation, rythme, leviers à la table"], ["roman", "Romancier", "pour un romancier : tension, sous-texte, détails sensoriels, dilemmes"], ["jeu", "Concepteur de jeu", "pour un concepteur de jeu : boucles, économie, risques et récompenses, état du monde lisible"]];
  const nb = x => x.split("\n").filter(y => y.trim()).length;
  const KITS = {
    pegre: {
      ic: "🗝", titre: "Pègre", cats: ["lieux", "factions"], cat: "lieux", ordre: [3, 2, 0, 1],
      role: "Tu conçois un milieu criminel crédible : frictions concrètes, réseaux humains, conséquences plausibles. Évite les guildes monolithiques, les entrepôts de bandits et les énigmes à solution unique.",
      parties: [
        { id: "filieres", titre: "Marché noir", un: "Filière", aide: "Toute contrebande naît d'une loi, d'une taxe ou d'un couvre-feu précis, et quelqu'un de respectable en profite.",
          regle: "Déduis toute contrebande, tout service illégal et toute façade d'un interdit, d'une taxe ou d'un couvre-feu précis, et associe chaque filière à un acteur public ou respectable qui en profite.", champs: [
          ["interdit", "Interdit, taxe ou couvre-feu", "La règle exacte, et qui l'applique"], ["offre", "Ce qu'on vend quand même", "Contrebande ou service illégal, avec son prix"],
          ["facade", "Façade légale", "Le commerce ou l'office qui couvre la filière"], ["profiteur", "Acteur respectable qui en profite", "Un notable nommé, et ce qu'il y gagne"]] },
        { id: "orgs", titre: "Organisations", un: "Organisation", aide: "Une fiche en 10 minutes : pas de longue chronologie.",
          regle: "Fiche compacte par organisation : structure, 3 règles internes (commandement, recrutement, sortie), 4 ou 5 contacts ayant chacun un code propre et une loyauté partagée, et un levier de représailles indirect et non létal. Pas de longue chronologie.", champs: [
          ["nom", "Nom", "Nom de l'organisation"], ["structure", "Structure", "Gang, cartel, réseau, famille…"], ["commandement", "Règle de commandement", "Qui décide, et comment on le conteste"],
          ["recrutement", "Règle de recrutement", "Comment on entre"], ["sortie", "Règle de sortie", "Comment on part, s'il y a moyen"],
          ["contacts", "4 ou 5 contacts clés", "Un par ligne : nom, son code à lui, sa loyauté partagée", 1], ["represailles", "Représailles indirectes", "Un levier non létal : dette, réputation, permis, famille"]] },
        { id: "casses", titre: "Casses", un: "Casse", suivi: "points", aide: "Une scène qui évolue. Un point de préparation permet aux joueurs de dire « on avait prévu ça », si ça tient dans la fiction.",
          regle: "Le casse est une scène évolutive : réserve de points de préparation utilisables après coup s'ils tiennent dans la fiction, complication sur chaque échec (jamais « rien ne se passe », jamais de double punition), arnaque ou trahison annoncée par des indices.", champs: [
          ["nom", "Nom du coup", "Ex. : le coffre du péage"], ["cible", "Cible et obstacles", "Ce qu'on vole, qui le garde, à quel moment"], ["preparations", "Préparations possibles", "Repérage, complice, faux papiers : ce qu'un point peut acheter"],
          ["complications", "Complications sur un échec", "Une par ligne. Jamais « rien ne se passe », jamais deux punitions", 1], ["trahison", "Arnaque ou trahison", "Qui trahit, et pourquoi"], ["indices", "Indices préalables", "Ce que les joueurs peuvent remarquer avant la trahison"]] },
        { id: "equipes", titre: "Horloge", un: "Équipe", suivi: "horloge", ouvert: true, aide: "Une horloge à 6 segments par équipe. Elle avance seulement quand un coup est vraiment découvert.",
          regle: "Horloge de pression à 6 segments, propre à chaque équipe et à cette ville : +1 coup discret, +2 bruyant, +3 preuve grave, seulement quand le coup est découvert. Enquêteur nommé, preuves tangibles, riposte préparée à 6/6 avec signes perceptibles.", champs: [
          ["nom", "Équipe", "Ex. : le groupe des joueurs"], ["enqueteur", "Enquêteur", "Un nom, une méthode, une limite"], ["preuves", "Preuves en main", "Des objets ou témoins concrets, un par ligne", 1],
          ["riposte", "Riposte à 6/6", "Ce qui est préparé contre l'équipe"], ["indices", "Signes avant la riposte", "Ce que les joueurs peuvent percevoir venir"]] }
      ],
      angles: { filieres: f => [!f.interdit && "Aucune loi n'explique cette filière.", !f.profiteur && "Personne de respectable n'en profite."],
        orgs: o => [![o.commandement, o.recrutement, o.sortie].every(Boolean) && "Il manque une des 3 règles internes.", (nb(o.contacts) < 4 || nb(o.contacts) > 5) && "Vise 4 ou 5 contacts clés.", !o.represailles && "Aucun levier de représailles."],
        casses: c => [!c.complications && "Aucune complication prévue sur un échec.", c.trahison && !c.indices && "La trahison n'est annoncée par aucun indice."],
        equipes: q => [!q.enqueteur && "L'enquêteur n'a pas de nom.", total(q) && !q.preuves && "La pression monte sans preuve tangible.", total(q) >= 4 && !(q.riposte && q.indices) && "La riposte approche : prépare-la, avec ses signes."] }
    },
    mer: {
      ic: "⚓", titre: "Mer et voyages", cats: ["lieux", "objets", "factions"], cat: "lieux", ordre: [2, 3, 4, 1, 0],
      role: "Tu conçois un univers maritime plausible : logistique, vie de bord, météo changeante, enjeux de traversée. Jamais de voyage instantané ni de décor marin interchangeable.",
      parties: [
        { id: "mers", titre: "Mers et routes", un: "Mer ou route", aide: "Les ports, les taxes, la piraterie et les superstitions découlent des vents, des courants et des récifs.",
          regle: "Ancre chaque mer ou route dans ses contraintes (courants dominants, vents saisonniers, calmes plats, récifs, brumes, goulets), puis fais-en découler les ports, la piraterie, les douanes et les superstitions.", champs: [
          ["nom", "Nom", "La mer, le détroit ou la route"], ["vents", "Vents et courants", "Dominants, et ce qui change selon la saison"], ["dangers", "Dangers et goulets", "Calmes plats, récifs, brumes, passages étroits"],
          ["consequences", "Ce que ça crée", "Ports, douanes, piraterie : pourquoi ici ?"], ["superstitions", "Superstition locale", "Ce que les marins font ou refusent de faire"]] },
        { id: "navires", titre: "Navires", un: "Navire", aide: "Un navire est un lieu et une petite société. L'équipage est loyal au navire avant de l'être à une couronne.",
          regle: "Chaque navire est un lieu et une micro-société : silhouette, rôle, contraintes (tirant d'eau, cale, vitesse, entretien), 3 à 5 figures d'équipage avec frictions et superstitions, loyauté envers le navire plutôt qu'envers une couronne.", champs: [
          ["nom", "Nom", "Le nom peint sur la coque"], ["silhouette", "Silhouette et rôle", "Catégorie, usage marchand, militaire ou autre"], ["contraintes", "Contraintes", "Tirant d'eau, cale, vitesse, entretien"],
          ["equipage", "3 à 5 figures de l'équipage", "Une par ligne : nom, poste, friction ou superstition", 1], ["loyaute", "Loyauté", "Ce qui lie l'équipage au navire, et ce qui le ferait se mutiner"]] },
        { id: "traversees", titre: "Traversées", un: "Traversée", suivi: "voyage", ouvert: true, aide: "Jamais « vous arrivez trois semaines plus tard » : des étapes, une météo qui change, des réserves qui baissent et des choix.",
          regle: "Structure la traversée en étapes rythmées par une météo qui évolue (accalmie, grain, tempête, courant contraire), l'usure des réserves (eau douce, vivres, moral, réparations) et des choix concrets avec un coût des deux côtés.", champs: [
          ["nom", "Nom de la traversée", "Ex. : de Menethil à la Toundra Boréenne"], ["trajet", "Navire et trajet", "Départ, arrivée, durée prévue, route choisie"], ["etapes", "Étapes", "Une par ligne : lieu, météo, ce qui se passe", 1],
          ["choix", "Choix concrets", "Un par ligne : longer la côte ou couper au large, jeter la cargaison…", 1], ["retard", "Si ça tourne mal", "Ce que coûtent un retard, une avarie ou une cale vide"]] },
        { id: "rencontres", titre: "Rencontres", un: "Rencontre", aide: "Fuir, négocier ou observer doit compter autant que combattre.",
          regle: "Rencontres maritimes à enjeux multiples (épave fraîche, quarantaine, signal de détresse ambigu, patrouille douanière, créature territoriale) où fuir, négocier ou observer compte autant que combattre.", champs: [
          ["nom", "Rencontre", "Épave fraîche, quarantaine, patrouille, créature…"], ["enjeux", "Enjeux", "Au moins deux, qui se contredisent"], ["observer", "Si on observe", "Ce qu'on apprend, ce que ça coûte"],
          ["negocier", "Si on négocie", "Ce que l'autre veut vraiment"], ["fuir", "Si on fuit", "Ce qu'on laisse derrière"], ["combattre", "Si on combat", "Ce que la victoire coûte quand même"]] },
        { id: "escales", titre: "Escales", un: "Escale", aide: "On s'arrête parce qu'on a besoin de quelque chose, tout de suite.",
          regle: "Conçois chaque port ou escale autour d'un besoin immédiat (radoub, ravitaillement, rumeurs, recrutement, contrebande), avec son prix et son piège.", champs: [
          ["nom", "Port ou escale", "Nom du port"], ["besoin", "Besoin immédiat", "Radoub, eau, rumeur, recrue, contrebande"], ["prix", "Prix et délai", "Droits de quai, attente, faveur"], ["accroc", "Accroc", "Pourquoi ce port est suspect ou risqué"], ["contact", "Contact sur le quai", "Un nom, un métier, une envie"]] }
      ],
      angles: { mers: m => [!m.vents && "Quels vents et quels courants ?", !m.consequences && "Rien ne découle de cette géographie."],
        navires: n => [!n.contraintes && "Tirant d'eau, cale et entretien oubliés.", (nb(n.equipage) < 3 || nb(n.equipage) > 5) && "Vise 3 à 5 figures d'équipage.", !n.loyaute && "Qu'est-ce qui lie l'équipage au navire ?"],
        traversees: t => [nb(t.etapes) < 2 && "Moins de deux étapes : la traversée risque d'être instantanée.", !t.choix && "Aucun choix concret pour les joueurs.", Math.min(t.eau, t.vivres) <= 2 && "L'eau ou les vivres sont presque épuisés.", t.moral <= 2 && "Le moral est au plus bas : que fait l'équipage ?", t.coque <= 3 && "Le navire a besoin d'un radoub : où ?"],
        rencontres: r => [!(r.observer && r.negocier && r.fuir) && "Il manque une issue autre que le combat."], escales: e => [!e.besoin && "Pourquoi s'arrêter ici ?", !e.prix && "L'escale ne coûte rien."] }
    },
    conflit: {
      ic: "⚔", titre: "Conflit", cats: ["evenements", "factions", "intrigues", "lieux", "histoire"], cat: "evenements", ordre: [2, 1, 3, 0],
      role: "Tu conçois un conflit crédible entre factions : causes structurelles, intérêts divergents, effets domino. Ni guerre du bien contre le mal, ni bataille sortie de nulle part.",
      parties: [
        { id: "racines", titre: "Racines", un: "Ligne de faille", aide: "Jamais une simple « haine ancestrale » : une cause matérielle ou institutionnelle.",
          regle: "Ancre la crise dans une cause matérielle ou institutionnelle concrète (ressource rare, goulet commercial, dette, succession, choc religieux, rupture écologique), jamais dans une simple haine ancestrale. Dis ce que chaque camp perd s'il cède et nomme au moins une asymétrie.", champs: [
          ["nom", "Enjeu", "Ce qu'on se dispute, en quelques mots"], ["cause", "Cause concrète", "Ressource, passage, dette, succession, rupture écologique"], ["pertes", "Ce que chaque camp perd s'il cède", "Une ligne par camp", 1],
          ["asymetrie", "Asymétrie", "Nombre, argent, légitimité, magie : qui a quoi que l'autre n'a pas ?"], ["statuquo", "Qui profite du statu quo", "Celui qui préfère que rien ne se règle"]] },
        { id: "camps", titre: "Camps", un: "Camp", aide: "Au moins deux camps, chacun avec un but caché et des divisions internes.",
          regle: "Pour chaque camp : objectif déclaré et objectif réel, ressources clés (argent, ravitaillement, légitimité, magie ou technologie), point de vulnérabilité critique, fractures internes (faucons, colombes, alliés opportunistes).", champs: [
          ["nom", "Camp", "Nom de la faction"], ["declare", "Objectif déclaré", "Ce qu'il dit vouloir"], ["reel", "Objectif réel", "Ce qu'il veut vraiment"], ["ressources", "Argent et ravitaillement", "Qui paie, qui nourrit les troupes, quelle légitimité ?"],
          ["faille", "Vulnérabilité critique", "Ce qui le ferait tomber"], ["fractures", "Fractures internes", "Faucons, colombes, alliés opportunistes"]] },
        { id: "fronts", titre: "Escalade", un: "Front", suivi: "paliers", ouvert: true, aide: "Quatre paliers. On monte seulement quand le déclencheur exact se produit.",
          regle: "Décline chaque front en 4 paliers : friction froide, incidents par procuration, rupture ouverte, point de bascule. Précise le déclencheur exact entre deux paliers, sur lequel les joueurs peuvent agir.", champs: [
          ["nom", "Front", "Un lieu ou un dossier disputé"], ["p1", "1. Friction froide", "Rumeurs, embargos, espionnage"], ["d1", "Déclencheur vers le palier 2", "L'événement exact"],
          ["p2", "2. Incidents par procuration", "Sabotages, raids, guérillas"], ["d2", "Déclencheur vers le palier 3", "L'événement exact"], ["p3", "3. Rupture ouverte", "Blocus, mobilisation, campagnes"], ["d3", "Déclencheur vers le palier 4", "L'événement exact"],
          ["p4", "4. Point de bascule", "Intervention d'un tiers, pénurie, trahison interne"]] },
        { id: "retombees", titre: "Retombées", un: "Retombée", aide: "Chaque action laisse une trace, et chaque trace ouvre une aventure.",
          regle: "Chaque action armée ou politique laisse une trace mesurable (inflation, réfugiés, routes coupées, famine, dette, vétérans, profiteurs). Fais-en découler des opportunités de scénario (contrebande, diplomatie de l'ombre, sauvetage, évacuation).", champs: [
          ["nom", "Action", "La bataille, le décret ou l'embargo"], ["trace", "Trace mesurable", "Prix, nombre de réfugiés, route coupée"], ["profiteur", "Qui en profite", "Un nom, un métier"], ["piste", "Piste de scénario", "Contrebande, sauvetage, évacuation, diplomatie de l'ombre"]] }
      ],
      angles: { racines: r => [!r.cause && "Aucune cause concrète.", /haine|ancestral|depuis toujours|ancient hatred/.test(sansAccent(r.cause)) && nb(r.cause) < 2 && r.cause.length < 90 && "Une haine ancestrale ne suffit pas : quelle ressource, dette ou loi ?", nb(r.pertes) < 2 && "Que perd chaque camp s'il cède ?", !r.asymetrie && "Aucune asymétrie entre les camps.", !r.statuquo && "Qui profite du statu quo ?"],
        camps: c => [!c.reel && "Objectif réel manquant.", !c.ressources && "Qui paie l'armée, et qui nourrit les troupes ?", !c.fractures && "Ce camp est trop uni pour être crédible."],
        fronts: f => [!(f.d1 && f.d2 && f.d3) && "Il manque un déclencheur entre deux paliers."], retombees: r => [!r.trace && "Aucune trace mesurable.", !r.piste && "Aucune piste de scénario."] },
      global: f => { const n = f.camps.filter(c => c.nom).length; return f.camps.some(c => Object.values(c).some(Boolean)) && n < 2 ? [{ i: 1, t: "Un conflit demande au moins deux camps." }] : []; }
    },
    magie: {
      ic: "✨", titre: "Magie", cats: ["magie", "objets", "factions", "peuples", "lieux", "dieux", "divinites", "entites"], cat: "magie", ordre: [2, 0, 1],
      role: "Tu conçois une magie évocatrice et cohérente : elle vient de quelque part, coûte quelque chose, et le monde a un avis dessus. Garde le merveilleux et une part de mystère ; évite les listes de sorts utilitaires et la science déguisée en magie.",
      parties: [
        { id: "sources", titre: "Sources et coûts", un: "Magie", aide: "Une magie est mémorable par ce qu'elle ne peut pas faire.",
          regle: "Avant toute règle technique, ancre chaque magie dans une image sensorielle, une émotion et un mystère irréductible. Donne ensuite sa source, son coût tangible (jamais un simple coût de mana : dette, séquelle, tabou, dépendance), ses limites strictes et son contrecoup.", champs: [
          ["nom", "Nom de la magie", "Comment les gens l'appellent"], ["image", "Image sensorielle", "Son, odeur, lumière, trace sur la peau"], ["mystere", "Émotion et mystère", "Ce qu'on ressent, et ce que personne ne sait expliquer"],
          ["source", "Source", "Mémoire, marées, serments, cendres…"], ["cout", "Coût", "Ce qu'on perd vraiment : un souvenir, une dette, une relation"], ["limites", "Limites strictes", "Ce qu'elle ne peut jamais faire"], ["contrecoup", "Contrecoup", "En cas d'abus ou d'échec"]] },
        { id: "societe", titre: "Société", un: "Effet sur le monde", aide: "Si la magie existe, le quotidien, la justice et la guerre ont changé.",
          regle: "Fais découler l'effet de la magie sur le monde : accès (monopole, hérédité, guilde, accident), métiers, architecture, justice, médecine et tabous, adaptation des non-mages, régulation, pratique clandestine, doctrine militaire et parades, problème causé par l'usage prolongé.", champs: [
          ["nom", "Sujet", "Ex. : la magie des serments à Dalaran"], ["acces", "Qui y a accès", "Monopole, hérédité, guilde, accident"], ["quotidien", "Ce qui change au quotidien", "Un métier, un bâtiment, une loi, un tabou"], ["sans", "Ceux qui n'en ont pas", "Comment ils s'adaptent ou la contournent"],
          ["regule", "Qui la régule", "Une institution, et ce qu'elle interdit"], ["clandestin", "Qui la pratique en cachette", "Et d'où viennent ses composantes"], ["guerre", "En guerre", "Une doctrine, et la parade que l'ennemi a trouvée"], ["usure", "Ce que l'usage abîme", "Ressource épuisée, inégalité, réel déformé"]] },
        { id: "sorts", titre: "Sorts", un: "Sort", suivi: "axes", ouvert: true, aide: "En 10 minutes : une intention, trois temps, un budget. Ce qu'un axe gagne, un autre doit le payer.",
          regle: "Pour chaque sort : intention narrative, puis trois temps (préparation et source, manifestation, effet et trace résiduelle), puis coût narratif. Budget sur 7 axes notés de -2 à +2, où + rend le sort plus fort, plus accessible ou plus sûr (portee, duree, zone, puissance, utilite, acces, risque). La somme ne doit pas dépasser 0. N'ajoute aucun calcul de règles.", champs: [
          ["nom", "Nom du sort", "Ex. : Dette de cendre"], ["intention", "Intention", "Le moment que ce sort doit créer"], ["preparation", "1. Préparation et source", "Geste, ancrage, composante"], ["manifestation", "2. Manifestation", "Ce que les sens perçoivent, ce qui résiste"],
          ["effet", "3. Effet et trace", "Ce qui change, et la marque qui reste"], ["cout", "Coût narratif", "Dette, séquelle, tabou, dépendance ou quête"]] }
      ],
      angles: { sources: s => [!s.limites && "Que ne peut-elle jamais faire ?", !s.cout && "Une magie gratuite n'a pas de poids.", !s.mystere && "Garde une zone d'ombre.", !s.contrecoup && "Que se passe-t-il en cas d'abus ?"],
        societe: s => [!s.regule && "Personne ne la régule : pourquoi ?", !s.sans && "Que font ceux qui n'ont pas de magie ?", !s.guerre && "Pourquoi les armées ne s'en servent-elles pas ?", !s.usure && "L'usage prolongé n'abîme rien ?"],
        sorts: s => [budget(s) > 0 && "Le budget dépasse 0 : affaiblis un axe ou augmente le risque.", !s.cout && "Ce sort ne coûte rien dans l'histoire.", !(s.preparation && s.manifestation && s.effet) && "Il manque un des 3 temps de l'incantation."] }
    },
    brut: {
      ic: "💀", titre: "Réalité brute", cats: ["regles", "intrigues", "evenements", "histoire"], cat: ["regles", "intrigues"], ordre: [1, 0], systeme: true,
      role: "Tu adaptes D&D 5e (règles 2024) vers plus de danger et d'usure, de façon modulaire. La dureté vient de l'irréversibilité partielle, du temps, de l'encombrement, de la récupération et du coût de l'échec, jamais de chiffres gonflés. Pas de punition aveugle ni de comptabilité inutile : si un suivi devient plus lourd que la tension, propose une horloge, un jet unique ou un compteur abstrait. Ne change jamais une règle de table de façon rétroactive.",
      parties: [
        { id: "regles", titre: "Règles de table", un: "Règle", suivi: "statut", aide: "N'active que les rouages utiles. Une nouvelle règle commence désactivée.",
          regle: "Propose seulement les modules demandés par le sujet, parmi : repos et récupération, blessures et mort, logistique et temps, économie et réparation, psychologie et moral, magie sous pression. Pour chacun, dis qui est avantagé ou désavantagé (martiaux, lanceurs de sorts, soigneurs, éclaireurs ; classes à Short Rest ou à Long Rest) et comment compenser.", champs: [
          ["nom", "Nom de la règle", "Ex. : Long Rest seulement en lieu sûr"], ["domaine", "Domaine", "Repos, blessures, logistique, économie, moral ou magie"], ["regle", "La règle", "En deux phrases, lisible à la table"],
          ["impact", "Effet sur l'équilibre 5e", "Qui est avantagé, qui est désavantagé"], ["compense", "Comment compenser", "Ce qu'on donne en échange"], ["exception", "Exception ou simplification", "Quand on l'ignore, ou la version plus légère"]] },
        { id: "registre", titre: "Registre", un: "Personnage", suivi: "usure", ouvert: true, aide: "Ce qui reste d'une séance à l'autre.",
          regle: "Pour chaque personnage : équipement usé, moral et peurs, et ce qu'il faudrait pour guérir (lieu, temps, prix).", champs: [
          ["nom", "Personnage", "Nom du personnage"], ["materiel", "Équipement à réparer", "Quoi, où, à quel prix"], ["moral", "Moral et peurs", "Ce qui le ferait reculer"], ["guerison", "Pour guérir", "Lieu, temps et prix"]] }
      ],
      angles: { regles: x => [x.statut && !x.impact && "Qui cette règle avantage-t-elle, et qui pénalise-t-elle ?", x.statut && !x.compense && "Rien ne compense cette règle.", !x.regle && "La règle n'est pas écrite."],
        registre: p => [p.epuisement >= 3 && "Exhaustion élevé : où ce personnage peut-il se reposer ?", p.rations <= 1 && "Presque plus de rations.", p.blessures.some(b => !b.soignee) && !p.guerison && "Que coûte la guérison de ses blessures ?"] },
      global: f => { const a = f.regles.filter(x => x.statut === 1).length; return a > 4 ? [{ i: 0, t: "Plus de 4 règles actives : la table risque de s'alourdir." }] : []; }
    }
  };
  const STATUTS = ["Désactivée", "Active", "Optionnelle"];
  const USURES = [["epuisement", "Exhaustion", 6, 0], ["rations", "Rations (jours)", 99, 5], ["lumiere", "Torches ou lumière", 99, 5]];
  const AXES = [["portee", "Portée"], ["duree", "Durée"], ["zone", "Zone"], ["puissance", "Puissance"], ["utilite", "Utilité"], ["acces", "Accès et composantes"], ["risque", "Sûreté"]];
  const budget = s => AXES.reduce((t, [k]) => t + s["ax_" + k], 0);
  // Quand un même article porte plusieurs fiches, l'invite rappelle les frictions entre domaines.
  const FRICTIONS = { "magie+pegre": "monopoles arcaniques, contrebande de composantes, faux artefacts, enquêtes anti-sorcellerie", "mer+pegre": "ports francs, douanes corrompues, contrebande sous pavillon neutre, corsaires à lettre de marque", "conflit+mer": "blocus, guerre de course, ravitaillement, détroits stratégiques, quarantaines militarisées", "conflit+magie": "armes au coût asymétrique, foyers magiques épuisés, traités de non-prolifération, sanctuaires interdits", "conflit+pegre": "profiteurs de guerre, marché noir du ravitaillement, passeurs de réfugiés", "brut+magie": "coûts de lancement plus rudes, instabilité, rareté des composantes", "brut+pegre": "soins clandestins, dettes de guérison, équipement volé", "brut+conflit": "blessures durables, moral des troupes, retraites plutôt que combats à mort", "brut+mer": "scorbut, rationnement, réparations loin du port", "magie+mer": "vents achetés, marées pactisées, superstitions de bord, cargaisons enchantées" };

  // ---------- données ----------
  const entier = (x, max, min = 0) => Math.max(min, Math.min(max, Math.round(+x) || 0));
  const lignes = x => Array.isArray(x) ? x.map(y => y && typeof y === "object" ? Object.values(y).map(txt).filter(Boolean).join(", ") : txt(y)).filter(Boolean).join("\n") : txt(x);
  // Ne garde que les champs connus : une réponse d'IA ne peut rien ajouter d'autre.
  function element(P, o) {
    const r = {}; o = o && typeof o === "object" ? o : {}; P.champs.forEach(([k, , , long]) => r[k] = long ? lignes(o[k]) : txt(o[k]));
    if (P.suivi === "points") { r.prep = entier(o.prep ?? 3, 12); r.prepUtilise = Math.min(r.prep, entier(o.prepUtilise, 12)); }
    if (P.suivi === "voyage") { r.jour = entier(o.jour ?? 1, 999); r.meteo = entier(o.meteo, METEOS.length - 1); RESERVES.forEach(([k, , max, def]) => r[k] = entier(o[k] ?? def, max)); }
    if (P.suivi === "paliers") r.palier = entier(o.palier, 3);
    if (P.suivi === "axes") AXES.forEach(([k]) => r["ax_" + k] = entier(o["ax_" + k], 2, -2));
    if (P.suivi === "statut") { r.statut = entier(o.statut, 2); r.depuis = txt(o.depuis); }
    if (P.suivi === "usure") { USURES.forEach(([k, , max, def]) => r[k] = entier(o[k] ?? def, max)); r.blessures = (Array.isArray(o.blessures) ? o.blessures : []).map(b => ({ nom: txt(b && b.nom), soignee: !!(b && b.soignee) })).filter(b => b.nom); }
    if (P.suivi === "horloge") { r.pause = o.pause === true; r.coups = (Array.isArray(o.coups) ? o.coups : []).map(c => ({ nom: txt(c && c.nom), niv: entier(c && c.niv, 3) })).filter(c => c.nom); }
    return r;
  }
  const normaliser = (K, s) => Object.fromEntries(K.parties.map(P => [P.id, (Array.isArray(s && s[P.id]) ? s[P.id] : []).map(o => element(P, o))]));
  const rempli = (P, o) => P.champs.some(([k]) => o[k]) || (o.coups || o.blessures || []).length > 0;
  const plein = (K, f) => !!f && K.parties.some(P => f[P.id].some(o => rempli(P, o)));
  const total = q => Math.min(6, q.coups.reduce((s, c) => s + c.niv, 0));
  const nomElt = (P, o) => o.nom || o[P.champs[1][0]] || o[P.champs[0][0]] || "";
  // Une réponse d'IA complète l'élément du même nom et ajoute les autres ; elle n'efface rien et ne touche pas aux suivis en cours.
  function fusionner(K, f, o) {
    const r = normaliser(K, f); let ajouts = 0, modifs = 0;
    K.parties.forEach(P => (Array.isArray(o[P.id]) ? o[P.id] : []).forEach(x => {
      const e = element(P, x), cle = P.champs[0][0]; if (!e[cle]) return;
      const a = r[P.id].find(y => sansAccent(y[cle]) === sansAccent(e[cle]));
      if (a) { modifs++; P.champs.forEach(([k]) => { if (e[k]) a[k] = e[k]; }); return; }
      if (P.suivi === "horloge") { e.coups = []; e.pause = false; } if (P.suivi === "points") e.prepUtilise = 0; if (P.suivi === "paliers") e.palier = 0; if (P.suivi === "statut") { e.statut = 0; e.depuis = ""; } if (P.suivi === "usure") e.blessures = [];
      ajouts++; r[P.id].push(e);
    }));
    return { f: r, ajouts, modifs };
  }
  function anglesMorts(K, f) {
    const r = []; K.parties.forEach((P, i) => f[P.id].forEach(o => { if (rempli(P, o)) K.angles[P.id](o).filter(Boolean).forEach(t => r.push({ i, nom: nomElt(P, o), t })); }));
    return r.concat(K.global ? K.global(f) : []);
  }
  const CACHE = {}, chemin = (k, id) => `secrets/${uid}~${k}~${id}`;
  async function charger(k, id, frais) {
    const c = chemin(k, id); if (!frais && CACHE[c] !== undefined) return CACHE[c];
    const d = await db.doc(c).get(), x = d.exists ? d.data() : null; return CACHE[c] = x && x.fiche ? normaliser(KITS[k], x.fiche) : null;
  }
  async function garder(k, id, f, msg) {
    const c = chemin(k, id), ok = await sauver(() => db.doc(c).set({ univers: uid, villePour: id, fiche: f, maj: Date.now() }), msg);
    if (ok) CACHE[c] = f; return ok;
  }

  // ---------- invite pour Claude ou Gemini ----------
  async function invite(k, id, nom, f, i, media) {
    const K = KITS[k], P = K.parties[i], liees = {}, frictions = [];
    if (id) {
      try { const v = await LC_VILLE.charger(id); if (v) liees["Ville"] = { eau: v.eau, magie: v.magie, quartiers: v.quartiers, factions: v.factions, ombre: v.ombre }; } catch (e) {}
      for (const x of Object.keys(KITS)) if (x !== k) { try { const y = await charger(x, id); if (plein(KITS[x], y)) { liees[KITS[x].titre] = y; frictions.push(`${K.titre} et ${KITS[x].titre} : ${FRICTIONS[[k, x].sort().join("+")]}.`); } } catch (e) {} }
    }
    const un = Object.fromEntries(P.champs.map(([c, a, b, long]) => [c, long ? [`${a} : ${b}`] : `${a} : ${b}`]));
    if (P.suivi === "points") un.prep = 3; if (P.suivi === "voyage") RESERVES.forEach(([c, , , def]) => un[c] = def); if (P.suivi === "axes") AXES.forEach(([c]) => un["ax_" + c] = 0);
    const deja = Object.fromEntries(K.parties.filter(x => f[x.id].some(o => rempli(x, o))).map(x => [x.id, f[x.id]]));
    return [K.role + (K.systeme ? "" : " Reste indépendant de tout système de règles.") + " Aucun deus ex machina.", V.contexte().trim(), `Sujet : ${nom}.${id && ART[id].resume ? " " + ART[id].resume : ""}`,
      ...Object.entries(liees).map(([t, y]) => `Fiche liée, ${t} (reste cohérent avec elle) :\n${JSON.stringify(y)}`),
      frictions.length ? `Frictions à exploiter si elles servent le sujet :\n${frictions.map(x => "- " + x).join("\n")}` : "",
      Object.keys(deja).length ? `Déjà établi, à respecter et à mettre à jour plutôt qu'à réécrire (garde les mêmes noms) :\n${JSON.stringify(deja)}` : "",
      `Travail demandé : ${P.titre}, et rien d'autre.\nRègle : ${P.regle}\nÉcris ${MEDIAS.find(m => m[0] === media)[2]}. ${V.langue()}`,
      `Réponds avec un objet JSON valide ayant exactement cette forme (répète l'élément de la liste au besoin) :\n${JSON.stringify({ [P.id]: [un] }, null, 1)}`,
      "Après le JSON, signale en deux à quatre lignes, sans accolades, tes hypothèses et les angles morts (financement et vivres, preuves manquantes, coût sans conséquence, fracture oubliée)."].filter(Boolean).join("\n\n");
  }

  // ---------- suivis en partie ----------
  // changer(fn) applique fn à l'élément, enregistre et redessine ; null = affichage seul.
  const mini = (p, text, fn, off) => { const b = el("button", { class: "btn mini", type: "button", text }, p); b.disabled = !!off; b.onclick = fn; return b; };
  function segments(p, n, max, lab) { const s = el("div", { class: "lc-segments", role: "img", "aria-label": `${tr(lab)} ${n}/${max}` }, p); for (let i = 0; i < max; i++) el("i", { class: i < n ? "plein" : "" }, s); }
  function compteur(p, lab, val, texte, min, max, poser, bas) {
    const l = el("div", { class: "lc-reserve" + (bas ? " bas" : "") }, p); el("span", { text: lab }, l);
    if (poser) mini(l, "−", () => poser(-1), val <= min).setAttribute("aria-label", tr(lab) + " −");
    el("b", { text: texte }, l); if (poser) mini(l, "+", () => poser(1), val >= max).setAttribute("aria-label", tr(lab) + " +");
  }
  function horloge(p, q, changer) {
    const t = total(q), z = el("div", { class: "lc-horloge" + (q.pause ? " pause" : t >= 6 ? " plein" : "") }, p), h = el("div", { class: "lc-horloge-tete" }, z);
    segments(h, t, 6, "Pression"); el("b", { text: `${t}/6` }, h); if (q.pause) el("span", { class: "aide", text: "En pause, hors de la ville" }, h);
    if (t >= 6 && !q.pause) el("p", { class: "lc-riposte", text: "Riposte déclenchée." }, z);
    if (!changer) return;
    q.coups.forEach((c, i) => {
      const l = el("div", { class: "lc-coup" }, z), meme = e => e.coups[i] && e.coups[i].nom === c.nom; el("span", { "data-brut": "", text: c.nom }, l);
      const x = el("select", { "aria-label": tr("Découverte du coup") + " : " + c.nom }, l); NIVEAUX.forEach((n, j) => { const o = el("option", { value: j, text: n }, x); if (j === c.niv) o.selected = true; });
      x.onchange = () => changer(e => { if (meme(e)) e.coups[i].niv = +x.value; });
      mini(l, "×", async () => { if (await LC_UI.confirmer("Ce coup sortira du dossier et la pression baissera d'autant.", { titre: "Retirer ce coup ?", oui: "Retirer", danger: true })) changer(e => { if (meme(e)) e.coups.splice(i, 1); }); }).setAttribute("aria-label", tr("Retirer") + " " + c.nom);
    });
    const b = el("div", { class: "barre" }, z);
    mini(b, "+ Coup", async () => { const n = txt(await LC_UI.demander("Il commence « non découvert » : la pression ne bouge pas encore.", "", { titre: "Quel coup ?", oui: "Ajouter" })); if (n) changer(e => { e.coups.push({ nom: n, niv: 0 }); }); });
    mini(b, q.pause ? "Retour en ville" : "Quitter la ville (pause)", () => changer(e => { e.pause = !q.pause; }));
  }
  function points(p, c, changer) {
    const l = el("div", { class: "barre" }, p); el("span", { text: `${tr("Points de préparation")} : ${c.prep - c.prepUtilise}/${c.prep}` }, l); if (!changer) return;
    mini(l, "Dépenser 1", () => changer(e => { e.prepUtilise = Math.min(e.prep, c.prepUtilise + 1); }), c.prepUtilise >= c.prep);
    if (c.prepUtilise) mini(l, "Reprendre 1", () => changer(e => { e.prepUtilise = Math.max(0, c.prepUtilise - 1); }));
  }
  function voyage(p, t, changer) {
    const z = el("div", { class: "lc-horloge" }, p), h = el("div", { class: "lc-horloge-tete" }, z); el("b", { text: `${tr("Jour")} ${t.jour}` }, h);
    if (!changer) el("span", { text: METEOS[t.meteo] }, h);
    else {
      const s = el("select", { "aria-label": "Météo" }, h); METEOS.forEach((m, j) => { const o = el("option", { value: j, text: m }, s); if (j === t.meteo) o.selected = true; }); s.onchange = () => changer(e => { e.meteo = +s.value; });
      mini(h, "Jour suivant", () => changer(e => { e.jour = Math.min(999, t.jour + 1); e.eau = Math.max(0, e.eau - 1); e.vivres = Math.max(0, e.vivres - 1); }));
      el("p", { class: "aide", text: "« Jour suivant » retire un jour d'eau et de vivres. Pour la météo, lance un d6 : 1-2 elle empire, 3-4 elle tient, 5-6 elle s'améliore." }, z);
    }
    const g = el("div", { class: "lc-reserves" }, z);
    RESERVES.forEach(([k, lab, max]) => compteur(g, lab, t[k], max === 10 ? `${t[k]}/10` : String(t[k]), 0, max, changer && (n => changer(e => { e[k] = entier(e[k] + n, max); })), t[k] <= 2));
  }
  function paliers(p, f, changer) {
    const z = el("div", { class: "lc-horloge" + (f.palier === 3 ? " plein" : "") }, p), h = el("div", { class: "lc-horloge-tete" }, z); segments(h, f.palier + 1, 4, "Palier"); el("b", { text: PALIERS[f.palier] }, h);
    const d = f["d" + (f.palier + 1)]; if (d) { const x = el("p", { class: "lc-ville-domino" }, z); el("b", { text: "Monte si" }, x); el("span", { class: "corps", html: enLigne(d) }, x); }
    if (!changer) return; const b = el("div", { class: "barre" }, z);
    if (f.palier < 3) mini(b, "Le déclencheur s'est produit", () => changer(e => { e.palier = f.palier + 1; }));
    if (f.palier) mini(b, "Redescendre d'un palier", () => changer(e => { e.palier = f.palier - 1; }));
  }
  const signe = n => n > 0 ? "+" + n : n < 0 ? "−" + -n : "0";
  function axes(p, s, changer, edition) {
    const t = budget(s), z = el("div", { class: "lc-horloge" }, p), h = el("div", { class: "lc-horloge-tete" }, z);
    el("b", { text: `${tr("Budget")} : ${signe(t)}` }, h); el("span", { class: t > 0 ? "lc-riposte" : "aide", text: t > 0 ? "Trop fort : compense sur un autre axe" : "Équilibré" }, h);
    if (edition) el("p", { class: "aide", text: "De −2 à +2 par axe. Un + rend le sort plus fort, plus accessible ou plus sûr. La somme ne doit pas dépasser 0." }, z);
    const g = el("div", { class: "lc-reserves" }, z); AXES.forEach(([k, lab]) => { const c = "ax_" + k; if (edition || s[c]) compteur(g, lab, s[c], signe(s[c]), -2, 2, edition && (n => changer(e => { e[c] = entier(e[c] + n, 2, -2); }))); });
  }
  const dateCourte = () => new Date().toLocaleDateString(LOC(), { day: "numeric", month: "short", year: "numeric" });
  // Le jour du changement reste affiché : une règle ne change jamais en silence.
  function statut(p, x, changer) {
    const l = el("div", { class: "lc-horloge-tete lc-horloge" }, p);
    if (changer) { const s = el("select", { "aria-label": "Statut de la règle" }, l); STATUTS.forEach((t, j) => { const o = el("option", { value: j, text: t }, s); if (j === x.statut) o.selected = true; }); s.onchange = () => changer(e => { e.statut = +s.value; e.depuis = dateCourte(); }); }
    else el("b", { text: STATUTS[x.statut] }, l);
    if (x.depuis) { const d = el("span", { class: "aide" }, l); el("span", { text: "Depuis le" }, d); el("span", { "data-brut": "", text: " " + x.depuis }, d); }
  }
  function usure(p, o, changer) {
    const z = el("div", { class: "lc-horloge" }, p), g = el("div", { class: "lc-reserves" }, z);
    USURES.forEach(([k, lab, max]) => compteur(g, lab, o[k], k === "epuisement" ? `${o[k]}/6` : String(o[k]), 0, max, changer && (n => changer(e => { e[k] = entier(e[k] + n, max); })), k === "epuisement" ? o[k] >= 3 : o[k] <= 1));
    o.blessures.forEach((b, i) => {
      const l = el("div", { class: "lc-coup" }, z), meme = e => e.blessures[i] && e.blessures[i].nom === b.nom; el("span", { "data-brut": "", class: b.soignee ? "lc-soignee" : "", text: b.nom }, l); if (!changer) return;
      mini(l, b.soignee ? "Rouvrir" : "Soignée", () => changer(e => { if (meme(e)) e.blessures[i].soignee = !b.soignee; }));
      mini(l, "×", async () => { if (await LC_UI.confirmer("Elle disparaîtra du registre. Pour garder la trace, choisis plutôt « Soignée ».", { titre: "Retirer cette blessure ?", oui: "Retirer", danger: true })) changer(e => { if (meme(e)) e.blessures.splice(i, 1); }); }).setAttribute("aria-label", tr("Retirer") + " " + b.nom);
    });
    if (changer) mini(el("div", { class: "barre" }, z), "+ Blessure", async () => { const n = txt(await LC_UI.demander("La blessure et son effet en jeu.", "", { titre: "Quelle blessure ?", oui: "Ajouter", placeholder: tr("Ex. : genou fendu, Speed réduite de 10 ft") })); if (n) changer(e => { e.blessures.push({ nom: n, soignee: false }); }); });
  }
  const rappel = f => [["Règles actives", 1], ["Règles optionnelles", 2]].map(([t, n]) => { const l = f.regles.filter(x => x.statut === n && x.nom); return l.length ? `${tr(t)}\n${l.map(x => `- ${x.nom}${x.regle ? " : " + x.regle : ""}`).join("\n")}` : ""; }).filter(Boolean).join("\n\n");
  const SUIVIS = { horloge, points, voyage, paliers, axes, statut, usure };

  // ---------- affichage dans l'article ----------
  const enListe = t => { const l = t.split("\n").map(x => x.trim().replace(/^[-*]\s+/, "")).filter(Boolean); return l.length > 1 ? l.map(x => "- " + x).join("\n") : t; };
  const ouverts = new Set(Object.values(KITS).flatMap(K => K.parties.filter(P => P.ouvert).map(P => P.id)));
  function dessiner(z, k, id, f) {
    const K = KITS[k]; z.innerHTML = ""; z.className = "notes-mj lc-ville"; const h = el("h3", {}, z); [K.ic + " ", K.titre, " · ", "MJ seulement"].forEach(t => el("span", { text: t }, h));
    let occupe = false;
    const pour = (P, i) => peutEcrire ? async fn => {
      if (occupe) return; occupe = true;
      // On relit la fiche avant d'écrire : une modification faite sur un autre appareil n'est pas écrasée.
      try { const g = await charger(k, id, true), e = g && g[P.id][i]; if (e && nomElt(P, e) === nomElt(P, f[P.id][i])) { fn(e); await garder(k, id, g, "Enregistré"); } if (z.isConnected && g) dessiner(z, k, id, g); }
      catch (e) { etat("La fiche n'a pas pu être lue.", true); }
      occupe = false;
    } : null;
    K.ordre.forEach(n => {
      const P = K.parties[n], l = f[P.id]; if (!l.some(o => rempli(P, o))) return;
      const d = el("details", { class: "lc-ville-bloc", open: ouverts.has(P.id) }, z); d.ontoggle = () => { if (d.isConnected) d.open ? ouverts.add(P.id) : ouverts.delete(P.id); };
      el("b", { text: P.suivi === "horloge" ? "Horloge de pression" : P.titre }, el("summary", {}, d));
      l.forEach((o, i) => {
        if (!rempli(P, o)) return; el("h4", { "data-brut": "", text: nomElt(P, o) }, d);
        if (P.suivi) SUIVIS[P.suivi](d, o, pour(P, i));
        const ul = el("ul", {}, d); P.champs.forEach(([c, lab, , long]) => { if (!o[c] || c === "nom") return; const li = el("li", {}, ul); el("b", { text: lab }, li); el("div", { class: "corps", html: md(long ? enListe(o[c]) : o[c]) }, li); });
      });
    });
    if (!peutEcrire) return; const b = el("div", { class: "barre" }, z); mini(b, "Modifier", () => ouvrir(k, id));
    if (k === "brut" && rappel(f)) mini(b, "Copier le rappel pour les joueurs", () => V.copier(rappel(f), z, "Rappel copié : règles actives et optionnelles."));
  }
  function section(id, parent) {
    if (!db || !voirSecrets() || !ART[id]) return;
    Object.entries(KITS).forEach(async ([k, K]) => { if (!K.cats.includes(ART[id].cat)) return; const z = el("div", {}, parent); let f; try { f = await charger(k, id); } catch (e) { return; } if (z.isConnected && plein(K, f)) dessiner(z, k, id, f); });
  }
  function boutons(p, a) { Object.entries(KITS).forEach(([k, K]) => { if (K.cats.includes(a.cat)) el("button", { class: "btn ecriture", type: "button", text: `${K.ic} ${K.titre}` }, p).onclick = () => ouvrir(k, a.id); }); }
  // Sans article : on demande un nom, on réutilise l'article qui le porte déjà ou on le crée à l'enregistrement.
  async function nouveau(k) {
    const K = KITS[k]; if (!peutEcrire || !db) return;
    const nom = txt(await LC_UI.demander("Si l'article existe, la fiche s'y ajoute. Sinon il sera créé avec ce nom, visible des joueurs. La fiche reste privée.", "", { titre: "Pour quel article ?", oui: "Continuer" })); if (!nom) return;
    const id = trouverArticle(nom);
    if (id && !K.cats.includes(ART[id].cat)) { LC_UI.toast("Cet atelier ne s'attache pas à cette catégorie d'article.", { erreur: true }); return; }
    ouvrir(k, id, nom);
  }

  // ---------- atelier ----------
  async function ouvrir(k, id, nom) {
    const K = KITS[k]; id = id || null; if (id && ART[id]) nom = ART[id].nom;
    if (!K || !peutEcrire || !db || !nom || (id && !ART[id]) || document.querySelector(".lc-ville-fond")) return;
    let garde = null; if (id) { try { garde = await charger(k, id, true); } catch (e) { etat("La fiche n'a pas pu être lue.", true); return; } }
    const univ = uid, cle = `lorecraft-atelier-${k}-${uid}-${id || "nouveau-" + slug(nom)}`, br = lire(cle, null); let f = normaliser(K, br || garde), page = 0, media = lire("lorecraft-atelier-media", "mj"), minuteur = 0, change = !!br;
    if (!MEDIAS.some(m => m[0] === media)) media = "mj";
    const noter = () => { change = true; clearTimeout(minuteur); minuteur = setTimeout(() => ecrire(cle, f), 300); };
    const avant = document.activeElement, fond = el("div", { class: "lc-ville-fond" }, document.body), d = el("div", { class: "lc-ville-atelier", role: "dialog", "aria-modal": "true", "aria-label": K.titre }, fond);
    const retirer = () => { clearTimeout(minuteur); document.removeEventListener("keydown", clavier); fond.remove(); };
    const fermer = () => { if (change) ecrire(cle, f); retirer(); if (avant && avant.focus) avant.focus(); };
    const clavier = ev => { if (ev.key === "Escape" && !document.querySelector(".lc-dialogue-fond")) fermer(); }; document.addEventListener("keydown", clavier);
    const tete = el("div", { class: "lc-ville-tete" }, d), h = el("h2", { tabindex: "-1" }, tete); el("span", { text: K.ic + " " }, h); el("span", { text: K.titre }, h); el("span", { "data-brut": "", text: " · " + nom }, h);
    el("button", { class: "btn", type: "button", text: "Fermer", title: "Ton brouillon reste sur cet appareil" }, tete).onclick = fermer;
    const nav = el("div", { class: "lc-ville-pas", role: "group", "aria-label": "Sections" }, d), c = el("div", { class: "lc-ville-page" }, d), pied = el("div", { class: "lc-ville-pied" }, d);
    [...K.parties.map(P => P.titre), "Angles morts"].forEach((t, i) => { el("button", { type: "button", text: t }, nav).onclick = () => aller(i); });
    const g = el("button", { class: "btn or", type: "button", text: "Enregistrer la fiche" }, pied);
    g.onclick = async () => {
      if (uid !== univ) { etat("Tu as changé d'univers : rouvre l'atelier.", true); return; }
      const net = Object.fromEntries(K.parties.map(P => [P.id, f[P.id].filter(o => rempli(P, o))])), cible = id || V.idLibre(nom);
      if (!id && !plein(K, net)) { LC_UI.toast("Écris au moins un champ avant d'enregistrer.", { erreur: true }); return; }
      // Un nouvel article n'est créé qu'une fois la fiche privée bien enregistrée.
      g.disabled = true; let ok = await garder(k, cible, net, "Fiche enregistrée");
      if (ok && !id) { const a = { nom, cat: [].concat(K.cat, "lieux").find(x => CATS[x]) || catIds[0], trad: "", resume: "", corps: "", tags: [], champs: {} }; ok = await sauver(() => db.collection(CH("articles")).doc(cible).set(a), "Fiche enregistrée"); if (ok) { ART[cible] = { id: cible, ...a }; noterModif(cible, nom, "créé"); } }
      g.disabled = false; if (!ok) return;
      retirer(); try { localStorage.removeItem(cle); } catch (e) {}
      if (location.hash === "#a-" + cible) afficherWiki(); else location.hash = "#a-" + cible;
    };
    function aller(i) { page = i; dessinerPage(); c.scrollTop = 0; h.focus({ preventScroll: true }); const b = nav.children[i]; nav.scrollLeft = b.offsetLeft - nav.clientWidth / 2 + b.offsetWidth / 2; }
    function dessinerPage() {
      const haut = c.scrollTop; c.innerHTML = ""; [...nav.children].forEach((b, i) => { if (i === page) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
      if (page === K.parties.length) {
        const l = anglesMorts(K, f); el("h3", { text: "Angles morts" }, c); el("p", { class: "aide", text: l.length ? "Rien n'est bloquant : tu peux enregistrer et compléter plus tard." : "Aucun trou repéré dans ce qui est écrit." }, c);
        const ul = el("ul", { class: "lc-ville-alertes" }, c); l.forEach(x => { const li = el("li", {}, ul), b = el("button", { class: "btn mini", type: "button" }, li); el("span", { text: K.parties[x.i].titre }, b); if (x.nom) el("span", { "data-brut": "", text: " · " + x.nom.slice(0, 40) }, b); b.onclick = () => aller(x.i); el("span", { text: x.t }, li); });
        return;
      }
      const P = K.parties[page], redessiner = () => { noter(); dessinerPage(); };
      el("h3", { text: P.titre }, c); el("p", { class: "aide", text: P.aide }, c);
      const ia = el("details", { class: "lc-ville-rappel" }, c); el("summary", { text: "Avec Claude ou Gemini" }, ia); const fo = el("div", { class: "formulaire" }, ia);
      const lm = el("label", {}, fo); el("span", { text: "Pour qui ?" }, lm); const sm = el("select", {}, lm); MEDIAS.forEach(([m, t]) => { const o = el("option", { value: m, text: t }, sm); if (m === media) o.selected = true; }); sm.onchange = () => { media = sm.value; ecrire("lorecraft-atelier-media", media); };
      el("button", { class: "btn", type: "button", text: "📋 Copier l'invite de cette section" }, fo).onclick = async () => V.copier(await invite(k, id, nom, f, page, media), ia);
      const lr = el("label", {}, fo); el("span", { text: "Réponse de l'IA" }, lr); const r = el("textarea", { rows: 4, placeholder: "Colle ici toute la réponse" }, lr);
      el("button", { class: "btn or", type: "button", text: "Ajouter à la fiche" }, fo).onclick = () => {
        const o = V.lireObjet(r.value), x = o && fusionner(K, f, o); if (!x || !(x.ajouts + x.modifs)) { LC_UI.toast("Réponse illisible : il faut tout le bloc entre { et }.", { erreur: true }); return; }
        f = x.f; redessiner(); LC_UI.toast(`${tr("Ajouts")} : ${x.ajouts} · ${tr("Mises à jour")} : ${x.modifs}`);
      };
      f[P.id].forEach((o, i) => {
        const s = el("fieldset", { class: "formulaire" }, c); el("legend", { text: `${tr(P.un)} ${i + 1}` }, s);
        P.champs.forEach(([x, lab, aide, long]) => { const l = el("label", {}, s); el("span", { text: lab }, l); const n = x === "nom" || x === "structure" ? el("input", { type: "text", placeholder: aide }, l) : el("textarea", { rows: long ? 4 : 2, placeholder: aide }, l); n.value = o[x]; n.oninput = () => { o[x] = n.value.trim(); noter(); }; });
        const changer = fn => { fn(o); redessiner(); };
        if (P.suivi === "points") { const l = el("label", {}, s); el("span", { text: "Réserve de points de préparation" }, l); const n = el("input", { type: "number", min: 0, max: 12, inputmode: "numeric" }, l); n.value = o.prep; n.onchange = () => changer(e => { e.prep = entier(n.value, 12); e.prepUtilise = Math.min(e.prep, e.prepUtilise); }); }
        if (P.suivi) SUIVIS[P.suivi](s, o, changer, true);
        el("button", { class: "btn mini danger", type: "button", text: "Retirer" }, s).onclick = async () => { if (rempli(P, o) && !(await LC_UI.confirmer("Elle disparaîtra quand tu enregistreras.", { titre: "Retirer cette fiche ?", oui: "Retirer", danger: true }))) return; f[P.id].splice(f[P.id].indexOf(o), 1); redessiner(); };
      });
      const aj = el("button", { class: "btn lc-atelier-ajout", type: "button" }, c); el("span", { text: "+" }, aj); el("span", { text: P.un }, aj); aj.onclick = () => { f[P.id].push(element(P, {})); redessiner(); const x = c.querySelectorAll("fieldset"); x[x.length - 1].scrollIntoView({ block: "start" }); };
      c.scrollTop = haut;
    }
    dessinerPage(); h.focus();
    if (br) LC_UI.toast("Brouillon repris.", { action: "Repartir à zéro", onAction: () => { if (!fond.isConnected) return; clearTimeout(minuteur); f = normaliser(K, garde); change = false; try { localStorage.removeItem(cle); } catch (e) {} aller(0); } });
  }

  // ---------- anglais ----------
  Object.assign(DICT_EN, {
    "Ateliers": "Workshops", "🏙 Ville": "🏙 City", "🗝 Pègre": "🗝 Underworld", "⚓ Mer et voyages": "⚓ Sea and voyages", "⚔ Conflit": "⚔ Conflict", "✨ Magie": "✨ Magic", "Nouvelle ville": "New city", "Atelier : pègre": "Workshop: underworld", "Atelier : mer et voyages": "Workshop: sea and voyages", "Atelier : conflit": "Workshop: conflict", "Atelier : magie": "Workshop: magic", "Des fiches guidées, à la main ou avec Claude ou Gemini. Tes secrets restent privés.": "Guided sheets, by hand or with Claude or Gemini. Your secrets stay private.",
    "MJ seulement": "GM only", "Enregistrer la fiche": "Save sheet", "Fiche enregistrée": "Sheet saved", "Pour quel article ?": "For which article?", "Continuer": "Continue", "Sections": "Sections", "Angles morts": "Blind spots", "Pour qui ?": "For whom?", "Maître de jeu": "Game master", "Romancier": "Novelist", "Concepteur de jeu": "Game designer", "📋 Copier l'invite de cette section": "📋 Copy this section's prompt", "Ajouter à la fiche": "Add to the sheet", "Ajouts": "Added", "Mises à jour": "Updated", "Aucun trou repéré dans ce qui est écrit.": "No gaps found in what's written.",
    "Pègre": "Underworld", "Marché noir": "Black market", "Filière": "Trade", "Interdit, taxe ou couvre-feu": "Ban, tax or curfew", "Ce qu'on vend quand même": "What gets sold anyway", "Façade légale": "Legal front", "Acteur respectable qui en profite": "Respectable figure who profits",
    "Organisations": "Organizations", "Organisation": "Organization", "Structure": "Structure", "Règle de commandement": "Command rule", "Règle de recrutement": "Recruitment rule", "Règle de sortie": "Exit rule", "4 ou 5 contacts clés": "4 or 5 key contacts", "Représailles indirectes": "Indirect retaliation",
    "Casses": "Heists", "Casse": "Heist", "Nom du coup": "Job name", "Cible et obstacles": "Target and obstacles", "Préparations possibles": "Possible preparations", "Complications sur un échec": "Complications on a failure", "Arnaque ou trahison": "Con or betrayal", "Indices préalables": "Earlier clues", "Réserve de points de préparation": "Preparation point pool", "Points de préparation": "Preparation points", "Dépenser 1": "Spend 1", "Reprendre 1": "Take back 1",
    "Horloge": "Clock", "Horloge de pression": "Pressure clock", "Pression": "Pressure", "Équipe": "Crew", "Enquêteur": "Investigator", "Preuves en main": "Evidence in hand", "Riposte à 6/6": "Response at 6/6", "Signes avant la riposte": "Signs before the response", "Riposte déclenchée.": "Response triggered.", "En pause, hors de la ville": "Paused, out of town", "+ Coup": "+ Job", "Quitter la ville (pause)": "Leave town (pause)", "Retour en ville": "Back in town", "Découverte du coup": "Job discovery", "Non découvert": "Undiscovered", "+1 discret": "+1 quiet", "+2 bruyant": "+2 loud", "+3 preuve grave": "+3 serious evidence",
    "Mer et voyages": "Sea and voyages", "Mers et routes": "Seas and routes", "Mer ou route": "Sea or route", "Vents et courants": "Winds and currents", "Dangers et goulets": "Hazards and chokepoints", "Ce que ça crée": "What it creates", "Superstition locale": "Local superstition", "Navires": "Ships", "Navire": "Ship", "Silhouette et rôle": "Silhouette and role", "Contraintes": "Constraints", "3 à 5 figures de l'équipage": "3 to 5 crew figures", "Loyauté": "Loyalty",
    "Traversées": "Crossings", "Traversée": "Crossing", "Nom de la traversée": "Crossing name", "Navire et trajet": "Ship and route", "Choix concrets": "Concrete choices", "Si ça tourne mal": "If it goes wrong", "Rencontre": "Encounter", "Enjeux": "Stakes", "Si on observe": "If they watch", "Si on négocie": "If they negotiate", "Si on fuit": "If they flee", "Si on combat": "If they fight", "Escales": "Ports of call", "Escale": "Port of call", "Port ou escale": "Port", "Besoin immédiat": "Immediate need", "Prix et délai": "Price and delay", "Accroc": "Snag", "Contact sur le quai": "Dockside contact",
    "Vent favorable": "Fair wind", "Accalmie": "Lull", "Courant contraire": "Contrary current", "Grain": "Squall", "Tempête": "Storm", "Jour": "Day", "Jour suivant": "Next day", "Météo": "Weather", "Eau douce (jours)": "Fresh water (days)", "Vivres (jours)": "Food (days)", "Moral": "Morale", "Coque et gréement": "Hull and rigging", "« Jour suivant » retire un jour d'eau et de vivres. Pour la météo, lance un d6 : 1-2 elle empire, 3-4 elle tient, 5-6 elle s'améliore.": "“Next day” removes one day of water and food. For the weather, roll a d6: 1-2 worsens, 3-4 holds, 5-6 improves.",
    "💀 Réalité brute": "💀 Grim rules", "Réalité brute": "Grim rules", "Atelier : réalité brute": "Workshop: grim rules", "Règles de table": "House rules", "Règle": "Rule", "Nom de la règle": "Rule name", "Domaine": "Domain", "La règle": "The rule", "Effet sur l'équilibre 5e": "Effect on 5e balance", "Comment compenser": "How to compensate", "Exception ou simplification": "Exception or simpler version", "Registre": "Ledger", "Personnage": "Character", "Équipement à réparer": "Gear to repair", "Moral et peurs": "Morale and fears", "Pour guérir": "To heal", "Désactivée": "Off", "Active": "Active", "Optionnelle": "Optional", "Statut de la règle": "Rule status", "Depuis le": "Since", "Rations (jours)": "Rations (days)", "Torches ou lumière": "Torches or light", "+ Blessure": "+ Injury", "Soignée": "Healed", "Rouvrir": "Reopen", "Copier le rappel pour les joueurs": "Copy the reminder for players", "Règles actives": "Active rules", "Règles optionnelles": "Optional rules",
    "Conflit": "Conflict", "Racines": "Roots", "Ligne de faille": "Fault line", "Enjeu": "Stake", "Cause concrète": "Concrete cause", "Ce que chaque camp perd s'il cède": "What each side loses by yielding", "Asymétrie": "Asymmetry", "Qui profite du statu quo": "Who profits from the status quo", "Camps": "Sides", "Camp": "Side", "Objectif déclaré": "Stated goal", "Objectif réel": "Real goal", "Argent et ravitaillement": "Money and supply", "Vulnérabilité critique": "Critical weakness", "Fractures internes": "Internal fractures",
    "Escalade": "Escalation", "Front": "Front", "Palier": "Stage", "Monte si": "Escalates if", "Le déclencheur s'est produit": "The trigger happened", "Redescendre d'un palier": "Step back down", "Friction froide": "Cold friction", "Incidents par procuration": "Proxy incidents", "Rupture ouverte": "Open rupture", "Point de bascule": "Tipping point", "1. Friction froide": "1. Cold friction", "2. Incidents par procuration": "2. Proxy incidents", "3. Rupture ouverte": "3. Open rupture", "4. Point de bascule": "4. Tipping point", "Déclencheur vers le palier 2": "Trigger to stage 2", "Déclencheur vers le palier 3": "Trigger to stage 3", "Déclencheur vers le palier 4": "Trigger to stage 4",
    "Retombées": "Fallout", "Retombée": "Fallout", "Action": "Action", "Trace mesurable": "Measurable trace", "Qui en profite": "Who profits", "Piste de scénario": "Adventure hook",
    "Sources et coûts": "Sources and costs", "Nom de la magie": "Name of the magic", "Image sensorielle": "Sensory image", "Émotion et mystère": "Emotion and mystery", "Source": "Source", "Coût": "Cost", "Limites strictes": "Hard limits", "Contrecoup": "Backlash", "Société": "Society", "Effet sur le monde": "Effect on the world", "Sujet": "Subject", "Qui y a accès": "Who has access", "Ce qui change au quotidien": "What changes in daily life", "Ceux qui n'en ont pas": "Those without it", "Qui la régule": "Who regulates it", "Qui la pratique en cachette": "Who practices it in secret", "En guerre": "At war", "Ce que l'usage abîme": "What its use damages",
    "Sort": "Spell", "Nom du sort": "Spell name", "Intention": "Intent", "1. Préparation et source": "1. Preparation and source", "2. Manifestation": "2. Manifestation", "3. Effet et trace": "3. Effect and trace", "Coût narratif": "Narrative cost", "Budget": "Budget", "Équilibré": "Balanced", "Trop fort : compense sur un autre axe": "Too strong: offset it on another axis", "Portée": "Range", "Durée": "Duration", "Zone": "Area", "Puissance": "Power", "Utilité": "Utility", "Accès et composantes": "Access and components", "Sûreté": "Safety", "De −2 à +2 par axe. Un + rend le sort plus fort, plus accessible ou plus sûr. La somme ne doit pas dépasser 0.": "From −2 to +2 per axis. A + makes the spell stronger, easier to access or safer. The sum should not exceed 0."
  });
  window.LC_ATELIERS = { ouvrir, nouveau, section, boutons, liste: Object.entries(KITS).map(([k, K]) => [k, K.ic, K.titre]), _test: { KITS, normaliser, fusionner, total, budget, anglesMorts, invite } };
  // Si l'article s'est affiché avant le chargement de ce fichier, on le redessine avec ses fiches et ses boutons.
  if (charge.articles && courant.vue === "wiki" && courant.article && !document.querySelector("#page form.formulaire")) afficherWiki();
})();
