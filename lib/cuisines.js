// Cuisines proposées pour les recettes (tags multi-choix).
// Ordre d'affichage = marchés cibles d'abord (CH/IT/FR/DE, décision 2026-07-10),
// puis le reste. Ajouts à la demande des utilisateurs (issue #5).
export const CUISINES = [
  { id: "suisse", label: "Suisse", flag: "🇨🇭" },
  { id: "italie", label: "Italie", flag: "🇮🇹" },
  { id: "france", label: "France", flag: "🇫🇷" },
  { id: "allemagne", label: "Allemagne", flag: "🇩🇪" },
  { id: "japon", label: "Japon", flag: "🇯🇵" },
  { id: "belgique", label: "Belgique", flag: "🇧🇪" },
  { id: "pologne", label: "Pologne", flag: "🇵🇱" },
  { id: "espagne", label: "Espagne", flag: "🇪🇸" },
  { id: "chine", label: "Chine", flag: "🇨🇳" },
  { id: "thailande", label: "Thaïlande", flag: "🇹🇭" },
  { id: "vietnam", label: "Vietnam", flag: "🇻🇳" },
  { id: "inde", label: "Inde", flag: "🇮🇳" },
  { id: "mexique", label: "Mexique", flag: "🇲🇽" },
  { id: "coree", label: "Corée", flag: "🇰🇷" },
  { id: "grece", label: "Grèce", flag: "🇬🇷" },
  { id: "maroc", label: "Maroc", flag: "🇲🇦" },
  { id: "liban", label: "Liban", flag: "🇱🇧" },
  { id: "turquie", label: "Turquie", flag: "🇹🇷" },
  { id: "portugal", label: "Portugal", flag: "🇵🇹" },
];

const BY_ID = Object.fromEntries(CUISINES.map((c) => [c.id, c]));

// "italie" -> "🇮🇹 Italie" ; renvoie l'id brut si inconnu.
export function cuisineLabel(id) {
  const c = BY_ID[id];
  return c ? `${c.flag} ${c.label}` : id;
}
