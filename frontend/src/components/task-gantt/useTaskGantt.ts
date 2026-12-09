import { useEffect, useState } from "react";
import { ProposalsApi } from "../../api";
import type { TaskPlanResponse } from "../../api";
import { useToast } from "../../toast";

export function useTaskGantt(proposalId: number) {
  const [state, setState] = useState<TaskPlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();

  async function load() {
    setLoading(true);
    setError("");
    try {
      const data = await ProposalsApi.tasks(proposalId);
      setState(data);
    } catch (e: any) {
      setError(e?.response?.data?.detail || e.message || "Failed to load task plan");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposalId]);

  async function generate() {
    setBusy(true);
    setError("");
    try {
      await ProposalsApi.generateTasks(proposalId);
      toast("Task plan updated from the current draft.");
      await load();
    } catch (e: any) {
      const msg = e?.response?.data?.detail || e.message || "Generation failed";
      setError(msg);
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  return { state, loading, busy, error, generate };
}
