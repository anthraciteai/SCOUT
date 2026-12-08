import { agentGrid, badge, btn, card, content, cx, kv, pill, row, spinner, spread, stream, subtitle, tab, tabs, tagCls, textMeta, topicTitleCls } from "../ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  OrgApi,
  ProposalsApi,
  TopicIntelApi,
  TopicsApi,
  streamProposalFeedback,
  type CoachResult,
  type FitRequirement,
  type HuddleResult,
  type IntelCacheStatus,
  type SolicitationType,
  type TopicFit,
  type TopicSummary,
  type TopicText,
} from "../api";
import type { Topic } from "../types";
import { topicMeta, statusClass, TopicDates } from "../lib/topicDisplay";
import { useToast } from "../toast";
import EvidenceReader from "../components/EvidenceReader";
import JobProgress, { useJobPoll } from "../components/JobProgress";

type Tab = "pdf" | "summary" | "reader" | "fit" | "write" | "source";

function recClass(rec?: string) {
  const v = (rec || "").toUpperCase();
  if (v === "GO" || v === "LEAN GO") return "green";
  if (v === "LEAN NO-GO") return "yellow";
  if (v === "NO-GO") return "red";
  return "muted";
}

function fitClass(n: number) {
  if (n >= 70) return "green";
  if (n >= 45) return "yellow";
  return "muted";
}

export default function Workspace() {
  const { id = "" } = useParams();
  const location = useLocation();
  const toast = useToast();

  const stateTopic = (location.state as { topic?: Topic } | null)?.topic;
  const [topic, setTopic] = useState<Topic | null>(stateTopic || null);
  const [tab, setTab] = useState<Tab>("pdf");

  const [summary, setSummary] = useState<TopicSummary | null>(null);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [fit, setFit] = useState<TopicFit | null>(null);
  const [fitBusy, setFitBusy] = useState(false);
  // Reconnectable progress bars for the two heavy local-LLM builds. `*Active`
  // is true while we've kicked one off OR reconnected to one already running on
  // the server, so the bar survives navigating away and coming back.
  const [fitActive, setFitActive] = useState(false);
  const [summaryActive, setSummaryActive] = useState(false);
  const fitJob = useJobPoll<TopicFit>(() => TopicIntelApi.fitJobStatus(id), fitActive);
  const summaryJob = useJobPoll<TopicSummary>(() => TopicIntelApi.summaryJobStatus(id), summaryActive);
  const [raw, setRaw] = useState<TopicText | null>(null);
  const [rawBusy, setRawBusy] = useState(false);
  const [intel, setIntel] = useState<IntelCacheStatus | null>(null);
  const [err, setErr] = useState("");

  function refreshIntel() {
    TopicIntelApi.intel(id)
      .then(setIntel)
      .catch(() => {});
  }

  // Write tab
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState("");
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // Talk-through huddle (challenge pitch → leverage roster → conditional gaps)
  const [pitch, setPitch] = useState("");
  const [solicitationType, setSolicitationType] = useState<SolicitationType>("CSO");
  const [huddle, setHuddle] = useState<HuddleResult | null>(null);
  const [huddleBusy, setHuddleBusy] = useState(false);
  const [writerReply, setWriterReply] = useState("");
  const [huddleErr, setHuddleErr] = useState("");
  // Guided deficiency workbench (advisory coach, experience-grounded).
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [coach, setCoach] = useState<Record<number, CoachResult>>({});
  const [coachBusy, setCoachBusy] = useState<Record<number, boolean>>({});
  const [addedReqs, setAddedReqs] = useState<Record<number, boolean>>({});

  const meta = useMemo(() => (topic ? topicMeta(topic) : null), [topic]);

  useEffect(() => {
    refreshIntel();
    if (!topic) {
      TopicsApi.detail(id)
        .then(setTopic)
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function doSummary(force = false) {
    setSummaryBusy(true);
    setSummaryActive(true);
    setErr("");
    try {
      const s = await TopicIntelApi.summarize(id, force);
      setSummary(s);
      refreshIntel();
    } catch (e: any) {
      setErr(e?.response?.data?.detail || e.message || "Summary failed");
    } finally {
      setSummaryBusy(false);
      setSummaryActive(false);
    }
  }

  async function doFit(force = false) {
    setFitBusy(true);
    setFitActive(true);
    setErr("");
    try {
      const f = await TopicIntelApi.fit(id, force);
      setFit(f);
      refreshIntel();
      if (!summary) {
        // fit guarantees a summary was built — pull the cheap cached copy.
        TopicIntelApi.summarize(id).then(setSummary).catch(() => {});
      }
    } catch (e: any) {
      setErr(e?.response?.data?.detail || e.message || "Fit scoring failed");
    } finally {
      setFitBusy(false);
      setFitActive(false);
    }
  }

  async function doRaw(force = false) {
    setRawBusy(true);
    setErr("");
    try {
      const t = await TopicIntelApi.text(id, force);
      setRaw(t);
    } catch (e: any) {
      setErr(e?.response?.data?.detail || e.message || "Text extraction failed");
    } finally {
      setRawBusy(false);
    }
  }

  function seedDraft() {
    const code = meta?.topic_code || id;
    const lines: string[] = [];
    lines.push(`# Technical Volume (Volume 2) — ${code}`);
    lines.push(`\n_Solicitation type: ${solicitationType}. Fill from your huddle notes — do not invent personnel._`);
    if (summary?.problem || summary?.objective) {
      lines.push(`\n## Identification and Significance of the Problem or Opportunity\n${summary.problem || summary.objective}`);
    } else {
      lines.push("\n## Identification and Significance of the Problem or Opportunity\n");
    }
    lines.push("\n## Phase I Technical Objectives\n");
    lines.push("\n## Phase I Statement of Work\n");
    lines.push("\n## Related Work\n");
    lines.push("\n## Relationship with Future Research or Research and Development\n");
    lines.push("\n## Commercialization Strategy\n");
    lines.push("\n## Key Personnel\n_Only people you talked to / who are on the roster._\n");
    lines.push("\n## Foreign Citizens\n");
    lines.push("\n## Facilities/Equipment\n");
    lines.push("\n## Subcontractors/Consultants\n");
    lines.push("\n## Prior, Current, or Pending Support of Similar Proposals or Awards\n");
    lines.push("\n## Identification and Assertion of Restrictions on Technical Data or Computer Software\n");
    if (summary?.requirements?.length) {
      lines.push("\n## Topic requirements checklist (working notes)");
      for (const r of summary.requirements) {
        lines.push(`\n### ${r.need}\n> ${r.evidence}\n\n_Our response: _`);
      }
    }
    setDraft((prev) => (prev.trim() ? prev : lines.join("\n")));
    setTab("write");
  }

  // ---- Guided deficiency workbench -------------------------------------
  // Deficiencies = every requirement the Fit scored below "meets", judged
  // against the writer's own experience. These drive the per-card coach.
  const deficiencies = useMemo<FitRequirement[]>(
    () => (fit?.requirements || []).filter((r) => r.status !== "meets"),
    [fit]
  );
  const addedCount = useMemo(
    () => Object.values(addedReqs).filter(Boolean).length,
    [addedReqs]
  );

  // Compose a readable first draft straight from the Fit: strengths are
  // pre-filled from matched experience, each deficiency is marked [ADDRESS].
  function makeInitialDraft() {
    if (!fit) {
      toast("Score the Fit first so I know the requirements", "error");
      return;
    }
    if (draft.trim()) {
      toast("Draft already has content — clear it first to regenerate", "info");
      return;
    }
    const code = meta?.topic_code || id;
    const reqs = fit.requirements || [];
    const meets = reqs.filter((r) => r.status === "meets");
    const defs = reqs.filter((r) => r.status !== "meets");
    const lines: string[] = [];
    lines.push(`# Technical Volume (Volume 2) — ${code}`);
    lines.push(
      `\n_Initial draft assembled from your Fit. Strengths are pre-filled from your experience; each requirement below marked \u2192 [ADDRESS] is worked in the cards above, then “Add to draft”. Do not invent personnel._`
    );
    if (summary?.problem || summary?.objective) {
      lines.push(
        `\n## Identification and Significance of the Problem or Opportunity\n${summary.problem || summary.objective}`
      );
    }
    if (meets.length) {
      lines.push("\n## Strengths — requirements you already meet");
      for (const r of meets) {
        lines.push(`\n**${r.need}** — ${r.matched_capability || r.evidence || "covered by your experience."}`);
      }
    }
    if (defs.length) {
      lines.push("\n## Requirements to address");
      for (const r of defs) {
        lines.push(
          `\n### ${r.need}  _(${r.status})_\n> \u2192 [ADDRESS] ${
            r.evidence ? "Partial today: " + r.evidence : "No supporting experience found yet."
          }`
        );
      }
    }
    setDraft(lines.join("\n"));
    toast("Initial draft created");
  }

  async function runCoach(idx: number, req: FitRequirement, withAnswer: boolean) {
    setCoachBusy((m) => ({ ...m, [idx]: true }));
    try {
      const res = await ProposalsApi.coach({
        need: req.need,
        status: req.status,
        topic_id: id,
        evidence: req.evidence,
        matched_capability: req.matched_capability,
        user_answer: withAnswer ? answers[idx] || "" : "",
      });
      setCoach((m) => ({ ...m, [idx]: res }));
      if (!withAnswer && res.suggestion && !(answers[idx] || "").trim()) {
        setAnswers((m) => ({ ...m, [idx]: res.suggestion }));
      }
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Coach failed", "error");
    } finally {
      setCoachBusy((m) => ({ ...m, [idx]: false }));
    }
  }

  // Fold an addressed requirement into the draft: replace its [ADDRESS]
  // placeholder in place if present, else append a clean section.
  function addToDraft(idx: number, req: FitRequirement) {
    const text = (answers[idx] || "").trim();
    if (!text) {
      toast("Write or accept an answer first", "error");
      return;
    }
    setDraft((prev) => {
      const body = prev || "";
      const escaped = req.need.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const placeholder = new RegExp(
        `### ${escaped}[^\\n]*\\n> \\u2192 \\[ADDRESS\\][^\\n]*`,
        "m"
      );
      const section = `### ${req.need}\n${text}`;
      if (placeholder.test(body)) return body.replace(placeholder, section);
      return (body.trimEnd() + `\n\n${section}`).trim();
    });
    setAddedReqs((m) => ({ ...m, [idx]: true }));
    toast("Added to draft");
  }

  async function runHuddle(followUp = false) {
    const text = pitch.trim();
    if (!text) {
      toast("Talk through your plan first", "error");
      return;
    }
    if (followUp && !writerReply.trim()) {
      toast("Type your reply to the coach's questions", "error");
      return;
    }
    setHuddleBusy(true);
    setHuddleErr("");
    try {
      const priorAsk = huddle?.ask_writer?.join("\n") || undefined;
      const result = await ProposalsApi.huddle({
        pitch: text,
        topic_id: id,
        solicitation_type: solicitationType,
        writer_reply: followUp ? writerReply.trim() : undefined,
        prior_ask: followUp ? priorAsk : undefined,
      });
      setHuddle(result);
      if (followUp) setWriterReply("");
    } catch (e: any) {
      const msg = e?.response?.data?.detail || e.message || "Huddle failed";
      setHuddleErr(typeof msg === "string" ? msg : JSON.stringify(msg));
      toast("Huddle failed", "error");
    } finally {
      setHuddleBusy(false);
    }
  }

  async function runFeedback() {
    if (!draft.trim()) {
      toast("Write a draft first", "error");
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setFeedback("");
    setFeedbackBusy(true);
    try {
      await streamProposalFeedback(
        { content: draft, topic_id: id },
        (chunk) => setFeedback((prev) => prev + chunk),
        ac.signal
      );
    } catch (e: any) {
      if (e?.name !== "AbortError") toast(e.message || "Feedback failed", "error");
    } finally {
      setFeedbackBusy(false);
    }
  }

  async function saveToDesk() {
    if (!draft.trim()) {
      toast("Nothing to save", "error");
      return;
    }
    setSaving(true);
    try {
      await OrgApi.grant(id, meta ? (meta as Record<string, string>) : { topic_id: id });
      await OrgApi.saveShared(id, "proposal.md", draft);
      toast("Saved to Group desk → proposal.md");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Save failed", "error");
    } finally {
      setSaving(false);
    }
  }

  // The reader needs both the summary (for requirements + evidence) and the
  // full OCR text; pull the text lazily the first time the tab is opened.
  useEffect(() => {
    if (tab === "reader" && summary && !raw && !rawBusy) {
      void doRaw(false);
    }
    // Pull the cached fit (if already scored) so the reader can color the
    // source text by fit — no model call / no tokens.
    if (tab === "reader" && !fit && !fitBusy) {
      TopicIntelApi.fitCached(id)
        .then((f) => f && setFit(f))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, summary, raw, rawBusy]);

  // Opening the fit OR write tab: show *your* already-scored fit instantly (no
  // model call / no tokens). The write tab needs it for the deficiency cards.
  useEffect(() => {
    if ((tab === "fit" || tab === "write") && !fit && !fitBusy) {
      TopicIntelApi.fitCached(id)
        .then((f) => {
          if (f) setFit(f);
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Reconnect: if a fit / summary for this topic is already running on the
  // server (started before a reload, or in another tab), reattach its bar.
  useEffect(() => {
    let alive = true;
    setFitActive(false);
    setSummaryActive(false);
    TopicIntelApi.fitJobStatus(id)
      .then((s) => alive && s.state === "running" && setFitActive(true))
      .catch(() => {});
    TopicIntelApi.summaryJobStatus(id)
      .then((s) => alive && s.state === "running" && setSummaryActive(true))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id]);

  // When a reconnected build finishes, drop in its cached result and stop the
  // bar. (Locally-initiated runs are already handled by doFit / doSummary; this
  // only matters for jobs we didn't start in this tab.)
  useEffect(() => {
    if (fitActive && fitJob && (fitJob.state === "done" || fitJob.state === "error")) {
      if (fitJob.state === "done" && fitJob.result) setFit(fitJob.result);
      setFitActive(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitJob?.state]);

  useEffect(() => {
    if (summaryActive && summaryJob && (summaryJob.state === "done" || summaryJob.state === "error")) {
      if (summaryJob.state === "done" && summaryJob.result) setSummary(summaryJob.result);
      setSummaryActive(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryJob?.state]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const title = meta?.title || topic?.topicTitle || topic?.title || id;
  const code = meta?.topic_code || topic?.topicCode;

  return (
    <div>
      <div className={textMeta} style={{ marginBottom: 6 }}>
        <Link to="/">← Topics</Link> · <Link to="/?view=catalog">Catalog</Link>
      </div>
      <h1 style={{ marginBottom: 2 }}>
        {code ? `${code} — ` : ""}
        {title}
      </h1>
      <p className={subtitle} style={{ marginBottom: 12 }}>
        {topic?.component && <>{topic.component} · </>}
        {topic?.program && <>{topic.program} · </>}
        {topic?.topicStatus && (
          <span className={pill(statusClass(topic.topicStatus))}>{topic.topicStatus}</span>
        )}
      </p>

      {topic && (
        <div style={{ marginBottom: 10 }}>
          <TopicDates t={topic} />
        </div>
      )}

      <div className={row} style={{ marginBottom: 10, gap: 10, flexWrap: "wrap" }}>
        <a className={tagCls} href={TopicsApi.downloadUrl(id, "PDF")} target="_blank" rel="noreferrer">
          Download PDF
        </a>
        <a className={tagCls} href={TopicsApi.downloadUrl(id, "DOCX")} target="_blank" rel="noreferrer">
          Download DOCX
        </a>
        <Link className={textMeta} to={`/topic/${id}`} state={{ topic }}>
          Classic view ↗
        </Link>
      </div>

      {intel && (
        <div
          className={card}
          style={{ marginBottom: 12, padding: "10px 14px", background: "var(--panel-2)" }}
        >
          <div className={row} style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span className={kv}>Cache</span>
            <span className={pill(intel.text.cached ? "green" : "muted")}>
              OCR {intel.text.cached ? `cached${intel.text.chars ? ` · ${intel.text.chars.toLocaleString()} chars` : ""}` : "not yet"}
            </span>
            <span className={pill(intel.summary.cached ? "green" : "yellow")}>
              Summary {intel.summary.cached ? "shared · reuse for everyone" : "needs LLM"}
            </span>
            <span className={pill(intel.fit.cached ? "green" : "muted")}>
              Fit {intel.fit.cached ? "yours · cached" : "not scored"}
            </span>
            <span className={textMeta} style={{ marginLeft: "auto" }}>
              {intel.storage}
              {intel.storage_endpoint ? ` · ${intel.storage_endpoint}` : " vault"} · model {intel.model}
            </span>
          </div>
          <div className={textMeta} style={{ marginTop: 6 }}>
            OCR + summary live under <code>sbirs/…/intel/</code> and are shared across users.
            Fit is private. Seaweed/S3 uses the same keys when <code>STORAGE_ENDPOINT</code> is set.
          </div>
        </div>
      )}

      <div className={tabs}>
        <button className={`tab ${tab === "pdf" ? "active" : ""}`} onClick={() => setTab("pdf")}>
          PDF
        </button>
        <button className={`tab ${tab === "summary" ? "active" : ""}`} onClick={() => setTab("summary")}>
          Summary
        </button>
        <button className={`tab ${tab === "reader" ? "active" : ""}`} onClick={() => setTab("reader")}>
          Reader
        </button>
        <button className={`tab ${tab === "fit" ? "active" : ""}`} onClick={() => setTab("fit")}>
          Fit vs you
          {fit && (
            <span className={pill(fitClass(fit.overall_fit))}>{Math.round(fit.overall_fit)}</span>
          )}
        </button>
        <button className={`tab ${tab === "write" ? "active" : ""}`} onClick={() => setTab("write")}>
          Write
        </button>
        <button className={`tab ${tab === "source" ? "active" : ""}`} onClick={() => setTab("source")}>
          Source text
        </button>
      </div>

      {err && (
        <div className={card} style={{ color: "var(--red)" }}>
          {err}
        </div>
      )}

      {/* ---- PDF (official solicitation) ---- */}
      {tab === "pdf" && (
        <div className={card}>
          <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>Official solicitation</h2>
            <div className={row} style={{ gap: 8 }}>
              <a className={btn({ variant: 'ghost', size: 'sm' })} href={TopicsApi.downloadUrl(id, "PDF")} target="_blank" rel="noreferrer">
                Download PDF
              </a>
              <a className={btn({ variant: 'ghost', size: 'sm' })} href={TopicsApi.downloadUrl(id, "DOCX")} target="_blank" rel="noreferrer">
                Download DOCX
              </a>
            </div>
          </div>
          <iframe
            title="Topic PDF"
            src={TopicsApi.downloadUrl(id, "PDF", true)}
            style={{
              width: "100%",
              height: "80vh",
              border: "1px solid var(--border)",
              borderRadius: 8,
              background: "#fff",
            }}
          />
          <div className={textMeta} style={{ marginTop: 6 }}>
            If the PDF does not render here,{" "}
            <a href={TopicsApi.downloadUrl(id, "PDF", true)} target="_blank" rel="noreferrer">
              open it in a new tab
            </a>
            .
          </div>
        </div>
      )}

      {/* ---- SUMMARY ---- */}
      {tab === "summary" && (
        <div>
          {!summary && !summaryBusy && (
            <div className={card}>
              <p style={{ marginTop: 0 }} className={textMeta}>
                Read the PDF and condense it into a brief + requirements.
              </p>
              <button onClick={() => doSummary(false)}>Summarize this topic</button>
            </div>
          )}
          {summaryJob ? (
            <JobProgress status={summaryJob} label="Reading the topic" />
          ) : (
            summaryBusy && (
              <div className={cx(card, spinner)}>
                OCR + summarizing (first run downloads & reads the PDF)…
              </div>
            )
          )}
          {summary && (
            <>
              <div className={card}>
                <div className={cx(row, spread)}>
                  <h2 style={{ margin: 0 }}>TL;DR</h2>
                  <div className={row}>
                    <span className={textMeta}>
                      source: {summary.source} · {summary.chars?.toLocaleString()} chars
                      {summary.model ? ` · ${summary.model}` : ""}
                    </span>
                    <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => doSummary(true)} disabled={summaryBusy}>
                      Re-summarize
                    </button>
                  </div>
                </div>
                <p style={{ fontSize: 15 }}>{summary.tldr}</p>
                <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
                  {summary.keywords.map((k) => (
                    <span className={tagCls} key={k}>
                      {k}
                    </span>
                  ))}
                </div>
              </div>

              <div className={agentGrid}>
                <div className={card}>
                  <h3 style={{ marginTop: 0 }}>Problem / gap</h3>
                  <p>{summary.problem}</p>
                </div>
                <div className={card}>
                  <h3 style={{ marginTop: 0 }}>Objective</h3>
                  <p>{summary.objective}</p>
                </div>
              </div>

              <div className={card}>
                <h3 style={{ marginTop: 0 }}>Who cares / transition</h3>
                <p style={{ margin: 0 }}>{summary.who_cares}</p>
                {summary.phases.length > 0 && (
                  <>
                    <h3>Phases</h3>
                    <ul className="tight">
                      {summary.phases.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>

              <div className={card}>
                <div className={cx(row, spread)}>
                  <h3 style={{ margin: 0 }}>Key requirements ({summary.requirements.length})</h3>
                  <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => doFit(false)} disabled={fitBusy}>
                    Score fit vs you →
                  </button>
                </div>
                <div className="req-list">
                  {summary.requirements.map((r, i) => (
                    <div className="req-row" key={i}>
                      <span className="req-badge" style={{ borderColor: "var(--border-strong)" }}>
                        {i + 1}
                      </span>
                      <div className="req-body">
                        <div className="req-need">{r.need}</div>
                        {r.evidence && <div className="req-evi">{r.evidence}</div>}
                      </div>
                    </div>
                  ))}
                </div>
                <div className={row} style={{ marginTop: 12 }}>
                  <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={seedDraft}>
                    Start a proposal from this →
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ---- READER (evidence grounding) ---- */}
      {tab === "reader" && (
        <div>
          {!summary ? (
            <div className={card}>
              <p style={{ marginTop: 0 }} className={textMeta}>
                Summarize first — the reader highlights the sentence each requirement came from.
              </p>
              <button onClick={() => doSummary(false)} disabled={summaryBusy}>
                {summaryBusy ? "Summarizing…" : "Summarize this topic"}
              </button>
            </div>
          ) : rawBusy || !raw ? (
            <div className={cx(card, spinner)}>Loading the source text…</div>
          ) : !raw.text ? (
            <div className={cx(card, textMeta)}>No source text could be extracted for this topic.</div>
          ) : (
            <div className={card}>
              {fit?.requirements?.length ? (
                <p className={textMeta} style={{ marginTop: 0 }}>
                  Fit heat-map: the source text is highlighted by how you stack up —{" "}
                  <span style={{ color: "var(--green)" }}>green = you meet it</span>,{" "}
                  <span style={{ color: "var(--yellow)" }}>amber = partial</span>,{" "}
                  <span style={{ color: "var(--red)" }}>red = gap</span>. Hover any
                  highlight to see which requirement it is and why.
                </p>
              ) : (
                <p className={textMeta} style={{ marginTop: 0 }}>
                  Hover a requirement to find its source sentence — or hover the highlighted
                  text to see which requirement it drove.{" "}
                  <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => doFit(false)} disabled={fitBusy}>
                    Score fit vs you
                  </button>{" "}
                  to color the text by where you’re strong vs. have gaps.
                </p>
              )}
              <EvidenceReader
                text={raw.text}
                requirements={
                  fit?.requirements?.length
                    ? fit.requirements.map((r) => ({
                        need: r.need,
                        evidence: r.evidence,
                        status: r.status,
                        note: r.matched_capability,
                      }))
                    : summary.requirements
                }
              />
            </div>
          )}
        </div>
      )}

      {/* ---- FIT ---- */}
      {tab === "fit" && (
        <div>
          {!fit && !fitBusy && (
            <div className={card}>
              <p style={{ marginTop: 0 }} className={textMeta}>
                Score each requirement against your profile — meets / partial / gap.
              </p>
              <button onClick={() => doFit(false)}>Score fit vs your profile</button>
            </div>
          )}
          {fitJob ? (
            <JobProgress status={fitJob} label="Scoring fit" />
          ) : (
            fitBusy && <div className={cx(card, spinner)}>Comparing requirements to your profile…</div>
          )}
          {fit && (
            <>
              <div className={card}>
                <div className={cx(row, spread)}>
                  <div>
                    <div className={`score ${fitClass(fit.overall_fit)}`}>
                      {Math.round(fit.overall_fit)}
                      <span style={{ fontSize: 13, color: "var(--muted)" }}> / 100 fit</span>
                    </div>
                    {fit.recommendation && (
                      <span className={pill(recClass(fit.recommendation))} style={{ marginTop: 6 }}>
                        {fit.recommendation}
                      </span>
                    )}
                  </div>
                  <div className={row}>
                    <span className={textMeta}>
                      Scored for {fit.scope?.display_name || "you"} · profile: {fit.cap_source}
                    </span>
                    <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => doFit(true)} disabled={fitBusy}>
                      Re-score
                    </button>
                  </div>
                </div>
                {fit.summary && <p style={{ marginBottom: 0 }}>{fit.summary}</p>}
              </div>

              <div className={card}>
                <h3 style={{ marginTop: 0 }}>Requirement-by-requirement</h3>
                <div className="req-list">
                  {fit.requirements.map((r, i) => (
                    <div className="req-row" key={i}>
                      <span className={`req-badge ${r.status}`}>{r.status}</span>
                      <div className="req-body">
                        <div className="req-need">{r.need}</div>
                        {r.evidence && <div className="req-evi">{r.evidence}</div>}
                        {r.matched_capability && (
                          <div className="req-match">✓ {r.matched_capability}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className={agentGrid}>
                <div className={card}>
                  <h3 style={{ marginTop: 0 }}>Strengths</h3>
                  <ul className="tight">
                    {fit.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className={card}>
                  <h3 style={{ marginTop: 0, color: "var(--red)" }}>Gaps to close</h3>
                  <ul className="tight">
                    {fit.gaps.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <p className={textMeta}>
                Weak fit? Add the missing capability on{" "}
                <Link to="/org">Company & products</Link> or your <Link to="/profile">Profile</Link>,
                then re-score.
              </p>
            </>
          )}
        </div>
      )}

      {/* ---- WRITE ---- */}
      {tab === "write" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className={card}>
            <div className={cx(row, spread)} style={{ marginBottom: 10 }}>
              <div>
                <h3 style={{ margin: 0 }}>Talk through your plan</h3>
                <p className={textMeta} style={{ margin: "6px 0 0" }}>
                  Say how you would bid this (stack, approach, who you need). The coach will push
                  back, point at roster people, and only nag Flint/fit gaps your pitch left open.
                </p>
              </div>
              <div className={row}>
                <label className={textMeta} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  Solicitation
                  <select
                    value={solicitationType}
                    onChange={(e) => setSolicitationType(e.target.value as SolicitationType)}
                    style={{ minWidth: 88 }}
                  >
                    <option value="CSO">CSO</option>
                    <option value="BAA">BAA</option>
                  </select>
                </label>
                <button
                  className={btn({ variant: "primary", size: "sm" })}
                  onClick={() => runHuddle(false)}
                  disabled={huddleBusy || !pitch.trim()}
                >
                  {huddleBusy ? "Thinking…" : "Run huddle"}
                </button>
              </div>
            </div>
            <textarea
              rows={7}
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              placeholder={
                'Example: "I\'m looking to draft this. Using NiFi flows for ETL we can display the information on an Esri backbone."'
              }
            />
            {huddleErr && (
              <p style={{ color: "var(--red)", marginBottom: 0 }}>{huddleErr}</p>
            )}
            {huddle?.meta && (
              <p className={textMeta} style={{ marginBottom: 0 }}>
                Gaps source: <strong>{huddle.meta.flint_status}</strong>
                {" · "}
                roster {huddle.meta.roster_count ?? 0}
                {" · "}
                ME {huddle.meta.me_chars ?? 0} chars
                {" · "}
                {huddle.meta.solicitation_type}
              </p>
            )}
          </div>

          {huddle && (
            <div className={agentGrid}>
              <div className={card}>
                <h3 style={{ marginTop: 0 }}>Mirror</h3>
                <p style={{ marginBottom: 0 }}>{huddle.mirror || "—"}</p>
                {huddle.hard_warn ? (
                  <p style={{ color: "var(--orange, #c47a00)", marginBottom: 0 }}>
                    <strong>Hard warn:</strong> {huddle.hard_warn}
                  </p>
                ) : null}
              </div>

              <div className={card}>
                <h3 style={{ marginTop: 0 }}>Challenges to your stack</h3>
                {huddle.challenges.length === 0 ? (
                  <p className={textMeta}>No stack challenges this turn.</p>
                ) : (
                  <ul className="tight">
                    {huddle.challenges.map((c, i) => (
                      <li key={i}>
                        <strong>{c.current_choice || "Choice"}</strong>
                        {c.concern ? ` — ${c.concern}` : ""}
                        {c.suggested_alternative ? (
                          <>
                            <br />
                            <span className={textMeta}>
                              Try instead: {c.suggested_alternative}
                              {c.why_stronger_for_sbir ? ` (${c.why_stronger_for_sbir})` : ""}
                            </span>
                          </>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className={card}>
                <h3 style={{ marginTop: 0 }}>Go talk to / leverage</h3>
                {huddle.leverage.length === 0 ? (
                  <p className={textMeta}>
                    No roster match called out. Add skills on Team / Profile if someone should appear
                    here.
                  </p>
                ) : (
                  <ul className="tight">
                    {huddle.leverage.map((L, i) => (
                      <li key={i}>
                        <strong>{L.person || L.user_id}</strong>
                        {L.suggested_role ? ` · ${L.suggested_role}` : ""}
                        <br />
                        <span className={textMeta}>
                          {L.skills_evidence}
                          {L.ask_them_about ? ` · Ask about: ${L.ask_them_about}` : ""}
                          {L.replaces_or_augments ? ` · ${L.replaces_or_augments}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className={card}>
                <h3 style={{ marginTop: 0, color: "var(--red)" }}>Gaps still open</h3>
                {huddle.unaddressed_gaps.length === 0 ? (
                  <p className={textMeta}>Pitch covered the known Flint/fit gaps (or none were loaded).</p>
                ) : (
                  <ul className="tight">
                    {huddle.unaddressed_gaps.map((g, i) => (
                      <li key={i}>
                        <strong>{g.gap}</strong>
                        {g.why_still_open ? ` — ${g.why_still_open}` : ""}
                        <br />
                        <span className={textMeta}>
                          {g.fill_how_prompt || "What's your plan to fill this?"}
                          {g.vol2_section ? ` · Vol2: ${g.vol2_section}` : ""}
                          {g.bid_risk ? ` · Risk: ${g.bid_risk}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {huddle.covered_gaps.length > 0 && (
                  <>
                    <h3>Already covered by your pitch</h3>
                    <ul className="tight">
                      {huddle.covered_gaps.map((g, i) => (
                        <li key={i}>
                          {g.gap}
                          {g.how_pitch_covers ? (
                            <span className={textMeta}> — {g.how_pitch_covers}</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>

              <div className={card} style={{ gridColumn: "1 / -1" }}>
                <h3 style={{ marginTop: 0 }}>What&apos;s your plan?</h3>
                {huddle.ask_writer.length > 0 && (
                  <ul className="tight">
                    {huddle.ask_writer.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                )}
                <textarea
                  rows={4}
                  value={writerReply}
                  onChange={(e) => setWriterReply(e.target.value)}
                  placeholder="Reply: who you'll talk to, stack you'll take, how you'll fill each open gap…"
                />
                <div className={row} style={{ marginTop: 8 }}>
                  <button
                    className={btn({ variant: "primary", size: "sm" })}
                    onClick={() => runHuddle(true)}
                    disabled={huddleBusy || !writerReply.trim()}
                  >
                    {huddleBusy ? "Updating…" : "Send reply"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ---- Guided deficiency workbench (advisory, experience-grounded) ---- */}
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
                              <ul className="tight" style={{ marginTop: 6 }}>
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
                value={draft}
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
        </div>
      )}

      {/* ---- SOURCE TEXT ---- */}
      {tab === "source" && (
        <div>
          {!raw && !rawBusy && (
            <div className={card}>
              <p style={{ marginTop: 0 }} className={textMeta}>
                The raw OCR text the summary and fit are built from.
              </p>
              <button onClick={() => doRaw(false)}>Load raw text</button>
            </div>
          )}
          {rawBusy && <div className={cx(card, spinner)}>Extracting…</div>}
          {raw && (
            <div className={card}>
              <div className={cx(row, spread)}>
                <span className={textMeta}>
                  source: <strong>{raw.source}</strong> · {raw.chars.toLocaleString()} chars
                </span>
                <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => doRaw(true)} disabled={rawBusy}>
                  Re-extract
                </button>
              </div>
              <pre className={stream} style={{ maxHeight: "70vh" }}>
                {raw.text || "(no text extracted)"}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
