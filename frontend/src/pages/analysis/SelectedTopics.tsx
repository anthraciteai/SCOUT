import { btn, card, cx, row, spread, textMeta } from "../../ui";
import { Link } from "react-router-dom";
import type { AnalysisState } from "./useAnalysis";

export default function SelectedTopics({ a }: { a: AnalysisState }) {
  const { ids, selected, toggle, clear, running, run } = a;
  return (
    <div className={card}>
      <div className={cx(row, spread)}>
        <strong>Selected topics ({ids.length})</strong>
        {ids.length > 0 && (
          <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={clear}>
            Clear
          </button>
        )}
      </div>
      {ids.length === 0 && (
        <div className={textMeta} style={{ marginTop: 8 }}>
          No topics selected. Go to <Link to="/">Topics</Link> (Catalog view) and pick some.
        </div>
      )}
      {ids.map((tid) => {
        const t = selected[tid];
        return (
          <div key={tid} className={cx(row, spread)} style={{ padding: "6px 0" }}>
            <span style={{ fontSize: 14 }}>
              {t.topicCode || t.finalTopicCode} — {t.topicTitle || t.title}
            </span>
            <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => toggle(t)}>
              remove
            </button>
          </div>
        );
      })}
      {ids.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <button className={btn()} onClick={run} disabled={running}>
            {running ? "Analyzing…" : "Run Analysis"}
          </button>
        </div>
      )}
    </div>
  );
}
