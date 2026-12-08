import { btn, card, kv, row, textMeta } from "../../../ui";
import { SLOT_LABELS } from "../helpers";
import type { MeUpdate } from "../useMeUpdate";
import type { ProfileData } from "../useProfileData";

export default function UpdateMeCard({ upd, pd }: { upd: MeUpdate; pd: ProfileData }) {
  const {
    updNote, setUpdNote, updStatus, updQuestions, updAnswers, setUpdAnswers,
    updFacts, setUpdFacts, updWarnings, updDraft, updSummary, updBusy,
    editingFacts, setEditingFacts, factsEdit, setFactsEdit,
    resetUpdate, startUpdate, submitAnswers, confirmPolish, acceptDraft, rejectDraft,
  } = upd;
  return (
    <div className={card}>
      <h2 style={{ marginTop: 0 }}>Update ME</h2>
      <p className={textMeta} style={{ marginTop: 0 }}>
        Short project note → optional slot fields → confirm polish-only → one draft. Never invents tools or metrics.
      </p>

      {(!updStatus || updStatus === "rejected") && (
        <>
          <textarea
            rows={4}
            value={updNote}
            onChange={(e) => setUpdNote(e.target.value)}
            placeholder="What changed? e.g. Shipped PX4 GCS bridge on Android NDK; cut latency 30% for ATAK edge ops…"
            style={{ width: "100%", fontSize: 13.5 }}
          />
          <div className={row} style={{ marginTop: 8 }}>
            <button className={btn()} onClick={startUpdate} disabled={updBusy || !updNote.trim()}>
              {updBusy ? "…" : "Start update"}
            </button>
          </div>
        </>
      )}

      {updStatus === "need_info" && (
        <div style={{ marginTop: 12 }}>
          <div className={kv} style={{ marginBottom: 8 }}>Return 1 — fill slots (or skip)</div>
          {updQuestions.map((q) => (
            <div key={q.slot} style={{ marginBottom: 10 }}>
              <label className={textMeta}>{SLOT_LABELS[q.slot] || q.slot}</label>
              <div style={{ fontSize: 13, margin: "2px 0 4px" }}>{q.text}</div>
              <input
                value={updAnswers[q.slot] || ""}
                onChange={(e) => setUpdAnswers((a) => ({ ...a, [q.slot]: e.target.value }))}
                style={{ width: "100%" }}
                placeholder="Optional — leave blank to omit"
              />
            </div>
          ))}
          <div className={row}>
            <button className={btn()} onClick={() => submitAnswers(false)} disabled={updBusy}>
              Continue to confirm
            </button>
            <button className={btn({ variant: "ghost" })} onClick={() => submitAnswers(true)} disabled={updBusy}>
              Skip missing
            </button>
            <button className={btn({ variant: "ghost" })} onClick={resetUpdate} disabled={updBusy}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {updStatus === "confirm" && (
        <div style={{ marginTop: 12 }}>
          <div className={kv} style={{ marginBottom: 8 }}>Return 2 — Facts I will polish into ME (nothing else)</div>
          {editingFacts ? (
            <textarea
              rows={6}
              value={factsEdit}
              onChange={(e) => setFactsEdit(e.target.value)}
              style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 12.5 }}
            />
          ) : (
            <ul style={{ margin: "0 0 8px", paddingLeft: 18, fontSize: 13.5 }}>
              {updFacts.map((f) => (
                <li key={f}>{f}</li>
              ))}
              {updWarnings.map((w) => (
                <li key={w} className="text-amber">{w}</li>
              ))}
            </ul>
          )}
          <p className={textMeta}>I will not invent tools, metrics, employers, or outcomes.</p>
          <div className={row} style={{ marginTop: 8 }}>
            <button className={btn()} onClick={confirmPolish} disabled={updBusy}>
              {updBusy ? "Polishing…" : "Yes — polish only these facts"}
            </button>
            <button
              className={btn({ variant: "ghost" })}
              onClick={() => {
                if (!editingFacts) {
                  setFactsEdit(updFacts.join("\n"));
                  setEditingFacts(true);
                } else {
                  setUpdFacts(factsEdit.split("\n").map((s) => s.trim()).filter(Boolean));
                  setEditingFacts(false);
                }
              }}
              disabled={updBusy}
            >
              {editingFacts ? "Done editing" : "Edit facts"}
            </button>
            <button className={btn({ variant: "ghost" })} onClick={resetUpdate} disabled={updBusy}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {updStatus === "draft" && (
        <div style={{ marginTop: 12 }}>
          <div className={kv} style={{ marginBottom: 6 }}>Draft preview</div>
          {updSummary && <p className={textMeta}>{updSummary}</p>}
          <textarea
            rows={14}
            value={updDraft}
            readOnly
            style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 12.5, lineHeight: 1.45 }}
          />
          <div className={row} style={{ marginTop: 8 }}>
            <button className={btn()} onClick={acceptDraft} disabled={updBusy}>
              Accept → publish
            </button>
            <button className={btn({ variant: "danger" })} onClick={rejectDraft} disabled={updBusy}>
              Reject
            </button>
            <button
              className={btn({ variant: "ghost" })}
              onClick={() => pd.loadPdfPreview(pd.contentSha || undefined)}
              disabled={updBusy || pd.pdfBusy}
            >
              Preview PDF in box
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
