import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MasterApi,
  TopicIntelApi,
  TopicsApi,
  type CurationKind,
  type CurationKindState,
  type CurationListItem,
  type CurationTopicState,
  type TopicText,
} from "../api";
import { btn, card, cx, empty, pill, row, spinner, spread, tab, tabs, tagCls, textMeta } from "../ui";
import { useToast } from "../toast";

/** Session caches — Master flips topics a lot; avoid rehitting OCR/Q&A/curation. */
type DocCache = {
  ocr: Map<string, TopicText>;
  qa: Map<string, any[]>;
  curation: Map<string, CurationTopicState>;
};

const KINDS: { id: CurationKind; label: string }[] = [
  { id: "objectives", label: "Objectives" },
  { id: "program_office", label: "Program office" },
  { id: "tags", label: "Tags" },
  { id: "summary", label: "Summary" },
  { id: "ocr", label: "OCR text" },
];

const arr = (x: any): string[] => (Array.isArray(x) ? x.map(String) : []);

function shortModel(m?: string | null) {
  if (!m) return "—";
  if (m === "manual") return "Manual";
  const s = m.replace(/^amazon\./, "");
  return s.length > 22 ? s.slice(0, 20) + "…" : s;
}

function colKey(m: CurationKindState) {
  return m.model || m.slug || "default";
}

function isAvailable(m?: CurationKindState | null) {
  return !!m && m.available !== false;
}

function workingPayload(m: CurationKindState): Record<string, any> {
  return structuredClone(m.draft || m.published || {});
}

function payloadsEqual(a: any, b: any) {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** Add/remove string chips (phrases, keywords, phases). */
function ChipEditor({ items, onChange }: { items: string[]; onChange: (next: string[]) => void }) {
  const [draft, setDraft] = useState("");
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((it, i) => (
          <span key={`${it}-${i}`} className={cx(tagCls, "normal-case flex items-center gap-1.5 lowercase")}>
            <span className="normal-case">{it}</span>
            <button className="text-faint hover:text-red" onClick={() => onChange(items.filter((_, j) => j !== i))} title="Remove">
              ×
            </button>
          </span>
        ))}
      </div>
      <div className={cx(row, "mt-2")}>
        <input
          value={draft}
          placeholder="Add, Enter"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && draft.trim()) {
              onChange([...items, draft.trim()]);
              setDraft("");
            }
          }}
          style={{ minWidth: 140, fontSize: 12 }}
        />
        <button
          className={btn({ variant: "ghost", size: "sm" })}
          onClick={() => {
            if (draft.trim()) {
              onChange([...items, draft.trim()]);
              setDraft("");
            }
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  rows = 2,
  readOnly,
}: {
  label: string;
  value: string;
  onChange?: (v: string) => void;
  rows?: number;
  readOnly?: boolean;
}) {
  return (
    <label className="block">
      <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">{label}</div>
      {readOnly ? (
        <div style={{ fontSize: 12.5, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{value || "—"}</div>
      ) : (
        <textarea rows={rows} value={value} onChange={(e) => onChange?.(e.target.value)} style={{ width: "100%", fontSize: 12.5 }} />
      )}
    </label>
  );
}

function ObjListEditor({
  items,
  fields,
  onChange,
  readOnly,
}: {
  items: Record<string, any>[];
  fields: { key: string; label: string; rows?: number }[];
  onChange?: (next: Record<string, any>[]) => void;
  readOnly?: boolean;
}) {
  if (readOnly) {
    return (
      <div className="flex flex-col gap-1.5">
        {items.length === 0 && <div className={textMeta}>—</div>}
        {items.map((it, i) => (
          <div key={i} className="rounded-[8px] border border-hair p-1.5 text-[12.5px]">
            {fields.map((f) =>
              it[f.key] ? (
                <div key={f.key} className="mb-0.5">
                  <span className="text-[10px] font-bold uppercase text-muted">{f.label}: </span>
                  {String(it[f.key])}
                </div>
              ) : null,
            )}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      {items.map((it, i) => (
        <div key={i} className="rounded-[8px] border border-hair p-1.5">
          {fields.map((f) => (
            <textarea
              key={f.key}
              rows={f.rows || 1}
              value={String(it[f.key] || "")}
              placeholder={f.label}
              onChange={(e) => onChange?.(items.map((x, j) => (j === i ? { ...x, [f.key]: e.target.value } : x)))}
              style={{ width: "100%", marginTop: 3, fontSize: 12.5 }}
            />
          ))}
          <button className={cx(btn({ variant: "ghost", size: "sm" }), "mt-1")} onClick={() => onChange?.(items.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      <button
        className={btn({ variant: "ghost", size: "sm" })}
        onClick={() => onChange?.([...items, Object.fromEntries(fields.map((f) => [f.key, ""]))])}
      >
        Add
      </button>
    </div>
  );
}

const OBJ_FIELDS = [
  { key: "title", label: "Title" },
  { key: "detail", label: "Detail", rows: 2 },
  { key: "evidence", label: "Evidence", rows: 2 },
];
const EVAL_FIELDS = [
  { key: "criterion", label: "Criterion" },
  { key: "weight", label: "Weight" },
  { key: "what_they_look_for", label: "What they look for", rows: 2 },
];

function Editor({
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

type SrcTab = "pdf" | "ocr" | "qa";

export default function Master() {
  const toast = useToast();
  const [list, setList] = useState<CurationListItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [q, setQ] = useState("");
  const [onlyEdited, setOnlyEdited] = useState(false);
  const [selId, setSelId] = useState("");
  const [state, setState] = useState<CurationTopicState | null>(null);
  const [kind, setKind] = useState<CurationKind>("objectives");
  const [srcTab, setSrcTab] = useState<SrcTab>("pdf");
  const [ocr, setOcr] = useState<TopicText | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [questions, setQuestions] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Record<string, any>>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [feedbackFor, setFeedbackFor] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const docCache = useRef<DocCache>({ ocr: new Map(), qa: new Map(), curation: new Map() });

  const refreshList = useCallback(async () => {
    setLoadingList(true);
    try {
      const d = await MasterApi.list();
      setList(d.topics);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    refreshList();
  }, [refreshList]);

  const initDrafts = useCallback((examine: CurationKindState) => {
    const next: Record<string, Record<string, any>> = {};
    for (const m of examine.models || []) {
      if (!isAvailable(m) && !m.is_manual) continue;
      next[colKey(m)] = workingPayload(m);
    }
    setDrafts(next);
    setEditing(null);
    setFeedbackFor(null);
    setFeedback("");
  }, []);

  const loadTopic = useCallback(
    async (id: string) => {
      setSelId(id);
      const cache = docCache.current;

      // Instant paint from session cache when flipping back to a topic.
      const cachedState = cache.curation.get(id);
      const cachedOcr = cache.ocr.get(id);
      const cachedQa = cache.qa.get(id);
      if (cachedState) {
        setState(cachedState);
        initDrafts(cachedState.kinds[kind]);
      } else {
        setState(null);
      }
      setOcr(cachedOcr || null);
      setQuestions(cachedQa || []);

      try {
        const s = await MasterApi.get(id);
        cache.curation.set(id, s);
        setState(s);
        initDrafts(s.kinds[kind]);
      } catch (e: any) {
        if (!cachedState) toast(e?.response?.data?.detail || e?.message || "Load failed", "error");
      }

      if (!cachedOcr) {
        TopicIntelApi.text(id)
          .then((t) => {
            cache.ocr.set(id, t);
            setOcr(t);
          })
          .catch(() => setOcr(null));
      }
      if (!cachedQa) {
        TopicsApi.questions(id)
          .then((d: any) => {
            const list = Array.isArray(d) ? d : d?.questions || [];
            cache.qa.set(id, list);
            setQuestions(list);
          })
          .catch(() => setQuestions([]));
      }
    },
    [kind, initDrafts, toast],
  );

  function switchKind(k: CurationKind) {
    setKind(k);
    if (state) initDrafts(state.kinds[k]);
  }

  const examine = state?.kinds[kind] || null;
  const columns = useMemo(() => {
    if (!examine) return [] as CurationKindState[];
    if (kind === "ocr") {
      // OCR is model-agnostic: one editable column + live.
      const base = examine.models?.[0] || examine;
      return [{ ...base, model: "ocr", available: true, is_manual: false }];
    }
    return (examine.models || []).filter((m) => isAvailable(m) || m.is_manual);
  }, [examine, kind]);

  const livePayload = examine?.live || null;
  const liveMatches = (m: CurationKindState) =>
    !!(livePayload && m.published && payloadsEqual(m.published, livePayload));

  async function applyExamine(next: CurationKindState) {
    setState((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, kinds: { ...prev.kinds, [kind]: next } };
      if (selId) docCache.current.curation.set(selId, updated);
      return updated;
    });
    initDrafts(next);
    await refreshList();
  }

  async function run(label: string, fn: () => Promise<CurationKindState>) {
    setBusy(label);
    try {
      const next = await fn();
      await applyExamine(next);
      toast(label === "Generate" ? "Regenerated (this model only)" : `${label} ok`);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e?.message || `${label} failed`, "error");
    } finally {
      setBusy("");
    }
  }

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return list.filter((t) => {
      if (onlyEdited && !t.edited && !t.has_draft) return false;
      if (!needle) return true;
      return (t.topic_code || "").toLowerCase().includes(needle) || (t.title || "").toLowerCase().includes(needle);
    });
  }, [list, q, onlyEdited]);

  async function reloadOcr(force = false) {
    if (!selId) return;
    setOcrBusy(true);
    try {
      const t = await TopicIntelApi.text(selId, force);
      docCache.current.ocr.set(selId, t);
      setOcr(t);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e?.message || "OCR failed", "error");
    } finally {
      setOcrBusy(false);
    }
  }

  return (
    <div className="flex gap-3" style={{ alignItems: "stretch", minHeight: "calc(100vh - 100px)" }}>
      {/* Topic list */}
      <aside style={{ width: 240, flexShrink: 0 }}>
        <h1 style={{ margin: 0, fontSize: 18 }}>Master</h1>
        <div className={textMeta} style={{ marginBottom: 8 }}>
          Document left · model table right
        </div>
        <input placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: "100%" }} />
        <label className={cx(row, "my-2 text-[12px] text-muted")}>
          <input type="checkbox" checked={onlyEdited} onChange={(e) => setOnlyEdited(e.target.checked)} /> edited only
        </label>
        <div style={{ maxHeight: "calc(100vh - 200px)", overflow: "auto" }} className="flex flex-col gap-1">
          {loadingList ? (
            <div className={spinner}>Loading…</div>
          ) : (
            filtered.map((t) => (
              <button
                key={t.topic_id}
                onClick={() => loadTopic(t.topic_id)}
                className={cx(
                  "rounded-[10px] border px-2.5 py-1.5 text-left transition-colors",
                  selId === t.topic_id ? "border-ember bg-ember/10" : "border-hair bg-surface2/40 hover:border-hairstrong",
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[12px] font-bold text-ink">{t.topic_code || t.topic_id.slice(0, 10)}</span>
                  {t.has_draft && <span className={pill("yellow")}>draft</span>}
                </div>
                <div className="truncate text-[11.5px] text-muted">{t.title}</div>
              </button>
            ))
          )}
        </div>
      </aside>

      {!selId ? (
        <div className={empty} style={{ flex: 1 }}>
          Pick a topic — PDF on the left, every model column on the right.
        </div>
      ) : !state || !examine ? (
        <div className={spinner} style={{ flex: 1 }}>
          Loading topic…
        </div>
      ) : (
        <>
          {/* Document pane */}
          <section style={{ width: "38%", minWidth: 280, flexShrink: 0, display: "flex", flexDirection: "column" }}>
            <div className={cx(tabs)} style={{ marginBottom: 8 }}>
              <button className={tab(srcTab === "pdf")} onClick={() => setSrcTab("pdf")}>
                PDF
              </button>
              <button className={tab(srcTab === "ocr")} onClick={() => setSrcTab("ocr")}>
                OCR
              </button>
              <button className={tab(srcTab === "qa")} onClick={() => setSrcTab("qa")}>
                Q&amp;A ({questions.length})
              </button>
            </div>
            <div className={card} style={{ flex: 1, margin: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
              {srcTab === "pdf" && (
                <>
                  <iframe
                    title="Topic PDF"
                    src={TopicsApi.downloadUrl(selId, "PDF", true)}
                    style={{ width: "100%", flex: 1, minHeight: "70vh", border: "1px solid var(--border)", borderRadius: 8, background: "#fff" }}
                  />
                  <div className={textMeta} style={{ marginTop: 6 }}>
                    <a href={TopicsApi.downloadUrl(selId, "PDF", true)} target="_blank" rel="noreferrer">
                      Open PDF
                    </a>
                  </div>
                </>
              )}
              {srcTab === "ocr" && (
                <div style={{ flex: 1, overflow: "auto" }}>
                  <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
                    <span className={textMeta}>
                      {ocr ? `${ocr.chars.toLocaleString()} chars · ${ocr.source}` : ocrBusy ? "Loading…" : "—"}
                    </span>
                    <button className={btn({ variant: "ghost", size: "sm" })} disabled={ocrBusy} onClick={() => reloadOcr(true)}>
                      Re-OCR
                    </button>
                  </div>
                  {ocrBusy && !ocr ? (
                    <div className={spinner}>Extracting…</div>
                  ) : (
                    <div style={{ whiteSpace: "pre-wrap", fontSize: 13, lineHeight: 1.55 }}>{ocr?.text || "No OCR text."}</div>
                  )}
                </div>
              )}
              {srcTab === "qa" && (
                <div style={{ flex: 1, overflow: "auto" }}>
                  {questions.length === 0 ? (
                    <div className={textMeta}>No Q&amp;A.</div>
                  ) : (
                    questions.map((qa: any, i: number) => (
                      <div key={i} style={{ marginBottom: 12 }}>
                        <div className="text-[12.5px] font-bold">{qa.question || qa.q || `Q${i + 1}`}</div>
                        <div className={textMeta} style={{ whiteSpace: "pre-wrap" }}>
                          {qa.answer || qa.a || ""}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Model table */}
          <section style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
            <div className={cx(tabs)} style={{ marginBottom: 8 }}>
              {KINDS.map((k) => {
                const n = (state.kinds[k.id].models || []).filter((m) => isAvailable(m) || m.is_manual).length;
                return (
                  <button key={k.id} className={tab(kind === k.id)} onClick={() => switchKind(k.id)}>
                    {k.label}
                    {k.id !== "ocr" && <span className="ml-1 text-faint">({n})</span>}
                  </button>
                );
              })}
            </div>

            <div style={{ overflowX: "auto", flex: 1 }}>
              <div className="flex gap-3" style={{ minWidth: "max-content", alignItems: "flex-start", paddingBottom: 12 }}>
                {columns.map((m) => {
                  const key = colKey(m);
                  const modelParam = kind === "ocr" ? undefined : m.model || undefined;
                  const isEdit = editing === key;
                  const draft = drafts[key] || workingPayload(m);
                  const dirty = !payloadsEqual(draft, workingPayload(m));
                  const isManual = !!m.is_manual || m.model === "manual";
                  const showFb = feedbackFor === key;
                  return (
                    <div
                      key={key}
                      className={card}
                      style={{
                        width: 320,
                        flexShrink: 0,
                        margin: 0,
                        borderColor: isEdit ? "var(--ember, #2fcf7a)" : undefined,
                      }}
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
                        <button
                          className={btn({ variant: isEdit ? undefined : "ghost", size: "sm" })}
                          onClick={() => setEditing(isEdit ? null : key)}
                        >
                          {isEdit ? "View" : "Edit"}
                        </button>
                        <button
                          className={btn({ variant: "ghost", size: "sm" })}
                          disabled={!!busy || !dirty}
                          onClick={() =>
                            run("Save", () =>
                              MasterApi.saveDraft(selId, kind, draft, isManual ? "manual edit" : "edited", modelParam),
                            )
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
                            onClick={() =>
                              run(`Generate:${key}`, () => MasterApi.generate(selId, kind, feedback, modelParam))
                            }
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
                })}

                {/* Live column — read-only */}
                <div className={card} style={{ width: 300, flexShrink: 0, margin: 0, opacity: 0.92 }}>
                  <div className={cx(row, spread)} style={{ marginBottom: 6 }}>
                    <div>
                      <div className="text-[13px] font-bold">Live</div>
                      <div className={textMeta} style={{ fontSize: 11 }}>
                        TopicDetail / agents cache
                      </div>
                    </div>
                    {livePayload ? <span className={pill("vein")}>present</span> : <span className={pill("muted")}>empty</span>}
                  </div>
                  {examine.live_key && (
                    <div className={textMeta} style={{ fontSize: 10, marginBottom: 8, wordBreak: "break-all" }}>
                      {examine.live_key}
                    </div>
                  )}
                  {livePayload ? (
                    <Editor kind={kind} payload={livePayload} readOnly dense />
                  ) : (
                    <div className={textMeta}>Nothing published to live yet.</div>
                  )}
                </div>
              </div>
            </div>

            <button className={btn({ variant: "ghost", size: "sm" })} style={{ alignSelf: "flex-start" }} onClick={() => setShowAdvanced((x) => !x)}>
              {showAdvanced ? "Hide history" : "Show version history"}
            </button>
          </section>
        </>
      )}
    </div>
  );
}
