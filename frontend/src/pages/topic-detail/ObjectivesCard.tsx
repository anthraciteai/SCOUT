import { card, cx, kv, row, spread, tagCls, textMeta } from "../../ui";
import type { TopicDetailState } from "./useTopicDetail";

export default function ObjectivesCard({ d }: { d: TopicDetailState }) {
  const obj = d.agents?.objectives;
  if (!obj) return null;
  return (
    <div className={card} style={{ margin: 0 }}>
      <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 15 }}>Objectives</h3>
        <span className={tagCls}>Scout · shared</span>
      </div>
      {obj.summary && (
        <p style={{ marginTop: 0, fontSize: 14, lineHeight: 1.6 }}>{obj.summary}</p>
      )}
      <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8 }}>
        {(obj.objectives || []).map((o, i) => (
          <li key={i} style={{ fontSize: 14, lineHeight: 1.55 }}>
            <strong className="text-ink">{o.title}</strong>
            {o.detail ? <> — {o.detail}</> : null}
            {o.evidence ? (
              <div className={textMeta} style={{ marginTop: 2, fontStyle: "italic" }}>“{o.evidence}”</div>
            ) : null}
          </li>
        ))}
      </ol>
      {!!(obj.deliverables || []).length && (
        <div style={{ marginTop: 10 }}>
          <div className={kv} style={{ marginBottom: 4 }}>Deliverables</div>
          <div className={cx(row)} style={{ gap: 6 }}>
            {(obj.deliverables || []).map((x, i) => (
              <span key={i} className={tagCls}>{x}</span>
            ))}
          </div>
        </div>
      )}
      {!!(obj.constraints || []).length && (
        <div style={{ marginTop: 10 }}>
          <div className={kv} style={{ marginBottom: 4 }}>Constraints</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {(obj.constraints || []).map((c, i) => (
              <li key={i} style={{ fontSize: 13.5, lineHeight: 1.5 }}>{c}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
