import { api } from "./client";
import type { JobStatus } from "./jobs";

// ---- Topic intelligence (OCR → summarize → fit vs profile) ----
export interface TopicText {
  topic_id: string;
  chars: number;
  source: string; // "pdf-ocr" | "dsip-json" | "none"
  cached_at?: number;
  text: string;
}

export interface TopicRequirement {
  need: string;
  evidence: string;
}

export interface TopicSummary {
  topic_id: string;
  source?: string;
  chars?: number;
  model?: string;
  tldr: string;
  problem: string;
  objective: string;
  who_cares: string;
  phases: string[];
  requirements: TopicRequirement[];
  keywords: string[];
}

export interface FitRequirement {
  need: string;
  status: "meets" | "partial" | "gap";
  evidence: string;
  matched_capability: string;
}

export interface TopicFit {
  topic_id: string;
  scope?: { company_id: string; user_id: string; display_name?: string };
  cap_source?: string;
  model?: string;
  overall_fit: number;
  recommendation: string;
  summary: string;
  requirements: FitRequirement[];
  strengths: string[];
  gaps: string[];
}

export interface IntelCacheStatus {
  topic_id: string;
  storage: string;
  storage_endpoint?: string | null;
  model: string;
  text: { cached: boolean; chars?: number; source?: string; cached_at?: string | number };
  summary: {
    cached: boolean;
    model?: string;
    cached_at?: string | number;
    requirements?: number;
  };
  fit: {
    cached: boolean;
    overall_fit?: number;
    recommendation?: string;
    model?: string;
    scope?: { company_id: string; user_id: string };
  };
}

// Global, solicitation-intrinsic agent outputs (shared, generated once, read
// from cache — no re-prompt). Published/edited via the MASTER UI.
export interface ObjectivesAgent {
  summary?: string;
  objectives?: { title?: string; detail?: string; evidence?: string }[];
  deliverables?: string[];
  phase_tasks?: { phase?: string; tasks?: string[] }[];
  constraints?: string[];
  keywords?: string[];
}

export interface ProgramOfficeAgent {
  sponsor_intent?: string;
  mission_context?: string;
  evaluation_criteria?: { criterion?: string; weight?: string; what_they_look_for?: string }[];
  winning_bid?: string[];
  red_flags?: string[];
  questions_to_answer?: string[];
}

export interface TopicAgents {
  topic_id: string;
  agents: { objectives: ObjectivesAgent | null; program_office: ProgramOfficeAgent | null };
}

export const TopicIntelApi = {
  /** Vault map: OCR / summary / fit already stored? No model call. */
  intel: (id: string) =>
    api.get<IntelCacheStatus>(`/topics/${id}/intel`).then((r) => r.data),
  // Published global agent outputs (objectives + program office). No model call.
  agents: (id: string) =>
    api.get<TopicAgents>(`/topics/${id}/agents`).then((r) => r.data),
  text: (id: string, force = false) =>
    api.get<TopicText>(`/topics/${id}/text`, { params: { force } }).then((r) => r.data),
  summarize: (id: string, force = false) =>
    api.post<TopicSummary>(`/topics/${id}/summary`, null, { params: { force } }).then((r) => r.data),
  fit: (id: string, force = false) =>
    api.post<TopicFit>(`/topics/${id}/fit`, null, { params: { force } }).then((r) => r.data),
  // Cheap read of the caller's cached fit (no model call); null if not scored yet.
  fitCached: (id: string) =>
    api.get<TopicFit | null>(`/topics/${id}/fit`).then((r) => r.data),
  // Which of these topics the caller has already scored a fit on (no model call).
  fitStatus: (ids: string[]) =>
    api
      .get<{ scored: string[] }>(`/topics/mine/fits`, { params: { ids: ids.join(",") } })
      .then((r) => r.data.scored),
  // Server-side progress of an in-flight (or just-finished) fit / summary build.
  // Reconnectable: because the job lives on the backend, a reload or a new tab
  // picks the same job back up. The done payload carries the cached result.
  fitJobStatus: (id: string) =>
    api.get<JobStatus<TopicFit>>(`/topics/${id}/fit/status`).then((r) => r.data),
  summaryJobStatus: (id: string) =>
    api.get<JobStatus<TopicSummary>>(`/topics/${id}/summary/status`).then((r) => r.data),
};
