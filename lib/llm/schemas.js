// Schémas JSON pour les sorties structurées Gemini (responseJsonSchema, issue #20).
// Format JSON Schema standard — sous-ensemble supporté par l'API Gemini :
// type, enum, items, properties, required, additionalProperties, anyOf.

// Utilisé par /api/parse et /api/scan : extraction d'ingrédients en texte/photo/ticket.
// expiry_days_estimate (issue #13) : durée de conservation estimée EN JOURS quand aucune
// date n'est fournie — le serveur fait le calcul de date, jamais le modèle.
export const ITEMS_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          quantity: { type: "string" },
          location: { type: "string", enum: ["frigo", "congelateur", "placard"] },
          expiry: { anyOf: [{ type: "string" }, { type: "null" }] },
          expiry_days_estimate: { anyOf: [{ type: "integer" }, { type: "null" }] },
          // "remove" (issue #11) : retrait dicté explicitement — parse uniquement,
          // le scan force "add" côté serveur.
          action: { type: "string", enum: ["add", "remove"] },
        },
        required: ["name", "quantity", "location", "expiry", "expiry_days_estimate", "action"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

// Utilisé par /api/saved-recipes/check : rapprochement recette <-> stock.
export const INGREDIENTS_SCHEMA = {
  type: "object",
  properties: {
    ingredients: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          quantity: { type: "string" },
          qty: { anyOf: [{ type: "number" }, { type: "null" }] },
          unit: {
            anyOf: [
              { type: "string", enum: ["g", "kg", "ml", "cl", "dl", "l", "pcs"] },
              { type: "null" },
            ],
          },
          staple: { type: "boolean" },
          stock: { anyOf: [{ type: "integer" }, { type: "null" }] },
        },
        required: ["name", "quantity", "qty", "unit", "staple", "stock"],
        additionalProperties: false,
      },
    },
  },
  required: ["ingredients"],
  additionalProperties: false,
};
