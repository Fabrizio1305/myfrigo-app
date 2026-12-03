// Écran affiché quand la base ne peut pas être ouverte normalement (schéma
// plus récent que l'app, intégrité douteuse, migration impossible). Règle
// reprise de FermPal : pas d'écriture, pas de remise à zéro automatique ; on
// propose la récupération (export) et on explique.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { btnPrimary as btnP } from "../ui/kit.js";
import { buildExportBundle } from "../data/exportImport.js";
import { exportToFile } from "../platform/files.js";
import { platformName } from "../db/openDatabase.js";

const CODES = new Set(["schema_too_new", "integrity", "foreign_keys", "missing_tables"]);

export default function RecoveryScreen({ db, error }) {
  const t = useTranslations("mobile.recovery");
  const [status, setStatus] = useState("");
  const msg = CODES.has(error?.code) ? t(error.code) : t("generic");

  const doExport = async () => {
    try {
      const bundle = await buildExportBundle(db, { platform: platformName() });
      const res = await exportToFile(bundle, { title: t("title") });
      setStatus(res.cancelled ? "" : t("export_ready", { fileName: res.fileName }));
    } catch (err) {
      setStatus(t("export_error", { message: err.message }));
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", fontFamily: "'Inter', system-ui, sans-serif", padding: "calc(20px + env(safe-area-inset-top, 0px)) 20px 20px" }}>
      <div style={{ maxWidth: 500, margin: "0 auto" }}>
        <div style={{ fontSize: 20, fontWeight: 800, color: "var(--text)", margin: "8px 0 16px" }}>{t("title")}</div>
        <div role="alert" style={{ background: "var(--surface)", borderRadius: 14, padding: 16, border: "1.5px solid var(--accent-border)", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.6 }}>{msg}</div>
          <div style={{ fontSize: 12, color: "var(--muted)", fontFamily: "monospace", overflowWrap: "anywhere" }}>
            {error?.code || error?.name} — {error?.message}
          </div>
          {db && <button style={btnP} onClick={doExport}>{t("export")}</button>}
          {status && <div style={{ fontSize: 13, color: "var(--muted)" }}>{status}</div>}
        </div>
      </div>
    </div>
  );
}
