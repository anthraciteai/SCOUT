import { useEffect, useState } from "react";
import { OrgApi } from "../../api";
import type { CollabOverlap, SbirWorkspace } from "../../types";
import { useToast } from "../../toast";

type Busy = "shared" | "draft" | "collab" | "promote" | null;

export function useOrgDesk(topicId: string, title?: string, topicCode?: string) {
  const [ws, setWs] = useState<SbirWorkspace | null>(null);
  const [shared, setShared] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const toast = useToast();

  async function load() {
    const data = await OrgApi.grant(topicId, {
      topic_id: topicId,
      title: title || "",
      topic_code: topicCode || "",
    });
    setWs(data);
    setShared(data.shared_proposal || "");
    setDraft(data.my_draft || "");
    return data;
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await load();
        if (cancelled) return;
        if (data.collab?.stale && (data.collab.cards?.length || 0) >= 2) {
          setBusy("collab");
          const next = await OrgApi.refreshCollab(topicId);
          if (cancelled) return;
          setWs((prev) => (prev ? { ...prev, collab: next } : prev));
        }
      } catch {
        /* desk still usable without collab note */
      } finally {
        if (!cancelled) setBusy(null);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicId]);

  async function promote(overlap?: CollabOverlap) {
    if (!ws?.collab) return;
    const bullets = overlap
      ? [overlap.split, ...(ws.collab.promote || [])].filter((x): x is string => Boolean(x))
      : ws.collab.promote || [];
    if (!bullets.length) {
      toast("Nothing to insert yet — wait for Collier or save another draft.", "info");
      return;
    }
    setBusy("promote");
    try {
      const result = await OrgApi.promoteCollab(topicId, {
        theme: overlap?.theme || "Desk overlap",
        bullets,
        expected_sha: ws.collab.proposal_sha,
      });
      if (result.skipped) {
        toast("Already in the shared proposal");
      } else {
        toast("Inserted into shared proposal");
      }
      setShared(result.shared_proposal || "");
      setWs((prev) =>
        prev?.collab
          ? { ...prev, collab: { ...prev.collab, proposal_sha: result.proposal_sha }, shared_proposal: result.shared_proposal }
          : prev
      );
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        toast("Shared proposal changed — reloaded", "info");
        await load();
      } else {
        toast("Could not insert into shared proposal", "error");
      }
    } finally {
      setBusy(null);
    }
  }

  async function matchApproaches() {
    setBusy("collab");
    try {
      const next = await OrgApi.refreshCollab(topicId, true);
      setWs((prev) => (prev ? { ...prev, collab: next } : prev));
      toast(next.llm ? "Collier matched approaches" : "Overlap flags refreshed");
    } catch {
      toast("Could not refresh overlap", "error");
    } finally {
      setBusy(null);
    }
  }

  async function saveShared() {
    setBusy("shared");
    try {
      await OrgApi.saveShared(topicId, "proposal.md", shared, ws?.collab?.proposal_sha);
      toast("Shared proposal saved");
      const next = await load();
      setWs(next);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        toast("Someone else saved first — reloaded their copy", "info");
        await load();
      } else {
        toast("Could not save shared proposal", "error");
      }
    } finally {
      setBusy(null);
    }
  }

  async function saveMine() {
    setBusy("draft");
    try {
      await OrgApi.saveMine(topicId, "draft.md", draft);
      toast("Private draft saved");
      const next = await load();
      if (next.collab?.stale && (next.collab.cards?.length || 0) >= 2) {
        setBusy("collab");
        const note = await OrgApi.refreshCollab(topicId);
        setWs({ ...next, collab: note });
      }
    } catch {
      toast("Could not save draft", "error");
    } finally {
      setBusy(null);
    }
  }

  return {
    ws, shared, setShared, draft, setDraft, busy,
    promote, matchApproaches, saveShared, saveMine,
  };
}

export type OrgDeskState = ReturnType<typeof useOrgDesk>;
