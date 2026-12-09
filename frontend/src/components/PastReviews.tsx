import { btn, card, cx, row, spread, textMeta } from "../ui";
import { PERSONA_COLORS, PERSONA_ORDER } from "./past-reviews/helpers";
import { usePastReviews } from "./past-reviews/usePastReviews";
import ReviewList from "./past-reviews/ReviewList";
import ReviewBody from "./past-reviews/ReviewBody";

export default function PastReviews({
  proposalId,
  currentSha,
}: {
  proposalId: number;
  /** sha of the currently loaded proposal text, so we can flag drift on old reviews */
  currentSha?: string;
  proposalChars?: number;
}) {
  const r = usePastReviews(proposalId);
  const { personas, tab, reviews, currentPersona } = r;

  return (
    <div className={card}>
      <div className={cx(row, spread)} style={{ alignItems: "flex-start", gap: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>Past reviews</h3>
          <div className={textMeta}>
            Three named voices review this proposal and every run is saved so you can
            revisit later. Great for iterating between passes.
          </div>
        </div>
        <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
          {PERSONA_ORDER.map((key) => {
            const meta = personas.find((p) => p.key === key);
            const label = meta?.label || key;
            const count = reviews[key]?.length || 0;
            const on = tab === key;
            const color = PERSONA_COLORS[key];
            return (
              <button
                key={key}
                className={btn({ variant: on ? "primary" : "ghost", size: "sm" })}
                onClick={() => {
                  r.setTab(key);
                  r.setOpenId(reviews[key]?.[0]?.id ?? null);
                  r.setLive("");
                }}
                style={
                  on
                    ? { background: color, color: "#0a0b0d", borderColor: color }
                    : { borderColor: color, color }
                }
                title={meta?.blurb}
              >
                {label} · {count}
              </button>
            );
          })}
        </div>
      </div>

      {currentPersona && (
        <p className={textMeta} style={{ margin: "10px 0 6px" }}>
          <span style={{ color: PERSONA_COLORS[tab], fontWeight: 600 }}>
            {currentPersona.label}
          </span>
          {" — "}
          {currentPersona.blurb}
        </p>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "220px 1fr",
          gap: 12,
          marginTop: 10,
        }}
      >
        {/* Left: list of past runs for this persona */}
        <ReviewList r={r} currentSha={currentSha} />

        {/* Right: the selected review body */}
        <ReviewBody r={r} />
      </div>
    </div>
  );
}
