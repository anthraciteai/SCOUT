import { btn, card, cx, empty, kv, pill, rich, row, spinner, spread, tab, tabs, tagCls, textMeta } from "../ui";
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { AnalysisApi, CatalogApi, ProposalsApi, TopicIntelApi, TopicsApi, TrackerApi } from "../api";
import type { TopicText, TopicAgents } from "../api";
import type { AnalysisRun, Topic, TrackedTopic } from "../types";
import { topicCode, topicTitle, statusClass, topicMeta, TopicDates } from "../lib/topicDisplay";
import { CouncilCard } from "./Analysis";
import AgentStepper from "../components/AgentStepper";
import { useToast } from "../toast";
import { sanitizeHtml, parseAnswer } from "../util/html";

function stripHtml(s?: string) {
  if (!s) return "";
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

type SourceTab = "text" | "pdf" | "qa";

export default function TopicDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const summary = (location.state as { topic?: Topic } | null)?.topic;
  const [topic, setTopic] = useState<Topic | null>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [run, setRun] = useState<AnalysisRun | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [srcTab, setSrcTab] = useState<SourceTab>("text");
  const [ocr, setOcr] = useState<TopicText | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrErr, setOcrErr] = useState("");
  const [agents, setAgents] = useState<TopicAgents["agents"] | null>(null);
  const [tracked, setTracked] = useState<TrackedTopic | null>(null);
  const [stages, setStages] = useState<string[]>([]);
  const toast = useToast();

  // Full solicitation text comes from Docling OCR of the official PDF
  // (GET /topics/{id}/text), with a DSIP-JSON fallback inside the endpoint.
  const loadOcr = useCallback(
    async (force = false) => {
      setOcrBusy(true);
      setOcrErr("");
      try {
        setOcr(await TopicIntelApi.text(id, force));
      } catch (e: any) {
        setOcrErr(e?.response?.data?.detail || e?.message || "OCR failed");
      } finally {
        setOcrBusy(false);
      }
    },
    [id],
  );

  // Lazily OCR the first time the Topic text tab is viewed (it's the default,
  // so this fires on open) — but wait until the topic itself has loaded.
  useEffect(() => {
    if (srcTab === "text" && !loading && !ocr && !ocrBusy && !ocrErr) loadOcr(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcTab, loading, id]);

  // Global agent outputs (objectives + program office) are shared and read from
  // cache — no model call, no per-user re-prompt. Null until Scout publishes them.
  useEffect(() => {
    setAgents(null);
    TopicIntelApi.agents(id)
      .then((r) => setAgents(r.agents))
      .catch(() => setAgents(null));
  }, [id]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setOcr(null);
      setOcrErr("");
      // /details carries the rich DSIP body but lacks code/title/status/dates.
      // The catalog row has those — fetch it so direct links (no nav state) still
      // render a proper header instead of "(untitled)".
      const catMeta: Partial<Topic> = {};
      try {
        const c = await CatalogApi.topic(id);
        if (c) {
          if (c.topic_code) catMeta.topicCode = c.topic_code;
          if (c.title) catMeta.topicTitle = c.title;
          if (c.component) catMeta.component = c.component;
          if (c.program) catMeta.program = c.program;
          if (c.topic_status) catMeta.topicStatus = c.topic_status;
          if (c.solicitation_title) catMeta.solicitationTitle = c.solicitation_title;
          if (c.open_ms) catMeta.topicStartDate = c.open_ms;
          if (c.close_ms) catMeta.topicEndDate = c.close_ms;
          if (c.prerelease_ms) catMeta.topicPreReleaseStartDate = c.prerelease_ms;
        }
      } catch {
        /* catalog miss (e.g. closed/old topic) — fall back below */
      }
      try {
        const t = await TopicsApi.detail(id);
        const nested = (t as any)?.topic ? { ...(t as any), ...(t as any).topic } : t;
        // Precedence: nav-state summary > DSIP detail body > catalog meta.
        const merged = { ...catMeta, ...nested, ...(summary || {}) };
        setTopic(merged);
      } catch {
        // No details (e.g. very old topic) - fall back to summary / catalog.
        setTopic(summary || (Object.keys(catMeta).length ? (catMeta as Topic) : null));
      }
      try {
        const q = await TopicsApi.questions(id);
        setQuestions(Array.isArray(q) ? q : (q as any)?.data || []);
      } catch {
        setQuestions([]);
      }
      try {
        setRun(await AnalysisApi.latestForTopic(id));
      } catch {
        setRun(null);
      }
      try {
        const [list, st] = await Promise.all([TrackerApi.list(), TrackerApi.stages()]);
        setTracked(list.find((t) => t.topic_id === id) || null);
        setStages(st);
      } catch {
        /* ignore */
      }
      setLoading(false);
    })();
  }, [id]);

  async function analyze() {
    setAnalyzing(true);
    try {
      const meta = topic ? { [id]: topicMeta(topic) } : undefined;
      const runs = await AnalysisApi.run([id], meta, undefined, Boolean(run));
      setRun(runs[0]);
    } finally {
      setAnalyzing(false);
    }
  }

  async function track(status: string, label: string) {
    if (!topic) return;
    const t = await TrackerApi.track({
      topic_id: id,
      topic_code: topicCode(topic),
      title: topicTitle(topic),
      component: topic.component,
      program: topic.program,
      topic_status: topic.topicStatus,
      status,
      raw: topic,
    });
    // track() returns the existing row if already tracked; enforce requested status.
    const updated = t.status === status ? t : await TrackerApi.update(t.id, { status });
    setTracked(updated);
    toast(label);
  }

  async function updateTracked(body: { status?: string; outcome?: string; notes?: string }) {
    if (!tracked) return;
    const updated = await TrackerApi.update(tracked.id, body);
    setTracked(updated);
    toast("Updated");
  }

  async function createLinkedProposal() {
    if (!topic) return;
    const p = await ProposalsApi.create({
      title: `${topicCode(topic)} — Proposal`,
      topic_id: id,
      topic_code: topicCode(topic),
      status: "submitted",
    });
    toast("Proposal draft created & linked");
    navigate("/proposals", { state: { openProposalId: p.id } });
  }

  if (loading) return <div className={spinner}>Loading topic…</div>;
  if (!topic) return <div className={empty}>Topic not found.</div>;

  const objective = stripHtml(topic.objective || (topic as any).topicObjective);
  const description = stripHtml(topic.description || (topic as any).topicDescription);

  return (
    <div className="flex flex-col gap-4">
      {/* Header: back · identity + meta · downloads */}
      <div>
        <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => navigate(-1)}>
          ← Back
        </button>
        <div className={cx(row, spread)} style={{ alignItems: "flex-start", marginTop: 12, gap: 16 }}>
          <div style={{ minWidth: 0 }}>
            <div className={row} style={{ gap: 8, marginBottom: 6 }}>
              <span className={tagCls}>{topicCode(topic)}</span>
              {topic.topicStatus && (
                <span className={pill(statusClass(topic.topicStatus))}>{topic.topicStatus}</span>
              )}
              {topic.component && <span className={tagCls}>{topic.component}</span>}
              {topic.program && <span className={tagCls}>{topic.program}</span>}
            </div>
            <h1 style={{ margin: 0, fontSize: 22, lineHeight: 1.2 }}>{topicTitle(topic)}</h1>
            {topic.solicitationTitle && (
              <div className={textMeta} style={{ marginTop: 4 }}>
                {topic.solicitationTitle}
              </div>
            )}
          </div>
          <div className={row} style={{ flexShrink: 0 }}>
            <a className={btn({ variant: "ghost", size: "sm" })} href={TopicsApi.downloadUrl(id, "PDF")} target="_blank" rel="noreferrer">
              PDF
            </a>
            <a className={btn({ variant: "ghost", size: "sm" })} href={TopicsApi.downloadUrl(id, "DOCX")} target="_blank" rel="noreferrer">
              DOCX
            </a>
          </div>
        </div>
        <div className={row} style={{ gap: 14, marginTop: 10 }}>
          <TopicDates t={topic} />
        </div>
      </div>

      {/* Bid status — one slim bar */}
      <div className={card} style={{ margin: 0, borderColor: tracked ? "var(--green)" : "var(--border)" }}>
        {!tracked ? (
          <div className={cx(row, spread)}>
            <div>
              <strong>Pursuing this topic?</strong>{" "}
              <span className={textMeta}>Record it in one click — no trip to the Tracker.</span>
            </div>
            <div className={row}>
              <button className={btn({ size: "sm" })} onClick={() => track("submitted", "Recorded your bid")}>
                I bid on this
              </button>
              <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => track("watching", "Watching topic")}>
                Watch
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className={cx(row, spread)}>
              <div className={row} style={{ gap: 10 }}>
                <span className={pill("green")}>In your pipeline</span>
                <label className={cx(kv, row)} style={{ gap: 6 }}>
                  Stage
                  <select value={tracked.status} onChange={(e) => updateTracked({ status: e.target.value })}>
                    {stages.map((s) => (
                      <option key={s} value={s}>
                        {s.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={cx(kv, row)} style={{ gap: 6 }}>
                  Outcome
                  <select value={tracked.outcome || ""} onChange={(e) => updateTracked({ outcome: e.target.value })}>
                    {["", "pending", "awarded", "not_selected", "withdrawn"].map((o) => (
                      <option key={o} value={o}>
                        {o ? o.replace(/_/g, " ") : "—"}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className={row}>
                <button className={btn({ variant: "ghost", size: "sm" })} onClick={createLinkedProposal}>
                  Linked proposal
                </button>
                <Link className={btn({ variant: "ghost", size: "sm" })} to={`/desk/${id}`}>
                  Group desk →
                </Link>
              </div>
            </div>
            <textarea
              rows={2}
              defaultValue={tracked.notes}
              placeholder="Bid notes…"
              onBlur={(e) => {
                if (e.target.value !== tracked.notes) updateTracked({ notes: e.target.value });
              }}
            />
          </div>
        )}
      </div>

      {/* The decision workspace: bid brief + per-voice drill-down */}
      <AgentStepper topic={topic} seed={run?.result?.agents} />

      {/* Full council — optional, heavier run */}
      <div className={card} style={{ margin: 0 }}>
        <div className={cx(row, spread)}>
          <div>
            <h3 style={{ margin: 0 }}>Full council</h3>
            <div className={textMeta}>Runs every voice together into one scored verdict. Slower — optional.</div>
          </div>
          <button className={btn({ variant: run ? "ghost" : "primary", size: "sm" })} onClick={analyze} disabled={analyzing}>
            {analyzing ? "Running council…" : run ? "Re-run council" : "Run council"}
          </button>
        </div>
        {run?.result && (
          <div style={{ marginTop: 12 }}>
            {run.cached && (
              <div className={textMeta} style={{ marginBottom: 6 }}>
                Serving cached council from the vault — Re-run to regenerate.
              </div>
            )}
            <CouncilCard run={run} />
          </div>
        )}
      </div>

      {/* Global, solicitation-intrinsic agent reads: generated once, shared,
          shown from cache (no re-prompt). Only render what Scout has published. */}
      {agents?.objectives && (
        <div className={card} style={{ margin: 0 }}>
          <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>Objectives</h3>
            <span className={tagCls}>Scout · shared</span>
          </div>
          {agents.objectives.summary && (
            <p style={{ marginTop: 0, fontSize: 14, lineHeight: 1.6 }}>{agents.objectives.summary}</p>
          )}
          <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8 }}>
            {(agents.objectives.objectives || []).map((o, i) => (
              <li key={i} style={{ fontSize: 14, lineHeight: 1.55 }}>
                <strong className="text-ink">{o.title}</strong>
                {o.detail ? <> — {o.detail}</> : null}
                {o.evidence ? (
                  <div className={textMeta} style={{ marginTop: 2, fontStyle: "italic" }}>“{o.evidence}”</div>
                ) : null}
              </li>
            ))}
          </ol>
          {!!(agents.objectives.deliverables || []).length && (
            <div style={{ marginTop: 10 }}>
              <div className={kv} style={{ marginBottom: 4 }}>Deliverables</div>
              <div className={cx(row)} style={{ gap: 6 }}>
                {(agents.objectives.deliverables || []).map((d, i) => (
                  <span key={i} className={tagCls}>{d}</span>
                ))}
              </div>
            </div>
          )}
          {!!(agents.objectives.constraints || []).length && (
            <div style={{ marginTop: 10 }}>
              <div className={kv} style={{ marginBottom: 4 }}>Constraints</div>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {(agents.objectives.constraints || []).map((c, i) => (
                  <li key={i} style={{ fontSize: 13.5, lineHeight: 1.5 }}>{c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {agents?.program_office && (
        <div className={card} style={{ margin: 0 }}>
          <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>Program office — intent &amp; scoring</h3>
            <span className={tagCls}>Scout · shared</span>
          </div>
          {agents.program_office.sponsor_intent && (
            <p style={{ marginTop: 0, fontSize: 14, lineHeight: 1.6 }}>{agents.program_office.sponsor_intent}</p>
          )}
          {agents.program_office.mission_context && (
            <p style={{ marginTop: 0, fontSize: 13.5, lineHeight: 1.55 }} className="text-muted">
              {agents.program_office.mission_context}
            </p>
          )}
          {!!(agents.program_office.evaluation_criteria || []).length && (
            <div style={{ marginTop: 6 }}>
              <div className={kv} style={{ marginBottom: 6 }}>How it's scored</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {(agents.program_office.evaluation_criteria || []).map((c, i) => (
                  <div key={i} className="rounded-[10px] border border-hair p-2.5">
                    <div className={cx(row, spread)}>
                      <strong className="text-ink" style={{ fontSize: 13.5 }}>{c.criterion}</strong>
                      {c.weight ? <span className={pill("davy")}>{c.weight}</span> : null}
                    </div>
                    {c.what_they_look_for ? (
                      <div style={{ fontSize: 13, lineHeight: 1.5, marginTop: 4 }}>{c.what_they_look_for}</div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          )}
          {!!(agents.program_office.winning_bid || []).length && (
            <div style={{ marginTop: 10 }}>
              <div className={kv} style={{ marginBottom: 4 }}>A winning bid shows</div>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {(agents.program_office.winning_bid || []).map((w, i) => (
                  <li key={i} style={{ fontSize: 13.5, lineHeight: 1.5 }}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {!!(agents.program_office.red_flags || []).length && (
            <div style={{ marginTop: 10 }}>
              <div className={kv} style={{ marginBottom: 4 }}>Red flags</div>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {(agents.program_office.red_flags || []).map((r, i) => (
                  <li key={i} style={{ fontSize: 13.5, lineHeight: 1.5 }} className="text-amber">{r}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Source material — the raw DSIP topic, tucked behind tabs so it doesn't dominate */}
      <div className={card} style={{ margin: 0 }}>
        <div className={cx(tabs)} style={{ marginBottom: 12 }}>
          <button className={tab(srcTab === "text")} onClick={() => setSrcTab("text")}>
            Topic text
          </button>
          <button className={tab(srcTab === "pdf")} onClick={() => setSrcTab("pdf")}>
            PDF
          </button>
          <button className={tab(srcTab === "qa")} onClick={() => setSrcTab("qa")}>
            Q&amp;A ({questions.length})
          </button>
        </div>

        {srcTab === "text" && (
          <div>
            <div className={cx(row, spread)} style={{ marginBottom: 10 }}>
              <span className={textMeta}>
                {ocr
                  ? (() => {
                      const label =
                        ocr.source === "pdf-ocr"
                          ? "Docling OCR of the official PDF"
                          : ocr.source === "dsip-json"
                            ? "DSIP JSON (PDF not OCR-able)"
                            : "no text";
                      return (
                        <>
                          Source: <strong className="text-ink">{label}</strong>
                          {ocr.chars ? ` · ${ocr.chars.toLocaleString()} chars` : ""}
                        </>
                      );
                    })()
                  : ocrBusy
                    ? "Extracting…"
                    : ""}
              </span>
              <button
                className={btn({ variant: "ghost", size: "sm" })}
                onClick={() => loadOcr(true)}
                disabled={ocrBusy}
                title="Re-run Docling OCR on the PDF"
              >
                {ocrBusy ? "Working…" : "Re-OCR"}
              </button>
            </div>

            {ocrErr && (
              <div className={textMeta} style={{ color: "var(--red)", marginBottom: 8 }}>{ocrErr}</div>
            )}

            {ocrBusy && !ocr ? (
              <div className={spinner}>OCR extracting the full solicitation (first run downloads &amp; reads the PDF)…</div>
            ) : ocr && ocr.text ? (
              <div
                style={{
                  whiteSpace: "pre-wrap",
                  fontSize: 14,
                  lineHeight: 1.65,
                  maxHeight: "72vh",
                  overflow: "auto",
                }}
              >
                {ocr.text}
              </div>
            ) : objective || description ? (
              // Endpoint returned nothing usable — fall back to the short DSIP fields.
              <div>
                <div className={textMeta} style={{ marginBottom: 10 }}>
                  Full-text OCR unavailable — showing the DSIP objective/description fields.
                </div>
                {objective && (
                  <>
                    <div className={kv} style={{ marginBottom: 4 }}>Objective</div>
                    <p style={{ marginTop: 0, fontSize: 14, lineHeight: 1.6 }}>{objective}</p>
                  </>
                )}
                {description && (
                  <>
                    <div className={kv} style={{ marginBottom: 4, marginTop: 14 }}>Description</div>
                    <p style={{ marginTop: 0, fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{description}</p>
                  </>
                )}
              </div>
            ) : (
              <div className={textMeta}>No text content available — try the PDF tab.</div>
            )}
          </div>
        )}

        {srcTab === "pdf" && (
          <div>
            <iframe
              title="Topic PDF"
              src={TopicsApi.downloadUrl(id, "PDF", true)}
              style={{ width: "100%", height: "78vh", border: "1px solid var(--border)", borderRadius: 8, background: "#fff" }}
            />
            <div className={textMeta} style={{ marginTop: 6 }}>
              If the PDF doesn't render,{" "}
              <a href={TopicsApi.downloadUrl(id, "PDF", true)} target="_blank" rel="noreferrer">
                open it in a new tab
              </a>
              .
            </div>
          </div>
        )}

        {srcTab === "qa" && (
          <div>
            {questions.length === 0 && <div className={textMeta}>No published questions.</div>}
            {questions.map((q: any, i: number) => {
              const answers: string[] = (q.answers || [])
                .map((a: any) => parseAnswer(a.answer))
                .filter((s: string) => s && s.trim());
              return (
                <div key={q.questionId ?? i} style={{ borderBottom: "1px solid var(--border)", padding: "10px 0" }}>
                  <div className={row} style={{ gap: 8, marginBottom: 4 }}>
                    <span className={tagCls}>Q{q.questionNo ?? i + 1}</span>
                    {q.questionStatusDisplay && <span className={textMeta}>{q.questionStatusDisplay}</span>}
                  </div>
                  <div
                    className={rich}
                    style={{ fontSize: 14 }}
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(q.question || q.questionText || q.text || "") }}
                  />
                  {answers.length > 0 ? (
                    answers.map((ans, j) => (
                      <div
                        key={j}
                        className={rich}
                        style={{ fontSize: 14, marginTop: 6, paddingLeft: 12, borderLeft: "3px solid var(--green)" }}
                      >
                        <div className={kv} style={{ color: "var(--green)" }}>Answer</div>
                        <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(ans) }} />
                      </div>
                    ))
                  ) : (
                    <div className={textMeta} style={{ marginTop: 4 }}>
                      Not yet answered.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
