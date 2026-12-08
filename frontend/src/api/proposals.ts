import { api, streamPost } from "./client";
import type { Proposal } from "../types";
import type { CostState, CostRollup, BomLine, CostRates, CostPhase } from "./cost";

// ---- Proposals ----
export type ReviewPersona = "technical" | "military" | "researcher";

export interface PersonaMeta {
  key: ReviewPersona;
  label: string;
  blurb: string;
}

export interface ProposalReview {
  id: number;
  proposal_id: number;
  persona: ReviewPersona;
  persona_label: string;
  title: string;
  topic_id?: string;
  topic_code?: string;
  proposal_sha: string;
  proposal_chars: number;
  body: string;
  model: string;
  created_at: string;
}

export const ProposalsApi = {
  list: () => api.get<Proposal[]>("/proposals").then((r) => r.data),
  get: (id: number) => api.get<Proposal>(`/proposals/${id}`).then((r) => r.data),
  create: (body: Partial<Proposal>) =>
    api.post<Proposal>("/proposals", body).then((r) => r.data),
  update: (id: number, body: Partial<Proposal>) =>
    api.put<Proposal>(`/proposals/${id}`, body).then((r) => r.data),
  remove: (id: number) => api.delete(`/proposals/${id}`).then((r) => r.data),
  personas: () => api.get<PersonaMeta[]>("/proposals/personas").then((r) => r.data),
  reviews: (proposalId: number, persona?: ReviewPersona) =>
    api
      .get<ProposalReview[]>(`/proposals/${proposalId}/reviews`, {
        params: persona ? { persona } : {},
      })
      .then((r) => r.data),
  deleteReview: (rid: number) =>
    api.delete(`/proposals/reviews/${rid}`).then((r) => r.data),
  reviewsSummary: () =>
    api
      .get<{
        total: number;
        by_persona: Record<string, number>;
        by_proposal: Record<string, Record<string, number>>;
      }>("/proposals/reviews/summary")
      .then((r) => r.data),
  // ---- task plan (Gantt) ----
  tasks: (pid: number) =>
    api.get<TaskPlanResponse>(`/proposals/${pid}/tasks`).then((r) => r.data),
  taskHistory: (pid: number) =>
    api
      .get<TaskPlanSnapshot[]>(`/proposals/${pid}/tasks/history`)
      .then((r) => r.data),
  generateTasks: (pid: number) =>
    api
      .post<TaskPlanSnapshot>(`/proposals/${pid}/tasks/generate`)
      .then((r) => r.data),
  // ---- cost studio ----
  cost: (pid: number) =>
    api.get<CostState>(`/proposals/${pid}/cost`).then((r) => r.data),
  putBom: (pid: number, bom: BomLine[]) =>
    api.put<CostState>(`/proposals/${pid}/cost/bom`, { bom }).then((r) => r.data),
  putRates: (pid: number, body: Partial<CostRates> & { phase?: CostPhase }) =>
    api.put<CostState>(`/proposals/${pid}/cost/rates`, body).then((r) => r.data),
  clearCostChat: (pid: number) =>
    api.delete<CostState>(`/proposals/${pid}/cost/chat`).then((r) => r.data),
  rollup: (pid: number) =>
    api.post<CostRollup>(`/proposals/${pid}/cost/rollup`).then((r) => r.data),
  huddle: (body: HuddleRequest) =>
    api.post<HuddleResult>("/proposals/huddle", body).then((r) => r.data),
  coach: (body: CoachRequest) =>
    api.post<CoachResult>("/proposals/coach", body).then((r) => r.data),
};

export interface CoachRequest {
  need: string;
  status: string; // meets | partial | gap
  topic_id?: string;
  evidence?: string;
  matched_capability?: string;
  vol2_section?: string;
  user_answer?: string;
}

export interface CoachResult {
  sufficient: boolean;
  verdict: string;
  missing: string[];
  suggestion: string;
  grounded: boolean;
  is_true_gap: boolean;
  confidence: number;
}

export type SolicitationType = "CSO" | "BAA";

export interface HuddleRequest {
  pitch: string;
  topic_id?: string;
  solicitation_type?: SolicitationType;
  writer_reply?: string;
  prior_ask?: string;
}

export interface HuddleChallenge {
  current_choice?: string;
  concern?: string;
  suggested_alternative?: string;
  why_stronger_for_sbir?: string;
}

export interface HuddleLeverage {
  person?: string;
  user_id?: string;
  skills_evidence?: string;
  suggested_role?: string;
  ask_them_about?: string;
  replaces_or_augments?: string;
}

export interface HuddleGap {
  gap?: string;
  why_still_open?: string;
  fill_how_prompt?: string;
  vol2_section?: string;
  bid_risk?: string;
  how_pitch_covers?: string;
}

export interface HuddleResult {
  mirror: string;
  challenges: HuddleChallenge[];
  leverage: HuddleLeverage[];
  unaddressed_gaps: HuddleGap[];
  covered_gaps: HuddleGap[];
  ask_writer: string[];
  hard_warn: string;
  meta?: {
    solicitation_type?: string;
    topic_id?: string | null;
    flint_status?: string;
    roster_count?: number;
    me_chars?: number;
    gap_inputs?: number;
  };
}

// ---- Task-plan types ----
export interface TaskPlanRequirement {
  id: string;
  text: string;
}
export interface TaskPlanPhase {
  key: string;
  label: string;
  duration_weeks: number;
}
export interface TaskPlanTask {
  id: string;
  title: string;
  phase: string;
  start_week: number;
  duration_weeks: number;
  depends_on: string[];
  deliverable?: string;
  requirements?: string[];
  owner_role?: string;
}
export interface TaskPlan {
  phases: TaskPlanPhase[];
  requirements: TaskPlanRequirement[];
  tasks: TaskPlanTask[];
  assumptions?: string;
}
export interface TaskPlanSnapshot {
  id: number;
  proposal_id: number;
  proposal_sha: string;
  proposal_chars: number;
  plan: TaskPlan;
  model: string;
  created_at: string;
}
export interface TaskPlanResponse {
  proposal_id: number;
  current_chars: number;
  min_chars: number;
  ready: boolean;
  current_sha: string;
  snapshot: TaskPlanSnapshot | null;
}

export async function streamPersonaReview(
  proposalId: number,
  persona: ReviewPersona,
  onChunk: (text: string) => void,
  signal?: AbortSignal
): Promise<void> {
  await streamPost(`/proposals/${proposalId}/review/${persona}`, undefined, onChunk, signal);
}

// ---- Streaming helpers (token streams via client.streamPost) ----
export async function streamProposalFeedback(
  body: { content: string; topic_id?: string; focus?: string },
  onChunk: (text: string) => void,
  signal?: AbortSignal
): Promise<void> {
  await streamPost("/proposals/feedback-live", body, onChunk, signal);
}

export async function streamSavedFeedback(
  proposalId: number,
  onChunk: (text: string) => void,
  signal?: AbortSignal
): Promise<void> {
  await streamPost(`/proposals/${proposalId}/feedback`, undefined, onChunk, signal);
}
