import { api } from "./client";
import type { JobStatus } from "./jobs";
import type {
  AgentChatLog,
  AgentMeta,
  AgentRunResponse,
  AnalysisRun,
} from "../types";

// ---- Analysis ----
export interface TopicMeta {
  topic_code?: string;
  title?: string;
  component?: string;
  program?: string;
  topic_status?: string;
  solicitation_title?: string;
}

// One-shot bid decision: which product to bid, why, the work, and TRL.
export interface BidBrief {
  recommended_product: string;
  recommendation: string;
  headline?: string;
  why?: string;
  work_to_do?: string[];
  key_gaps?: string[];
  trl_current?: number;
  trl_target?: number;
  trl_rationale?: string;
  confidence?: number;
  completion_odds?: Record<string, number>;
  runners_up?: { product: string; note: string }[];
  product_signals?: Record<string, { signal?: string; fit?: number }>;
  raw?: string;
}

export interface BidBriefResponse {
  brief: BidBrief;
  products?: Record<string, unknown>;
  hewer?: unknown;
  model?: string;
  cached?: boolean;
  cached_at?: string;
  products_used?: string[];
  product_scores?: Record<string, number>;
  products_changed?: boolean;
}

export const AnalysisApi = {
  run: (
    topic_ids: string[],
    topics_meta?: Record<string, TopicMeta>,
    resume_id?: number,
    force = false
  ) =>
    api
      .post<{ runs: AnalysisRun[] }>("/analysis/run", { topic_ids, resume_id, topics_meta, force })
      .then((r) => r.data.runs),
  list: () => api.get<AnalysisRun[]>("/analysis").then((r) => r.data),
  get: (id: number) => api.get<AnalysisRun>(`/analysis/${id}`).then((r) => r.data),
  latestForTopic: (topicId: string) =>
    api.get<AnalysisRun>(`/analysis/topic/${topicId}`).then((r) => r.data),
  agentNames: () => api.get<AgentMeta[]>("/analysis/agents").then((r) => r.data),
  // One-shot bid brief (best product + why + work-to-do + TRL). Runs as a
  // tracked job; progress via briefStatus, cached result via briefCached.
  brief: (topic_id: string, topics_meta?: Record<string, TopicMeta>, force = false) =>
    api
      .post<BidBriefResponse>("/analysis/brief", { topic_id, topics_meta, force })
      .then((r) => r.data),
  briefCached: (topic_id: string) =>
    api.get<BidBriefResponse | null>(`/analysis/brief/${topic_id}`).then((r) => r.data),
  briefStatus: (topic_id: string) =>
    api
      .get<JobStatus<BidBriefResponse>>(`/analysis/brief/${topic_id}/status`)
      .then((r) => r.data),
  runAgent: (
    topic_id: string,
    agent: string,
    topics_meta?: Record<string, TopicMeta>,
    context?: string,
    force = false
  ) =>
    api
      .post<AgentRunResponse>("/analysis/agent", { topic_id, agent, topics_meta, context, force })
      .then((r) => r.data),
  getChat: (topic_id: string, agent: string) =>
    api.get<AgentChatLog>(`/analysis/chat/${topic_id}/${agent}`).then((r) => r.data),
  listChats: (topic_id: string) =>
    api
      .get<{ topic_id: string; chats: Record<string, AgentChatLog> }>(`/analysis/chat/${topic_id}`)
      .then((r) => r.data),
  sendChat: (body: {
    topic_id: string;
    agent: string;
    message: string;
    proposal_text?: string;
    topics_meta?: Record<string, TopicMeta>;
  }) => api.post<AgentChatLog>("/analysis/chat", body).then((r) => r.data),
};

// ---- Team (Collier) ----
import type { TeamResponse } from "../types";
export const TeamApi = {
  recommend: (body: { topic_id?: string; proposal_content?: string; resume_id?: number }) =>
    api.post<TeamResponse>("/team/recommend", body).then((r) => r.data),
};
