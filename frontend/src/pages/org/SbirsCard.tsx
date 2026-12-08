import { Link } from "react-router-dom";
import { card, cx, empty, pill, row, spread, textMeta, topicTitleCls } from "../../ui";
import type { OrgState } from "./useOrg";

export default function SbirsCard({ o }: { o: OrgState }) {
  const { sbirs } = o;
  return (
    <div className={card}>
      <h2 style={{ marginTop: 0 }}>Federated SBIRs</h2>
      <p className={textMeta}>
        Union of your sbir.txt and group capture/sbir.txt. Cached council/Flint skip the LLM.
        Shared writing is on Group desk, and only for SBIRs in the pipeline.
      </p>
      {sbirs.length === 0 && <div className={empty}>None yet — Flint or Council a topic from Topics.</div>}
      {sbirs.map((s) => (
        <div key={s.topic_id} className={cx(row, spread)} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
          <div>
            <Link to={`/topic/${s.topic_id}`} className={topicTitleCls}>
              {s.topic_code || s.topic_id} — {s.title}
            </Link>
            <div className={textMeta}>writers: {s.writers.join(", ") || "—"}</div>
          </div>
          <div className={row}>
            {s.cached_council && <span className={pill('green')}>council cached</span>}
            {s.cached_flint && <span className={pill('yellow')}>flint cached</span>}
            {(s.chat_turns || 0) > 0 && <span className={pill()}>{s.chat_turns} chat turns</span>}
            {s.has_shared_proposal && <span className={pill()}>shared draft</span>}
            {(s.overlap_count || 0) > 0 && (
              <span className={pill('yellow')}>
                {s.overlap_count} overlap{s.overlap_count === 1 ? "" : "s"}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
