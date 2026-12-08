import { useState } from "react";
import { ResumeApi, type MeUpdateResponse } from "../../api";
import { useToast } from "../../toast";

interface MeUpdateDeps {
  setText: (t: string) => void;
  reload: () => Promise<void>;
  setStep: (s: string) => void;
  toastPublish: (r: MeUpdateResponse) => void;
}

/**
 * Update-ME chat: a hard-capped flow (slots → confirm facts → one polish draft
 * → accept/reject). Never invents tools, metrics, employers, or outcomes.
 */
export function useMeUpdate(toast: ReturnType<typeof useToast>, deps: MeUpdateDeps) {
  const { setText, reload, setStep, toastPublish } = deps;
  const [updNote, setUpdNote] = useState("");
  const [updThread, setUpdThread] = useState("");
  const [updStatus, setUpdStatus] = useState<MeUpdateResponse["status"] | "">("");
  const [updQuestions, setUpdQuestions] = useState<{ slot: string; text: string }[]>([]);
  const [updAnswers, setUpdAnswers] = useState<Record<string, string>>({});
  const [updFacts, setUpdFacts] = useState<string[]>([]);
  const [updWarnings, setUpdWarnings] = useState<string[]>([]);
  const [updDraft, setUpdDraft] = useState("");
  const [updSummary, setUpdSummary] = useState("");
  const [updBusy, setUpdBusy] = useState(false);
  const [editingFacts, setEditingFacts] = useState(false);
  const [factsEdit, setFactsEdit] = useState("");

  function applyUpdate(res: MeUpdateResponse) {
    setUpdThread(res.thread_id);
    setUpdStatus(res.status);
    setUpdQuestions(res.questions || []);
    setUpdFacts(res.facts || []);
    setUpdWarnings(res.warnings || []);
    setUpdDraft(res.draft_me || "");
    setUpdSummary(res.change_summary || "");
    if (res.status === "confirm") setEditingFacts(false);
  }

  function resetUpdate() {
    setUpdNote("");
    setUpdThread("");
    setUpdStatus("");
    setUpdQuestions([]);
    setUpdAnswers({});
    setUpdFacts([]);
    setUpdWarnings([]);
    setUpdDraft("");
    setUpdSummary("");
    setEditingFacts(false);
    setFactsEdit("");
  }

  async function startUpdate() {
    if (!updNote.trim()) {
      toast("Describe the project or change first", "error");
      return;
    }
    setUpdBusy(true);
    try {
      const res = await ResumeApi.updateStart(updNote.trim());
      applyUpdate(res);
      if (res.status === "need_info") toast("Fill the slot fields (Return 1)");
      else toast("Confirm facts before polish (Return 2)");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Update start failed", "error");
    } finally {
      setUpdBusy(false);
    }
  }

  async function submitAnswers(skip = false) {
    if (!updThread) return;
    setUpdBusy(true);
    try {
      const res = await ResumeApi.updateAnswer(updThread, updAnswers, skip);
      applyUpdate(res);
      toast("Confirm: polish only these facts");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Answer failed", "error");
    } finally {
      setUpdBusy(false);
    }
  }

  async function confirmPolish() {
    if (!updThread) return;
    setUpdBusy(true);
    setStep("Polishing ME (one LLM call)…");
    try {
      const facts = editingFacts
        ? factsEdit.split("\n").map((s) => s.trim()).filter(Boolean)
        : undefined;
      const res = await ResumeApi.updateConfirm(updThread, true, facts);
      applyUpdate(res);
      toast(res.change_summary || "Draft ready — accept or reject");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Confirm/draft failed", "error");
    } finally {
      setUpdBusy(false);
      setStep("");
    }
  }

  async function acceptDraft() {
    if (!updThread) return;
    setUpdBusy(true);
    try {
      const res = await ResumeApi.updateAccept(updThread);
      toastPublish(res);
      if (res.text) setText(res.text);
      resetUpdate();
      await reload();
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Accept failed", "error");
    } finally {
      setUpdBusy(false);
    }
  }

  async function rejectDraft() {
    if (!updThread) return;
    setUpdBusy(true);
    try {
      await ResumeApi.updateReject(updThread);
      resetUpdate();
      toast("Draft discarded");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Reject failed", "error");
    } finally {
      setUpdBusy(false);
    }
  }

  return {
    updNote, setUpdNote, updThread, updStatus, updQuestions, updAnswers, setUpdAnswers,
    updFacts, setUpdFacts, updWarnings, updDraft, updSummary, updBusy,
    editingFacts, setEditingFacts, factsEdit, setFactsEdit,
    resetUpdate, startUpdate, submitAnswers, confirmPolish, acceptDraft, rejectDraft,
  };
}

export type MeUpdate = ReturnType<typeof useMeUpdate>;
