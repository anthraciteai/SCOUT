import { btn, card, textMeta } from "../../ui";
import type { ProposalsState } from "./useProposals";

export default function ProposalList({ p }: { p: ProposalsState }) {
  return (
    <div style={{ width: 240 }}>
      <button className={btn({ size: 'sm' })} onClick={p.newDraft} style={{ marginBottom: 10 }}>
        + New draft
      </button>
      {p.list.map((pr) => (
        <div
          key={pr.id}
          className={card}
          style={{
            padding: 10,
            cursor: "pointer",
            borderColor: p.current?.id === pr.id ? "var(--accent)" : "var(--border)",
          }}
          onClick={() => p.edit(pr)}
        >
          <div style={{ fontSize: 14, fontWeight: 600 }}>{pr.title}</div>
          <div className={textMeta}>
            {pr.status} · {new Date(pr.updated_at).toLocaleDateString()}
            {pr.topic_code ? ` · ${pr.topic_code}` : ""}
          </div>
          <button
            className={btn({ variant: 'danger', size: 'sm' })}
            onClick={(e) => {
              e.stopPropagation();
              p.remove(pr);
            }}
            style={{ marginTop: 6 }}
          >
            delete
          </button>
        </div>
      ))}
    </div>
  );
}
