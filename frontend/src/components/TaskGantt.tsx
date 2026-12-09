import { btn, card, cx, pill, row, spinner, spread, textMeta } from "../ui";
import PlanGantt from "./task-gantt/PlanGantt";
import ReadinessBar from "./task-gantt/ReadinessBar";
import { useTaskGantt } from "./task-gantt/useTaskGantt";

/** Slice the Technical Approach + Functional Requirements out of the draft
 * into bite-sized tasks with dependencies, and render as a per-phase Gantt.
 * Refuses to run on a stub draft so the LLM turn is always worth spending. */
export default function TaskGantt({
  proposalId,
  proposalSha,
}: {
  proposalId: number;
  proposalChars: number;
  proposalSha: string;
}) {
  const { state, loading, busy, error, generate } = useTaskGantt(proposalId);

  if (loading) return <div className={cx(card, spinner)}>Loading task plan…</div>;
  if (!state) return null;

  const snap = state.snapshot;
  const plan = snap?.plan;
  const draftReady = state.ready;
  const staleAgainstDraft = snap ? snap.proposal_sha !== proposalSha : false;

  return (
    <div className={card}>
      <div className={cx(row, spread)}>
        <div>
          <h3 style={{ margin: 0 }}>Technical-approach Gantt</h3>
          <p className={textMeta} style={{ margin: "4px 0 0" }}>
            Dyno slices the Functional Requirements + Technical Approach out of
            the draft into bite-sized tasks (1-4 weeks each) with dependencies
            so you can see the execution shape at a glance.
          </p>
        </div>
        <div className={row} style={{ gap: 8 }}>
          <button
            className={btn()}
            onClick={generate}
            disabled={!draftReady || busy}
            title={
              draftReady
                ? "Generate a fresh task plan from the current draft"
                : `Add more meat to the draft first (min ${state.min_chars} chars, you have ${state.current_chars}).`
            }
          >
            {busy
              ? "Slicing…"
              : snap
              ? staleAgainstDraft
                ? "Re-generate (draft changed)"
                : "Re-generate"
              : "Generate task plan"}
          </button>
        </div>
      </div>

      {error && (
        <div style={{ color: "var(--red)", marginTop: 10, fontSize: 13 }}>{error}</div>
      )}

      {!draftReady && (
        <ReadinessBar
          current={state.current_chars}
          min={state.min_chars}
        />
      )}

      {snap && plan && (
        <>
          <div className={textMeta} style={{ marginTop: 12, fontSize: 12 }}>
            Snapshot: {new Date(snap.created_at).toLocaleString()} · from a{" "}
            {snap.proposal_chars.toLocaleString()} char draft
            {staleAgainstDraft && (
              <>
                {" "}
                ·{" "}
                <span
                  className={pill('yellow')}
                  style={{ padding: "1px 8px", fontSize: 11 }}
                >
                  draft has changed since this plan
                </span>
              </>
            )}
          </div>
          {plan.assumptions && (
            <div
              className={textMeta}
              style={{
                marginTop: 8,
                padding: "6px 10px",
                borderLeft: "3px solid var(--muted)",
                background: "var(--panel-2)",
                fontStyle: "italic",
                fontSize: 12,
              }}
            >
              Dyno's assumption: {plan.assumptions}
            </div>
          )}
          <PlanGantt plan={plan} />
          {plan.requirements && plan.requirements.length > 0 && (
            <details style={{ marginTop: 12 }}>
              <summary className={textMeta} style={{ cursor: "pointer" }}>
                Functional requirements ({plan.requirements.length})
              </summary>
              <ul style={{ margin: "8px 0 0 20px", fontSize: 13 }}>
                {plan.requirements.map((r) => (
                  <li key={r.id}>
                    <strong>{r.id}</strong> — {r.text}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {!snap && draftReady && (
        <div className={textMeta} style={{ marginTop: 12 }}>
          No plan yet. Click <strong>Generate task plan</strong> to slice the
          current draft.
        </div>
      )}
    </div>
  );
}
