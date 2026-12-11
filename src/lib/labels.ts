/** Libellés FR des enums — une seule source pour toute l'interface. */
export const CHANNEL_LABEL: Record<string, string> = {
  INSTAGRAM: "Instagram",
  TIKTOK: "TikTok",
  GOOGLE: "Google",
  PLANITY: "Planity",
  WORD_OF_MOUTH: "Bouche-à-oreille",
  WALK_IN: "Passage",
  OTHER: "Autre",
  UNKNOWN: "Inconnu",
};

export const CONTENT_TYPE_LABEL: Record<string, string> = {
  TRANSFORMATION: "Transformation",
  BEFORE_AFTER: "Avant/Après",
  FACE_CAMERA: "Face caméra",
  ADVICE: "Conseil",
  HUMOR: "Humour",
  LIFESTYLE: "Lifestyle",
  BEHIND_THE_SCENES: "Coulisses",
  STORYTELLING: "Storytelling",
  CLIENT_REACTION: "Réaction client",
  EDUCATION: "Éducation",
  OTHER: "Autre",
};

export const CONTENT_STATUS_LABEL: Record<string, string> = {
  IDEA: "Idée",
  TO_FILM: "À filmer",
  FILMED: "Filmé",
  TO_EDIT: "À monter",
  READY: "Prêt",
  PUBLISHED: "Publié",
};

export const PLATFORM_LABEL: Record<string, string> = { INSTAGRAM: "Instagram", TIKTOK: "TikTok" };

export const SOURCE_LABEL: Record<string, string> = { PLANITY: "Planity", INSTAGRAM: "Instagram", TIKTOK: "TikTok", MANUAL: "Manuel", DEMO: "DEMO" };

export const MISSION_STATUS_LABEL: Record<string, string> = { PENDING: "À faire", DONE: "Fait", SKIPPED: "Ignorée", PARTIAL: "En partie" };
export const RECOMMENDATION_STATUS_LABEL: Record<string, string> = { PROPOSED: "Proposée", DONE: "Faite", SKIPPED: "Ignorée", PARTIAL: "En partie" };
export const EXPERIMENT_STATUS_LABEL: Record<string, string> = { PLANNED: "Prévue", RUNNING: "En cours", COMPLETED: "Terminée", ABANDONED: "Abandonnée" };
export const MEMORY_KIND_LABEL: Record<string, string> = {
  GOAL: "Objectif", PREFERENCE: "Préférence", PREFERRED_FORMAT: "Format préféré", AVOIDED_FORMAT: "Format à éviter",
  EXPERIMENT_RESULT: "Résultat d'expérience", DECISION: "Décision", RECOMMENDATION_OUTCOME: "Résultat de recommandation", NOTE: "Note",
};
export const OUTCOME_LABEL: Record<string, string> = { POSITIVE: "Positif", NEUTRAL: "Neutre", NEGATIVE: "Négatif", INCONCLUSIVE: "Non concluant" };

/** Texte de mémoire lisible : retire les codes de règle et traduit les statuts écrits par d'anciennes versions. */
export function humanizeMemory(text: string): string {
  const words: Record<string, string> = { DONE: "faite", SKIPPED: "ignorée", PARTIAL: "en partie", POSITIVE: "positif", NEGATIVE: "négatif", NEUTRAL: "neutre", INCONCLUSIVE: "non concluant" };
  return text
    .replace(/\s*\([A-Z][A-Z0-9_]{3,}\)/g, "")
    .replace(/→\s*(POSITIVE|NEGATIVE|NEUTRAL|INCONCLUSIVE)\b/g, (_m, w: string) => `→ résultat ${words[w]}`)
    .replace(/:\s*(DONE|SKIPPED|PARTIAL)\./g, (_m, w: string) => `: ${words[w]}.`);
}

export const CONFIDENCE_LABEL: Record<string, string> = { HIGH: "haute", MEDIUM: "moyenne", LOW: "faible", UNKNOWN: "inconnue" };
export const CONNECTION_STATUS_LABEL: Record<string, string> = {
  CONNECTED: "Connecté", CONNECTED_IMPORT: "Connecté (import)", DISCONNECTED: "Déconnecté", SYNCING: "Synchronisation",
  PARTIAL: "Partiel", ERROR: "Erreur", CONFIGURATION_REQUIRED: "Configuration requise",
};

/** Libellés lisibles des « données utilisées » montrées sous les réponses du coach (jamais de code technique brut). */
export const DATA_KEY_LABEL: Record<string, string> = {
  caMois: "CA du mois", rdvAVenir: "Rendez-vous à venir", clientsARelancer: "Clients à relancer", clientsEnRetard: "Clients à relancer",
  joursSansRdv: "Jours sans rendez-vous (7 prochains)", publiesSemaine: "Contenus publiés cette semaine", meilleurFormat: "Meilleur format",
  scoreMoyen: "Score moyen", contenusMesures: "Contenus mesurés", croissanceMois: "Évolution du mois (%)", anomalies: "Anomalies",
  panierMoyen8sem: "Panier moyen (8 semaines)", mix: "Mix des prestations", nouveauxSemaine: "Nouveaux clients (semaine)",
  nouveauxMois: "Nouveaux clients (mois)", tauxAbsencePct: "Taux d'absence (%)", clientsServisSemaine: "Clients servis (semaine)",
  joursRemplis: "Jours bien remplis", frequenceJours: "Fréquence de retour (jours)", semainesDeDonnees: "Semaines de données",
  contenusPublies: "Contenus publiés", rendezVous: "Rendez-vous", imports: "Imports", snapshotsInstagram: "Relevés Instagram",
  dernierSnapshot: "Dernier relevé", joursMax: "Plus long retard (jours)", leadsEnAttente: "Prospects à relancer", leadsOuverts: "Prospects ouverts",
  confiance: "Confiance", recurrencePct: "Récurrence (%)", objectif: "Objectif", attenduADate: "Attendu à date",
  prestationsManquantes: "Prestations manquantes",
};

/** « clientsARelancer » → « Clients à relancer » ; clé inconnue → mots séparés, jamais le code brut. */
export function dataKeyLabel(key: string): string {
  if (DATA_KEY_LABEL[key]) return DATA_KEY_LABEL[key]!;
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase().trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const APPOINTMENT_STATUS_LABEL: Record<string, string> = { BOOKED: "Réservé", COMPLETED: "Réalisé", CANCELLED: "Annulé", NO_SHOW: "Absent" };

export const GOAL_LABEL: Record<string, { label: string; unit: "count" | "chf" }> = {
  INSTAGRAM_FOLLOWERS: { label: "Followers Instagram", unit: "count" },
  TIKTOK_FOLLOWERS: { label: "Followers TikTok", unit: "count" },
  VIEWS_WEEK: { label: "Vues / semaine", unit: "count" },
  CLIENTS_WEEK: { label: "Clients / semaine", unit: "count" },
  REVENUE_WEEK: { label: "CA / semaine", unit: "chf" },
  REVENUE_MONTH: { label: "CA / mois", unit: "chf" },
  VIDEOS_WEEK: { label: "Vidéos / semaine", unit: "count" },
  STORIES_DAY: { label: "Stories / jour", unit: "count" },
  NEW_CLIENTS_WEEK: { label: "Nouveaux clients / semaine", unit: "count" },
};

export const options = (rec: Record<string, string>) => Object.entries(rec).map(([value, label]) => ({ value, label }));
