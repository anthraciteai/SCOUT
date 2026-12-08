import { btn, cx, empty, row, spread, textMeta } from "../../ui";
import type { AnalysisRun, MatchItem, Topic } from "../../types";
import TopicRow from "./TopicRow";
import type { TopicsBoard } from "./useTopicsBoard";

interface Selection {
  toggle: (t: Topic) => void;
  isSelected: (id: string) => boolean;
}

export default function TopicsTable({
  pageRows,
  latestByTopic,
  total,
  pages,
  pageSafe,
  board,
  selection,
}: {
  pageRows: { t: Topic; m?: MatchItem }[];
  latestByTopic: Map<string, AnalysisRun>;
  total: number;
  pages: number;
  pageSafe: number;
  board: TopicsBoard;
  selection: Selection;
}) {
  const { vaultIndex, openId, useDsip, dsipLoading, clearFilters, goPage } = board;

  return (
    <>
      {pageRows.length > 0 && (
        <div className="overflow-x-auto rounded-card border border-hair bg-card-grad">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="w-8" />
                <th className="w-20">Score</th>
                <th>Topic</th>
                <th className="w-36">Program</th>
                <th className="w-28">Status</th>
                <th className="w-28">Due</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody>
              {pageRows.map(({ t, m }) => (
                <TopicRow
                  key={t.topicId}
                  t={t}
                  m={m}
                  prior={latestByTopic.get(t.topicId)}
                  ws={vaultIndex[t.topicId]}
                  expanded={openId === t.topicId}
                  selected={selection.isSelected(t.topicId)}
                  onToggleSelect={() => selection.toggle(t)}
                  board={board}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!(useDsip && dsipLoading) && pageRows.length === 0 && (
        <div className={empty}>
          No topics match these filters.{" "}
          <button className={btn({ variant: "ghost", size: "sm" })} onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      )}

      {pages > 1 && (
        <div className={cx(row, spread)} style={{ marginTop: 12, marginBottom: 16 }}>
          <span className={textMeta}>
            {total} topic{total === 1 ? "" : "s"}
            {useDsip ? " on DSIP" : " ranked for you"}
          </span>
          <div className={row}>
            <button className={btn({ variant: "ghost", size: "sm" })} disabled={pageSafe <= 0 || dsipLoading} onClick={() => goPage(pageSafe - 1)}>
              ← Prev
            </button>
            <span className={textMeta}>
              Page {pageSafe + 1} / {pages}
            </span>
            <button className={btn({ variant: "ghost", size: "sm" })} disabled={pageSafe + 1 >= pages || dsipLoading} onClick={() => goPage(pageSafe + 1)}>
              Next →
            </button>
          </div>
        </div>
      )}
    </>
  );
}
