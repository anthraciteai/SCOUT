import { btn, card, cx, row, spread, textMeta } from "../../ui";
import { CouncilCard } from "../Analysis";
import type { TopicDetailState } from "./useTopicDetail";

export default function FullCouncilCard({ d }: { d: TopicDetailState }) {
  const { run, analyzing, analyze } = d;
  return (
    <div className={card} style={{ margin: 0 }}>
      <div className={cx(row, spread)}>
        <div>
          <h3 style={{ margin: 0 }}>Full council</h3>
          <div className={textMeta}>Runs every voice together into one scored verdict. Slower — optional.</div>
        </div>
        <button className={btn({ variant: run ? "ghost" : "primary", size: "sm" })} onClick={analyze} disabled={analyzing}>
          {analyzing ? "Running council…" : run ? "Re-run council" : "Run council"}
        </button>
      </div>
      {run?.result && (
        <div style={{ marginTop: 12 }}>
          {run.cached && (
            <div className={textMeta} style={{ marginBottom: 6 }}>
              Serving cached council from the vault — Re-run to regenerate.
            </div>
          )}
          <CouncilCard run={run} />
        </div>
      )}
    </div>
  );
}
