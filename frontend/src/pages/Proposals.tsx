import { btn, card, content, grow, row, spinner, stream, subtitle, textMeta } from "../ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  ProposalsApi,
  TeamApi,
  streamProposalFeedback,
  streamSavedFeedback,
} from "../api";
import type { Proposal, TeamRecommendation } from "../types";
import TeamCard from "../components/TeamCard";
import TopicPicker from "../components/TopicPicker";
import ProposalAgents from "../components/ProposalAgents";
import PastReviews from "../components/PastReviews";
import ProposalStatusChart from "../components/ProposalStatusChart";
import TaskGantt from "../components/TaskGantt";
import CostStudio from "../components/CostStudio";
import { useToast } from "../toast";

export default function Proposals() {
  const [list, setList] = useState<Proposal[]>([]);
  const [current, setCurrent] = useState<Proposal | null>(null);
  const [title, setTitle] = useState("");
  const [topicId, setTopicId] = useState("");
  const [topicCode, setTopicCode] = useState("");
  const [content, setContent] = useState("");
  const [status, setStatus] = useState("draft");
  const [feedback, setFeedback] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [focus, setFocus] = useState("");
  const [teamRec, setTeamRec] = useState<TeamRecommendation | null>(null);
  const [teamLoading, setTeamLoading] = useState(false);
  const [reviewCounts, setReviewCounts] = useState<Record<number, number>>({});
  const abortRef = useRef<AbortController | null>(null);
  const toast = useToast();
  const location = useLocation();

  async function load() {
    const rows = await ProposalsApi.list();
    setList(rows);
    return rows;
  }

  async function loadReviewCounts() {
    try {
      const summary = await ProposalsApi.reviewsSummary();
      const flat: Record<number, number> = {};
      for (const [pid, byPersona] of Object.entries(summary.by_proposal || {})) {
        flat[Number(pid)] = Object.values(byPersona || {}).reduce(
          (s, n) => s + (n || 0),
          0
        );
      }
      setReviewCounts(flat);
    } catch {
      /* first-load harmless failure */
    }
  }

  useEffect(() => {
    (async () => {
      const rows = await load();
      loadReviewCounts();
      // Auto-open a proposal if navigated here from "Create linked proposal".
      const openId = (location.state as { openProposalId?: number } | null)?.openProposalId;
      if (openId) {
        const p = rows.find((r) => r.id === openId);
        if (p) {
          edit(p);
          return;
        }
      }
      // Nothing explicitly requested — auto-open the most recently-edited
      // proposal so the past-reviews panel is visible on first load.
      if (rows.length) {
        edit(rows[0]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function edit(p: Proposal) {
    setCurrent(p);
    setTitle(p.title);
    setTopicId(p.topic_id || "");
    setTopicCode(p.topic_code || "");
    setContent(p.content);
    setStatus(p.status);
    setFeedback("");
    setTeamRec(null);
  }

  function newDraft() {
    setCurrent(null);
    setTitle("New Proposal");
    setTopicId("");
    setTopicCode("");
    setContent("");
    setStatus("draft");
    setFeedback("");
    setTeamRec(null);
  }

  async function save() {
    const body = {
      title,
      content,
      topic_id: topicId || undefined,
      topic_code: topicCode || undefined,
      status,
    };
    const saved = current
      ? await ProposalsApi.update(current.id, body)
      : await ProposalsApi.create(body);
    setCurrent(saved);
    await load();
    toast("Proposal saved");
  }

  async function remove(p: Proposal) {
    if (!confirm(`Delete "${p.title}"?`)) return;
    await ProposalsApi.remove(p.id);
    if (current?.id === p.id) newDraft();
    await load();
  }

  async function liveFeedback() {
    setStreaming(true);
    setFeedback("");
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      await streamProposalFeedback(
        { content, topic_id: topicId || undefined, focus: focus || undefined },
        (chunk) => setFeedback((f) => f + chunk),
        ac.signal
      );
    } catch (e: any) {
      if (e.name !== "AbortError") setFeedback((f) => f + `\n[error: ${e.message}]`);
    } finally {
      setStreaming(false);
    }
  }

  async function fullReview() {
    if (!current) {
      toast("Save the proposal first for a full review (uses topic + debrief context).", "info");
      return;
    }
    setStreaming(true);
    setFeedback("");
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      await streamSavedFeedback(current.id, (chunk) => setFeedback((f) => f + chunk), ac.signal);
    } catch (e: any) {
      if (e.name !== "AbortError") setFeedback((f) => f + `\n[error: ${e.message}]`);
    } finally {
      setStreaming(false);
    }
  }

  function stop() {
    abortRef.current?.abort();
    setStreaming(false);
  }

  async function whoToAdd() {
    setTeamLoading(true);
    setTeamRec(null);
    try {
      const res = await TeamApi.recommend({
        topic_id: topicId || undefined,
        proposal_content: content || undefined,
      });
      setTeamRec(res.recommendation);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Failed to get recommendations", "error");
    } finally {
      setTeamLoading(false);
    }
  }

  const contentSha = useMemo(() => {
    // Cheap client-side hash so old reviews can be flagged as "drifted".
    // Not cryptographic — just needs to change when the text does.
    let h = 5381;
    for (let i = 0; i < content.length; i++) {
      h = ((h << 5) + h + content.charCodeAt(i)) | 0;
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }, [content]);

  return (
    <div>
      <h1>Proposals</h1>
      <p className={subtitle}>
        Draft proposals and get live LLM feedback while you write. Every persona review
        (Technical, Military, Researcher) is snapshotted so you can browse past reads and
        watch how the proposal improves.
      </p>

      <ProposalStatusChart proposals={list} reviewCounts={reviewCounts} />

      <div className={row} style={{ alignItems: "flex-start", gap: 16 }}>
        {/* List */}
        <div style={{ width: 240 }}>
          <button className={btn({ size: 'sm' })} onClick={newDraft} style={{ marginBottom: 10 }}>
            + New draft
          </button>
          {list.map((p) => (
            <div
              key={p.id}
              className={card}
              style={{
                padding: 10,
                cursor: "pointer",
                borderColor: current?.id === p.id ? "var(--accent)" : "var(--border)",
              }}
              onClick={() => edit(p)}
            >
              <div style={{ fontSize: 14, fontWeight: 600 }}>{p.title}</div>
              <div className={textMeta}>
                {p.status} · {new Date(p.updated_at).toLocaleDateString()}
                {p.topic_code ? ` · ${p.topic_code}` : ""}
              </div>
              <button
                className={btn({ variant: 'danger', size: 'sm' })}
                onClick={(e) => {
                  e.stopPropagation();
                  remove(p);
                }}
                style={{ marginTop: 6 }}
              >
                delete
              </button>
            </div>
          ))}
        </div>

        {/* Editor */}
        <div className={grow}>
          <div className={card}>
            <div className={row}>
              <input
                className={grow}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Proposal title"
              />
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="draft">draft</option>
                <option value="submitted">submitted</option>
                <option value="awarded">awarded</option>
                <option value="not_selected">not selected</option>
              </select>
            </div>
            <div style={{ marginTop: 8 }}>
              <TopicPicker
                value={topicId}
                onChange={(sel) => {
                  setTopicId(sel.topic_id);
                  setTopicCode(sel.topic_code || "");
                }}
              />
            </div>
            <textarea
              style={{ marginTop: 8 }}
              rows={16}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your proposal here…"
            />
            <div className={row} style={{ marginTop: 10 }}>
              <button onClick={save}>Save</button>
              <input
                className={grow}
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                placeholder="Feedback focus (optional): technical approach, commercialization…"
              />
              <button className={btn({ variant: 'ghost' })} onClick={liveFeedback} disabled={streaming || !content}>
                Live feedback
              </button>
              <button className={btn({ variant: 'ghost' })} onClick={fullReview} disabled={streaming}>
                Full review
              </button>
              <button className={btn({ variant: 'ghost' })} onClick={whoToAdd} disabled={teamLoading}>
                {teamLoading ? "Thinking…" : "Who to add"}
              </button>
              {streaming && (
                <button className={btn({ variant: 'danger' })} onClick={stop}>
                  Stop
                </button>
              )}
            </div>
          </div>

          {(teamRec || teamLoading) && (
            <div className={card} style={{ borderColor: "#c98b3a" }}>
              <h3 style={{ marginTop: 0 }}>
                Team recommendations{" "}
                {teamLoading && <span className={spinner}>· Collier is thinking…</span>}
              </h3>
              {teamRec && <TeamCard rec={teamRec} />}
            </div>
          )}

          {current && (
            <TaskGantt
              proposalId={current.id}
              proposalChars={content.length}
              proposalSha={contentSha}
            />
          )}

          {current && (
            <CostStudio proposalId={current.id} proposalTitle={title} />
          )}

          {current && (
            <PastReviews
              proposalId={current.id}
              currentSha={contentSha}
              proposalChars={content.length}
            />
          )}

          {topicId && <ProposalAgents topicId={topicId} proposalText={content} />}

          {(feedback || streaming) && (
            <div className={card}>
              <h3>LLM feedback {streaming && <span className={spinner}>· generating…</span>}</h3>
              <pre className={stream}>{feedback || "…"}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
