// Lorecraft : analyse d'une séance enregistrée avec l'API Claude.
// Appelée par le MJ connecté. Lit la transcription et l'état de la campagne, puis enregistre
// un rapport (résumé, propositions de mise à jour, alertes d'écarts) dans le document de la séance.
// Rien n'est appliqué automatiquement : le MJ valide chaque proposition dans l'app.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const MODELE = Deno.env.get("LORECRAFT_MODELE") || "claude-sonnet-5-5";

const OUTIL = {
  name: "rapport_seance",
  description: "Rapport de séance de jeu de rôle pour le MJ, à valider par lui.",
  input_schema: {
    type: "object",
    properties: {
      resume: { type: "string", description: "Résumé de la séance en français, 120 à 300 mots, markdown léger." },
      journal: { type: "array", items: { type: "string" }, description: "Entrées courtes et chronologiques pour le journal de campagne (événements marquants)." },
      propositions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["journal", "quete", "inventaire_objet", "inventaire_pieces", "renommee", "note_campagne", "memoire", "pnj", "autre"] },
            description: { type: "string", description: "Ce qu'il faudrait mettre à jour, en une phrase." },
            details: { type: "object", description: "quete: {queteId, etat: ouverte|cours|resolue|abandon} ; inventaire_objet: {nom, qte, action: ajout|retrait} ; inventaire_pieces: {pp, po, pe, pa, pc} (variations, négatives pour une dépense) ; renommee: {pjId ou 'groupe', factionId, delta} ; note_campagne: {texte} ; journal: {texte} ; memoire: {pjId ou 'groupe', quoi: personnage|joueur, texte} ; pnj: {pnjId?, nom, note}" },
            extrait: { type: "string", description: "Courte citation de la transcription qui justifie la proposition." },
            confiance: { type: "string", enum: ["haute", "moyenne", "basse"] }
          },
          required: ["type", "description", "confiance"]
        }
      },
      lore: {
        type: "array",
        description: "Progression de l'histoire et du lore établie pendant la séance (faits narrés par le MJ ou découverts en jeu). Pas les théories des joueurs, pas les blagues.",
        items: {
          type: "object",
          properties: {
            texte: { type: "string", description: "Le fait, en une ou deux phrases." },
            categorie: { type: "string", enum: ["histoire", "lore", "personnage", "lieu", "faction", "objet"] },
            extrait: { type: "string" }
          },
          required: ["texte", "categorie"]
        }
      },
      hors_jeu: {
        type: "array",
        description: "Passages écartés de l'analyse : discussions hors partie, méta, blagues sans effet en jeu. Un passage par bloc, court.",
        items: {
          type: "object",
          properties: {
            debut: { type: "string", description: "Heure HH:MM du début du passage." },
            fin: { type: "string", description: "Heure HH:MM de la fin du passage." },
            nature: { type: "string", enum: ["hors_sujet", "meta", "blague", "pause"] },
            resume: { type: "string", description: "Quelques mots, sans détails personnels." }
          },
          required: ["nature", "resume"]
        }
      },
      recit_joueurs: { type: "string", description: "Récap de la séance destiné aux joueurs (« Précédemment… »), 80 à 200 mots, markdown léger, au passé, ton de l'histoire. Seulement ce que tout le groupe présent a vécu : aucun secret connu d'un seul personnage, aucune note ni intention du MJ, pas de méta, de jets ni de blagues." },
      vocabulaire_propose: {
        type: "array",
        description: "Noms propres connus (personnages, PNJ, lieux, termes du wiki ou du vocabulaire) que la reconnaissance vocale a clairement mal transcrits, pour que le MJ les ajoute au vocabulaire de la campagne. Seulement les cas sûrs, sans doublon avec le vocabulaire déjà fourni.",
        items: {
          type: "object",
          properties: {
            terme: { type: "string", description: "Le nom correct, tel qu'écrit dans les listes fournies." },
            entendu: { type: "array", items: { type: "string" }, description: "Les formes mal transcrites trouvées dans la transcription, telles quelles." }
          },
          required: ["terme", "entendu"]
        }
      },
      voix_inconnues: {
        type: "array",
        description: "Seulement si la transcription contient des « Voix inconnue N » : à qui attribuer chacune.",
        items: {
          type: "object",
          properties: {
            etiquette: { type: "string", description: "Ex. « Voix inconnue 2 », tel qu'écrit dans la transcription." },
            attribution: { type: "string", description: "Le nom du MJ, d'un joueur, « Personne qui ne joue pas » ou « Indéterminé »." },
            personnages: { type: "array", items: { type: "string" }, description: "Si c'est le MJ : les PNJ qu'il joue avec cette voix." },
            raison: { type: "string", description: "Une phrase : ce qui justifie l'attribution." }
          },
          required: ["etiquette", "attribution"]
        }
      },
      alertes: {
        type: "array",
        description: "Écarts possibles entre ce qui a été dit et ce qui a été saisi dans l'app (jets, dégâts appliqués, PV, inventaire, quêtes).",
        items: {
          type: "object",
          properties: {
            description: { type: "string" },
            saisi: { type: "string", description: "Ce que l'app contient." },
            entendu: { type: "string", description: "Ce que la transcription semble dire." },
            extrait: { type: "string" },
            gravite: { type: "string", enum: ["info", "attention", "important"] }
          },
          required: ["description", "gravite"]
        }
      }
    },
    required: ["resume", "journal", "propositions", "lore", "hors_jeu", "alertes"]
  }
};

// Vocabulaire de la campagne : une ligne par terme, « Terme = forme entendue, autre forme # note ».
type Vocab = { terme: string; variantes: string[]; note: string };
function lireVocabulaire(texte: unknown): Vocab[] {
  return String(texte || "").split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("//")).slice(0, 500).map(l => {
    const [avant, ...n] = l.split("#"); const [terme, reste] = avant.split("=");
    return { terme: (terme || "").trim(), variantes: (reste || "").split(",").map(v => v.trim()).filter(Boolean), note: n.join("#").trim() };
  }).filter(v => v.terme);
}
const echapper = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function corriger(texte: string, vocab: Vocab[]): string {
  let t = String(texte || "");
  for (const v of vocab) for (const f of v.variantes) {
    if (f.length < 2) continue;
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${echapper(f)}(?![\\p{L}\\p{N}])`, "giu"), v.terme);
  }
  return t;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const cle = Deno.env.get("ANTHROPIC_API_KEY");
    if (!cle) return json({ erreur: "cle-manquante", message: "La clé de l'API Claude n'est pas encore configurée dans Supabase (secret ANTHROPIC_API_KEY)." }, 400);
    const url = Deno.env.get("SUPABASE_URL")!;
    const utilisateur = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
    const { data: mj } = await utilisateur.rpc("is_mj");
    if (mj !== true) return json({ erreur: "interdit", message: "Réservé au MJ connecté." }, 403);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { seance, table: tableJeu } = await req.json();
    if (typeof seance !== "string" || !/\/campagnes\/[^/]+\/seances\/[^/]+$/.test(seance)) return json({ erreur: "requete", message: "Séance invalide." }, 400);
    const lire = async (p: string) => (await admin.from("docs").select("data").eq("path", p).maybeSingle()).data?.data ?? null;
    const lireCol = async (p: string) => ((await admin.from("docs").select("id,data").eq("parent", p)).data || []).map((x: any) => ({ id: x.id, ...x.data }));
    const S0 = await lire(seance);
    if (!S0) return json({ erreur: "absente", message: "Séance introuvable." }, 404);
    const S = tableJeu && typeof tableJeu === "object" ? { ...S0, table: tableJeu } : S0;
    const TJ = S.table || null;
    const campagne = seance.replace(/\/seances\/[^/]+$/, "");
    const histoire = campagne.replace(/\/campagnes\/[^/]+$/, "");
    const prefixe = campagne.startsWith("univers/") ? campagne.split("/").slice(0, 2).join("/") + "/" : "";
    const [camp, hist, table, jets, inv, pjs, elements, renom, articles] = await Promise.all([
      lire(campagne), lire(histoire), lire(campagne + "/etat/table"), lire(campagne + "/etat/jets"), lire(campagne + "/etat/inventaire"),
      lireCol(campagne + "/pj"), lireCol(histoire + "/elements"), lire(prefixe + "regles/renommee"), lireCol(prefixe + "articles")
    ]);
    const vocabulaire = lireVocabulaire(camp?.vocabulaire);
    const nomsWiki = [...new Set(articles.filter((a: any) => !String(a.id).startsWith("regle-")).map((a: any) => a.nom).filter(Boolean))].slice(0, 800);
    const memoires = new Map((await lireCol(campagne + "/memoires")).map((m: any) => [m.id, m]));
    const debut = S.debut || 0, fin = S.fin || Date.now();
    const dansSeance = (t: number) => t >= debut - 60000 && t <= fin + 60000;
    const heure = (t: number) => new Date(t).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit", timeZone: "America/Toronto" });
    const avecVoix = (S.segments || []).some((s: any) => s.qui);
    const transcription = (S.segments || []).map((s: any) => `[${heure(s.t)}] ${s.qui ? s.qui + " : " : ""}${corriger(s.texte, vocabulaire)}`).join("\n").slice(-400000);
    const nomsPj = new Map(pjs.map((p: any) => [p.id, p.nom]));
    const joueursTable = TJ ? (TJ.joueurs || []).map((j: any) => ({ joueur: j.joueur || "(nom inconnu)", personnage: j.personnage || nomsPj.get(j.pjId) || "?", pjId: j.pjId || null })) : null;
    const tableDeJeu = TJ ? {
      maitre_du_jeu: TJ.mj || "le MJ",
      nombre_de_joueurs: joueursTable!.length,
      nombre_de_personnes_qui_jouent: joueursTable!.length + 1,
      autres_personnes_presentes_qui_ne_jouent_pas: Number(TJ.autres) || 0,
      joueurs_et_leur_personnage: joueursTable,
      pnj_improvises_ou_absents_de_l_app: (TJ.pnjExtra || []).slice(0, 100),
      precisions_du_mj: (TJ.note || "").slice(0, 2000)
    } : { inconnu: "Le MJ n'a pas précisé la composition de la table ; déduis-la prudemment de la transcription et des personnages." };
    const contexte = {
      table_de_jeu: tableDeJeu,
      voix_identifiees: avecVoix ? (S.audio?.voix || []).map((v: any) => ({ etiquette: v.etiquette, reconnue_par_empreinte: !!v.connue, minutes_de_parole: v.minutes, ressemblance_avec_les_empreintes_sur_100: v.ressemblance })) : undefined,
      histoire: hist ? { titre: hist.titre, niveau: hist.niveau } : null,
      campagne: camp ? { nom: camp.nom, notes: (camp.notes || "").slice(0, 3000), renommee: camp.renommee || {} } : null,
      personnages: pjs.map((p: any) => ({ id: p.id, nom: p.nom, joueur: p.joueur, classe: p.classe, niveau: p.niveau, pvMax: p.pvMax, ca: p.ca, deja_connu: (memoires.get(p.id)?.personnage || []).slice(-40).map((m: any) => m.texte) })),
      combattants: ((table && table.combattants) || []).map((c: any) => ({ id: c.id, nom: c.nom, camp: c.camp, pv: c.pv, pvMax: c.pvMax, ca: c.ca, etats: c.etats })),
      journal_saisi_pendant_la_seance: ((table && table.journal) || []).filter((j: any) => dansSeance(j.t)).map((j: any) => `[${heure(j.t)}] ${j.texte}`),
      jets_envoyes_par_les_joueurs: ((jets && jets.items) || []).filter((j: any) => dansSeance(j.t)).map((j: any) => ({ heure: heure(j.t), personnage: j.nom, joueur: j.joueur, jet: j.titre, total: j.r20?.total, d20: j.r20?.d20, critique: j.r20?.crit, cible: j.cible?.nom, degats: j.degats?.types?.map((d: any) => `${d.valeur} ${d.type}`).join(", "), total_degats: j.degats?.total })),
      inventaire: inv ? { pieces: inv.pieces, objets: (inv.objets || []).map((o: any) => `${o.qte || 1} × ${o.nom}`) } : null,
      quetes: elements.filter((e: any) => e.type === "quete").map((e: any) => ({ id: e.id, nom: e.titre || e.nom, etat: e.etat || "ouverte" })),
      pnj: elements.filter((e: any) => e.type === "pnj").map((e: any) => ({ id: e.id, nom: e.nom || e.titre, alias: e.alias || undefined })).slice(0, 400),
      scenes: elements.filter((e: any) => e.type === "scene").map((e: any) => ({ id: e.id, titre: e.titre })).slice(0, 100),
      vocabulaire_de_la_campagne: vocabulaire.map(v => ({ terme: v.terme, souvent_entendu_comme: v.variantes.length ? v.variantes : undefined, note: v.note || undefined })),
      noms_du_wiki: nomsWiki,
      factions_renommee: renom && renom.factions ? renom.factions.map((f: any) => ({ id: f.id, nom: f.nom })) : []
    };
    const consigne = `Tu aides le maître du jeu (MJ) d'une partie de D&D à faire le bilan d'une séance.
Tu reçois la transcription automatique de la séance (reconnaissance vocale, donc imparfaite : noms propres et nombres peuvent être mal entendus) et l'état de la campagne tel que saisi dans l'application.
${avecVoix ? `
VOIX IDENTIFIÉES
- Chaque ligne commence par la personne qui parle, trouvée par séparation des voix et comparaison avec les empreintes vocales enregistrées par le MJ. Un nom (le MJ ou un joueur) est fiable ; corrige-le seulement si le contenu le contredit clairement (ex. une réplique au « je » d'un autre personnage).
- « Voix inconnue N » : une voix qui ne correspond à aucune empreinte. Le plus souvent, c'est le MJ qui prend une voix différente pour un PNJ (plus grave, plus aiguë, un accent) ; ce peut aussi être une personne qui ne joue pas, ou un joueur sans empreinte. "voix_identifiees" donne le temps de parole et la ressemblance avec chaque empreinte. Attribue chaque voix inconnue dans "voix_inconnues", avec les PNJ joués si c'est le MJ.
- Une même personne peut être découpée en plusieurs voix, et deux personnes qui parlent en même temps peuvent être mêlées : reste prudent sur les répliques courtes.
` : "Les personnes qui parlent ne sont pas identifiées dans la transcription.\n"}
QUI PARLE, ET COMMENT LE DÉDUIRE
- La table est décrite dans "table_de_jeu" : le MJ, le nombre de joueurs, chaque joueur et son personnage, et parfois des personnes présentes qui ne jouent pas. Tiens compte de ce nombre : il n'y a pas d'autres participants que ceux-là.
- Chaque joueur joue uniquement son propre personnage. Un joueur ne parle jamais au nom d'un PNJ ni d'un autre personnage joueur.
- Tous les PNJ (ceux de la liste "pnj", ceux de "pnj_improvises_ou_absents_de_l_app" et tout autre personnage non joueur) sont joués par le MJ. Toute réplique d'un PNJ, toute description du monde, du décor, des conséquences et des règles appliquées vient du MJ.
- Sers-toi des noms des personnages joueurs et des PNJ pour reconnaître qui parle : réplique au "je" d'un personnage, interpellation par un nom, voix d'un PNJ. Les noms mal transcrits ressemblent souvent phonétiquement aux vrais noms : rapproche-les de la liste plutôt que d'inventer un nouveau personnage.
- Une personne présente qui ne joue pas n'a aucune influence sur la partie.

NOMS PROPRES
- "vocabulaire_de_la_campagne" donne l'orthographe exacte des noms de l'univers, avec les formes sous lesquelles la reconnaissance vocale les entend souvent ; ces formes ont déjà été remplacées dans la transcription. "noms_du_wiki" liste les autres noms de l'univers. Écris toujours ces noms avec l'orthographe fournie.
- Si tu repères d'autres déformations évidentes d'un nom connu, rapproche-les du bon nom et signale-les dans "vocabulaire_propose".

ISOLER LA PARTIE DU RESTE
La table parle aussi d'autre chose que de la partie. Avant toute analyse, découpe mentalement la transcription en passages :
- "jeu" : ce qui se passe dans la fiction (narration du MJ, actions et répliques des personnages, combats) ;
- "meta" : discussion sur la partie mais hors de la fiction (règles, jets annoncés, calculs, organisation de la séance, théories des joueurs entre eux, commentaires sur l'histoire) ;
- "blague" : plaisanteries, en jeu ou en méta, qui ne changent rien à la fiction ;
- "hors_sujet" : tout ce qui n'a rien à voir avec la partie (vie personnelle, actualité, nourriture, etc.) ;
- "pause".
Règles :
- Le résumé, le journal, le lore et les propositions de mise à jour viennent UNIQUEMENT des passages "jeu". Une blague n'est pas un fait de l'histoire, même si elle est dite par un personnage, sauf si le MJ la confirme comme réelle dans la fiction (il en décrit les conséquences).
- Seuls le MJ et ce qui se passe réellement dans la fiction établissent des faits. Les suppositions, théories et souvenirs approximatifs des joueurs ne sont pas du lore ; si une théorie semble importante, mentionne-la dans le résumé comme une hypothèse des personnages.
- Les passages "meta" sur les règles et les jets (ex. « j'ai fait 17 », « il lui reste 12 PV ») ne sont pas de l'histoire, mais ils servent à comparer avec les jets et les PV saisis dans l'app.
- Ne rapporte aucun détail personnel des passages hors sujet : dans "hors_jeu", reste vague (ex. « discussion sans lien avec la partie »).

CE QUE SAIT CHAQUE PERSONNAGE
- Un personnage ne sait que ce qu'il a vécu, vu ou entendu dans la fiction. Si les personnages sont séparés, ou si une information est donnée à un seul personnage (aparté, message secret, souvenir personnel), seul ce personnage la connaît : propose une mise à jour "memoire" avec son pjId. Ce que tout le groupe présent apprend : pjId "groupe".
- Ce que le MJ dit aux joueurs hors fiction (révélation en méta, explication du MJ, ce qu'un joueur entend pendant la scène d'un autre personnage) relève de ce que le JOUEUR sait : "memoire" avec quoi "joueur".
- "deja_connu" liste ce que chaque personnage sait déjà : ne le répète pas, sauf si l'information change.

TA TÂCHE
1. Résumer la séance (partie uniquement).
2. Lister la progression de l'histoire et du lore établie pendant la séance ("lore"), avec un extrait comme preuve.
3. Proposer des mises à jour de la campagne (journal, quêtes, inventaire, pièces, renommée, notes, mémoire des personnages et des joueurs), uniquement si un passage "jeu" les justifie, avec un extrait comme preuve. Utilise les identifiants fournis (queteId, pjId, factionId). N'invente rien.
4. Signaler les écarts entre ce qui a été dit et ce qui a été saisi : un jet annoncé à voix haute différent du total envoyé, des dégâts annoncés différents de ceux appliqués, des PV qui ne correspondent pas, un objet ou de l'argent obtenu mais pas noté, une quête résolue mais pas mise à jour. Ne crée pas d'alerte à partir d'une blague ou d'un passage hors sujet. Sois prudent : la reconnaissance vocale se trompe souvent sur les nombres ; mets "info" quand c'est incertain.
5. Lister les passages écartés dans "hors_jeu", pour que le MJ puisse vérifier le découpage.
6. Écrire "recit_joueurs", le récap que le MJ pourra publier pour ses joueurs : seulement ce que tout le groupe a vécu, sans aucun secret.
7. Proposer dans "vocabulaire_propose" les noms propres mal transcrits.${avecVoix ? "\n8. Attribuer les voix inconnues dans \"voix_inconnues\"." : ""}
Le MJ jugera de tout. Réponds en français québécois neutre, avec l'outil rapport_seance.`;
    const corps = {
      model: MODELE, max_tokens: 12000,
      system: consigne,
      tools: [OUTIL], tool_choice: { type: "tool", name: "rapport_seance" },
      messages: [{ role: "user", content: `ÉTAT DE LA CAMPAGNE (JSON) :\n${JSON.stringify(contexte)}\n\nTRANSCRIPTION DE LA SÉANCE (${heure(debut)} à ${heure(fin)}) :\n${transcription || "(vide)"}` }]
    };
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": cle, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify(corps) });
    const rep = await r.json();
    if (!r.ok) return json({ erreur: "api", message: rep?.error?.message || "Erreur de l'API Claude." }, 502);
    const bloc = (rep.content || []).find((c: any) => c.type === "tool_use");
    if (!bloc) return json({ erreur: "api", message: "Réponse inattendue de l'API Claude." }, 502);
    const analyse = { ...bloc.input, propositions: (bloc.input.propositions || []).map((p: any, i: number) => ({ id: "p" + i, ...p })), alertes: (bloc.input.alertes || []).map((a: any, i: number) => ({ id: "a" + i, ...a })), lore: (bloc.input.lore || []).map((l: any, i: number) => ({ id: "l" + i, ...l })), hors_jeu: bloc.input.hors_jeu || [], vocabulaire_propose: bloc.input.vocabulaire_propose || [], voix_inconnues: bloc.input.voix_inconnues || [], modele: MODELE, quand: Date.now(), jetons: rep.usage || null };
    await admin.from("docs").upsert({ path: seance, parent: campagne + "/seances", id: seance.split("/").pop(), data: { ...S, statut: "analysee", analyse }, updated_at: new Date().toISOString() });
    return json({ ok: true, analyse });
  } catch (e) {
    return json({ erreur: "interne", message: String((e as Error)?.message || e) }, 500);
  }
});
