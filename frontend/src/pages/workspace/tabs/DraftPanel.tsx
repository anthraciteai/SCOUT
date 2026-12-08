import { agentGrid, btn, card, cx, row, spread, stream, textMeta } from "../../../ui";
import type { WsDraft } from "../useDraft";

export default function DraftPanel({ draft }: { draft: WsDraft }) {
  const {
    draft: text, setDraft, seedDraft, saveToDesk, saving,
    feedback, feedbackBusy, runFeedback,
  } = draft;
  return (
    <div className={agentGrid}>
      <div className={card}>
        <div className={cx(row, spread)}>
          <h3 style={{ margin: 0 }}>Volume 2 draft</h3>
          <div className={row}>
            <button className={btn({ variant: "ghost", size: "sm" })} onClick={seedDraft}>
              Seed Vol 2 headings
            </button>
            <button className={btn({ variant: "ghost", size: "sm" })} onClick={saveToDesk} disabled={saving}>
              {saving ? "Saving…" : "Save to Group desk"}
            </button>
          </div>
        </div>
        <textarea
          rows={18}
          value={text}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="After the huddle, seed official Vol 2 headings and write from your notes — not from invented personnel."
        />
      </div>
      <div className={card}>
        <div className={cx(row, spread)}>
          <h3 style={{ margin: 0 }}>Live feedback</h3>
          <button className={btn({ variant: "ghost", size: "sm" })} onClick={runFeedback} disabled={feedbackBusy}>
            {feedbackBusy ? "Reviewing…" : "Get feedback"}
          </button>
        </div>
        {feedback ? (
          <pre className={stream}>{feedback}</pre>
        ) : (
          <p className={textMeta}>
            Optional: check a draft against this topic after you have real fill plans for open
            gaps.
          </p>
        )}
      </div>
    </div>
  );
}
