import { useEffect, useMemo, useRef, useState } from "react";
import {
  OrgApi,
  ProposalsApi,
  streamProposalFeedback,
  type CoachResult,
  type FitRequirement,
  type HuddleResult,
  type SolicitationType,
  type TopicFit,
  type TopicSummary,
} from "../../api";
import type { topicMeta } from "../../lib/topicDisplay";
import type { useToast } from "../../toast";
import type { WorkspaceTab } from "./helpers";

type TopicMetaShape = ReturnType<typeof topicMeta> | null;

interface DraftDeps {
  id: string;
  summary: TopicSummary | null;
  fit: TopicFit | null;
  meta: TopicMetaShape;
  setTab: (t: WorkspaceTab) => void;
  toast: ReturnType<typeof useToast>;
}

/**
 * The Write tab: huddle talk-through, the guided deficiency workbench, the
 * Volume-2 draft and its live feedback. All of it is grounded in the caller's
 * own experience — nothing invents personnel.
 */
export function useDraft({ id, summary, fit, meta, setTab, toast }: DraftDeps) {
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState("");
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // Talk-through huddle (challenge pitch → leverage roster → conditional gaps)
  const [pitch, setPitch] = useState("");
  const [solicitationType, setSolicitationType] = useState<SolicitationType>("CSO");
  const [huddle, setHuddle] = useState<HuddleResult | null>(null);
  const [huddleBusy, setHuddleBusy] = useState(false);
  const [writerReply, setWriterReply] = useState("");
  const [huddleErr, setHuddleErr] = useState("");
  // Guided deficiency workbench (advisory coach, experience-grounded).
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [coach, setCoach] = useState<Record<number, CoachResult>>({});
  const [coachBusy, setCoachBusy] = useState<Record<number, boolean>>({});
  const [addedReqs, setAddedReqs] = useState<Record<number, boolean>>({});

  function seedDraft() {
    const code = meta?.topic_code || id;
    const lines: string[] = [];
    lines.push(`# Technical Volume (Volume 2) — ${code}`);
    lines.push(`\n_Solicitation type: ${solicitationType}. Fill from your huddle notes — do not invent personnel._`);
    if (summary?.problem || summary?.objective) {
      lines.push(`\n## Identification and Significance of the Problem or Opportunity\n${summary.problem || summary.objective}`);
    } else {
      lines.push("\n## Identification and Significance of the Problem or Opportunity\n");
    }
    lines.push("\n## Phase I Technical Objectives\n");
    lines.push("\n## Phase I Statement of Work\n");
    lines.push("\n## Related Work\n");
    lines.push("\n## Relationship with Future Research or Research and Development\n");
    lines.push("\n## Commercialization Strategy\n");
    lines.push("\n## Key Personnel\n_Only people you talked to / who are on the roster._\n");
    lines.push("\n## Foreign Citizens\n");
    lines.push("\n## Facilities/Equipment\n");
    lines.push("\n## Subcontractors/Consultants\n");
    lines.push("\n## Prior, Current, or Pending Support of Similar Proposals or Awards\n");
    lines.push("\n## Identification and Assertion of Restrictions on Technical Data or Computer Software\n");
    if (summary?.requirements?.length) {
      lines.push("\n## Topic requirements checklist (working notes)");
      for (const r of summary.requirements) {
        lines.push(`\n### ${r.need}\n> ${r.evidence}\n\n_Our response: _`);
      }
    }
    setDraft((prev) => (prev.trim() ? prev : lines.join("\n")));
    setTab("write");
  }

  // Deficiencies = every requirement the Fit scored below "meets", judged
  // against the writer's own experience. These drive the per-card coach.
  const deficiencies = useMemo<FitRequirement[]>(
    () => (fit?.requirements || []).filter((r) => r.status !== "meets"),
    [fit]
  );
  const addedCount = useMemo(
    () => Object.values(addedReqs).filter(Boolean).length,
    [addedReqs]
  );

  // Compose a readable first draft straight from the Fit: strengths are
  // pre-filled from matched experience, each deficiency is marked [ADDRESS].
  function makeInitialDraft() {
    if (!fit) {
      toast("Score the Fit first so I know the requirements", "error");
      return;
    }
    if (draft.trim()) {
      toast("Draft already has content — clear it first to regenerate", "info");
      return;
    }
    const code = meta?.topic_code || id;
    const reqs = fit.requirements || [];
    const meets = reqs.filter((r) => r.status === "meets");
    const defs = reqs.filter((r) => r.status !== "meets");
    const lines: string[] = [];
    lines.push(`# Technical Volume (Volume 2) — ${code}`);
    lines.push(
      `\n_Initial draft assembled from your Fit. Strengths are pre-filled from your experience; each requirement below marked \u2192 [ADDRESS] is worked in the cards above, then “Add to draft”. Do not invent personnel._`
    );
    if (summary?.problem || summary?.objective) {
      lines.push(
        `\n## Identification and Significance of the Problem or Opportunity\n${summary.problem || summary.objective}`
      );
    }
    if (meets.length) {
      lines.push("\n## Strengths — requirements you already meet");
      for (const r of meets) {
        lines.push(`\n**${r.need}** — ${r.matched_capability || r.evidence || "covered by your experience."}`);
      }
    }
    if (defs.length) {
      lines.push("\n## Requirements to address");
      for (const r of defs) {
        lines.push(
          `\n### ${r.need}  _(${r.status})_\n> \u2192 [ADDRESS] ${
            r.evidence ? "Partial today: " + r.evidence : "No supporting experience found yet."
          }`
        );
      }
    }
    setDraft(lines.join("\n"));
    toast("Initial draft created");
  }

  async function runCoach(idx: number, req: FitRequirement, withAnswer: boolean) {
    setCoachBusy((m) => ({ ...m, [idx]: true }));
    try {
      const res = await ProposalsApi.coach({
        need: req.need,
        status: req.status,
        topic_id: id,
        evidence: req.evidence,
        matched_capability: req.matched_capability,
        user_answer: withAnswer ? answers[idx] || "" : "",
      });
      setCoach((m) => ({ ...m, [idx]: res }));
      if (!withAnswer && res.suggestion && !(answers[idx] || "").trim()) {
        setAnswers((m) => ({ ...m, [idx]: res.suggestion }));
      }
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Coach failed", "error");
    } finally {
      setCoachBusy((m) => ({ ...m, [idx]: false }));
    }
  }

  // Fold an addressed requirement into the draft: replace its [ADDRESS]
  // placeholder in place if present, else append a clean section.
  function addToDraft(idx: number, req: FitRequirement) {
    const text = (answers[idx] || "").trim();
    if (!text) {
      toast("Write or accept an answer first", "error");
      return;
    }
    setDraft((prev) => {
      const body = prev || "";
      const escaped = req.need.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const placeholder = new RegExp(
        `### ${escaped}[^\\n]*\\n> \\u2192 \\[ADDRESS\\][^\\n]*`,
        "m"
      );
      const section = `### ${req.need}\n${text}`;
      if (placeholder.test(body)) return body.replace(placeholder, section);
      return (body.trimEnd() + `\n\n${section}`).trim();
    });
    setAddedReqs((m) => ({ ...m, [idx]: true }));
    toast("Added to draft");
  }

  async function runHuddle(followUp = false) {
    const text = pitch.trim();
    if (!text) {
      toast("Talk through your plan first", "error");
      return;
    }
    if (followUp && !writerReply.trim()) {
      toast("Type your reply to the coach's questions", "error");
      return;
    }
    setHuddleBusy(true);
    setHuddleErr("");
    try {
      const priorAsk = huddle?.ask_writer?.join("\n") || undefined;
      const result = await ProposalsApi.huddle({
        pitch: text,
        topic_id: id,
        solicitation_type: solicitationType,
        writer_reply: followUp ? writerReply.trim() : undefined,
        prior_ask: followUp ? priorAsk : undefined,
      });
      setHuddle(result);
      if (followUp) setWriterReply("");
    } catch (e: any) {
      const msg = e?.response?.data?.detail || e.message || "Huddle failed";
      setHuddleErr(typeof msg === "string" ? msg : JSON.stringify(msg));
      toast("Huddle failed", "error");
    } finally {
      setHuddleBusy(false);
    }
  }

  async function runFeedback() {
    if (!draft.trim()) {
      toast("Write a draft first", "error");
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setFeedback("");
    setFeedbackBusy(true);
    try {
      await streamProposalFeedback(
        { content: draft, topic_id: id },
        (chunk) => setFeedback((prev) => prev + chunk),
        ac.signal
      );
    } catch (e: any) {
      if (e?.name !== "AbortError") toast(e.message || "Feedback failed", "error");
    } finally {
      setFeedbackBusy(false);
    }
  }

  async function saveToDesk() {
    if (!draft.trim()) {
      toast("Nothing to save", "error");
      return;
    }
    setSaving(true);
    try {
      await OrgApi.grant(id, meta ? (meta as Record<string, string>) : { topic_id: id });
      await OrgApi.saveShared(id, "proposal.md", draft);
      toast("Saved to Group desk → proposal.md");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Save failed", "error");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => () => abortRef.current?.abort(), []);

  return {
    draft, setDraft, feedback, feedbackBusy, saving,
    pitch, setPitch, solicitationType, setSolicitationType,
    huddle, huddleBusy, writerReply, setWriterReply, huddleErr,
    answers, setAnswers, coach, coachBusy, addedReqs,
    deficiencies, addedCount,
    seedDraft, makeInitialDraft, runCoach, addToDraft, runHuddle, runFeedback, saveToDesk,
  };
}

export type WsDraft = ReturnType<typeof useDraft>;
