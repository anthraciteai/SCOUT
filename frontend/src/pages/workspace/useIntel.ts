import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  CatalogApi,
  TopicIntelApi,
  TopicsApi,
  type IntelCacheStatus,
  type TopicFit,
  type TopicSummary,
  type TopicText,
} from "../../api";
import type { Topic } from "../../types";
import { topicMeta } from "../../lib/topicDisplay";
import { useJobPoll } from "../../components/JobProgress";
import type { WorkspaceTab } from "./helpers";

/**
 * Topic-intel state (PDF/OCR → summary → fit) + its reconnectable job bars.
 * OCR + summary are shared; fit is the caller's private score.
 */
export function useIntel(id: string, tab: WorkspaceTab) {
  const location = useLocation();
  const stateTopic = (location.state as { topic?: Topic } | null)?.topic;
  const [topic, setTopic] = useState<Topic | null>(stateTopic || null);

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
  // Catalog row (title/code) so a direct /work/:id link shows a real name
  // instead of the raw topic hash when there's no DSIP detail title.
  const [cat, setCat] = useState<{ title?: string; code?: string } | null>(null);
  const [err, setErr] = useState("");

  const meta = useMemo(() => (topic ? topicMeta(topic) : null), [topic]);

  function refreshIntel() {
    TopicIntelApi.intel(id)
      .then(setIntel)
      .catch(() => {});
  }

  useEffect(() => {
    refreshIntel();
    if (!topic) {
      TopicsApi.detail(id)
        .then(setTopic)
        .catch(() => {});
    }
    CatalogApi.topic(id)
      .then((c) => c && setCat({ title: c.title ?? undefined, code: c.topic_code ?? undefined }))
      .catch(() => {});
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

  // Prefill from the vault the moment we learn what's cached — no model calls.
  // `intel` is the cheap cache map; summarize()/text() return the stored copy
  // when it exists, and fitCached() reads the caller's score. This is what
  // makes the Summary / Fit / Reader / Source tabs show instantly instead of
  // offering a "generate" button for work that's already been done.
  useEffect(() => {
    if (!intel) return;
    if (intel.summary?.cached && !summary && !summaryBusy) {
      TopicIntelApi.summarize(id).then(setSummary).catch(() => {});
    }
    if (intel.fit?.cached && !fit && !fitBusy) {
      TopicIntelApi.fitCached(id).then((f) => f && setFit(f)).catch(() => {});
    }
    if (intel.text?.cached && !raw && !rawBusy) {
      TopicIntelApi.text(id).then(setRaw).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intel]);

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

  const title = meta?.title || topic?.topicTitle || topic?.title || cat?.title || id;
  const code = meta?.topic_code || topic?.topicCode || cat?.code;

  return {
    id,
    topic, summary, setSummary, summaryBusy, fit, setFit, fitBusy,
    fitJob, summaryJob, raw, rawBusy, intel, err, meta, title, code,
    refreshIntel, doSummary, doFit, doRaw,
  };
}

export type WsIntel = ReturnType<typeof useIntel>;
