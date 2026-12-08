import { useEffect, useRef, useState } from "react";
import { ProposalsApi, streamDynomite, type BomLine, type CostPhase, type CostState } from "../../api";
import { useToast } from "../../toast";

/** Cost-studio state + actions: load canonical state, Dynomite stream turn,
 * Budget Man rollup, and the rates/BOM/phase persistence calls. */
export function useCostStudio(proposalId: number) {
  const [state, setState] = useState<CostState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [liveTurn, setLiveTurn] = useState("");
  const [rollupBusy, setRollupBusy] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const chatBoxRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const toast = useToast();

  async function load() {
    setLoading(true);
    setError("");
    try {
      const data = await ProposalsApi.cost(proposalId);
      setState(data);
    } catch (e: any) {
      setError(e?.response?.data?.detail || e.message || "Load failed");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposalId]);

  useEffect(() => {
    // Autoscroll chat as it streams.
    if (chatBoxRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
    }
  }, [state?.chat.length, liveTurn]);

  async function send() {
    if (!msg.trim() || streaming) return;
    const outgoing = msg.trim();
    setMsg("");
    setStreaming(true);
    setLiveTurn("");
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      await streamDynomite(proposalId, outgoing, (chunk) => setLiveTurn((prev) => prev + chunk), ac.signal);
      // Server has persisted BOM + chat; refetch canonical state.
      await load();
    } catch (e: any) {
      if (e?.name !== "AbortError") {
        setError(e?.message || "Dynomite failed");
      }
    } finally {
      setStreaming(false);
      setLiveTurn("");
    }
  }

  function stop() {
    abortRef.current?.abort();
    setStreaming(false);
  }

  async function runRollup() {
    setRollupBusy(true);
    try {
      const roll = await ProposalsApi.rollup(proposalId);
      setState((prev) => (prev ? { ...prev, rollup: roll } : prev));
      toast(`Budget Man: $${(roll.total || 0).toLocaleString()}`);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Rollup failed", "error");
    } finally {
      setRollupBusy(false);
    }
  }

  async function updatePhase(phase: CostPhase) {
    const next = await ProposalsApi.putRates(proposalId, { phase });
    setState(next);
  }

  async function updateRate(key: keyof CostState["rates"], val: number) {
    const next = await ProposalsApi.putRates(proposalId, { [key]: val } as any);
    setState(next);
  }

  async function saveBom(bom: BomLine[]) {
    const next = await ProposalsApi.putBom(proposalId, bom);
    setState(next);
  }

  async function clearChat() {
    if (!confirm("Clear the Dynomite chat history? (BOM is kept.)")) return;
    const next = await ProposalsApi.clearCostChat(proposalId);
    setState(next);
  }

  return {
    state, loading, error, msg, setMsg, streaming, liveTurn, rollupBusy,
    showAdvanced, setShowAdvanced, chatBoxRef,
    send, stop, runRollup, updatePhase, updateRate, saveBom, clearChat,
  };
}
