import { useState } from "react";
import { btn, card, cx, pill, row, spinner, spread, textMeta, tightList } from "../../../ui";
import Markdown from "../../../components/Markdown";
import AddressedBefore from "../../../components/AddressedBefore";
import type { WsIntel } from "../useIntel";
import type { WsDraft } from "../useDraft";

export default function DeficiencyWorkbench({ intel, draft }: { intel: WsIntel; draft: WsDraft }) {
  const { id, fit, fitBusy, doFit } = intel;
  const {
    deficiencies, addedCount, coach, coachBusy, answers, addedReqs,
    setAnswers, runCoach, addToDraft, makeInitialDraft,
  } = draft;
  // Which addressed cards the user has re-opened to edit.
  const [open, setOpen] = useState<Record<number, boolean>>({});

  return (
    <div className={card}>
      <div className={cx(row, spread)}>
        <div>
          <h3 style={{ margin: 0 }}>Address each requirement</h3>
          <p className={textMeta} style={{ margin: "6px 0 0", maxWidth: 640 }}>
            Scored against your experience. Answer each deficiency, get an advisory read, and
            add it to the draft. Nothing is blocked — you can always use your own words.
          </p>
        </div>
        <button className={btn({ variant: "primary", size: "sm" })} onClick={makeInitialDraft}>
          Make initial draft
        </button>
      </div>

      {!fit && !fitBusy && (
        <p className={textMeta} style={{ marginBottom: 0 }}>
          No Fit scored yet —{" "}
          <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => doFit(false)}>
            score fit
          </button>{" "}
          to see requirement-by-requirement deficiencies.
        </p>
      )}
      {fitBusy && <p className={spinner} style={{ marginBottom: 0 }}>Scoring fit…</p>}
      {fit && deficiencies.length === 0 && (
        <p className={textMeta} style={{ marginBottom: 0 }}>
          No partial or gap requirements — your experience already covers this topic.
        </p>
      )}

      {fit && deficiencies.length > 0 && (
        <>
          {/* Progress bar of addressed deficiencies */}
          <div className="mt-3 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full border border-hair bg-surface2">
              <div
                className="h-full rounded-full bg-ember-grad transition-[width] duration-300"
                style={{ width: `${(addedCount / deficiencies.length) * 100 || 0}%` }}
              />
            </div>
            <span className={textMeta}>
              <strong>{addedCount}</strong> / {deficiencies.length} added
            </span>
          </div>

          <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
            {deficiencies.map((req, idx) => {
              const c = coach[idx];
              const added = !!addedReqs[idx];
              const collapsed = added && !open[idx];

              // --- Collapsed / addressed: a compact green "done" row ---------
              if (collapsed) {
                return (
                  <button
                    key={req.need + idx}
                    type="button"
                    onClick={() => setOpen((m) => ({ ...m, [idx]: true }))}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-l-4 border-green/40 border-l-green bg-green/[0.06] p-3 text-left transition-colors hover:bg-green/10"
                    title="Click to re-open and edit"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="inline-flex h-5 w-5 flex-none items-center justify-center rounded-full bg-green text-[12px] font-extrabold text-[#06130b]">
                        ✓
                      </span>
                      <span className="truncate text-[13.5px] font-semibold text-ink">{req.need}</span>
                    </span>
                    <span className="flex flex-none items-center gap-2">
                      <span className={pill("green")}>Added</span>
                      <span className="text-[11.5px] font-semibold text-muted">Edit</span>
                    </span>
                  </button>
                );
              }

              // --- Expanded / working card ----------------------------------
              const tone = added ? "var(--green)" : req.status === "gap" ? "var(--red)" : "var(--amber)";
              const verdictColor = c
                ? c.sufficient
                  ? "var(--green)"
                  : c.is_true_gap
                  ? "var(--red)"
                  : "var(--amber)"
                : "var(--muted)";
              return (
                <div key={req.need + idx} className={card} style={{ borderLeft: `3px solid ${tone}` }}>
                  <div className={cx(row, spread)}>
                    <strong>{req.need}</strong>
                    <span className="flex items-center gap-2">
                      {added && <span className={pill("green")}>✓ Added</span>}
                      <span className={textMeta} style={{ textTransform: "uppercase" }}>
                        {req.status}
                      </span>
                      {added && (
                        <button
                          className={btn({ variant: "ghost", size: "sm" })}
                          onClick={() => setOpen((m) => ({ ...m, [idx]: false }))}
                        >
                          Minimize
                        </button>
                      )}
                    </span>
                  </div>
                  <p className={textMeta} style={{ margin: "6px 0 0" }}>
                    {req.matched_capability || req.evidence
                      ? `What you have: ${req.matched_capability || req.evidence}`
                      : "No matching experience found yet."}
                  </p>
                  <textarea
                    rows={3}
                    style={{ marginTop: 8 }}
                    value={answers[idx] || ""}
                    onChange={(e) => setAnswers((m) => ({ ...m, [idx]: e.target.value }))}
                    placeholder='How do you address this? (or click "Suggest from my experience")'
                  />
                  <div className={row} style={{ marginTop: 6, flexWrap: "wrap", gap: 6 }}>
                    <button
                      className={btn({ variant: "ghost", size: "sm" })}
                      onClick={() => runCoach(idx, req, false)}
                      disabled={coachBusy[idx]}
                    >
                      {coachBusy[idx] ? "Thinking…" : "Suggest from my experience"}
                    </button>
                    <button
                      className={btn({ variant: "primary", size: "sm" })}
                      onClick={() => runCoach(idx, req, true)}
                      disabled={coachBusy[idx] || !(answers[idx] || "").trim()}
                    >
                      Check — is this enough?
                    </button>
                    <button
                      className={btn({ variant: added ? "ghost" : "primary", size: "sm" })}
                      onClick={() => addToDraft(idx, req)}
                      disabled={!(answers[idx] || "").trim()}
                    >
                      {added ? "Re-add to draft" : "Add to draft"}
                    </button>
                  </div>
                  <AddressedBefore
                    query={req.need}
                    topicId={id}
                    onInsert={(text) =>
                      setAnswers((m) => ({
                        ...m,
                        [idx]: (m[idx] || "").trim() ? `${m[idx]}\n\n${text}` : text,
                      }))
                    }
                  />
                  {c && (
                    <div className="mt-2.5 border-t border-hair pt-2">
                      <p style={{ margin: 0 }}>
                        <strong style={{ color: verdictColor }}>
                          {c.sufficient
                            ? "Looks sufficient"
                            : c.is_true_gap
                            ? "Real gap — not in your experience"
                            : "Needs more"}
                        </strong>
                        {typeof c.confidence === "number" && c.confidence > 0 ? (
                          <span className={textMeta}> · confidence {Math.round(c.confidence * 100)}%</span>
                        ) : null}
                      </p>
                      {c.verdict && <p style={{ margin: "6px 0 0" }}>{c.verdict}</p>}
                      {c.missing.length > 0 && (
                        <ul className={tightList} style={{ marginTop: 6 }}>
                          {c.missing.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      )}
                      {c.suggestion && (
                        <div style={{ marginTop: 8 }}>
                          <p className={textMeta} style={{ margin: "0 0 4px" }}>
                            Suggestion{" "}
                            {c.grounded
                              ? "(grounded in your experience)"
                              : "(not fully substantiated — review before using)"}
                            :
                          </p>
                          <div className="rounded-xl border border-hair bg-surface2/50 p-3">
                            <Markdown>{c.suggestion}</Markdown>
                          </div>
                          <div className={row} style={{ marginTop: 6, gap: 6 }}>
                            <button
                              className={btn({ variant: "ghost", size: "sm" })}
                              onClick={() => setAnswers((m) => ({ ...m, [idx]: c.suggestion }))}
                            >
                              Use this
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
