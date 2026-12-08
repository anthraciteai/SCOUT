import { cx, pill, row, spinner, textMeta } from "../../ui";
import type { MasterState } from "./useMaster";

export default function TopicListAside({ m }: { m: MasterState }) {
  const { q, setQ, onlyEdited, setOnlyEdited, loadingList, filtered, selId, loadTopic } = m;
  return (
    <aside style={{ width: 240, flexShrink: 0 }}>
      <h1 style={{ margin: 0, fontSize: 18 }}>Master</h1>
      <div className={textMeta} style={{ marginBottom: 8 }}>
        Document left · model table right
      </div>
      <input placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: "100%" }} />
      <label className={cx(row, "my-2 text-[12px] text-muted")}>
        <input type="checkbox" checked={onlyEdited} onChange={(e) => setOnlyEdited(e.target.checked)} /> edited only
      </label>
      <div style={{ maxHeight: "calc(100vh - 200px)", overflow: "auto" }} className="flex flex-col gap-1">
        {loadingList ? (
          <div className={spinner}>Loading…</div>
        ) : (
          filtered.map((t) => (
            <button
              key={t.topic_id}
              onClick={() => loadTopic(t.topic_id)}
              className={cx(
                "rounded-[10px] border px-2.5 py-1.5 text-left transition-colors",
                selId === t.topic_id ? "border-ember bg-ember/10" : "border-hair bg-surface2/40 hover:border-hairstrong",
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[12px] font-bold text-ink">{t.topic_code || t.topic_id.slice(0, 10)}</span>
                {t.has_draft && <span className={pill("yellow")}>draft</span>}
              </div>
              <div className="truncate text-[11.5px] text-muted">{t.title}</div>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
