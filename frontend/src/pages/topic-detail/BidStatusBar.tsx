import { Link } from "react-router-dom";
import { btn, card, cx, kv, pill, row, spread, textMeta } from "../../ui";
import type { TopicDetailState } from "./useTopicDetail";

export default function BidStatusBar({ d }: { d: TopicDetailState }) {
  const { id, tracked, stages, track, updateTracked, createLinkedProposal } = d;
  return (
    <div className={card} style={{ margin: 0, borderColor: tracked ? "var(--green)" : "var(--border)" }}>
      {!tracked ? (
        <div className={cx(row, spread)}>
          <div>
            <strong>Pursuing this topic?</strong>{" "}
            <span className={textMeta}>Record it in one click — no trip to the Tracker.</span>
          </div>
          <div className={row}>
            <button className={btn({ size: "sm" })} onClick={() => track("submitted", "Recorded your bid")}>
              I bid on this
            </button>
            <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => track("watching", "Watching topic")}>
              Watch
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className={cx(row, spread)}>
            <div className={row} style={{ gap: 10 }}>
              <span className={pill("green")}>In your pipeline</span>
              <label className={cx(kv, row)} style={{ gap: 6 }}>
                Stage
                <select value={tracked.status} onChange={(e) => updateTracked({ status: e.target.value })}>
                  {stages.map((s) => (
                    <option key={s} value={s}>
                      {s.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </label>
              <label className={cx(kv, row)} style={{ gap: 6 }}>
                Outcome
                <select value={tracked.outcome || ""} onChange={(e) => updateTracked({ outcome: e.target.value })}>
                  {["", "pending", "awarded", "not_selected", "withdrawn"].map((o) => (
                    <option key={o} value={o}>
                      {o ? o.replace(/_/g, " ") : "—"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className={row}>
              <button className={btn({ variant: "ghost", size: "sm" })} onClick={createLinkedProposal}>
                Linked proposal
              </button>
              <Link className={btn({ variant: "ghost", size: "sm" })} to={`/desk/${id}`}>
                Group desk →
              </Link>
            </div>
          </div>
          <textarea
            rows={2}
            defaultValue={tracked.notes}
            placeholder="Bid notes…"
            onBlur={(e) => {
              if (e.target.value !== tracked.notes) updateTracked({ notes: e.target.value });
            }}
          />
        </div>
      )}
    </div>
  );
}
