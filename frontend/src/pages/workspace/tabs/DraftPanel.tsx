import { useState } from "react";
import { agentGrid, btn, card, cx, row, segBar, segTab, spinner, spread, textMeta } from "../../../ui";
import Markdown from "../../../components/Markdown";
import type { WsDraft } from "../useDraft";

export default function DraftPanel({ draft }: { draft: WsDraft }) {
  const {
    draft: text, setDraft, seedDraft, saveToDesk, saving,
    feedback, feedbackBusy, runFeedback,
  } = draft;
  const [preview, setPreview] = useState(false);

  return (
    <div className={agentGrid}>
      <div className={card}>
        <div className={cx(row, spread)}>
          <div>
            <h3 style={{ margin: 0 }}>Volume 2 draft</h3>
            <span className={textMeta}>Auto-saved on this device · survives refresh</span>
          </div>
          <div className={row}>
            <button className={btn({ variant: "ghost", size: "sm" })} onClick={seedDraft}>
              Seed Vol 2 headings
            </button>
            <button className={btn({ variant: "ghost", size: "sm" })} onClick={saveToDesk} disabled={saving}>
              {saving ? "Saving…" : "Save to Group desk"}
            </button>
          </div>
        </div>

        {/* Edit / Preview toggle */}
        <div className={cx(segBar, "mt-2")}>
          <button className={segTab(!preview)} onClick={() => setPreview(false)}>
            Edit
          </button>
          <button className={segTab(preview)} onClick={() => setPreview(true)}>
            Preview
          </button>
        </div>

        {preview ? (
          text.trim() ? (
            <div className="max-h-[70vh] min-h-[360px] overflow-auto rounded-[10px] border border-hairstrong bg-surface2 p-4">
              <Markdown>{text}</Markdown>
            </div>
          ) : (
            <div className="min-h-[360px] rounded-[10px] border border-hairstrong bg-surface2 p-4 text-muted">
              Nothing to preview yet — switch to Edit and start writing (or seed the headings).
            </div>
          )
        ) : (
          <textarea
            rows={18}
            value={text}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="After the huddle, seed official Vol 2 headings and write from your notes — not from invented personnel."
          />
        )}
      </div>

      <div className={card}>
        <div className={cx(row, spread)}>
          <h3 style={{ margin: 0 }}>Live feedback</h3>
          <button className={btn({ variant: "ghost", size: "sm" })} onClick={runFeedback} disabled={feedbackBusy}>
            {feedbackBusy ? "Reviewing…" : "Get feedback"}
          </button>
        </div>
        {feedback ? (
          <div className="max-h-[70vh] overflow-auto rounded-[10px] border border-hair bg-surface2 p-4">
            <Markdown>{feedback}</Markdown>
            {feedbackBusy && <span className={cx(spinner, "mt-2 inline-block")}>▌</span>}
          </div>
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
