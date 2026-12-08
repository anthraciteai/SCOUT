import { Link } from "react-router-dom";
import { btn, card, cx, pill, row, spread, textMeta } from "../../ui";
import type { TopicsRanking } from "./useTopicsRanking";
import type { TopicsBoard } from "./useTopicsBoard";

interface AuthUser {
  roles?: string[];
  verification_status?: string;
}

/** Header actions + rank-view pills + stats strip + policy card. */
export default function RankBar({
  ranking,
  board,
  user,
}: {
  ranking: TopicsRanking;
  board: TopicsBoard;
  user: AuthUser | null | undefined;
}) {
  const { inbox, loading, scanning, scan, rankView, selectRankView, me } = ranking;
  const { deepRunning, deepScoreTop, showChart, setShowChart, councilThreshold, canMasterOverride } = board;
  const allMatches = inbox?.matches || [];
  const topScore = allMatches.reduce((mx, m) => Math.max(mx, m.score || 0), 0);
  const strongCount = allMatches.filter((m) => m.score >= 20).length;

  return (
    <>
      <div className={cx(row, spread)} style={{ alignItems: "center", marginBottom: 6 }}>
        <h1 style={{ margin: 0 }}>Topics</h1>
        <div className={row}>
          <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => scan(true)} disabled={scanning || deepRunning}>
            {scanning ? "Re-ranking…" : "Re-rank"}
          </button>
          <button
            className={btn({ variant: "ghost", size: "sm" })}
            onClick={() => deepScoreTop(5)}
            disabled={deepRunning || scanning || strongCount === 0}
            title="Optional. Runs the full council on the top ranked matches."
          >
            Deep-score top 5
          </button>
        </div>
      </div>

      <div className={row} style={{ gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "center" }}>
        <span className={textMeta} style={{ marginRight: 4 }}>
          Ranking
        </span>
        <button
          type="button"
          className={pill(rankView === "average" ? "vein" : "muted")}
          onClick={() => void selectRankView("average")}
          disabled={loading || scanning}
          title="Mean score across every cached LLM re-rank"
        >
          Average
          {inbox?.averaged_models?.length ? ` · ${inbox.averaged_models.length}` : ""}
        </button>
        {(inbox?.available_models || []).map((m) => {
          const id = m.id || "default";
          const active = rankView === id || (rankView === "default" && !m.id);
          return (
            <button
              key={m.key || id}
              type="button"
              className={pill(active ? "green" : "muted")}
              onClick={() => void selectRankView(id === "default" ? "" : id)}
              disabled={loading || scanning}
              title={
                m.scanned_at
                  ? `${m.label} · ${m.match_count} topics · ${new Date(m.scanned_at).toLocaleString()}`
                  : m.label
              }
            >
              {m.label}
            </button>
          );
        })}
        {!(inbox?.available_models || []).length && (
          <span className={textMeta}>No model caches yet — Re-rank once.</span>
        )}
      </div>

      <div className={row} style={{ gap: 14, marginBottom: 12, flexWrap: "wrap" }}>
        <span className={textMeta}>
          <strong className="text-ink">{allMatches.length}</strong> ranked
          {rankView === "average" ? " (avg)" : ""}
        </span>
        <span className={textMeta}>
          top <strong className="text-ink">{Math.round(topScore)}</strong>
        </span>
        <span className={textMeta}>
          <strong className="text-ink">{strongCount}</strong> ≥ 20
        </span>
        {inbox?.scanned_at && (
          <span className={textMeta}>
            updated {new Date(inbox.scanned_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </span>
        )}
        {me ? (
          <span className={textMeta}>
            ME: <strong className="text-ink">{me.name}</strong> · <Link to="/profile">edit</Link>
          </span>
        ) : (
          <span className={textMeta}>
            No ME resume — <Link to="/profile">add one</Link> for Flint
          </span>
        )}
        <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => setShowChart((v) => !v)}>
          {showChart ? "Hide chart" : "Show chart"}
        </button>
      </div>
      <div className={card} style={{ marginBottom: 10 }}>
        <div className={textMeta}>
          Policy: council gate {councilThreshold}+ · override{" "}
          <strong className="text-ink">{canMasterOverride ? "enabled by role" : "not enabled"}</strong>
          {user?.roles?.length ? <> · roles: {user.roles.join(", ")}</> : null}
          {user?.verification_status && user.verification_status !== "verified" ? (
            <> · verification: {user.verification_status}</>
          ) : null}
        </div>
      </div>
    </>
  );
}
