import { card, cx, kv, pill, row, spread, tagCls } from "../../ui";
import AddressedBefore from "../../components/AddressedBefore";
import type { TopicDetailState } from "./useTopicDetail";

export default function ProgramOfficeCard({ d }: { d: TopicDetailState }) {
  const po = d.agents?.program_office;
  if (!po) return null;
  return (
    <div className={card} style={{ margin: 0 }}>
      <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 15 }}>Program office — intent &amp; scoring</h3>
        <span className={tagCls}>Scout · shared</span>
      </div>
      {po.sponsor_intent && (
        <p style={{ marginTop: 0, fontSize: 14, lineHeight: 1.6 }}>{po.sponsor_intent}</p>
      )}
      {po.mission_context && (
        <p style={{ marginTop: 0, fontSize: 13.5, lineHeight: 1.55 }} className="text-muted">
          {po.mission_context}
        </p>
      )}
      {!!(po.evaluation_criteria || []).length && (
        <div style={{ marginTop: 6 }}>
          <div className={kv} style={{ marginBottom: 6 }}>How it's scored</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(po.evaluation_criteria || []).map((c, i) => (
              <div key={i} className="rounded-[10px] border border-hair p-2.5">
                <div className={cx(row, spread)}>
                  <strong className="text-ink" style={{ fontSize: 13.5 }}>{c.criterion}</strong>
                  {c.weight ? <span className={pill("davy")}>{c.weight}</span> : null}
                </div>
                {c.what_they_look_for ? (
                  <div style={{ fontSize: 13, lineHeight: 1.5, marginTop: 4 }}>{c.what_they_look_for}</div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      )}
      {!!(po.winning_bid || []).length && (
        <div style={{ marginTop: 10 }}>
          <div className={kv} style={{ marginBottom: 4 }}>A winning bid shows</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {(po.winning_bid || []).map((w, i) => (
              <li key={i} style={{ fontSize: 13.5, lineHeight: 1.5 }}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {!!(po.red_flags || []).length && (
        <div style={{ marginTop: 10 }}>
          <div className={kv} style={{ marginBottom: 6 }}>Red flags</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(po.red_flags || []).map((r, i) => (
              <div key={i} className="rounded-[10px] border border-hair p-2.5">
                <div style={{ fontSize: 13.5, lineHeight: 1.5 }} className="text-amber">{r}</div>
                <AddressedBefore query={r} topicId={d.id} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
