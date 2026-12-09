import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { AnalysisApi, CatalogApi, ProposalsApi, TopicIntelApi, TopicsApi, TrackerApi } from "../../api";
import type { TopicText, TopicAgents } from "../../api";
import type { AnalysisRun, Topic, TrackedTopic } from "../../types";
import { topicCode, topicTitle, topicMeta } from "../../lib/topicDisplay";
import { useToast } from "../../toast";
import type { SourceTab } from "./helpers";

/** Loads a topic (catalog meta + DSIP detail + nav-state), its Q&A, latest
 * council run, tracker row, and OCR text; exposes the bid/track + council +
 * linked-proposal actions. */
export function useTopicDetail() {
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

  return {
    id, navigate, topic, questions, run, analyzing, loading, srcTab, setSrcTab,
    ocr, ocrBusy, ocrErr, agents, tracked, stages,
    loadOcr, analyze, track, updateTracked, createLinkedProposal,
  };
}

export type TopicDetailState = ReturnType<typeof useTopicDetail>;
