export interface Topic {
  topicId: string;
  topicCode?: string;
  finalTopicCode?: string;
  topicTitle?: string;
  title?: string;
  topicStatus?: string;
  component?: string;
  command?: string;
  program?: string;
  solicitationTitle?: string;
  solicitationNumber?: string;
  releaseNumber?: number | string;
  cycleName?: string;
  topicQuestionCount?: number;
  noOfPublishedQuestions?: number;
  objective?: string;
  description?: string;
  // epoch-ms date fields (present on search summaries)
  topicPreReleaseStartDate?: number;
  topicPreReleaseEndDate?: number;
  topicStartDate?: number;
  topicEndDate?: number;
  topicQAStartDate?: number;
  topicQAEndDate?: number;
  keywords?: string;
  [key: string]: unknown;
}

export interface SearchResponse {
  total: number;
  data: Topic[];
}

export interface AgentResult {
  _role?: string;
  [key: string]: unknown;
}

export interface CouncilResult {
  fit_score?: number;
  recommendation?: string;
  rationale?: string;
  top_strengths?: string[];
  top_risks?: string[];
  decision_summary?: string;
  [key: string]: unknown;
}

export interface EffortItem {
  area: string;
  effort?: string;
}

export interface HewerResult {
  _role?: string;
  heavy_lift?: number;
  lift_rationale?: string;
  reuse_as_is?: string[];
  adaptation_plan?: string[];
  effort_breakdown?: EffortItem[];
  raw?: string;
}

export interface AnalysisRun {
  id: number;
  topic_id: string;
  topic_code?: string;
  title?: string;
  model: string;
  fit_score?: number;
  heavy_lift?: number;
  recommendation?: string;
  created_at: string;
  cached?: boolean;
  cached_at?: string;
  policy?: {
    gate_enabled?: boolean;
    threshold?: number;
    override?: boolean;
    roles?: string[];
    reason?: string;
  };
  result?: {
    agents: Record<string, AgentResult>;
    council: CouncilResult;
    model: string;
  };
}

export interface AgentRunResponse {
  agent: string;
  result: AgentResult;
  model: string;
  cached?: boolean;
  cached_at?: string;
}

export interface TrackedTopic {
  id: number;
  topic_id: string;
  topic_code?: string;
  title?: string;
  component?: string;
  program?: string;
  status: string;
  topic_status?: string;
  notes: string;
  outcome?: string;
  created_at: string;
  updated_at: string;
}

export interface Proposal {
  id: number;
  title: string;
  content: string;
  topic_id?: string;
  topic_code?: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Debrief {
  id: number;
  topic_id?: string;
  proposal_id?: number;
  title: string;
  filename?: string;
  extracted_text: string;
  analysis?: string;
  created_at: string;
}

export interface ResumeExtract {
  summary?: string;
  skills?: string[];
  domains?: string[];
  search_queries?: string[];
  keywords?: string[];
  _source?: string;
}

export interface MeVersionMeta {
  sha: string;
  source?: string;
  filename?: string | null;
  parent_sha?: string | null;
  note?: string;
  chars?: number;
  created_at?: string;
  is_current?: boolean;
  has_export?: boolean;
  has_source?: boolean;
}

export interface ResumeInfo {
  id: number;
  name: string;
  filename?: string;
  is_active: boolean;
  kind?: "me" | "company";
  content_sha?: string | null;
  deduped?: boolean;
  versions?: MeVersionMeta[];
  chars: number;
  text?: string;
  extract?: ResumeExtract | null;
  extracted_at?: string | null;
  created_at: string;
  updated_at: string;
}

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

export interface CatalogPassInfo {
  pages?: number;
  listed?: number;
  new_topics?: number;
  reused?: number;
  enriched?: number;
  newest_open_ms?: number | null;
  embed_model?: string;
  created_at?: string;
  open_count?: number;
}

export interface CatalogTopic {
  topic_id: string;
  topic_code?: string | null;
  title?: string | null;
  component?: string | null;
  program?: string | null;
  topic_status?: string | null;
  solicitation_title?: string | null;
  phrases: string[];
  kinds?: Record<string, string>;
  source?: string;
  dsip_keywords?: string;
  has_embedding?: boolean;
  enriched?: boolean;
  open_ms?: number | null;
  close_ms?: number | null;
  prerelease_ms?: number | null;
  indexed_at?: string;
  topic?: Topic & Record<string, unknown>;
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

export interface RoleToAdd {
  role: string;
  seniority?: string;
  why?: string;
  skills?: string[];
}

export interface PartnerType {
  type: string;
  why?: string;
}

export interface TeamRecommendation {
  _role?: string;
  covered_by_you?: string[];
  gaps?: string[];
  roles_to_add?: RoleToAdd[];
  partner_types?: PartnerType[];
  priority_hires?: string[];
  notes?: string;
  raw?: string;
}

export interface TeamResponse {
  recommendation: TeamRecommendation;
  model: string;
  topic_id?: string;
}

export interface OllamaStatus {
  base_url: string;
  configured_model: string;
  fallback_model: string;
  available_models: string[];
  model_ready: boolean;
}

export interface AgentMeta {
  name: string;
  role: string;
}

export interface ChatMessage {
  role: "user" | "assistant" | string;
  speaker?: string;
  text: string;
  kind?: string;
  at?: string;
}

export interface AgentChatLog {
  agent: string;
  role?: string;
  path?: string;
  messages: ChatMessage[];
  model?: string;
  updated_at?: string;
  count?: number;
}

export interface ScoutUser {
  user_id: string;
  display_name: string;
  company_id?: string;
  groups?: string[];
  roles?: string[];
  auth?: string;
  skills?: string[];
  sbirs?: string[];
  in_company?: boolean;
  verification_status?: "pending_manual_review" | "verified" | "rejected" | string;
  cage_code?: string;
}

export interface AuthStatus {
  auth_disabled: boolean;
  keycloak_url?: string;
  keycloak_realm?: string;
  keycloak_client_id?: string;
  default_company: string;
  users: { user_id: string; display_name: string }[];
}

export interface OrgEmployee {
  user_id: string;
  display_name: string;
  skills: string[];
  sbirs: string[];
}

export interface OrgCompany {
  company_id: string;
  company_name?: string;
  cage_code?: string;
  verification_status?: "pending_manual_review" | "verified" | "rejected" | string;
  mission: string;
  products: string;
  employees: OrgEmployee[];
  groups: { group_id: string; members: string[]; sbirs: string[] }[];
  sbirs: string[];
}

export interface ApproachCard {
  user_id: string;
  display_name?: string;
  sha: string;
  tools: string[];
  sparks: string[];
  sections: string[];
  claims: string[];
}

export interface CollabOverlap {
  theme: string;
  who: string[];
  score?: number;
  tools?: string[];
  split?: string;
  sections?: string[];
}

export interface CollabReport {
  fingerprint: string;
  cards: ApproachCard[];
  overlaps: CollabOverlap[];
  gaps: string[];
  promote: string[];
  llm?: boolean;
  cached?: boolean;
  stale?: boolean;
  proposal_sha?: string;
}

export interface SbirWorkspace {
  topic_id: string;
  title?: string;
  topic_code?: string;
  cached_council: boolean;
  cached_flint: boolean;
  chat_turns?: number;
  has_shared_proposal: boolean;
  has_my_draft: boolean;
  writers: string[];
  cached_at?: string;
  overlap_count?: number;
  shared_proposal?: string;
  shared_notes?: string;
  my_draft?: string;
  my_notes?: string;
  my_council?: { result?: unknown; cached_at?: string; model?: string } | null;
  shared_council?: { result?: unknown; cached_at?: string; model?: string } | null;
  my_flint?: { result?: unknown; cached_at?: string; model?: string } | null;
  my_chats?: Record<string, number>;
  teammates?: {
    user_id: string;
    display_name: string;
    skills: string[];
    has_flint: boolean;
    has_draft: boolean;
  }[];
  collab?: CollabReport;
  paths?: Record<string, string>;
}
