import { api } from "./client";
import type { JobStatus } from "./jobs";
import type { MatchInbox } from "../types";

// ---- Matches (inbox ranker) ----
export type ScanMode = "me" | "employee" | "company";

export interface ScanBody {
  resume_id?: number;
  force_extract?: boolean;
  /** When true (default), reuse Topics cache if same pack+model fingerprint. */
  reuse_cache?: boolean;
  mode?: ScanMode;
  employee_id?: string;
  include_company?: boolean;
  /** Master override: Bedrock/Mantle model id for this re-rank. */
  llm_model?: string;
}

export interface ScanCacheStatus {
  hit: boolean;
  fingerprint: string;
  scanned_at?: string | null;
  model?: string;
  llm_model?: string;
  match_count?: number;
  row_count?: number;
  latest_fingerprint?: string;
  latest_scanned_at?: string | null;
  latest_llm_model?: string;
  latest_model?: string;
}

export interface RerankOption {
  user_id: string;
  display_name: string;
  me_chars: number;
  has_resume: boolean;
}

export interface RerankLlmModel {
  id: string;
  label: string;
  api: string;
  blurb: string;
  recommended?: boolean;
  /** Provider family for grouping the Master picker (Anthropic, Amazon, …). */
  family?: string;
}

export interface RerankOptions {
  identity: { user_id: string; company_id: string } | null;
  company_id: string | null;
  you: RerankOption | null;
  coworkers: RerankOption[];
  company: { mission_chars: number; product_chars: number };
  can_select_model?: boolean;
  default_model?: string;
  models?: RerankLlmModel[];
}

export const MatchesApi = {
  list: (resume_id?: number, llm_model: string = "average") =>
    api
      .get<MatchInbox>("/matches", {
        params: {
          resume_id,
          llm_model,
        },
      })
      .then((r) => r.data),
  scan: (body?: ScanBody) =>
    api.post<MatchInbox>("/matches/scan", body || {}).then((r) => r.data),
  // Server-side progress of the caller's in-flight scan (one at a time per user).
  scanStatus: () =>
    api.get<JobStatus>("/matches/scan/status").then((r) => r.data),
  scanCache: (params: {
    mode?: ScanMode;
    employee_id?: string;
    include_company?: boolean;
    llm_model?: string;
  }) =>
    api.get<ScanCacheStatus>("/matches/scan/cache", { params }).then((r) => r.data),
  rerankOptions: () =>
    api.get<RerankOptions>("/matches/rerank/options").then((r) => r.data),
  /** Stored LLM why-sentence for a ranked card. Prefer this over any raw fetch. */
  reason: (topicId: string, force = false) =>
    api
      .post<{ topic_id: string; llm_reason: string }>(
        `/matches/${encodeURIComponent(topicId)}/reason`,
        null,
        { params: { force } }
      )
      .then((r) => r.data),
};
