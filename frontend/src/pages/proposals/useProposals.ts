import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  ProposalsApi,
  TeamApi,
  streamProposalFeedback,
  streamSavedFeedback,
} from "../../api";
import type { Proposal, TeamRecommendation } from "../../types";
import { useToast } from "../../toast";

export function useProposals() {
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

  return {
    list, current, title, setTitle, topicId, setTopicId, setTopicCode,
    content, setContent, status, setStatus, feedback, streaming, focus, setFocus,
    teamRec, teamLoading, reviewCounts, contentSha,
    edit, newDraft, save, remove, liveFeedback, fullReview, stop, whoToAdd,
  };
}

export type ProposalsState = ReturnType<typeof useProposals>;
