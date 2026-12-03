// Fiche produit d'un code-barres sur Open Food Facts (base libre, gratuite) : nom, quantité,
// emplacement probable. Seule requête faite pour un code inconnu de la mémoire de l'app ; un
// code déjà scanné est retrouvé sans réseau (data/memory.js).
export const OFF_HOST = "https://world.openfoodfacts.org";

// Fiche Open Food Facts → article (pur, testé).
export function productToItem(product, lang) {
  if (!product) return null;
  const name = String(product[`product_name_${lang}`] || product.product_name || "").trim();
  if (!name) return null;
  const cats = (product.categories_tags || []).join(" ");
  const location = /frozen|surgel/.test(cats) ? "congelateur" : /fresh|dairies|cheeses|meats|fishes|yogurts|milks|butters|creams|eggs/.test(cats) ? "frigo" : "placard";
  return { name, quantity: String(product.quantity || "").trim(), location };
}

export async function lookupProduct(code, lang, { fetchImpl = globalThis.fetch, timeout = 8000 } = {}) {
  if (!/^\d{6,14}$/.test(String(code || ""))) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetchImpl(`${OFF_HOST}/api/v2/product/${code}.json?fields=product_name,product_name_${lang},quantity,categories_tags`, { signal: ctrl.signal });
    if (!res.ok) return null;
    return productToItem((await res.json())?.product, lang);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
