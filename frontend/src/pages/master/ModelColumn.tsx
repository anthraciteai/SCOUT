import { MasterApi, type CurationKindState } from "../../api";
import { btn, card, cx, pill, row, spread, textMeta } from "../../ui";
import { colKey, payloadsEqual, shortModel, workingPayload } from "./helpers";
import Editor from "./editors/Editor";
import type { MasterState } from "./useMaster";

export default function ModelColumn({ m, ms }: { m: CurationKindState; ms: MasterState }) {
  const {
    kind, selId, drafts, setDrafts, editing, setEditing, feedbackFor,
    setFeedbackFor, feedback, setFeedback, busy, run, liveMatches, showAdvanced,
  } = ms;
  const key = colKey(m);
  const modelParam = kind === "ocr" ? undefined : m.model || undefined;
  const isEdit = editing === key;
  const draft = drafts[key] || workingPayload(m);
  const dirty = !payloadsEqual(draft, workingPayload(m));
  const isManual = !!m.is_manual || m.model === "manual";
  const showFb = feedbackFor === key;

  return (
    <div
      className={card}
      style={{ width: 320, flexShrink: 0, margin: 0, borderColor: isEdit ? "var(--ember, #2fcf7a)" : undefined }}
    >
      <div className={cx(row, spread)} style={{ marginBottom: 6, flexWrap: "wrap", gap: 4 }}>
        <div>
          <div className="text-[13px] font-bold">{shortModel(m.model)}</div>
          <div className={textMeta} style={{ fontSize: 11 }}>
            {m.published_sha ? <code>{m.published_sha.slice(0, 8)}</code> : "empty"}
            {m.draft_sha && " · draft"}
          </div>
        </div>
        <div className="flex gap-1 flex-wrap">
          {m.ok && <span className={pill("green")}>OK</span>}
          {liveMatches(m) && <span className={pill("vein")}>= live</span>}
          {dirty && <span className={pill("yellow")}>dirty</span>}
        </div>
      </div>

      <div className={cx(row)} style={{ gap: 4, marginBottom: 8, flexWrap: "wrap" }}>
        <button className={btn({ variant: isEdit ? undefined : "ghost", size: "sm" })} onClick={() => setEditing(isEdit ? null : key)}>
          {isEdit ? "View" : "Edit"}
        </button>
        <button
          className={btn({ variant: "ghost", size: "sm" })}
          disabled={!!busy || !dirty}
          onClick={() =>
            run("Save", () => MasterApi.saveDraft(selId, kind, draft, isManual ? "manual edit" : "edited", modelParam))
          }
        >
          Save
        </button>
        {!isManual && kind !== "ocr" && (
          <button
            className={btn({ variant: "ghost", size: "sm" })}
            disabled={!!busy}
            onClick={() => {
              setFeedbackFor(showFb ? null : key);
              setFeedback("");
            }}
          >
            Regen…
          </button>
        )}
        <button
          className={btn({ variant: "ghost", size: "sm" })}
          disabled={!!busy || (!m.published_sha && !m.draft_sha && !dirty)}
          onClick={async () => {
            if (dirty) {
              await run("Save", () =>
                MasterApi.saveDraft(selId, kind, draft, isManual ? "manual edit" : "edited", modelParam),
              );
            }
            await run("Mark OK", () => MasterApi.markOk(selId, kind, modelParam));
          }}
        >
          Mark OK
        </button>
        <button
          className={btn({ size: "sm" })}
          disabled={!!busy || (!m.published_sha && !m.draft_sha && !dirty)}
          onClick={async () => {
            if (dirty) {
              await run("Save", () =>
                MasterApi.saveDraft(selId, kind, draft, isManual ? "manual edit" : "edited", modelParam),
              );
            }
            await run("Publish", () => MasterApi.publish(selId, kind, undefined, modelParam));
          }}
        >
          → live
        </button>
      </div>

      {showFb && (
        <div style={{ marginBottom: 8 }}>
          <textarea
            rows={3}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Feedback for THIS model only…"
            style={{ width: "100%", fontSize: 12.5 }}
          />
          <button
            className={btn({ size: "sm" })}
            disabled={!!busy}
            style={{ marginTop: 4 }}
            onClick={() => run(`Generate:${key}`, () => MasterApi.generate(selId, kind, feedback, modelParam))}
          >
            {busy.startsWith("Generate") ? "Running…" : "Run regenerate"}
          </button>
        </div>
      )}

      <Editor
        kind={kind}
        payload={draft}
        readOnly={!isEdit}
        dense
        onChange={(next) => setDrafts((d) => ({ ...d, [key]: next }))}
      />

      {showAdvanced && (
        <div className={textMeta} style={{ marginTop: 8, fontSize: 11 }}>
          {(m.versions || []).slice(0, 4).map((v) => (
            <div key={v.sha}>
              <code>{v.sha.slice(0, 8)}</code> {v.note} · {v.source}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
