import { btn, card, cx, empty, pill, row, selbar, spinner, spread, tagCls, textMeta, topicTitleCls } from "../ui";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AnalysisApi,
  MatchesApi,
  OrgApi,
  ResumeApi,
  SystemApi,
  TopicIntelApi,
  TopicsApi,
  TrackerApi,
} from "../api";
import type { ReleaseOption, ScanBody, SolicitationOption } from "../api";
import type { AnalysisRun, MatchInbox, MatchItem, ResumeInfo, SbirWorkspace, Topic } from "../types";
import { useToast } from "../toast";
import { useAuth } from "../auth";
import { fmtDate, topicCode, topicMeta, topicTitle, statusClass, TopicDates } from "../lib/topicDisplay";
import { CouncilCard } from "./Analysis";
import FlintCard, { type FlintResult } from "../components/FlintCard";
import AgentChat from "../components/AgentChat";
import MatchBreakdown, { bucketFor } from "../components/MatchBreakdown";
import JobProgress, { useJobPoll } from "../components/JobProgress";
import RerankDialog from "../components/RerankDialog";
import WhyMatched from "../components/WhyMatched";
import TopicScatter from "../components/TopicScatter";
import SbirFilterBar from "../components/SbirFilterBar";
import { buildTopicPoints } from "../lib/opportunity";
import {
  applySbirFilter,
  clientPostPasses,
  EMPTY_FILTER,
  releaseLabel,
  sortMatches,
  statusToScope,
  type SbirFilter,
  type SortMode,
} from "../lib/sbirFilter";
import { useSelection } from "../selection";
import { matchBadge } from "../matchRank";

const PAGE_SIZE = 10;

const SORT_BY: Record<SortMode, string> = {
  match: "finalTopicCode,asc",
  new: "topicStartDate,desc",
  closing: "topicEndDate,asc",
};

function scoreTextCls(n: number) {
  const key = bucketFor(n).key;
  if (key === "strong" || key === "good") return "text-green";
  if (key === "ok") return "text-amber";
  return "text-muted";
}

function recClass(rec?: string) {
  const v = (rec || "").toUpperCase();
  if (v === "GO" || v === "LEAN GO") return "green";
  if (v === "LEAN NO-GO") return "yellow";
  if (v === "NO-GO") return "red";
  return "muted";
}

export default function Topics() {
  const { user } = useAuth();
  const [inbox, setInbox] = useState<MatchInbox | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [scanActive, setScanActive] = useState(false);
  const scanJob = useJobPoll(() => MatchesApi.scanStatus(), scanActive);
  const [error, setError] = useState("");
  const [deepRunning, setDeepRunning] = useState(false);
  const [deepProgress, setDeepProgress] = useState("");
  const [deepRuns, setDeepRuns] = useState<AnalysisRun[]>([]);
  const [history, setHistory] = useState<AnalysisRun[]>([]);
  const [uploading, setUploading] = useState(false);
  const [me, setMe] = useState<ResumeInfo | null>(null);
  const [flintByTopic, setFlintByTopic] = useState<Record<string, FlintResult>>({});
  const [flintBusy, setFlintBusy] = useState<string | null>(null);
  const [vaultIndex, setVaultIndex] = useState<Record<string, SbirWorkspace>>({});
  const [councilThreshold, setCouncilThreshold] = useState(20);
  const [canMasterOverride, setCanMasterOverride] = useState(false);
  const [rerankOpen, setRerankOpen] = useState(false);
  /** ``average`` (default) or a concrete cached LLM id. */
  const [rankView, setRankView] = useState<string>("average");
  const [filters, setFilters] = useState<SbirFilter>(EMPTY_FILTER);
  const [sort, setSort] = useState<SortMode>("match");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [scoredIds, setScoredIds] = useState<Set<string>>(new Set());
  const [showChart, setShowChart] = useState(false);

  // Live DSIP fallback (only used when browsing closed / out-of-cache topics).
  const [dsipTopics, setDsipTopics] = useState<Topic[]>([]);
  const [dsipTotal, setDsipTotal] = useState(0);
  const [dsipLoading, setDsipLoading] = useState(false);
  const [dsipError, setDsipError] = useState("");

  const [solicitations, setSolicitations] = useState<SolicitationOption[]>([]);
  const [releases, setReleases] = useState<ReleaseOption[]>([]);
  const [releasesLoading, setReleasesLoading] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const meFileRef = useRef<HTMLInputElement>(null);
  const { toggle, isSelected, ids } = useSelection();
  const toast = useToast();
  const navigate = useNavigate();
  const autoScanStarted = useRef(false);

  // Cache-first: the cached ranking already scores the whole open window, so the
  // default list is sorted/filtered/paged client-side. Only "All (incl. closed)"
  // needs a live DSIP query (those topics aren't in the ranked cache).
  const useDsip = filters.status === "closed";

  const rememberReason = useCallback((topicId: string, llm_reason: string) => {
    setInbox((prev) =>
      prev
        ? { ...prev, matches: prev.matches.map((r) => (r.topic_id === topicId ? { ...r, llm_reason } : r)) }
        : prev,
    );
  }, []);

  function toggleOpen(topicId: string) {
    setOpenId((id) => (id === topicId ? null : topicId));
  }

  async function load(autoScan = false, view = rankView) {
    setError("");
    try {
      const data = await MatchesApi.list(undefined, view || "average");
      setInbox(data);
      if (data.view === "average") setRankView("average");
      else if (data.view === "default") setRankView("");
      else if (data.view) setRankView(data.view);
      if (autoScan && data.resume && !data.scanned_at && !autoScanStarted.current) {
        autoScanStarted.current = true;
        await scan(false, false);
      }
    } catch (e: any) {
      setError(e?.response?.data?.detail || e.message || "Could not load topics");
    } finally {
      setLoading(false);
    }
  }

  async function selectRankView(view: string) {
    setRankView(view);
    setPage(0);
    setLoading(true);
    await load(false, view);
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
    load(true);
    AnalysisApi.list().then(setHistory).catch(() => {});
    ResumeApi.me().then(setMe).catch(() => {});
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  async function scan(forceExtract: boolean, warn = true) {
    if (warn) {
      setRerankOpen(true);
      return;
    }
    void runScan({ force_extract: forceExtract });
  }

  async function runScan(body: ScanBody) {
    setScanning(true);
    setScanActive(true);
    setError("");
    try {
      const data = await MatchesApi.scan(body);
      toast(
        data.cached
          ? `Loaded cached ranking (${data.matches.length} topics)`
          : `Ranked ${data.matches.length} open topic${data.matches.length === 1 ? "" : "s"}`
      );
      // Stay on average by default so new model folds into the blend; pin if user was on that model.
      const nextView =
        rankView === "average"
          ? "average"
          : body.llm_model || rankView || "average";
      setRankView(nextView);
      await load(false, nextView);
    } catch (e: any) {
      setError(e?.response?.data?.detail || e.message || "Scan failed");
    } finally {
      setScanning(false);
      setScanActive(false);
      setRerankOpen(false);
    }
  }

  useEffect(() => {
    let alive = true;
    MatchesApi.scanStatus()
      .then((s) => {
        if (alive && s.state === "running") {
          setScanning(true);
          setScanActive(true);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!scanActive || !scanJob) return;
    if (scanJob.state === "done" || scanJob.state === "error") {
      load(false);
      setScanning(false);
      setScanActive(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanJob?.state]);

  async function uploadResume() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await ResumeApi.upload(file, "ME", "me");
      if (fileRef.current) fileRef.current.value = "";
      toast("Saved as ME. Rankings stay cached until you re-rank.");
      ResumeApi.me().then(setMe).catch(() => {});
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Upload failed", "error");
    } finally {
      setUploading(false);
      setLoading(false);
    }
  }

  async function uploadMe() {
    const file = meFileRef.current?.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await ResumeApi.upload(file, "ME", "me");
      if (meFileRef.current) meFileRef.current.value = "";
      setMe(await ResumeApi.me());
      toast("This is you. Flint will only spark from tools on that resume.");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Upload failed", "error");
    } finally {
      setUploading(false);
    }
  }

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
      toast(
        `Council blocked: score ${score.toFixed(1)} is below threshold ${councilThreshold}.`,
        "error",
      );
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

  const latestByTopic = new Map<string, AnalysisRun>();
  for (const h of history) if (!latestByTopic.has(h.topic_id)) latestByTopic.set(h.topic_id, h);

  if (loading && !inbox) {
    return <div className={spinner}>Loading topics…</div>;
  }

  const hasResume = Boolean(inbox?.resume && inbox.resume.chars > 0);
  const allMatches = inbox?.matches || [];
  const matchById = new Map(allMatches.map((m) => [m.topic_id, m]));
  const topScore = allMatches.reduce((mx, m) => Math.max(mx, m.score || 0), 0);
  const strongCount = allMatches.filter((m) => m.score >= 20).length;

  // Build the current page of rows for whichever source is active.
  let pageRows: { t: Topic; m?: MatchItem }[];
  let total: number;
  const totalPages = (n: number) => Math.max(1, Math.ceil(n / PAGE_SIZE));
  let pages: number;

  if (useDsip) {
    const items = dsipTopics.filter((t) => clientPostPasses(t, filters, matchById.get(t.topicId)?.score));
    const ordered = sort === "match" ? [...items].sort((a, b) => (matchById.get(b.topicId)?.score ?? -1) - (matchById.get(a.topicId)?.score ?? -1)) : items;
    pageRows = ordered.map((t) => ({ t, m: matchById.get(t.topicId) }));
    total = dsipTotal;
    pages = totalPages(total);
  } else {
    const items = sortMatches(applySbirFilter(allMatches, filters), sort);
    total = items.length;
    pages = totalPages(total);
    const pageSafe = Math.min(page, pages - 1);
    pageRows = items
      .slice(pageSafe * PAGE_SIZE, pageSafe * PAGE_SIZE + PAGE_SIZE)
      .map((m) => ({ t: m.topic as Topic, m }))
      .filter((r) => r.t);
  }
  const pageSafe = Math.min(page, pages - 1);

  function setFilter<K extends keyof SbirFilter>(key: K, value: SbirFilter[K]) {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "solicitation") next.release = "";
      setPage(0);
      const serverField = key === "status" || key === "solicitation" || key === "release" || key === "program" || key === "keyword";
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

  const scatterPoints = buildTopicPoints(
    allMatches,
    new Map(Array.from(latestByTopic, ([k, v]) => [k, { fit_score: v.fit_score, recommendation: v.recommendation }])),
  );

  if (!hasResume) {
    return (
      <div>
        <h1>Topics</h1>
        <p className={textMeta} style={{ marginBottom: 16 }}>
          Drop your resume. This is you. Qualified work comes to you.
        </p>
        <div className={card} style={{ borderColor: "var(--accent)" }}>
          <h2 style={{ marginTop: 0 }}>This is ME</h2>
          <p className={textMeta} style={{ marginBottom: 12 }}>
            Upload <em>your</em> resume — jobs, languages, platforms, hardware. Matching stays local.
          </p>
          <div className={row}>
            <input type="file" ref={fileRef} accept=".pdf,.docx,.txt" />
            <button onClick={uploadResume} disabled={uploading}>
              {uploading ? "Uploading…" : "Upload as ME"}
            </button>
            <button className={btn({ variant: "ghost" })} onClick={() => navigate("/profile")}>
              Paste instead
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <RerankDialog open={rerankOpen} onClose={() => setRerankOpen(false)} onConfirm={(body) => runScan(body)} running={scanning} />

      {/* Compact header */}
      <div className={cx(row, spread)} style={{ alignItems: "center", marginBottom: 6 }}>
        <h1 style={{ margin: 0 }}>Topics</h1>
        <div className={row}>
          <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => scan(true)} disabled={scanning || deepRunning}>
            {scanning ? "Re-ranking…" : "Re-rank"}
          </button>
          <button
            className={btn({ variant: "ghost", size: "sm" })}
            onClick={() => deepScoreTop(5)}
            disabled={deepRunning || scanning || strongCount === 0}
            title="Optional. Runs the full council on the top ranked matches."
          >
            Deep-score top 5
          </button>
        </div>
      </div>

      {/* Rank view: average (default) + each cached LLM */}
      <div className={row} style={{ gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "center" }}>
        <span className={textMeta} style={{ marginRight: 4 }}>
          Ranking
        </span>
        <button
          type="button"
          className={pill(rankView === "average" ? "vein" : "muted")}
          onClick={() => void selectRankView("average")}
          disabled={loading || scanning}
          title="Mean score across every cached LLM re-rank"
        >
          Average
          {inbox?.averaged_models?.length ? ` · ${inbox.averaged_models.length}` : ""}
        </button>
        {(inbox?.available_models || []).map((m) => {
          const id = m.id || "default";
          const active = rankView === id || (rankView === "default" && !m.id);
          return (
            <button
              key={m.key || id}
              type="button"
              className={pill(active ? "green" : "muted")}
              onClick={() => void selectRankView(id === "default" ? "" : id)}
              disabled={loading || scanning}
              title={
                m.scanned_at
                  ? `${m.label} · ${m.match_count} topics · ${new Date(m.scanned_at).toLocaleString()}`
                  : m.label
              }
            >
              {m.label}
            </button>
          );
        })}
        {!(inbox?.available_models || []).length && (
          <span className={textMeta}>No model caches yet — Re-rank once.</span>
        )}
      </div>

      {/* Slim stats strip */}
      <div className={row} style={{ gap: 14, marginBottom: 12, flexWrap: "wrap" }}>
        <span className={textMeta}>
          <strong className="text-ink">{allMatches.length}</strong> ranked
          {rankView === "average" ? " (avg)" : ""}
        </span>
        <span className={textMeta}>
          top <strong className="text-ink">{Math.round(topScore)}</strong>
        </span>
        <span className={textMeta}>
          <strong className="text-ink">{strongCount}</strong> ≥ 20
        </span>
        {inbox?.scanned_at && (
          <span className={textMeta}>
            updated {new Date(inbox.scanned_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </span>
        )}
        {me ? (
          <span className={textMeta}>
            ME: <strong className="text-ink">{me.name}</strong> · <Link to="/profile">edit</Link>
          </span>
        ) : (
          <span className={textMeta}>
            No ME resume — <Link to="/profile">add one</Link> for Flint
          </span>
        )}
        <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => setShowChart((v) => !v)}>
          {showChart ? "Hide chart" : "Show chart"}
        </button>
      </div>
      <div className={card} style={{ marginBottom: 10 }}>
        <div className={textMeta}>
          Policy: council gate {councilThreshold}+ · override{" "}
          <strong className="text-ink">{canMasterOverride ? "enabled by role" : "not enabled"}</strong>
          {user?.roles?.length ? <> · roles: {user.roles.join(", ")}</> : null}
          {user?.verification_status && user.verification_status !== "verified" ? (
            <> · verification: {user.verification_status}</>
          ) : null}
        </div>
      </div>

      {(error || dsipError) && (
        <div className={card} style={{ color: "var(--red)" }}>
          {error || dsipError}
        </div>
      )}

      {scanJob ? (
        <JobProgress status={scanJob} label="Re-ranking" />
      ) : (
        scanning && <div className={cx(card, spinner)}>Scanning open topics against your profile…</div>
      )}
      {deepProgress && <div className={cx(card, spinner)}>{deepProgress}</div>}

      {showChart && allMatches.length > 0 && (
        <div className={card}>
          <MatchBreakdown matches={allMatches} />
          {scatterPoints.length > 0 && (
            <>
              <p className={textMeta} style={{ marginTop: 12 }}>
                Match score (x) vs Council fit (y). Gold ring = you&apos;ve scored fit.
              </p>
              <TopicScatter points={scatterPoints} scoredIds={scoredIds} />
            </>
          )}
        </div>
      )}

      <SbirFilterBar
        filters={filters}
        onChange={setFilter}
        onClear={clearFilters}
        sort={sort}
        onSort={setSortMode}
        solicitations={solicitations}
        releases={releases}
        releasesLoading={releasesLoading}
        onSearch={() => {
          setPage(0);
          if (useDsip) void loadDsip(0);
        }}
        searching={dsipLoading}
      />

      {useDsip && dsipLoading && <div className={cx(card, spinner)}>Searching DSIP…</div>}

      {pageRows.length > 0 && (
        <div className="overflow-x-auto rounded-card border border-hair bg-card-grad">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="w-8" />
                <th className="w-20">Score</th>
                <th>Topic</th>
                <th className="w-36">Program</th>
                <th className="w-28">Status</th>
                <th className="w-28">Due</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody>
              {pageRows.map(({ t, m }) => {
                const prior = latestByTopic.get(t.topicId);
                const badge = m ? matchBadge(m.score) : null;
                const ws = vaultIndex[t.topicId];
                const expanded = openId === t.topicId;
                return (
                  <Fragment key={t.topicId}>
                    <tr className={cx("align-top transition-colors hover:bg-white/[0.03]", expanded && "bg-white/[0.04]")}>
                      <td>
                        <input
                          type="checkbox"
                          checked={isSelected(t.topicId)}
                          onChange={() => toggle(t)}
                          style={{ width: 16, height: 16 }}
                        />
                      </td>
                      <td>
                        {m ? (
                          <span className={cx("font-extrabold", scoreTextCls(m.score))} style={{ fontSize: 18 }}>
                            {Math.round(m.score)}
                          </span>
                        ) : (
                          <span className={textMeta}>—</span>
                        )}
                      </td>
                      <td>
                        <Link to={`/topic/${t.topicId}`} state={{ topic: t }} className={topicTitleCls}>
                          {topicCode(t)} — {topicTitle(t)}
                        </Link>
                        <div className={textMeta} style={{ marginTop: 2 }}>
                          {t.solicitationTitle || ""}
                          {releaseLabel(t) ? ` · Release ${releaseLabel(t)}` : ""}
                          {badge ? ` · ${badge.text}` : ""}
                        </div>
                      </td>
                      <td>
                        <div>{t.program}</div>
                        <div className={textMeta}>{t.component}</div>
                      </td>
                      <td>
                        <span className={pill(statusClass(t.topicStatus))}>{t.topicStatus}</span>
                        {prior?.recommendation && (
                          <div style={{ marginTop: 4 }}>
                            <span className={pill(recClass(prior.recommendation))}>{prior.recommendation}</span>
                          </div>
                        )}
                        {ws?.cached_council && (
                          <div style={{ marginTop: 4 }}>
                            <span className={pill("green")}>cached</span>
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={textMeta}>{fmtDate(t.topicEndDate)}</span>
                      </td>
                      <td>
                        <div className={row} style={{ gap: 6, flexWrap: "nowrap" }}>
                          <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => trackTopic(t)} title="Add to pipeline">
                            Track
                          </button>
                          <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => toggleOpen(t.topicId)} title="Details">
                            {expanded ? "▲" : "▼"}
                          </button>
                        </div>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-white/[0.02]">
                        <td colSpan={7}>
                          <div style={{ marginBottom: 8 }}>
                            <TopicDates t={t} />
                          </div>
                          {m && (m.phrases?.length || m.reasons?.length) ? (
                            <div className={row} style={{ gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                              {(m.phrases || []).slice(0, 8).map((p) => (
                                <span className={tagCls} key={p}>
                                  {p}
                                </span>
                              ))}
                              {(m.reasons || []).slice(0, 4).map((r) => (
                                <span className={tagCls} key={r}>
                                  {r}
                                </span>
                              ))}
                            </div>
                          ) : null}
                          <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
                            <button
                              className={btn({ variant: "ghost", size: "sm" })}
                              onClick={() => flintOne(t)}
                              disabled={flintBusy != null || deepRunning}
                              title="Creative sparks from tools on the ME resume only."
                            >
                              {flintBusy === t.topicId ? "Flint thinking…" : "Flint this topic"}
                            </button>
                            <button
                              className={btn({ variant: "ghost", size: "sm" })}
                              onClick={() => councilOne(t)}
                              disabled={
                                deepRunning ||
                                (Number(m?.score ?? 0) < councilThreshold && !canMasterOverride)
                              }
                              title={
                                Number(m?.score ?? 0) < councilThreshold && !canMasterOverride
                                  ? `Requires score >= ${councilThreshold} or Master role`
                                  : ""
                              }
                            >
                              Council this topic
                            </button>
                            <Link
                              to={`/work/${t.topicId}`}
                              state={{ topic: t }}
                              className={btn({ variant: "ghost", size: "sm" })}
                              style={{ textDecoration: "none" }}
                            >
                              Open workspace →
                            </Link>
                            <Link to={`/topic/${t.topicId}`} state={{ topic: t }} className={textMeta}>
                              Classic view
                            </Link>
                          </div>
                          <div className={textMeta} style={{ marginTop: 6 }}>
                            Cost hint: full council is ~12 model calls (~$0.02/topic on gpt-oss-120b from live
                            run metrics). Fit/reason first is usually cheaper.
                          </div>
                          {m && (
                            <>
                              {Number(m.score ?? 0) < councilThreshold && !canMasterOverride && (
                                <div className={textMeta} style={{ marginTop: 6 }}>
                                  Council blocked: score {Number(m.score ?? 0).toFixed(1)} &lt;{" "}
                                  {councilThreshold}. Master/user_Master/super_admin required.
                                </div>
                              )}
                              <WhyMatched
                                topicId={t.topicId}
                                topicCode={m.topic_code}
                                reason={m.llm_reason}
                                open
                                onReason={(text) => rememberReason(t.topicId, text)}
                              />
                            </>
                          )}
                          {flintByTopic[t.topicId] && (
                            <div className={card} style={{ marginTop: 10, background: "var(--panel-2)", borderColor: "#e6c07b" }}>
                              <FlintCard rec={flintByTopic[t.topicId]} />
                              <div style={{ marginTop: 10 }}>
                                <AgentChat topicId={t.topicId} agent="Flint" topicsMeta={{ [t.topicId]: topicMeta(t) }} compact />
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!(useDsip && dsipLoading) && pageRows.length === 0 && (
        <div className={empty}>
          No topics match these filters.{" "}
          <button className={btn({ variant: "ghost", size: "sm" })} onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      )}

      {pages > 1 && (
        <div className={cx(row, spread)} style={{ marginTop: 12, marginBottom: 16 }}>
          <span className={textMeta}>
            {total} topic{total === 1 ? "" : "s"}
            {useDsip ? " on DSIP" : " ranked for you"}
          </span>
          <div className={row}>
            <button className={btn({ variant: "ghost", size: "sm" })} disabled={pageSafe <= 0 || dsipLoading} onClick={() => goPage(pageSafe - 1)}>
              ← Prev
            </button>
            <span className={textMeta}>
              Page {pageSafe + 1} / {pages}
            </span>
            <button className={btn({ variant: "ghost", size: "sm" })} disabled={pageSafe + 1 >= pages || dsipLoading} onClick={() => goPage(pageSafe + 1)}>
              Next →
            </button>
          </div>
        </div>
      )}

      {ids.length > 0 && (
        <div className={selbar}>
          <span>
            <strong>{ids.length}</strong> topic{ids.length > 1 ? "s" : ""} selected
          </span>
          <button type="button" onClick={() => navigate("/analysis")}>
            Run council →
          </button>
        </div>
      )}

      {deepRuns.map((r) => (
        <CouncilCard key={r.id} run={r} />
      ))}
    </div>
  );
}
