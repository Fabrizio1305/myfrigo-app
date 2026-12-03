// Extraction robuste d'un objet JSON depuis une réponse LLM (issue #33).
// Remplace les 3 copies locales (parse, scan, saved-recipes/check) qui prenaient
// la tranche premier-{ → dernier-} : cassait dès que la réponse contenait
// plusieurs objets JSON ou du texte parasite après l'objet.
// Cascade : parse direct → bloc ```json``` → premier objet {} équilibré
// (scan caractère par caractère, accolades dans les chaînes gérées).
// Renvoie null si rien d'exploitable — jamais d'exception.
export function extractJson(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;

  // 1. Cas nominal (sorties structurées Gemini) : la réponse EST le JSON.
  try {
    return JSON.parse(raw);
  } catch {}

  // 2. Bloc markdown ```json … ``` (fréquent en mode clé perso).
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) {
    try {
      return JSON.parse(fence[1].trim());
    } catch {}
  }

  // 3. Premier objet équilibré dans du texte libre.
  const start = raw.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (esc) {
      esc = false;
      continue;
    }
    if (inStr && ch === "\\") {
      esc = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(raw.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}
