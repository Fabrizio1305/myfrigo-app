// Schéma du carnet local (SQLite). Miroir des tables métier de Supabase SANS
// user_id ni RLS : le carnet appartient au téléphone. Mêmes noms de colonnes
// que le web pour que la récupération du carnet web (A3) et la sauvegarde en
// ligne (A4) copient sans traduction. Règles : identifiants UUID en texte,
// horodatages ISO 8601 UTC en texte, dates de péremption « AAAA-MM-JJ »,
// booléens en 0/1 (convertis par data/rows.js), JSON valide dans `settings`.
//
// Chaque entrée de MIGRATIONS est appliquée dans UNE transaction avec son
// enregistrement dans schema_migrations : soit tout, soit rien.

export const SCHEMA_VERSION = 3;

export const MIGRATIONS = [
  {
    version: 1,
    name: "carnet",
    sql: `
create table ingredients (
  id text primary key,
  name text not null,
  quantity text not null default '',
  location text not null default 'frigo',
  expiry text,
  expiry_estimated integer not null default 0,
  created_at text not null
);
create index ingredients_expiry on ingredients(expiry);

create table shopping_list (
  id text primary key,
  name text not null,
  quantity text not null default '',
  source text not null default 'manual',
  checked integer not null default 0,
  created_at text not null
);

create table saved_recipes (
  id text primary key,
  title text not null default '',
  content text not null,
  servings integer,
  created_at text not null
);

create table inventory_events (
  id text primary key,
  name text not null,
  location text not null default 'frigo',
  expiry text,
  expiry_estimated integer not null default 0,
  reason text not null check (reason in ('cooked', 'finished', 'deleted')),
  wasted integer not null default 0,
  created_at text not null
);
create index inventory_events_created on inventory_events(created_at);

create table settings (
  key text primary key,
  value text not null
);
`,
  },
  {
    // Mémoire par article (refonte du 25/10) : emplacement, quantité et durée de conservation
    // habituels, code-barres. Sert à préremplir courses → stock, la saisie et le scan. Amorcée
    // avec le stock existant (data/memory.js).
    version: 2,
    name: "memoire_articles",
    sql: `
create table item_memory (
  name_key text primary key,
  name text not null,
  location text not null default 'placard',
  quantity text not null default '',
  shelf_days integer,
  barcode text,
  updated_at text not null
);
create index item_memory_barcode on item_memory(barcode);
`,
    up: async (db) => {
      const { seedMemoryFromStock } = await import("../data/memory.js");
      await seedMemoryFromStock(db);
    },
  },
  {
    // Journal local des repas validés par le coach nutrition : sert de mémoire de la
    // journée (injectée dans le contexte du coach) et trace l'identifiant Health Connect.
    version: 3,
    name: "journal_repas",
    sql: `
create table meal_logs (
  id text primary key,
  logged_date text not null,
  meal_type text not null default 'unknown',
  name text not null,
  calories integer not null default 0,
  protein real,
  carbs real,
  fat real,
  fiber real,
  sugar real,
  sodium real,
  health_connect_id text,
  created_at text not null
);
create index meal_logs_date on meal_logs(logged_date);
`,
  },
];

// Tables de données (hors schema_migrations), dans l'ordre d'insertion.
// Sert à l'export, à la restauration et aux contrôles d'intégrité.
export const DATA_TABLES = ["ingredients", "shopping_list", "saved_recipes", "inventory_events", "settings", "item_memory", "meal_logs"];
export const DATA_TABLES_V2 = ["ingredients", "shopping_list", "saved_recipes", "inventory_events", "settings", "item_memory"];
export const DATA_TABLES_V1 = ["ingredients", "shopping_list", "saved_recipes", "inventory_events", "settings"];
