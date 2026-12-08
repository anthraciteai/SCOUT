import type { CurationKind } from "../../../api";
import { btn, cx, tagCls, textMeta } from "../../../ui";
import { arr, EVAL_FIELDS, OBJ_FIELDS } from "../helpers";
import ChipEditor from "./ChipEditor";
import Field from "./Field";
import ObjListEditor from "./ObjListEditor";

export default function Editor({
  kind,
  payload,
  onChange,
  readOnly,
  dense,
}: {
  kind: CurationKind;
  payload: Record<string, any>;
  onChange?: (next: Record<string, any>) => void;
  readOnly?: boolean;
  dense?: boolean;
}) {
  const set = (patch: Record<string, any>) => onChange?.({ ...payload, ...patch });
  const gap = dense ? "gap-2" : "gap-3";

  if (kind === "ocr") {
    const text = String(payload.text || "");
    if (readOnly) {
      return (
        <div style={{ whiteSpace: "pre-wrap", fontSize: 12.5, lineHeight: 1.5, maxHeight: "55vh", overflow: "auto" }}>{text || "—"}</div>
      );
    }
    return (
      <textarea
        rows={18}
        value={text}
        onChange={(e) => set({ text: e.target.value, chars: e.target.value.length })}
        style={{ width: "100%", fontFamily: "monospace", fontSize: 12 }}
      />
    );
  }

  if (kind === "tags") {
    const phrases: string[] = Array.isArray(payload.phrases) ? payload.phrases.map(String) : [];
    if (readOnly) {
      return (
        <div className="flex flex-wrap gap-1">
          {phrases.length ? phrases.map((p, i) => <span key={i} className={tagCls}>{p}</span>) : <span className={textMeta}>—</span>}
        </div>
      );
    }
    return <ChipEditor items={phrases} onChange={(next) => set({ phrases: next })} />;
  }

  if (kind === "objectives") {
    const o = payload;
    const objectives: Record<string, any>[] = Array.isArray(o.objectives) ? o.objectives : [];
    const phaseTasks: Record<string, any>[] = Array.isArray(o.phase_tasks) ? o.phase_tasks : [];
    return (
      <div className={cx("flex flex-col", gap)}>
        <Field label="Summary" value={String(o.summary || "")} onChange={(v) => set({ summary: v })} rows={2} readOnly={readOnly} />
        <div>
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Objectives</div>
          <ObjListEditor items={objectives} fields={OBJ_FIELDS} onChange={readOnly ? undefined : (next) => set({ objectives: next })} readOnly={readOnly} />
        </div>
        {!readOnly && (
          <>
            <div>
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Deliverables</div>
              <ChipEditor items={arr(o.deliverables)} onChange={(next) => set({ deliverables: next })} />
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Constraints</div>
              <ChipEditor items={arr(o.constraints)} onChange={(next) => set({ constraints: next })} />
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Keywords</div>
              <ChipEditor items={arr(o.keywords)} onChange={(next) => set({ keywords: next })} />
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Phase tasks</div>
              {phaseTasks.map((pt, i) => (
                <div key={i} className="mb-1.5 rounded-[8px] border border-hair p-1.5">
                  <textarea
                    rows={1}
                    value={String(pt.phase || "")}
                    placeholder="phase"
                    onChange={(e) => set({ phase_tasks: phaseTasks.map((x, j) => (j === i ? { ...x, phase: e.target.value } : x)) })}
                    style={{ width: "100%", fontSize: 12.5 }}
                  />
                  <ChipEditor
                    items={arr(pt.tasks)}
                    onChange={(next) => set({ phase_tasks: phaseTasks.map((x, j) => (j === i ? { ...x, tasks: next } : x)) })}
                  />
                </div>
              ))}
              <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => set({ phase_tasks: [...phaseTasks, { phase: "", tasks: [] }] })}>
                Add phase
              </button>
            </div>
          </>
        )}
        {readOnly && (
          <div className="flex flex-wrap gap-1">
            {arr(o.keywords).map((k, i) => (
              <span key={i} className={tagCls}>{k}</span>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (kind === "program_office") {
    const p = payload;
    const crit: Record<string, any>[] = Array.isArray(p.evaluation_criteria) ? p.evaluation_criteria : [];
    return (
      <div className={cx("flex flex-col", gap)}>
        <Field label="Sponsor intent" value={String(p.sponsor_intent || "")} onChange={(v) => set({ sponsor_intent: v })} rows={3} readOnly={readOnly} />
        <Field label="Mission context" value={String(p.mission_context || "")} onChange={(v) => set({ mission_context: v })} rows={2} readOnly={readOnly} />
        <div>
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Eval criteria</div>
          <ObjListEditor items={crit} fields={EVAL_FIELDS} onChange={readOnly ? undefined : (next) => set({ evaluation_criteria: next })} readOnly={readOnly} />
        </div>
        {!readOnly && (
          <>
            <div>
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Winning bid</div>
              <ChipEditor items={arr(p.winning_bid)} onChange={(next) => set({ winning_bid: next })} />
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Red flags</div>
              <ChipEditor items={arr(p.red_flags)} onChange={(next) => set({ red_flags: next })} />
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Questions</div>
              <ChipEditor items={arr(p.questions_to_answer)} onChange={(next) => set({ questions_to_answer: next })} />
            </div>
          </>
        )}
      </div>
    );
  }

  // summary
  const s = payload;
  const keywords: string[] = Array.isArray(s.keywords) ? s.keywords.map(String) : [];
  const reqs: { need: string; evidence: string }[] = Array.isArray(s.requirements) ? s.requirements : [];
  return (
    <div className={cx("flex flex-col", gap)}>
      <Field label="TL;DR" value={String(s.tldr || "")} onChange={(v) => set({ tldr: v })} readOnly={readOnly} />
      <Field label="Problem" value={String(s.problem || "")} onChange={(v) => set({ problem: v })} rows={2} readOnly={readOnly} />
      <Field label="Objective" value={String(s.objective || "")} onChange={(v) => set({ objective: v })} rows={2} readOnly={readOnly} />
      <Field label="Who cares" value={String(s.who_cares || "")} onChange={(v) => set({ who_cares: v })} readOnly={readOnly} />
      {readOnly ? (
        <div className="flex flex-wrap gap-1">
          {keywords.map((k, i) => (
            <span key={i} className={tagCls}>{k}</span>
          ))}
        </div>
      ) : (
        <>
          <div>
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Keywords</div>
            <ChipEditor items={keywords} onChange={(next) => set({ keywords: next })} />
          </div>
          <div>
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">Requirements</div>
            {reqs.map((r, i) => (
              <div key={i} className="mb-1 rounded-[8px] border border-hair p-1.5">
                <textarea rows={1} value={r.need} placeholder="need" onChange={(e) => set({ requirements: reqs.map((x, j) => (j === i ? { ...x, need: e.target.value } : x)) })} style={{ width: "100%", fontSize: 12.5 }} />
                <textarea rows={1} value={r.evidence} placeholder="evidence" onChange={(e) => set({ requirements: reqs.map((x, j) => (j === i ? { ...x, evidence: e.target.value } : x)) })} style={{ width: "100%", marginTop: 3, fontSize: 12.5 }} />
              </div>
            ))}
            <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => set({ requirements: [...reqs, { need: "", evidence: "" }] })}>
              Add requirement
            </button>
          </div>
        </>
      )}
    </div>
  );
}
