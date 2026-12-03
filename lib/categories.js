// Emplacements de stockage des ingrédients (porté de l'artifact d'origine).
export const CATEGORIES = {
  frigo: { label: "Frigo", icon: "🌡️", color: "#3b82f6" },
  congelateur: { label: "Congélateur", icon: "🧊", color: "#06b6d4" },
  placard: { label: "Placard", icon: "🗄️", color: "#8b5cf6" },
};

// Nombre de jours (entier) entre aujourd'hui et une date "YYYY-MM-DD".
// null si pas de date. Négatif/0 = expiré.
// Parsing en heure locale (pas new Date(string), qui est UTC sur iOS/Safari
// et décale le résultat d'un jour selon le fuseau de l'utilisateur).
export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / 86400000);
}
