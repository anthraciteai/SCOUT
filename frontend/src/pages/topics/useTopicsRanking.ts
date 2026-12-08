import { useEffect, useRef, useState } from "react";
import { MatchesApi, ResumeApi } from "../../api";
import type { ScanBody } from "../../api";
import type { MatchInbox, ResumeInfo } from "../../types";
import { useToast } from "../../toast";
import { useJobPoll } from "../../components/JobProgress";

/** Inbox + cached-ranking lifecycle: load, rank-view selection, re-rank scan
 * (with reconnectable progress), plus the ME resume upload shortcuts. */
export function useTopicsRanking(toast: ReturnType<typeof useToast>) {
  const [inbox, setInbox] = useState<MatchInbox | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [scanActive, setScanActive] = useState(false);
  const scanJob = useJobPoll(() => MatchesApi.scanStatus(), scanActive);
  const [error, setError] = useState("");
  const [rerankOpen, setRerankOpen] = useState(false);
  /** ``average`` (default) or a concrete cached LLM id. */
  const [rankView, setRankView] = useState<string>("average");
  const [me, setMe] = useState<ResumeInfo | null>(null);
  const [uploading, setUploading] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const meFileRef = useRef<HTMLInputElement>(null);
  const autoScanStarted = useRef(false);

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
    setLoading(true);
    await load(false, view);
  }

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
          : `Ranked ${data.matches.length} open topic${data.matches.length === 1 ? "" : "s"}`,
      );
      // Stay on average by default so new model folds into the blend; pin if user was on that model.
      const nextView = rankView === "average" ? "average" : body.llm_model || rankView || "average";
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

  useEffect(() => {
    load(true);
    ResumeApi.me().then(setMe).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconnect a scan already running on the server (started before a reload).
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

  return {
    inbox, setInbox, loading, setLoading, scanning, scanJob, error,
    rerankOpen, setRerankOpen, rankView, me, setMe, uploading,
    fileRef, meFileRef,
    load, selectRankView, scan, runScan, uploadResume, uploadMe,
  };
}

export type TopicsRanking = ReturnType<typeof useTopicsRanking>;
