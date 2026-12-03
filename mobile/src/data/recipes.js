// Favoris et recettes personnelles du carnet local (même table que le web).
import { newId, nowIso } from "./rows.js";

export async function listSavedRecipes(db) {
  return db.query("select id, title, content, servings, created_at from saved_recipes order by created_at desc, rowid desc");
}

export async function addSavedRecipe(db, { title, content, servings }) {
  const row = {
    id: newId(),
    title: (title || "").trim().slice(0, 200),
    content: (content || "").trim(),
    servings: Number.isInteger(servings) && servings > 0 && servings <= 50 ? servings : null,
    created_at: nowIso(),
  };
  if (!row.content) throw new Error("recette vide");
  await db.transaction(() =>
    db.run("insert into saved_recipes (id, title, content, servings, created_at) values (?, ?, ?, ?, ?)", [row.id, row.title, row.content, row.servings, row.created_at]),
  );
  return row;
}

export async function deleteSavedRecipe(db, id) {
  await db.run("delete from saved_recipes where id = ?", [id]);
  await db.persist();
}
