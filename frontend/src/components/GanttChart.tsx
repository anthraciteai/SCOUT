import { card, cx, row, spinner, spread, textMeta } from "../ui";
import { useEffect, useMemo, useState } from "react";
import { GanttApi, type GanttData } from "../api";
import { computeWindow, markerPct, monthTicks } from "./gantt/helpers";
import GanttRowView from "./gantt/GanttRowView";
import Legend from "./gantt/Legend";

export default function GanttChart() {
  const [data, setData] = useState<GanttData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    GanttApi.load()
      .then((d) => setData(d))
      .catch((e) => setError(e?.response?.data?.detail || e.message || "Gantt failed"))
      .finally(() => setLoading(false));
  }, []);

  const rows = data?.rows || [];
  const now = data?.now_ms || Date.now();
  const { minMs, maxMs } = useMemo(() => computeWindow(rows, now), [rows, now]);
  const ticks = useMemo(() => monthTicks(minMs, maxMs), [minMs, maxMs]);
  const nowPct = markerPct(now, minMs, maxMs);

  if (loading) return <div className={spinner}>Loading deadline gantt…</div>;
  if (error) return <div className={card} style={{ color: "var(--red)" }}>{error}</div>;
  if (rows.length === 0) return null;

  return (
    <div className={card} style={{ padding: 16 }}>
      <div className={cx(row, spread)} style={{ marginBottom: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Deadline gantt</h2>
          <div className={textMeta} style={{ marginTop: 2 }}>
            Pre-release → open → close for every tracked topic. Dots are persona
            reviews you've run; the ember dot is the council verdict.
          </div>
        </div>
        <Legend />
      </div>

      {/* Axis */}
      <div style={{ position: "relative", height: 22, marginBottom: 4 }}>
        {ticks.map((t) => {
          const pct = markerPct(t.at, minMs, maxMs);
          if (pct == null) return null;
          return (
            <div
              key={t.at}
              className={textMeta}
              style={{
                position: "absolute",
                left: `${pct}%`,
                transform: "translateX(-50%)",
                fontSize: 11,
                whiteSpace: "nowrap",
              }}
            >
              {t.label}
            </div>
          );
        })}
      </div>

      {rows.map((r) => (
        <GanttRowView key={r.tracked_id} row={r} minMs={minMs} maxMs={maxMs} nowPct={nowPct} />
      ))}
    </div>
  );
}
