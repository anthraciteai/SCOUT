import { useEffect, useMemo, useRef, useState } from "react";
import {
  ProposalsApi,
  streamPersonaReview,
  type PersonaMeta,
  type ProposalReview,
  type ReviewPersona,
} from "../../api";
import { useToast } from "../../toast";
import { parseScore } from "./helpers";

export function usePastReviews(proposalId: number) {
  const [personas, setPersonas] = useState<PersonaMeta[]>([]);
  const [tab, setTab] = useState<ReviewPersona>("technical");
  const [reviews, setReviews] = useState<Record<ReviewPersona, ProposalReview[]>>({
    technical: [],
    military: [],
    researcher: [],
  });
  const [openId, setOpenId] = useState<number | "live" | null>(null);
  const [live, setLive] = useState<string>("");
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const toast = useToast();

  async function loadAll() {
    const [personasResp, tech, mil, res] = await Promise.all([
      ProposalsApi.personas().catch(() => []),
      ProposalsApi.reviews(proposalId, "technical").catch(() => []),
      ProposalsApi.reviews(proposalId, "military").catch(() => []),
      ProposalsApi.reviews(proposalId, "researcher").catch(() => []),
    ]);
    setPersonas(personasResp);
    setReviews({ technical: tech, military: mil, researcher: res });
    // Preselect the latest review in this tab.
    const seed = tech[0] || mil[0] || res[0];
    if (seed) setOpenId((prev) => prev ?? seed.id);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposalId]);

  const currentPersona = useMemo(
    () => personas.find((p) => p.key === tab) || null,
    [personas, tab]
  );
  const list = reviews[tab] || [];
  const openReview = openId && openId !== "live" ? list.find((r) => r.id === openId) : null;

  async function runReview() {
    setStreaming(true);
    setLive("");
    setOpenId("live");
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      await streamPersonaReview(
        proposalId,
        tab,
        (chunk) => setLive((prev) => prev + chunk),
        ac.signal
      );
      // Server persisted the row — reload and select it.
      const fresh = await ProposalsApi.reviews(proposalId, tab);
      setReviews((r) => ({ ...r, [tab]: fresh }));
      if (fresh[0]) setOpenId(fresh[0].id);
      setLive("");
    } catch (e: any) {
      if (e.name !== "AbortError") {
        toast(e.message || "Review failed", "error");
      }
    } finally {
      setStreaming(false);
    }
  }

  function stop() {
    abortRef.current?.abort();
    setStreaming(false);
  }

  async function deleteReview(rid: number) {
    if (!confirm("Delete this saved review?")) return;
    await ProposalsApi.deleteReview(rid);
    const fresh = await ProposalsApi.reviews(proposalId, tab);
    setReviews((r) => ({ ...r, [tab]: fresh }));
    if (openId === rid) setOpenId(fresh[0]?.id ?? null);
  }

  const bodyToShow = openId === "live" ? live : openReview?.body || "";
  const scoreShown = parseScore(bodyToShow);

  return {
    personas, tab, setTab, reviews, openId, setOpenId, live, setLive, streaming,
    currentPersona, list, openReview, bodyToShow, scoreShown,
    runReview, stop, deleteReview,
  };
}

export type PastReviewsState = ReturnType<typeof usePastReviews>;
