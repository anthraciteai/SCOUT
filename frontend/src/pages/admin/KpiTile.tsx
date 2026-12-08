import { textMeta } from "../../ui";

export default function KpiTile({ label, value, sub, accent }: { label: string; value: string | number; sub?: string; accent?: string }) {
  return (
    <div
      className="rounded-xl p-3"
      style={{ border: "1px solid var(--border)", background: "var(--surface-2)", minWidth: 0 }}
    >
      <div className={textMeta} style={{ textTransform: "uppercase", letterSpacing: ".04em", fontSize: 11 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, marginTop: 2, color: accent || "var(--text)" }}>{value}</div>
      {sub && <div className={textMeta} style={{ marginTop: 2 }}>{sub}</div>}
    </div>
  );
}
