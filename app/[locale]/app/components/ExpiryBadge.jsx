import { useTranslations } from "next-intl";
import { daysUntil } from "@/lib/categories";

export default function ExpiryBadge({ date, estimated }) {
  const t = useTranslations("app");
  if (!date) return null;
  const d = daysUntil(date);
  if (d === null) return null;
  const [y, m, day] = date.split("-");
  const label =
    d < 0 ? t("expiry.expired") :
    d === 0 ? t("expiry.today") :
    d === 1 ? t("expiry.tomorrow") :
    t("expiry.days_left", { d });
  const color = d < 0 ? "#ea580c" : d <= 15 ? "#f59e0b" : "#22c55e";
  return (
    <span
      title={estimated ? t("expiry.estimated_title") : undefined}
      style={{ color, fontSize: 12, fontWeight: 600, marginLeft: 6, whiteSpace: "nowrap" }}
    >
      ● {estimated ? "≈ " : ""}{label} · {day}/{m}/{y.slice(2)}
    </span>
  );
}
