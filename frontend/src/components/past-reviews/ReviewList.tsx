import { btn, cx, row, spread, textMeta } from "../../ui";
import { PERSONA_COLORS, parseScore, scoreColor, timeAgo } from "./helpers";
import type { PastReviewsState } from "./usePastReviews";

export default function ReviewList({
  r,
  currentSha,
}: {
  r: PastReviewsState;
  currentSha?: string;
}) {
  const { tab, currentPersona, list, openId, streaming } = r;
  return (
    <div>
      <button
        className={btn({ size: 'sm' })}
        style={{
          width: "100%",
          marginBottom: 8,
          background: PERSONA_COLORS[tab],
          color: "#0a0b0d",
          borderColor: PERSONA_COLORS[tab],
        }}
        onClick={r.runReview}
        disabled={streaming}
      >
        {streaming ? "Reviewing…" : `Run ${currentPersona?.label || tab} review`}
      </button>
      {streaming && (
        <button className={btn({ variant: 'danger', size: 'sm' })} style={{ width: "100%" }} onClick={r.stop}>
          Stop
        </button>
      )}
      {list.length === 0 && !streaming && (
        <div className={textMeta} style={{ fontSize: 12 }}>
          No {tab} reviews saved yet. Run one — the snapshot is kept forever.
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
        {list.map((rv) => {
          const score = parseScore(rv.body);
          const active = openId === rv.id;
          const drift = currentSha && rv.proposal_sha && currentSha !== rv.proposal_sha;
          return (
            <div
              key={rv.id}
              onClick={() => {
                r.setOpenId(rv.id);
                r.setLive("");
              }}
              style={{
                cursor: "pointer",
                padding: "8px 10px",
                borderRadius: 6,
                border: `1px solid ${active ? PERSONA_COLORS[tab] : "var(--border)"}`,
                background: active ? "rgba(255,255,255,0.03)" : "transparent",
              }}
              title={`${rv.proposal_chars} chars${drift ? " · proposal has changed since this review" : ""}`}
            >
              <div className={cx(row, spread)} style={{ gap: 6 }}>
                <strong style={{ fontSize: 12 }}>{timeAgo(rv.created_at)}</strong>
                <span
                  style={{
                    fontSize: 11,
                    color: scoreColor(score),
                    fontWeight: 700,
                  }}
                >
                  {score != null ? `${score}` : "—"}
                </span>
              </div>
              <div className={textMeta} style={{ fontSize: 11, marginTop: 2 }}>
                {rv.proposal_chars} chars
                {drift ? " · drifted" : ""}
                {rv.model ? ` · ${rv.model}` : ""}
              </div>
              <button
                className={btn({ variant: 'danger', size: 'sm' })}
                onClick={(e) => {
                  e.stopPropagation();
                  r.deleteReview(rv.id);
                }}
                style={{ marginTop: 4, fontSize: 10, padding: "2px 6px" }}
              >
                delete
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
