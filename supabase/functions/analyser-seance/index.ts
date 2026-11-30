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
            type: { type: "string", enum: ["journal", "quete", "inventaire_objet", "inventaire_pieces", "renommee", "note_campagne", "pnj", "autre"] },
            description: { type: "string", description: "Ce qu'il faudrait mettre à jour, en une phrase." },
            details: { type: "object", description: "quete: {queteId, etat: ouverte|cours|resolue|abandon} ; inventaire_objet: {nom, qte, action: ajout|retrait} ; inventaire_pieces: {pp, po, pe, pa, pc} (variations, négatives pour une dépense) ; renommee: {pjId ou 'groupe', factionId, delta} ; note_campagne: {texte} ; journal: {texte} ; pnj: {pnjId?, nom, note}" },
            extrait: { type: "string", description: "Courte citation de la transcription qui justifie la proposition." },
            confiance: { type: "string", enum: ["haute", "moyenne", "basse"] }
          },
          required: ["type", "description", "confiance"]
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
    required: ["resume", "journal", "propositions", "alertes"]
  }
};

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
    const { seance } = await req.json();
    if (typeof seance !== "string" || !/\/campagnes\/[^/]+\/seances\/[^/]+$/.test(seance)) return json({ erreur: "requete", message: "Séance invalide." }, 400);
    const lire = async (p: string) => (await admin.from("docs").select("data").eq("path", p).maybeSingle()).data?.data ?? null;
    const lireCol = async (p: string) => ((await admin.from("docs").select("id,data").eq("parent", p)).data || []).map((x: any) => ({ id: x.id, ...x.data }));
    const S = await lire(seance);
    if (!S) return json({ erreur: "absente", message: "Séance introuvable." }, 404);
    const campagne = seance.replace(/\/seances\/[^/]+$/, "");
    const histoire = campagne.replace(/\/campagnes\/[^/]+$/, "");
    const prefixe = campagne.startsWith("univers/") ? campagne.split("/").slice(0, 2).join("/") + "/" : "";
    const [camp, hist, table, jets, inv, pjs, elements, renom] = await Promise.all([
      lire(campagne), lire(histoire), lire(campagne + "/etat/table"), lire(campagne + "/etat/jets"), lire(campagne + "/etat/inventaire"),
      lireCol(campagne + "/pj"), lireCol(histoire + "/elements"), lire(prefixe + "regles/renommee")
    ]);
    const debut = S.debut || 0, fin = S.fin || Date.now();
    const dansSeance = (t: number) => t >= debut - 60000 && t <= fin + 60000;
    const heure = (t: number) => new Date(t).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit", timeZone: "America/Toronto" });
    const transcription = (S.segments || []).map((s: any) => `[${heure(s.t)}] ${s.texte}`).join("\n").slice(-400000);
    const contexte = {
      histoire: hist ? { titre: hist.titre, niveau: hist.niveau } : null,
      campagne: camp ? { nom: camp.nom, notes: (camp.notes || "").slice(0, 3000), renommee: camp.renommee || {} } : null,
      personnages: pjs.map((p: any) => ({ id: p.id, nom: p.nom, joueur: p.joueur, classe: p.classe, niveau: p.niveau, pvMax: p.pvMax, ca: p.ca })),
      combattants: ((table && table.combattants) || []).map((c: any) => ({ id: c.id, nom: c.nom, camp: c.camp, pv: c.pv, pvMax: c.pvMax, ca: c.ca, etats: c.etats })),
      journal_saisi_pendant_la_seance: ((table && table.journal) || []).filter((j: any) => dansSeance(j.t)).map((j: any) => `[${heure(j.t)}] ${j.texte}`),
      jets_envoyes_par_les_joueurs: ((jets && jets.items) || []).filter((j: any) => dansSeance(j.t)).map((j: any) => ({ heure: heure(j.t), personnage: j.nom, joueur: j.joueur, jet: j.titre, total: j.r20?.total, d20: j.r20?.d20, critique: j.r20?.crit, cible: j.cible?.nom, degats: j.degats?.types?.map((d: any) => `${d.valeur} ${d.type}`).join(", "), total_degats: j.degats?.total })),
      inventaire: inv ? { pieces: inv.pieces, objets: (inv.objets || []).map((o: any) => `${o.qte || 1} × ${o.nom}`) } : null,
      quetes: elements.filter((e: any) => e.type === "quete").map((e: any) => ({ id: e.id, nom: e.titre || e.nom, etat: e.etat || "ouverte" })),
      pnj: elements.filter((e: any) => e.type === "pnj").map((e: any) => ({ id: e.id, nom: e.nom })).slice(0, 200),
      scenes: elements.filter((e: any) => e.type === "scene").map((e: any) => ({ id: e.id, titre: e.titre })).slice(0, 100),
      factions_renommee: renom && renom.factions ? renom.factions.map((f: any) => ({ id: f.id, nom: f.nom })) : []
    };
    const consigne = `Tu aides le maître du jeu (MJ) d'une partie de D&D à faire le bilan d'une séance.
Tu reçois la transcription automatique de la séance (reconnaissance vocale, donc imparfaite : noms propres et nombres peuvent être mal entendus, et plusieurs personnes parlent sans être identifiées) et l'état de la campagne tel que saisi dans l'application.

Ta tâche :
1. Résumer la séance.
2. Proposer des mises à jour de la campagne (journal, quêtes, inventaire, pièces, renommée, notes), uniquement si la transcription les justifie, avec un extrait comme preuve. Utilise les identifiants fournis (queteId, pjId, factionId). N'invente rien.
3. Signaler les écarts entre ce qui a été dit et ce qui a été saisi : un jet annoncé à voix haute différent du total envoyé, des dégâts annoncés différents de ceux appliqués, des PV qui ne correspondent pas, un objet ou de l'argent obtenu mais pas noté, une quête résolue mais pas mise à jour. Sois prudent : la reconnaissance vocale se trompe souvent sur les nombres ; mets "info" quand c'est incertain.
Le MJ jugera de tout. Réponds en français québécois neutre, avec l'outil rapport_seance.`;
    const corps = {
      model: MODELE, max_tokens: 8000,
      system: consigne,
      tools: [OUTIL], tool_choice: { type: "tool", name: "rapport_seance" },
      messages: [{ role: "user", content: `ÉTAT DE LA CAMPAGNE (JSON) :\n${JSON.stringify(contexte)}\n\nTRANSCRIPTION DE LA SÉANCE (${heure(debut)} à ${heure(fin)}) :\n${transcription || "(vide)"}` }]
    };
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": cle, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify(corps) });
    const rep = await r.json();
    if (!r.ok) return json({ erreur: "api", message: rep?.error?.message || "Erreur de l'API Claude." }, 502);
    const bloc = (rep.content || []).find((c: any) => c.type === "tool_use");
    if (!bloc) return json({ erreur: "api", message: "Réponse inattendue de l'API Claude." }, 502);
    const analyse = { ...bloc.input, propositions: (bloc.input.propositions || []).map((p: any, i: number) => ({ id: "p" + i, ...p })), alertes: (bloc.input.alertes || []).map((a: any, i: number) => ({ id: "a" + i, ...a })), modele: MODELE, quand: Date.now(), jetons: rep.usage || null };
    await admin.from("docs").upsert({ path: seance, parent: campagne + "/seances", id: seance.split("/").pop(), data: { ...S, statut: "analysee", analyse }, updated_at: new Date().toISOString() });
    return json({ ok: true, analyse });
  } catch (e) {
    return json({ erreur: "interne", message: String((e as Error)?.message || e) }, 500);
  }
});
