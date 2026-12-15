// Lorecraft : voix des joueurs et transcription audio d'une séance.
// Réservé au MJ connecté. Trois actions :
//  - "empreinte" : crée l'empreinte vocale d'une personne (pyannoteAI) à partir d'un court extrait
//    enregistré dans le bucket privé « seances-audio », puis la garde dans secrets/voix/<id>.
//  - "lancer" : envoie l'audio d'une séance à pyannoteAI (qui parle, avec les empreintes des personnes
//    présentes) et à AssemblyAI (texte en français, mot par mot).
//  - "etat" : vérifie les deux travaux ; quand ils sont finis, associe chaque mot à une voix et
//    remplace la transcription de la séance par une transcription avec le nom de chaque personne.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const BUCKET = "seances-audio";
const PYANNOTE = "https://api.pyannote.ai/v1";
const ASSEMBLY = "https://api.assemblyai.com/v2";
const SEUIL = Number(Deno.env.get("LORECRAFT_SEUIL_VOIX") || 35);

const normaliser = (s: unknown) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const attendre = (ms: number) => new Promise(r => setTimeout(r, ms));

async function pyannote(cle: string, chemin: string, corps?: unknown) {
  const r = await fetch(PYANNOTE + chemin, corps === undefined
    ? { headers: { Authorization: "Bearer " + cle } }
    : { method: "POST", headers: { Authorization: "Bearer " + cle, "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("pyannoteAI : " + (d?.message || r.status) + (d?.errors ? " (" + d.errors.map((e: any) => e.field + " : " + e.message).join(" ; ") + ")" : ""));
  return d;
}
async function assembly(cle: string, chemin: string, corps?: unknown) {
  const r = await fetch(ASSEMBLY + chemin, corps === undefined
    ? { headers: { Authorization: cle } }
    : { method: "POST", headers: { Authorization: cle, "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("AssemblyAI : " + (d?.error || r.status));
  return d;
}

// Temps de l'audio (ms) → heure réelle, en tenant compte des pauses.
// reperes : [{ a: position dans l'audio en ms, w: heure réelle }] à chaque début et reprise.
function heureReelle(a: number, reperes: { a: number; w: number }[], debut: number) {
  let r = { a: 0, w: debut };
  for (const x of reperes || []) { if (x.a <= a) r = x; else break; }
  return r.w + (a - r.a);
}

type Tour = { speaker: string; start: number; end: number };
type Mot = { text: string; start: number; end: number };

// Associe chaque mot au tour de parole qui le contient, puis regroupe les mots consécutifs d'une même voix.
function aligner(mots: Mot[], tours: Tour[], nom: (s: string) => string) {
  const T = [...tours].sort((a, b) => a.start - b.start);
  const segs: { a: number; fin: number; qui: string; mots: string[] }[] = [];
  let i = 0, dernier = T.length ? T[0].speaker : "?";
  for (const m of mots) {
    const mil = (m.start + m.end) / 2000;
    while (i < T.length - 1 && T[i].end < mil) i++;
    let sp: string | null = null;
    for (let k = Math.max(0, i - 2); k < Math.min(T.length, i + 3); k++) if (T[k].start <= mil && mil <= T[k].end) { sp = T[k].speaker; break; }
    if (!sp) {
      let meilleur = Infinity;
      for (let k = Math.max(0, i - 2); k < Math.min(T.length, i + 3); k++) {
        const dist = mil < T[k].start ? T[k].start - mil : mil - T[k].end;
        if (dist < meilleur && dist < 1.5) { meilleur = dist; sp = T[k].speaker; }
      }
    }
    sp = sp || dernier; dernier = sp;
    const qui = nom(sp);
    const s = segs[segs.length - 1];
    if (s && s.qui === qui && m.start - s.fin < 2500 && s.mots.length < 80) { s.mots.push(m.text); s.fin = m.end; }
    else segs.push({ a: m.start, fin: m.end, qui, mots: [m.text] });
  }
  return segs;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const utilisateur = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
    const { data: mj } = await utilisateur.rpc("is_mj");
    if (mj !== true) return json({ erreur: "interdit", message: "Réservé au MJ connecté." }, 403);
    const clePy = Deno.env.get("PYANNOTE_API_KEY");
    if (!clePy) return json({ erreur: "cle-manquante", message: "La clé de pyannoteAI n'est pas encore configurée dans Supabase (secret PYANNOTE_API_KEY)." }, 400);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const lire = async (p: string) => (await admin.from("docs").select("data").eq("path", p).maybeSingle()).data?.data ?? null;
    const lireCol = async (p: string) => ((await admin.from("docs").select("id,data").eq("parent", p)).data || []).map((x: any) => ({ id: x.id, ...x.data }));
    const ecrire = async (p: string, data: unknown) => {
      const { error } = await admin.from("docs").upsert({ path: p, parent: p.split("/").slice(0, -1).join("/"), id: p.split("/").pop(), data, updated_at: new Date().toISOString() });
      if (error) throw new Error("Enregistrement impossible : " + error.message);
    };
    const signer = async (fichier: string, s = 6 * 3600) => {
      const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(fichier, s);
      if (error || !data) throw new Error("Fichier audio introuvable : " + (error?.message || fichier));
      return data.signedUrl;
    };
    const corps = await req.json();
    const action = corps.action;

    // ---------- empreinte vocale ----------
    if (action === "empreinte") {
      const { id, nom, fichier } = corps;
      if (typeof id !== "string" || !/^[a-z0-9-]{1,60}$/.test(id) || typeof fichier !== "string" || !fichier.startsWith("voix/") || !String(nom || "").trim()) return json({ erreur: "requete", message: "Requête invalide." }, 400);
      const job = await pyannote(clePy, "/voiceprint", { url: await signer(fichier, 3600) });
      let fini: any = null;
      for (let k = 0; k < 40 && !fini; k++) {
        await attendre(k < 5 ? 1500 : 3000);
        const j = await pyannote(clePy, "/jobs/" + job.jobId);
        if (j.status === "succeeded") fini = j;
        else if (j.status === "failed" || j.status === "canceled") throw new Error("L'empreinte n'a pas pu être créée. Recommence avec un extrait où la personne parle seule, sans bruit.");
      }
      if (!fini?.output?.voiceprint) return json({ erreur: "lent", message: "pyannoteAI tarde à répondre. Réessaie dans une minute." }, 504);
      await ecrire("secrets/voix/" + id, { nom: String(nom).trim().slice(0, 100), voiceprint: fini.output.voiceprint, quand: Date.now() });
      await admin.storage.from(BUCKET).remove([fichier]);
      return json({ ok: true });
    }

    const { seance } = corps;
    if (typeof seance !== "string" || !/\/campagnes\/[^/]+\/seances\/[^/]+$/.test(seance)) return json({ erreur: "requete", message: "Séance invalide." }, 400);
    const S = await lire(seance);
    if (!S) return json({ erreur: "absente", message: "Séance introuvable." }, 404);
    const A = S.audio || {};

    // ---------- lancer ----------
    if (action === "lancer") {
      const cleAs = Deno.env.get("ASSEMBLYAI_API_KEY");
      if (!cleAs) return json({ erreur: "cle-manquante", message: "La clé d'AssemblyAI n'est pas encore configurée dans Supabase (secret ASSEMBLYAI_API_KEY)." }, 400);
      if (!A.fichier) return json({ erreur: "audio", message: "Cette séance n'a pas de fichier audio complet." }, 400);
      const table = corps.table && typeof corps.table === "object" ? corps.table : S.table || {};
      const presents = [table.mj, ...(table.joueurs || []).map((j: any) => j.joueur)].map(n => String(n || "").trim()).filter(Boolean);
      const voix = (await lireCol("secrets/voix")).filter((v: any) => v.voiceprint && presents.some(n => normaliser(n) === normaliser(v.nom)));
      const nb = (table.joueurs || []).length + 1 + (Number(table.autres) || 0);
      const lien = await signer(A.fichier);
      // Quelques voix de plus que de personnes : les voix de PNJ du MJ peuvent former leurs propres groupes.
      const options: any = { url: lien, maxSpeakers: Math.min(nb + 3, 20) };
      let py;
      if (voix.length) py = await pyannote(clePy, "/identify", { ...options, voiceprints: voix.slice(0, 50).map((v: any) => ({ label: v.nom.slice(0, 100), voiceprint: v.voiceprint })), matching: { exclusive: true, threshold: SEUIL } });
      else py = await pyannote(clePy, "/diarize", options);
      const as = await assembly(cleAs, "/transcript", { audio_url: lien, language_code: "fr", speech_models: ["assemblyai-stt-3-7", "universal-2"], punctuate: true, format_text: true });
      const audio = { ...A, jobs: { pyannote: py.jobId, identification: voix.length > 0, assembly: as.id, lance: Date.now() }, voixConnues: voix.map((v: any) => v.nom), erreur: null };
      await ecrire(seance, { ...S, table, audio, statut: "transcription" });
      return json({ ok: true, voixConnues: audio.voixConnues });
    }

    // ---------- état ----------
    if (action === "etat") {
      const cleAs = Deno.env.get("ASSEMBLYAI_API_KEY")!;
      const J = A.jobs;
      if (!J) return json({ erreur: "requete", message: "Aucune transcription lancée." }, 400);
      // En cas d'échec, la séance redevient « à analyser » : la prochaine tentative relance tout.
      const echec = async (message: string) => {
        await ecrire(seance, { ...S, statut: "terminee", audio: { ...A, jobs: null, erreur: message } });
        return json({ ok: false, fini: true, message });
      };
      const py = await pyannote(clePy, "/jobs/" + J.pyannote);
      if (py.status === "failed" || py.status === "canceled") return echec("La séparation des voix a échoué (pyannoteAI).");
      const as = await assembly(cleAs, "/transcript/" + J.assembly);
      if (as.status === "error") return echec("La transcription a échoué (AssemblyAI) : " + (as.error || ""));
      const etapes = { voix: py.status === "succeeded", texte: as.status === "completed" };
      if (!etapes.voix || !etapes.texte) return json({ ok: true, fini: false, etapes });

      const out = py.output || {};
      const tours: Tour[] = (J.identification ? out.identification : out.diarization) || [];
      // Voix non reconnues : « Voix inconnue 1, 2… » par ordre d'apparition.
      const connues = new Set((A.voixConnues || []) as string[]);
      const inconnues = new Map<string, string>();
      const nom = (s: string) => {
        if (connues.has(s)) return s;
        if (!inconnues.has(s)) inconnues.set(s, "Voix inconnue " + (inconnues.size + 1));
        return inconnues.get(s)!;
      };
      [...tours].sort((a, b) => a.start - b.start).forEach(t => nom(t.speaker));
      const segs = aligner((as.words || []) as Mot[], tours, nom);
      const debut = S.debut || Date.now();
      const segments = segs.map(s => ({ t: Math.round(heureReelle(s.a, A.reperes || [], debut)), a: s.a, qui: s.qui, texte: s.mots.join(" ") }));
      // Temps de parole et ressemblance de chaque voix avec les empreintes (pour aider Claude avec les voix inconnues).
      const duree = new Map<string, number>();
      tours.forEach(t => duree.set(nom(t.speaker), (duree.get(nom(t.speaker)) || 0) + (t.end - t.start)));
      const ressemblances = new Map<string, any>();
      // Dans « voiceprints », une voix peut être nommée par son étiquette de séparation (SPEAKER_00) : on la ramène au nom trouvé.
      const parDiar = new Map<string, string>();
      tours.forEach((t: any) => { if (t.diarizationSpeaker) parDiar.set(t.diarizationSpeaker, t.speaker); });
      (out.voiceprints || []).forEach((v: any) => {
        if (!v || !v.speaker) return;
        const s = parDiar.get(v.speaker) || v.speaker;
        if (connues.has(s) || inconnues.has(s)) ressemblances.set(nom(s), v.confidence || {});
      });
      const voixTrouvees = [...duree.entries()].sort((a, b) => b[1] - a[1]).map(([etiquette, d]) => ({ etiquette, connue: connues.has(etiquette), minutes: Math.round(d / 6) / 10, ressemblance: ressemblances.get(etiquette) || undefined }));
      const audio = { ...A, transcrit: Date.now(), voix: voixTrouvees, erreur: null };
      const S2 = { ...S, audio, segments, statut: "transcrite" };
      if (S.segments && S.segments.length && !S.segments.some((x: any) => x.qui) && !S.segmentsDictee) S2.segmentsDictee = S.segments;
      await ecrire(seance, S2);
      return json({ ok: true, fini: true, phrases: segments.length, voix: voixTrouvees });
    }
    return json({ erreur: "requete", message: "Action inconnue." }, 400);
  } catch (e) {
    return json({ erreur: "interne", message: String((e as Error)?.message || e) }, 500);
  }
});
