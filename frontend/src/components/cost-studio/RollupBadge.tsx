import { textMeta } from "../../ui";
import type { CostRollup } from "../../api";

export default function RollupBadge({
  rollup,
  cap,
}: {
  rollup: CostRollup;
  cap: number | null;
}) {
  const over = cap != null && rollup.total > cap;
  return (
    <div style={{ textAlign: "right" }}>
      <div
        style={{
          fontSize: 22,
          fontWeight: 800,
          color: over ? "var(--red)" : "var(--green)",
        }}
      >
        ${Math.round(rollup.total).toLocaleString()}
      </div>
      {cap != null && (
        <div className={textMeta} style={{ fontSize: 11 }}>
          {over ? "over" : "under"} cap by $
          {Math.abs(Math.round(rollup.headroom || 0)).toLocaleString()}
        </div>
      )}
    </div>
  );
}
