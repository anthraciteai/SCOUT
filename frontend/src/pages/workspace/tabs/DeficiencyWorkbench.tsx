import { btn, card, cx, row, spinner, spread, textMeta, tightList } from "../../../ui";
import type { WsIntel } from "../useIntel";
import type { WsDraft } from "../useDraft";

export default function DeficiencyWorkbench({ intel, draft }: { intel: WsIntel; draft: WsDraft }) {
  const { fit, fitBusy, doFit } = intel;
  const {
    deficiencies, addedCount, coach, coachBusy, answers, addedReqs,
    setAnswers, runCoach, addToDraft, makeInitialDraft,
  } = draft;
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
          <p className={textMeta} style={{ margin: "10px 0" }}>
            <strong>{addedCount}</strong> of {deficiencies.length} added to draft
          </p>
          <div style={{ display: "grid", gap: 12 }}>
            {deficiencies.map((req, idx) => {
              const c = coach[idx];
              const tone =
                req.status === "gap" ? "var(--red)" : "var(--orange, #c47a00)";
              const verdictColor = c
                ? c.sufficient
                  ? "var(--green, #3fb950)"
                  : c.is_true_gap
                  ? "var(--red)"
                  : "var(--orange, #c47a00)"
                : "var(--muted)";
              return (
                <div
                  key={req.need + idx}
                  className={card}
                  style={{ borderLeft: `3px solid ${tone}` }}
                >
                  <div className={cx(row, spread)}>
                    <strong>{req.need}</strong>
                    <span className={textMeta} style={{ textTransform: "uppercase" }}>
                      {req.status}
                      {addedReqs[idx] ? " · added" : ""}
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
                    onChange={(e) =>
                      setAnswers((m) => ({ ...m, [idx]: e.target.value }))
                    }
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
                      className={btn({ variant: "ghost", size: "sm" })}
                      onClick={() => addToDraft(idx, req)}
                      disabled={!(answers[idx] || "").trim()}
                    >
                      Add to draft
                    </button>
                  </div>
                  {c && (
                    <div
                      style={{
                        marginTop: 10,
                        borderTop: "1px solid var(--border, #2a2a2a)",
                        paddingTop: 8,
                      }}
                    >
                      <p style={{ margin: 0 }}>
                        <strong style={{ color: verdictColor }}>
                          {c.sufficient
                            ? "Looks sufficient"
                            : c.is_true_gap
                            ? "Real gap — not in your experience"
                            : "Needs more"}
                        </strong>
                        {typeof c.confidence === "number" && c.confidence > 0 ? (
                          <span className={textMeta}>
                            {" "}
                            · confidence {Math.round(c.confidence * 100)}%
                          </span>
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
                        <div style={{ marginTop: 6 }}>
                          <p className={textMeta} style={{ margin: 0 }}>
                            Suggestion{" "}
                            {c.grounded
                              ? "(grounded in your experience)"
                              : "(not fully substantiated — review before using)"}
                            :
                          </p>
                          <p style={{ margin: "4px 0 0", whiteSpace: "pre-wrap" }}>
                            {c.suggestion}
                          </p>
                          <div className={row} style={{ marginTop: 6, gap: 6 }}>
                            <button
                              className={btn({ variant: "ghost", size: "sm" })}
                              onClick={() =>
                                setAnswers((m) => ({ ...m, [idx]: c.suggestion }))
                              }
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
