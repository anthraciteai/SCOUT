import { useEffect, useState } from "react";
import { AnalysisApi, type BidBriefResponse, type TopicMeta } from "../../api";
import { useJobPoll } from "../JobProgress";

export function useBidBrief(
  topicId: string,
  topicsMeta: Record<string, TopicMeta> | undefined,
  onPick?: (product: string) => void,
) {
  const [resp, setResp] = useState<BidBriefResponse | null>(null);
  const [active, setActive] = useState(false);
  const [err, setErr] = useState("");
  const job = useJobPoll<BidBriefResponse>(() => AnalysisApi.briefStatus(topicId), active);

  // Flow the verdict into the drill-down below: once a brief names a product,
  // pre-select that voice so "dig deeper" starts on the recommended one.
  useEffect(() => {
    const p = resp?.brief?.recommended_product;
    if (p && p.toLowerCase() !== "none") onPick?.(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resp?.brief?.recommended_product]);

  // Reconnect: show a cached brief instantly, and reattach to one already
  // running on the server (another tab / after a reload).
  useEffect(() => {
    let alive = true;
    setResp(null);
    setActive(false);
    AnalysisApi.briefCached(topicId)
      .then((b) => alive && b && setResp(b))
      .catch(() => {});
    AnalysisApi.briefStatus(topicId)
      .then((s) => alive && s.state === "running" && setActive(true))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [topicId]);

  // When a reconnected run finishes, drop in its result.
  useEffect(() => {
    if (active && job && (job.state === "done" || job.state === "error")) {
      if (job.state === "done" && job.result) setResp(job.result);
      setActive(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.state]);

  async function run(force = false) {
    setActive(true);
    setErr("");
    try {
      const data = await AnalysisApi.brief(topicId, topicsMeta, force);
      setResp(data);
    } catch (e: any) {
      setErr(e?.response?.data?.detail || e.message || "Bid brief failed");
    } finally {
      setActive(false);
    }
  }

  return { resp, active, err, job, run };
}
