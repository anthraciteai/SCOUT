import { useEffect, useState } from "react";
import { AnalysisApi, ResumeApi } from "../../api";
import type { AnalysisRun } from "../../types";
import { useSelection } from "../../selection";
import { topicMeta } from "../../lib/topicDisplay";

export function useAnalysis() {
  const { selected, ids, toggle, clear } = useSelection();
  const [runs, setRuns] = useState<AnalysisRun[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState("");
  const [hasResume, setHasResume] = useState<boolean | null>(null);
  const [hasMe, setHasMe] = useState<boolean | null>(null);
  const [history, setHistory] = useState<AnalysisRun[]>([]);

  useEffect(() => {
    ResumeApi.active().then((r) => setHasResume(Boolean(r && r.chars > 0)));
    ResumeApi.me().then((r) => setHasMe(Boolean(r && r.chars > 0)));
    AnalysisApi.list().then(setHistory).catch(() => {});
  }, []);

  async function run() {
    if (ids.length === 0) return;
    setRunning(true);
    setRuns([]);
    setProgress(`Running the council on ${ids.length} topic(s)… this can take a while.`);
    try {
      const meta: Record<string, ReturnType<typeof topicMeta>> = {};
      for (const tid of ids) meta[tid] = topicMeta(selected[tid]);
      const results = await AnalysisApi.run(ids, meta, undefined, false);
      setRuns(results);
      setProgress("");
    } catch (e: any) {
      setProgress(e?.response?.data?.detail || e.message || "Analysis failed");
    } finally {
      setRunning(false);
    }
  }

  return { selected, ids, toggle, clear, runs, running, progress, hasResume, hasMe, history, run };
}

export type AnalysisState = ReturnType<typeof useAnalysis>;
