import type { Topic, CatalogPassInfo } from "./topic";
import type { ResumeExtract } from "./resume";

export interface MatchModelOption {
  id: string;
  key: string;
  label: string;
  match_count: number;
  scanned_at?: string | null;
}

export interface MatchItem {
  id: number;
  topic_id: string;
  topic_code?: string;
  title?: string;
  component?: string;
  program?: string;
  /** Present on average view: per-LLM scores that were blended. */
  score_by_model?: Record<string, number>;
  llm_models?: string[];
  topic_status?: string;
  score: number;
  reasons: string[];
  /** LLM sentence written at re-rank, or the first time the card is opened. */
  llm_reason?: string | null;
  queries: string[];
  phrases?: string[];
  topic?: Topic;
  created_at?: string;
  /** true when this topic was NOT in the previous scan's top-50 (server-set). */
  is_new?: boolean;
}

export interface MatchInbox {
  resume: { id: number; name: string; chars: number; updated_at?: string | null } | null;
  profile: ResumeExtract | null;
  scanned_at: string | null;
  queries: string[];
  match_count: number;
  model: string;
  llm_model?: string;
  fingerprint?: string;
  /** ``average`` (default) or a concrete model key. */
  view?: string;
  averaged_models?: string[];
  available_models?: MatchModelOption[];
  /** True when POST /scan returned an existing pack+model ranking (no recompute). */
  cached?: boolean;
  catalog?: CatalogPassInfo | null;
  matches: MatchItem[];
  /** ISO timestamp of the previous scan we diffed against (null if first scan). */
  new_since?: string | null;
  /** topic_ids that showed up new in this scan compared to the previous one. */
  new_topic_ids?: string[];
}
