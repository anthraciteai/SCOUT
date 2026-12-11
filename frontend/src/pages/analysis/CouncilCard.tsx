import { agentGrid, card, cx, grow, kv, pill, row, scoreCls, spread, textMeta, topicTitleCls } from "../../ui";
import { Link } from "react-router-dom";
import type { AnalysisRun, AgentResult, TeamRecommendation, HewerResult } from "../../types";
import TeamCard from "../../components/TeamCard";
import HewerCard, { liftColor, liftLabel } from "../../components/HewerCard";
import FlintCard, { type FlintResult } from "../../components/FlintCard";
import { AgentCard, List, recClass } from "./helpers";

export function CouncilCard({ run }: { run: AnalysisRun }) {
  const council = run.result?.council || {};
  const allAgents = run.result?.agents || {};
  const collier = allAgents["Collier"] as TeamRecommendation | undefined;
  const hewer = allAgents["Hewer"] as HewerResult | undefined;
  const flint = allAgents["Flint"] as FlintResult | undefined;
  const agents = Object.fromEntries(
    Object.entries(allAgents).filter(([k]) => k !== "Collier" && k !== "Hewer" && k !== "Flint")
  );
  const score = council.fit_score ?? run.fit_score;
  const scoreColor =
    score == null ? "var(--muted)" : score >= 70 ? "var(--green)" : score >= 45 ? "var(--yellow)" : "var(--red)";
  const lift = hewer?.heavy_lift ?? run.heavy_lift;

  return (
    <div className={card}>
      <div className={cx(row, spread)}>
        <div>
          <Link to={`/topic/${run.topic_id}`} className={topicTitleCls}>
            {run.topic_code} — {run.title}
          </Link>
          <div className={textMeta}>
            model: {run.model} · {new Date(run.created_at).toLocaleString()}
          </div>
        </div>
        <div className={row} style={{ gap: 20, alignItems: "flex-start" }}>
          <div style={{ textAlign: "right" }}>
            <div className={scoreCls()} style={{ color: scoreColor }}>
              {score != null ? Math.round(Number(score)) : "—"}
              <span style={{ fontSize: 14, color: "var(--muted)" }}> /100</span>
            </div>
            <span className={pill(recClass(council.recommendation))}>
              {council.recommendation || "N/A"}
            </span>
            <div className={textMeta} style={{ fontSize: 11 }}>fit</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className={scoreCls()} style={{ color: liftColor(lift) }}>
              {lift != null ? Number(lift) : "—"}
              <span style={{ fontSize: 14, color: "var(--muted)" }}> /10</span>
            </div>
            <span className={pill()} style={{ borderColor: liftColor(lift), color: liftColor(lift) }}>
              {liftLabel(lift)}
            </span>
            <div className={textMeta} style={{ fontSize: 11 }}>heavy lift</div>
          </div>
        </div>
      </div>

      {run.products_changed && (
        <div className={textMeta} style={{ color: "var(--yellow)", marginTop: 8 }}>
          Your product descriptions changed since this Council ran. Re-run to weigh the current versions.
        </div>
      )}
      {run.result?.products_used && run.result.products_used.length > 0 && (
        <div className={textMeta} style={{ marginTop: 6 }}>
          Products weighed: {run.result.products_used.join(", ")}
        </div>
      )}

      {council.decision_summary && (
        <p style={{ fontSize: 14, lineHeight: 1.6 }}>{council.decision_summary}</p>
      )}
      {council.rationale && !council.decision_summary && (
        <p style={{ fontSize: 14, lineHeight: 1.6 }}>{council.rationale}</p>
      )}

      <div className={row} style={{ alignItems: "flex-start", gap: 24 }}>
        <div className={grow}>
          <div className={kv}>Top strengths</div>
          <List items={council.top_strengths} />
        </div>
        <div className={grow}>
          <div className={kv}>Top risks</div>
          <List items={council.top_risks} />
        </div>
      </div>

      {(council.customer_need || council.transition_path || council.competition_landscape) && (
        <div className={row} style={{ alignItems: "flex-start", gap: 24, marginTop: 8 }}>
          {typeof council.customer_need === "string" && council.customer_need && (
            <div className={grow}>
              <div className={kv}>Customer need</div>
              <div style={{ fontSize: 13 }}>{council.customer_need}</div>
            </div>
          )}
          {typeof council.competition_landscape === "string" && council.competition_landscape && (
            <div className={grow}>
              <div className={kv}>Competition</div>
              <div style={{ fontSize: 13 }}>{council.competition_landscape}</div>
            </div>
          )}
          {typeof council.transition_path === "string" && council.transition_path && (
            <div className={grow}>
              <div className={kv}>
                Transition path
                {typeof council.win_probability === "number" && ` · ${council.win_probability}% win odds`}
              </div>
              <div style={{ fontSize: 13 }}>{council.transition_path}</div>
            </div>
          )}
        </div>
      )}

      {hewer && (
        <div
          className={card}
          style={{ marginTop: 10, background: "var(--panel-2)", borderColor: liftColor(lift) }}
        >
          <HewerCard rec={hewer} />
        </div>
      )}

      {flint && (
        <div
          className={card}
          style={{ marginTop: 10, background: "var(--panel-2)", borderColor: "#e6c07b" }}
        >
          <FlintCard rec={flint} />
        </div>
      )}

      {collier && (
        <div
          className={card}
          style={{ marginTop: 10, background: "var(--panel-2)", borderColor: "#c98b3a" }}
        >
          <TeamCard rec={collier} />
        </div>
      )}

      <details style={{ marginTop: 10 }}>
        <summary style={{ cursor: "pointer", color: "var(--accent)" }}>
          Agent breakdown ({Object.keys(agents).length})
        </summary>
        <div className={agentGrid} style={{ marginTop: 10 }}>
          {Object.entries(agents).map(([name, data]) => (
            <AgentCard key={name} name={name} data={data as AgentResult} />
          ))}
        </div>
      </details>
    </div>
  );
}
