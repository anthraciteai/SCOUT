import { card, cx, empty, kv, row, spinner, spread, subtitle, tagCls, textMeta } from "../../ui";
import KpiBarChart from "../../components/KpiBars";
import KpiTile from "./KpiTile";
import {
  ACCENT,
  buildActivityData,
  buildCouncilData,
  buildFunnelData,
  buildPhaseData,
  timeAgo,
} from "./helpers";
import type { AdminState } from "./useAdmin";

export default function MetricsSection({ a }: { a: AdminState }) {
  const { metrics } = a;
  const k = metrics?.kpis;
  const funnelData = buildFunnelData(metrics);
  const phaseData = buildPhaseData(metrics);
  const councilData = buildCouncilData(metrics);
  const activityData = buildActivityData(metrics);

  return (
    <>
      <h1>Deployment admin</h1>
      <p className={subtitle}>
        Live metrics for this deployment, the people who can access it, and backup/sync of the vault across
        local disk, your AWS S3 cloud, and the on-prem SeaweedFS mirror.
      </p>

      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        <KpiTile label="Tracked SBIRs" value={k?.tracked ?? "…"} sub="in the pipeline" />
        <KpiTile label="Submitted" value={k?.submitted ?? "…"} sub={`${k?.proposals ?? 0} proposals`} />
        <KpiTile label="Reviewed" value={k?.reviewed ?? "…"} sub={`${k?.council_runs ?? 0} council runs`} />
        <KpiTile label="Direct → Phase II" value={k?.direct_to_phase2 ?? "…"} sub="straight-to-II bids" accent="#7be3a6" />
        <KpiTile label="Awarded" value={k?.awarded ?? "…"} sub={`${k?.win_rate ?? 0}% win rate`} accent="#2fcf7a" />
        <KpiTile label="Debriefs" value={k?.debriefs ?? "…"} sub="loss feedback on file" />
      </div>

      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", marginTop: 12 }}>
        <div className={card} style={{ margin: 0 }}>
          <h3 style={{ marginTop: 0 }}>Pipeline funnel</h3>
          {!metrics ? (
            <div className={spinner}>Loading…</div>
          ) : funnelData.every((f) => f.value === 0) ? (
            <div className={empty}>No tracked SBIRs yet.</div>
          ) : (
            <KpiBarChart data={funnelData} ariaLabel="SBIR pipeline funnel by stage" height={220} />
          )}
        </div>

        <div className={card} style={{ margin: 0 }}>
          <h3 style={{ marginTop: 0 }}>Council verdicts</h3>
          {metrics ? (
            <>
              <KpiBarChart data={councilData} ariaLabel="Council verdicts GO, LEAN, NO-GO" height={150} />
              <div className={cx(row, spread)} style={{ marginTop: 10, alignItems: "baseline" }}>
                <div>
                  <div className={kv}>Average fit score</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: ACCENT }}>
                    {metrics.council.avg_fit}
                    <span style={{ fontSize: 13, color: "var(--muted)" }}>/100</span>
                  </div>
                </div>
                <div className={textMeta} style={{ textAlign: "right" }}>
                  {metrics.council.runs} runs · {metrics.council.topics} topics
                  <br />
                  {metrics.council.go_rate}% lean GO or better
                </div>
              </div>
            </>
          ) : (
            <div className={spinner}>Loading…</div>
          )}
        </div>

        <div className={card} style={{ margin: 0 }}>
          <h3 style={{ marginTop: 0 }}>Phase mix</h3>
          {metrics ? (
            metrics.phases.total === 0 ? (
              <div className={empty}>No cost workbooks started yet.</div>
            ) : (
              <>
                <KpiBarChart data={phaseData} ariaLabel="Proposal phase mix" height={150} />
                <div className={textMeta} style={{ marginTop: 8 }}>
                  A direct-to-Phase-II pursuit skips Phase I when the solicitation allows it — recorded here so you can
                  stand behind it.
                </div>
              </>
            )
          ) : (
            <div className={spinner}>Loading…</div>
          )}
        </div>

        <div className={card} style={{ margin: 0 }}>
          <h3 style={{ marginTop: 0 }}>Activity</h3>
          {metrics ? (
            <>
              <div className={cx(row, spread)} style={{ alignItems: "baseline" }}>
                <div style={{ fontSize: 26, fontWeight: 800 }}>{metrics.activity.total_events}</div>
                <div className={textMeta}>recorded LLM operations</div>
              </div>
              {activityData.length > 1 && (
                <KpiBarChart data={activityData} ariaLabel="Activity by day" height={130} horizontal={false} />
              )}
              <div className={row} style={{ gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                {metrics.activity.op_totals.slice(0, 6).map((o) => (
                  <span className={tagCls} key={o.op}>{o.op} · {o.count}</span>
                ))}
                {metrics.activity.op_totals.length === 0 && <span className={textMeta}>No activity recorded yet.</span>}
              </div>
              {metrics.activity.recent.length > 0 && (
                <details style={{ marginTop: 10 }}>
                  <summary className={textMeta}>recent events</summary>
                  <div style={{ maxHeight: 180, overflow: "auto", marginTop: 6 }}>
                    {metrics.activity.recent.slice(0, 25).map((r, i) => (
                      <div key={i} className={textMeta} style={{ padding: "2px 0" }}>
                        <strong>{r.user_id}</strong> · {r.op} {r.model ? `· ${r.model}` : ""} · {timeAgo(r.at)}
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </>
          ) : (
            <div className={spinner}>Loading…</div>
          )}
        </div>
      </div>
    </>
  );
}
