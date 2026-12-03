// Moments de la journée pour cibler les suggestions de recettes (multi-choix).
export const MOMENTS = [
  { id: "matin", label: "Matin", icon: "🌅" },
  { id: "midi", label: "Midi", icon: "☀️" },
  { id: "soir", label: "Soir", icon: "🌙" },
  { id: "apero", label: "Apéro", icon: "🥂" },
];

// Formulation pour le prompt (côté serveur).
export const MOMENT_PROMPT = {
  matin: "petit-déjeuner du matin",
  midi: "déjeuner du midi",
  soir: "dîner du soir (repas léger)",
  apero: "apéritif (petites portions à partager, type finger food)",
};

export const MOMENT_IDS = new Set(MOMENTS.map((m) => m.id));

// Pré-sélection selon l'heure locale (réduit les clics). [] si aucun moment évident.
export function currentMoment(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 11) return ["matin"];
  if (h >= 11 && h < 14) return ["midi"];
  if (h >= 17 && h < 19) return ["apero"];
  if (h >= 19 || h < 5) return ["soir"];
  return []; // creux de l'après-midi
}
