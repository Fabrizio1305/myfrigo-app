// Journal des sorties d'inventaire (bilan anti-gaspi), append-only comme sur le
// web. « wasted » est figé au moment de la sortie : date dépassée ce jour-là.
import { newId, nowIso, localDate } from "./rows.js";

const REASONS = new Set(["cooked", "finished", "deleted"]);

// Sans transaction propre : toujours appelé à l'intérieur du geste qui sort
// l'article du stock (tout ou rien).
export async function insertExitEvents(db, items, reason, now = new Date()) {
  if (!REASONS.has(reason)) throw new Error(`raison de sortie inconnue : ${reason}`);
  const today = localDate(now);
  for (const i of items) {
    await db.run(
      "insert into inventory_events (id, name, location, expiry, expiry_estimated, reason, wasted, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)",
      [newId(), i.name, i.location || "frigo", i.expiry || null, i.expiry_estimated ? 1 : 0, reason, i.expiry && i.expiry < today ? 1 : 0, nowIso()],
    );
  }
}

// Bilan du mois courant (mois local) : « deleted » non périmé = ménage, ni
// sauvé ni gaspillé.
export async function monthStats(db, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const rows = await db.query("select reason, wasted from inventory_events where created_at >= ?", [start]);
  return {
    saved: rows.filter((e) => !e.wasted && (e.reason === "cooked" || e.reason === "finished")).length,
    wasted: rows.filter((e) => !!e.wasted).length,
  };
}
