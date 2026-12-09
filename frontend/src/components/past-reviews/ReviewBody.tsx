import { cx, row, spread, stream, textMeta } from "../../ui";
import { type ProposalReview } from "../../api";
import { scoreColor, timeAgo } from "./helpers";
import type { PastReviewsState } from "./usePastReviews";

export default function ReviewBody({ r }: { r: PastReviewsState }) {
  const { openId, bodyToShow, scoreShown, currentPersona, openReview, streaming } = r;
  return (
    <div>
      {openId === "live" && !bodyToShow && (
        <div className={textMeta}>Streaming {currentPersona?.label} review…</div>
      )}
      {bodyToShow ? (
        <div>
          {scoreShown != null && (
            <div
              className={cx(row, spread)}
              style={{
                marginBottom: 8,
                padding: "8px 12px",
                borderRadius: 6,
                background: `${scoreColor(scoreShown)}18`,
                borderLeft: `4px solid ${scoreColor(scoreShown)}`,
              }}
            >
              <strong>
                {currentPersona?.label} score{" "}
                <span style={{ color: scoreColor(scoreShown) }}>{scoreShown}</span> / 100
              </strong>
              <span className={textMeta} style={{ fontSize: 12 }}>
                {openId === "live" ? "live" : timeAgo((openReview as ProposalReview).created_at)}
              </span>
            </div>
          )}
          <pre
            className={stream}
            style={{
              whiteSpace: "pre-wrap",
              fontSize: 13,
              lineHeight: 1.5,
              maxHeight: 560,
              overflow: "auto",
            }}
          >
            {bodyToShow}
          </pre>
        </div>
      ) : (
        !streaming && (
          <div className={textMeta} style={{ padding: 12 }}>
            Pick a past review on the left, or run a new {currentPersona?.label} review.
          </div>
        )
      )}
    </div>
  );
}
