import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AnalysisApi,
  OrgApi,
  SystemApi,
  TopicIntelApi,
  TopicsApi,
  TrackerApi,
} from "../../api";
import type { ReleaseOption, SolicitationOption } from "../../api";
import type { AnalysisRun, MatchInbox, ResumeInfo, SbirWorkspace, Topic } from "../../types";
import { useToast } from "../../toast";
import { topicCode, topicMeta, topicTitle } from "../../lib/topicDisplay";
import { buildTopicPoints } from "../../lib/opportunity";
import { EMPTY_FILTER, statusToScope, type SbirFilter, type SortMode } from "../../lib/sbirFilter";
import type { FlintResult } from "../../components/FlintCard";
import { PAGE_SIZE, SORT_BY } from "./helpers";

interface BoardDeps {
  inbox: MatchInbox | null;
  setInbox: React.Dispatch<React.SetStateAction<MatchInbox | null>>;
  me: ResumeInfo | null;
  toast: ReturnType<typeof useToast>;
}

/** Everything below the ranking: council policy + history, per-topic Flint /
 * Council / deep-score agents, pipeline tracking, and the filter/sort/page +
 * live-DSIP browse state. */
export function useTopicsBoard({ inbox, setInbox, me, toast }: BoardDeps) {
  const navigate = useNavigate();
  const [history, setHistory] = useState<AnalysisRun[]>([]);
  const [vaultIndex, setVaultIndex] = useState<Record<string, SbirWorkspace>>({});
  const [councilThreshold, setCouncilThreshold] = useState(20);
  const [canMasterOverride, setCanMasterOverride] = useState(false);
  const [scoredIds, setScoredIds] = useState<Set<string>>(new Set());
  const [flintByTopic, setFlintByTopic] = useState<Record<string, FlintResult>>({});
  const [flintBusy, setFlintBusy] = useState<string | null>(null);
  const [deepRunning, setDeepRunning] = useState(false);
  const [deepProgress, setDeepProgress] = useState("");
  const [deepRuns, setDeepRuns] = useState<AnalysisRun[]>([]);

  const [filters, setFilters] = useState<SbirFilter>(EMPTY_FILTER);
  const [sort, setSort] = useState<SortMode>("match");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showChart, setShowChart] = useState(false);

  const [dsipTopics, setDsipTopics] = useState<Topic[]>([]);
  const [dsipTotal, setDsipTotal] = useState(0);
  const [dsipLoading, setDsipLoading] = useState(false);
  const [dsipError, setDsipError] = useState("");
  const [solicitations, setSolicitations] = useState<SolicitationOption[]>([]);
  const [releases, setReleases] = useState<ReleaseOption[]>([]);
  const [releasesLoading, setReleasesLoading] = useState(false);

  const useDsip = filters.status === "closed";
  const matchById = new Map((inbox?.matches || []).map((m) => [m.topic_id, m]));

  const rememberReason = useCallback(
    (topicId: string, llm_reason: string) => {
      setInbox((prev) =>
        prev
          ? { ...prev, matches: prev.matches.map((r) => (r.topic_id === topicId ? { ...r, llm_reason } : r)) }
          : prev,
      );
    },
    [setInbox],
  );

  function toggleOpen(topicId: string) {
    setOpenId((id) => (id === topicId ? null : topicId));
  }

  async function loadDsip(p = 0, f: SbirFilter = filters, s: SortMode = sort) {
    setDsipLoading(true);
    setDsipError("");
    try {
      const res = await TopicsApi.search({
        searchText: f.keyword || undefined,
        scope: statusToScope(f.status),
        program: f.program || undefined,
        cycle: f.solicitation || undefined,
        release: f.release || undefined,
        sortBy: SORT_BY[s],
        size: PAGE_SIZE,
        page: p,
      });
      setDsipTopics(res.data || []);
      setDsipTotal(res.total || 0);
    } catch (e: any) {
      setDsipError(e?.response?.data?.detail || e.message || "Search failed");
    } finally {
      setDsipLoading(false);
    }
  }

  useEffect(() => {
    AnalysisApi.list().then(setHistory).catch(() => {});
    SystemApi.policy()
      .then((p) => {
        setCouncilThreshold(p.council_min_score || 20);
        setCanMasterOverride(Boolean(p.can_master_override));
      })
      .catch(() => {});
    OrgApi.sbirs()
      .then((rows) => setVaultIndex(Object.fromEntries(rows.map((s) => [s.topic_id, s]))))
      .catch(() => {});
    TopicsApi.solicitations().then(setSolicitations).catch(() => {});
  }, []);

  useEffect(() => {
    if (!filters.solicitation) {
      setReleases([]);
      return;
    }
    let alive = true;
    setReleasesLoading(true);
    TopicsApi.releases(filters.solicitation)
      .then((r) => alive && setReleases(r))
      .catch(() => alive && setReleases([]))
      .finally(() => alive && setReleasesLoading(false));
    return () => {
      alive = false;
    };
  }, [filters.solicitation]);

  useEffect(() => {
    const latest = new Map<string, AnalysisRun>();
    for (const h of history) if (!latest.has(h.topic_id)) latest.set(h.topic_id, h);
    const pts = buildTopicPoints(
      inbox?.matches || [],
      new Map(Array.from(latest, ([k, v]) => [k, { fit_score: v.fit_score, recommendation: v.recommendation }])),
    );
    const idsForFit = pts.map((p) => p.topicId);
    if (!idsForFit.length) {
      setScoredIds(new Set());
      return;
    }
    let alive = true;
    TopicIntelApi.fitStatus(idsForFit)
      .then((scored) => alive && setScoredIds(new Set(scored)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [inbox, history]);

  async function trackTopic(t: Topic) {
    await TrackerApi.track({
      topic_id: t.topicId,
      topic_code: topicCode(t),
      title: topicTitle(t),
      component: t.component,
      program: t.program,
      topic_status: t.topicStatus,
      raw: t,
    });
    toast(`Added ${topicCode(t)} to pipeline — Group desk is for that bid`);
  }

  async function flintOne(t: Topic) {
    if (!me) {
      toast("Upload a resume marked ME first — Flint will not invent a toolbox", "error");
      navigate("/profile");
      return;
    }
    setFlintBusy(t.topicId);
    try {
      const resp = await AnalysisApi.runAgent(t.topicId, "Flint", { [t.topicId]: topicMeta(t) });
      setFlintByTopic((prev) => ({ ...prev, [t.topicId]: resp.result as FlintResult }));
      if (resp.cached) toast("Flint served from cache");
      OrgApi.sbirs()
        .then((rows) => setVaultIndex(Object.fromEntries(rows.map((s) => [s.topic_id, s]))))
        .catch(() => {});
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Flint failed", "error");
    } finally {
      setFlintBusy(null);
    }
  }

  async function councilOne(t: Topic) {
    const m = matchById.get(t.topicId);
    const score = Number(m?.score ?? 0);
    if (score < councilThreshold && !canMasterOverride) {
      toast(`Council blocked: score ${score.toFixed(1)} is below threshold ${councilThreshold}.`, "error");
      return;
    }
    setDeepRunning(true);
    setDeepProgress(`Running council on ${topicCode(t) || topicTitle(t)}… this can take several minutes.`);
    try {
      const runs = await AnalysisApi.run([t.topicId], { [t.topicId]: topicMeta(t) });
      setDeepRuns((prev) => [...runs, ...prev]);
      AnalysisApi.list().then(setHistory).catch(() => {});
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Council failed", "error");
    } finally {
      setDeepRunning(false);
      setDeepProgress("");
    }
  }

  async function deepScoreTop(n = 5) {
    const top = (inbox?.matches || []).filter((m) => m.score > 0).slice(0, n);
    if (top.length === 0) return;
    const ok = window.confirm(
      `Deep-score runs the full agent council on the top ${top.length} matches, one at a time. Each can take several minutes. Optional.`,
    );
    if (!ok) return;
    setDeepRunning(true);
    setDeepRuns([]);
    try {
      for (let i = 0; i < top.length; i++) {
        const m = top[i];
        setDeepProgress(`Deep-score ${i + 1}/${top.length}: ${m.topic_code || ""} ${m.title || ""}`);
        const meta = m.topic ? { [m.topic_id]: topicMeta(m.topic) } : undefined;
        const runs = await AnalysisApi.run([m.topic_id], meta);
        setDeepRuns((prev) => [...prev, ...runs]);
      }
      AnalysisApi.list().then(setHistory).catch(() => {});
      toast(`Council finished on ${top.length} topic${top.length === 1 ? "" : "s"}`);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Deep-score failed", "error");
    } finally {
      setDeepRunning(false);
      setDeepProgress("");
    }
  }

  function setFilter<K extends keyof SbirFilter>(key: K, value: SbirFilter[K]) {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "solicitation") next.release = "";
      setPage(0);
      const serverField =
        key === "status" || key === "solicitation" || key === "release" || key === "program" || key === "keyword";
      if (next.status === "closed" && serverField) void loadDsip(0, next, sort);
      return next;
    });
  }

  function setSortMode(s: SortMode) {
    setSort(s);
    setPage(0);
    if (useDsip) void loadDsip(0, filters, s);
  }

  function clearFilters() {
    setFilters(EMPTY_FILTER);
    setReleases([]);
    setPage(0);
  }

  function goPage(p: number) {
    setPage(p);
    if (useDsip) void loadDsip(p);
  }

  return {
    history, vaultIndex, councilThreshold, canMasterOverride, scoredIds,
    flintByTopic, flintBusy, deepRunning, deepProgress, deepRuns,
    filters, sort, page, openId, showChart, setShowChart,
    dsipTopics, dsipTotal, dsipLoading, dsipError, solicitations, releases, releasesLoading,
    useDsip, matchById, rememberReason, toggleOpen,
    loadDsip, trackTopic, flintOne, councilOne, deepScoreTop,
    setFilter, setSortMode, clearFilters, goPage,
  };
}

export type TopicsBoard = ReturnType<typeof useTopicsBoard>;
