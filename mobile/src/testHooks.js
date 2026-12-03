// Crochets de test exposés sur window.__myfrigo UNIQUEMENT quand le build est
// fait avec VITE_TEST_HOOKS=1 (suite Playwright en mode web). L'APK et le build
// normal n'en contiennent pas. Repris de FermPal.
import { MIGRATIONS } from "./db/schema.js";
import { currentSchemaVersion, runMigrations } from "./db/migrations.js";
import { readAllData, canonicalJson, sha256Hex } from "./data/exportImport.js";
import { backupBeforeChange } from "./db/openDatabase.js";
import { listBackups } from "./platform/backups.js";
import { addIngredient, countIngredients } from "./data/inventory.js";
import { addDays, localDate } from "./data/rows.js";

export function installTestHooks(db) {
  if (import.meta.env.VITE_TEST_HOOKS !== "1" || !db) return;
  window.__myfrigo = {
    ready: true,
    platform: db.platform,
    version: () => currentSchemaVersion(db),
    count: () => countIngredients(db),
    fingerprint: async () => sha256Hex(canonicalJson(await readAllData(db))),
    query: (sql, params = []) => db.query(sql, params),
    // Écriture libre, dans une transaction (donc persistée en mode web).
    run: (sql, params = []) => db.transaction(() => db.run(sql, params)),
    listBackups,
    // Remplit le stock de `n` articles (dates réparties) pour les tests de volume.
    async seed(n = 200) {
      const locs = ["frigo", "congelateur", "placard"];
      for (let i = 0; i < n; i++) {
        await addIngredient(db, { name: `Article ${String(i + 1).padStart(3, "0")}`, quantity: `${(i % 9) + 1}00g`, location: locs[i % 3], expiry: i % 4 ? addDays(localDate(), (i % 30) - 3) : null });
      }
      return countIngredients(db);
    },
    // Coupure au milieu d'une migration : la table créée doit disparaître, la
    // version et les données rester, une copie préalable exister.
    async simulateInterruptedMigration() {
      const versionBefore = await currentSchemaVersion(db);
      const countBefore = await countIngredients(db);
      const backupsBefore = (await listBackups()).length;
      let error = null;
      try {
        await runMigrations(db, {
          migrations: [
            ...MIGRATIONS,
            {
              version: versionBefore + 1,
              name: "test_panne",
              sql: "create table test_panne (id text primary key); insert into test_panne values ('x');",
              up: async () => {
                throw new Error("panne simulée pendant la migration");
              },
            },
          ],
          beforeMigrate: ({ from, to }) => backupBeforeChange(db, `avant-migration-v${from}-vers-v${to}`),
        });
      } catch (err) {
        error = err.message;
      }
      const leftover = await db.query("select name from sqlite_master where type = 'table' and name = 'test_panne'");
      return {
        error,
        versionBefore,
        versionAfter: await currentSchemaVersion(db),
        countBefore,
        countAfter: await countIngredients(db),
        tableCreated: leftover.length > 0,
        backupsBefore,
        backupsAfter: (await listBackups()).length,
      };
    },
  };
}
