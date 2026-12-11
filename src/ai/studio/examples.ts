import type { StudioModeId } from "./modes";

/** Exemples prêts à l'emploi pour un barber (remplissent le formulaire du Studio, rien n'est envoyé tout seul). */
export interface StudioExample {
  id: string;
  label: string;
  mode: StudioModeId;
  values: Record<string, string>;
  /** Pour « Enregistrer dans Idées ». */
  idea: { title: string; platform: "INSTAGRAM" | "TIKTOK"; type: "TRANSFORMATION" | "BEFORE_AFTER" | "ADVICE" | "BEHIND_THE_SCENES" | "OTHER" };
}

export const STUDIO_EXAMPLES: StudioExample[] = [
  {
    id: "reel-transformation",
    label: "Idée de Reel transformation",
    mode: "reel",
    values: { idee: "Transformation avant/après : client arrivé avec les cheveux longs sans forme, je lui fais un mid fade texturé + barbe taillée. Gros plan sur sa réaction au miroir à la fin.", duree: "30" },
    idea: { title: "Reel transformation avant/après", platform: "INSTAGRAM", type: "TRANSFORMATION" },
  },
  {
    id: "legende",
    label: "Légende de publication",
    mode: "caption",
    values: { sujet: "Vidéo avant/après d'un low taper + barbe dessinée, client du quartier qui voulait un look propre pour un mariage.", role: "A", motsCles: "barber Lausanne, dégradé Lausanne" },
    idea: { title: "Légende avant/après low taper", platform: "INSTAGRAM", type: "BEFORE_AFTER" },
  },
  {
    id: "hashtags-lausanne",
    label: "Hashtags Lausanne",
    mode: "caption",
    values: { sujet: "Je veux surtout des hashtags locaux pour mes vidéos de coupes : propose 3 séries de 5 hashtags précis (Lausanne, Vaud, barber, dégradé) à alterner d'une publication à l'autre, avec une légende courte d'exemple.", role: "B", motsCles: "barber Lausanne, coiffeur homme Lausanne, barbier Lausanne, dégradé Lausanne" },
    idea: { title: "Séries de hashtags Lausanne", platform: "INSTAGRAM", type: "OTHER" },
  },
  {
    id: "story-places-libres",
    label: "Story places libres",
    mode: "stories",
    values: { objectif: "remplir", contexte: "Il me reste 2 places libres aujourd'hui : 14h et 16h30. Je veux les remplir avant ce soir." },
    idea: { title: "Story places libres du jour", platform: "INSTAGRAM", type: "BEHIND_THE_SCENES" },
  },
  {
    id: "relance-client",
    label: "Relance client",
    mode: "dm",
    values: { type: "relance", contexte: "Client régulier, dernière coupe il y a 5 semaines (dégradé + barbe), d'habitude il revient toutes les 3 à 4 semaines. Message WhatsApp." },
    idea: { title: "Message de relance client", platform: "INSTAGRAM", type: "OTHER" },
  },
  {
    id: "avis-google",
    label: "Demande d'avis Google",
    mode: "dm",
    values: { type: "demande_avis", contexte: "Client content sorti tout à l'heure (coupe + barbe), il m'a dit qu'il reviendrait. Je veux lui demander un avis Google par WhatsApp, sans le forcer." },
    idea: { title: "Message de demande d'avis Google", platform: "INSTAGRAM", type: "OTHER" },
  },
];
