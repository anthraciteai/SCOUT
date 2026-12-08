import { api, API_BASE, streamPost } from "./client";
import type {
  AgentChatLog,
  AgentMeta,
  AgentRunResponse,
  AnalysisRun,
  CatalogTopic,
  CollabReport,
  Debrief,
  OllamaStatus,
  Proposal,
  MatchInbox,
  ResumeInfo,
  MeVersionMeta,
  SearchResponse,
  TeamResponse,
  Topic,
  TrackedTopic,
  AuthStatus,
  OrgCompany,
  ScoutUser,
  SbirWorkspace,
} from "../types";

// ---- Topics (DSIP proxy) ----
export type TopicScope = "open" | "openonly" | "prerelease" | "all";

export interface SearchParams {
  searchText?: string;
  scope?: TopicScope; // open (default) | openonly | prerelease | all (incl. closed)
  component?: string;
  program?: string;
  cycle?: string; // solicitation cycleName to scope to
  release?: string; // release number within the cycle
  technologyAreaIds?: string;
  sortBy?: string;
  size?: number;
  page?: number;
}

export interface SolicitationOption {
  cycleName: string;
  title?: string;
  number?: string;
  program?: string;
  programYear?: number;
  status?: string;
  startDate?: number;
  endDate?: number;
  prereleaseStartDate?: number;
  prereleaseEndDate?: number;
}

export interface ReleaseOption {
  release: number | string;
  count: number;
  statuses: string[];
}

export const TopicsApi = {
  search: (params: SearchParams) =>
    api.get<SearchResponse>("/topics/search", { params }).then((r) => r.data),
  detail: (id: string) => api.get<Topic>(`/topics/${id}`).then((r) => r.data),
  questions: (id: string) =>
    api.get(`/topics/${id}/questions`).then((r) => r.data),
  reference: (name: string, params?: Record<string, string>) =>
    api.get(`/topics/reference/${name}`, { params }).then((r) => r.data),
  solicitations: (includeArchived = false) =>
    api
      .get<{ solicitations: SolicitationOption[] }>("/topics/solicitations", {
        params: { include_archived: includeArchived },
      })
      .then((r) => r.data.solicitations),
  releases: (cycle: string) =>
    api
      .get<{ cycle: string; releases: ReleaseOption[] }>("/topics/releases", {
        params: { cycle },
      })
      .then((r) => r.data.releases),
  downloadUrl: (id: string, fmt: "PDF" | "DOCX", inline = false) =>
    `${API_BASE}/topics/${id}/download/${fmt}${inline ? "?inline=1" : ""}`,
};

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

// A heavy local-LLM job (topic fit/summary, inbox scan) tracked server-side so
// its progress survives you leaving the page and never double-runs on retrigger.
export interface JobStatus<T = unknown> {
  state: "idle" | "running" | "done" | "error";
  stage: string;
  pct: number;
  error?: string;
  elapsed?: number;
  result?: T | null;
}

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
  product_signals?: Record<string, { signal?: string; maps?: boolean; fit?: number }>;
  raw?: string;
}

export interface BidBriefResponse {
  brief: BidBrief;
  products?: Record<string, unknown>;
  hewer?: unknown;
  model?: string;
  cached?: boolean;
  cached_at?: string;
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
export const TeamApi = {
  recommend: (body: { topic_id?: string; proposal_content?: string; resume_id?: number }) =>
    api.post<TeamResponse>("/team/recommend", body).then((r) => r.data),
};

// ---- Tracker ----
export const TrackerApi = {
  list: () => api.get<TrackedTopic[]>("/tracker").then((r) => r.data),
  stages: () => api.get<string[]>("/tracker/stages").then((r) => r.data),
  track: (body: Partial<TrackedTopic> & { topic_id: string; raw?: unknown }) =>
    api.post<TrackedTopic>("/tracker", body).then((r) => r.data),
  update: (
    id: number,
    body: { status?: string; notes?: string; outcome?: string }
  ) => api.patch<TrackedTopic>(`/tracker/${id}`, body).then((r) => r.data),
  remove: (id: number) => api.delete(`/tracker/${id}`).then((r) => r.data),
};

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

// ---- Cost studio types ----
export type CostPhase = "phase1" | "phase2" | "direct_to_phase2";
export type BomCategory =
  | "labor"
  | "materials"
  | "equipment"
  | "travel"
  | "subcontract"
  | "odc";

export interface BomLine {
  id?: string;
  category: BomCategory;
  name: string;
  qty: number;
  unit: string;
  unit_cost: number;
  notes?: string;
}

export interface CostRates {
  fringe_pct: number;
  overhead_pct: number;
  ga_pct: number;
  fee_pct: number;
}

export interface CostChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface CostRollup {
  phase: CostPhase;
  phase_label: string;
  phase_cap: number | null;
  lines: (BomLine & { subtotal: number })[];
  by_category: Record<BomCategory, number>;
  labor: number;
  fringe: number;
  overhead: number;
  direct_non_labor: number;
  g_and_a: number;
  fee: number;
  total: number;
  headroom: number | null;
  warnings: string[];
  narrative?: string;
}

export interface CostState {
  proposal_id: number;
  phase: CostPhase;
  phase_label: string;
  phase_cap: number | null;
  bom: BomLine[];
  rates: CostRates;
  chat: CostChatTurn[];
  rollup: CostRollup | null;
  updated_at: string;
}

export async function streamDynomite(
  proposalId: number,
  message: string,
  onChunk: (text: string) => void,
  signal?: AbortSignal
): Promise<void> {
  await streamPost(`/proposals/${proposalId}/cost/chat`, { message }, onChunk, signal);
}

export async function streamPersonaReview(
  proposalId: number,
  persona: ReviewPersona,
  onChunk: (text: string) => void,
  signal?: AbortSignal
): Promise<void> {
  await streamPost(`/proposals/${proposalId}/review/${persona}`, undefined, onChunk, signal);
}

// ---- Debriefs ----
export const DebriefsApi = {
  list: () => api.get<Debrief[]>("/debriefs").then((r) => r.data),
  upload: (file: File, meta: { title?: string; topic_id?: string; proposal_id?: number }) => {
    const fd = new FormData();
    fd.append("file", file);
    if (meta.title) fd.append("title", meta.title);
    if (meta.topic_id) fd.append("topic_id", meta.topic_id);
    if (meta.proposal_id != null) fd.append("proposal_id", String(meta.proposal_id));
    return api
      .post<Debrief>("/debriefs", fd, { headers: { "Content-Type": "multipart/form-data" } })
      .then((r) => r.data);
  },
  analyze: (id: number) =>
    api.post<Debrief>(`/debriefs/${id}/analyze`).then((r) => r.data),
  remove: (id: number) => api.delete(`/debriefs/${id}`).then((r) => r.data),
};

// ---- Resume ----
export type MeUpdateStatus = "need_info" | "confirm" | "draft" | "accepted" | "rejected";

export interface MeUpdateQuestion {
  slot: string;
  text: string;
}

export interface MeUpdateResponse {
  thread_id: string;
  status: MeUpdateStatus;
  missing?: string[];
  questions?: MeUpdateQuestion[];
  facts?: string[];
  warnings?: string[];
  confirm_prompt?: string;
  draft_me?: string;
  change_summary?: string;
  used_facts?: string[];
  omitted_because_unverified?: string[];
  sha?: string;
  deduped?: boolean;
  chars?: number;
  text?: string;
}

export const ResumeApi = {
  list: () => api.get<ResumeInfo[]>("/resume").then((r) => r.data),
  active: () => api.get<ResumeInfo | null>("/resume/active").then((r) => r.data),
  me: () => api.get<ResumeInfo | null>("/resume/me").then((r) => r.data),
  versions: () =>
    api
      .get<{ current: Record<string, unknown>; versions: MeVersionMeta[] }>("/resume/me/versions")
      .then((r) => r.data),
  restoreVersion: (sha: string) =>
    api.post<{ sha: string; deduped: boolean }>(`/resume/me/versions/${encodeURIComponent(sha)}/restore`).then((r) => r.data),
  pdfUrl: (sha?: string, inline = false) => {
    const q = new URLSearchParams();
    if (sha) q.set("sha", sha);
    if (inline) q.set("inline", "1");
    const qs = q.toString();
    return `${API_BASE}/resume/me/pdf${qs ? `?${qs}` : ""}`;
  },
  downloadPdf: async (sha?: string) => {
    const r = await api.get<Blob>("/resume/me/pdf", {
      params: sha ? { sha } : undefined,
      responseType: "blob",
    });
    const used = sha || "current";
    const url = URL.createObjectURL(r.data);
    const a = document.createElement("a");
    a.href = url;
    a.download = `scout-me-${used}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  },
  /** Fetch PDF as blob URL for in-page / new-tab preview (sends auth). */
  previewPdfBlobUrl: async (sha?: string) => {
    const r = await api.get<Blob>("/resume/me/pdf", {
      params: { ...(sha ? { sha } : {}), inline: 1 },
      responseType: "blob",
    });
    return URL.createObjectURL(r.data);
  },
  updateStart: (note: string) =>
    api.post<MeUpdateResponse>("/resume/me/update/start", { note }).then((r) => r.data),
  updateAnswer: (thread_id: string, answers: Record<string, string>, skip_missing = false) =>
    api
      .post<MeUpdateResponse>("/resume/me/update/answer", { thread_id, answers, skip_missing })
      .then((r) => r.data),
  updateConfirm: (thread_id: string, affirmation: boolean, facts?: string[]) =>
    api
      .post<MeUpdateResponse>("/resume/me/update/confirm", { thread_id, affirmation, facts })
      .then((r) => r.data),
  updateAccept: (thread_id: string) =>
    api.post<MeUpdateResponse>("/resume/me/update/accept", { thread_id }).then((r) => r.data),
  updateReject: (thread_id: string) =>
    api.post<MeUpdateResponse>("/resume/me/update/reject", { thread_id }).then((r) => r.data),
  extract: (resume_id?: number, force = true) =>
    api
      .post<ResumeInfo>("/resume/extract", null, { params: { resume_id, force } })
      .then((r) => r.data),
  fromText: (name: string, text: string, kind: "me" | "company" = "company") =>
    api.post<ResumeInfo>("/resume/text", { name, text, kind }).then((r) => r.data),
  upload: (file: File, name?: string, kind: "me" | "company" = "company") => {
    const fd = new FormData();
    fd.append("file", file);
    if (name) fd.append("name", name);
    fd.append("kind", kind);
    return api
      .post<ResumeInfo>("/resume/upload", fd, { headers: { "Content-Type": "multipart/form-data" } })
      .then((r) => r.data);
  },
  update: (id: number, body: Partial<ResumeInfo>) =>
    api.put<ResumeInfo>(`/resume/${id}`, body).then((r) => r.data),
  remove: (id: number) => api.delete(`/resume/${id}`).then((r) => r.data),
};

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

// ---- Pipeline gantt ----
export interface GanttReviewCheckpoint {
  id: number;
  persona: string;
  created_at: string | null;
  created_ms: number | null;
  chars: number;
}

export interface GanttRow {
  tracked_id: number;
  topic_id: string;
  topic_code?: string;
  title?: string;
  component?: string;
  program?: string;
  stage: string;
  topic_status?: string;
  outcome?: string;
  prerelease_ms: number | null;
  open_ms: number | null;
  close_ms: number | null;
  verdict: {
    fit_score?: number;
    recommendation?: string;
    heavy_lift?: number;
    at_ms?: number | null;
  };
  reviews: GanttReviewCheckpoint[];
}

export interface GanttData {
  now_ms: number;
  rows: GanttRow[];
}

export const GanttApi = {
  load: () => api.get<GanttData>("/tracker/gantt").then((r) => r.data),
};

export interface MatchingSignal {
  identity: { user_id: string; company_id: string } | null;
  resume?: { chars: number; phrases: string[]; source?: string; updated_at?: string };
  company?: {
    mission_chars: number;
    product_chars: number;
    phrases: string[];
    source?: string;
    updated_at?: string;
  };
}

export const CatalogApi = {
  status: () => api.get("/catalog/status").then((r) => r.data),
  signal: () => api.get<MatchingSignal>("/catalog/signal").then((r) => r.data),
  refreshSignal: () => api.post("/catalog/signal/refresh").then((r) => r.data),
  enrichStart: () => api.post("/catalog/enrich/start").then((r) => r.data),
  /** Catalog pull from DSIP. skip_existing=true = Fresh pull (insert-only). */
  refresh: (force = false, skip_existing = false) =>
    api
      .post("/catalog/refresh", {}, { params: { force, skip_existing } })
      .then((r) => r.data),
  topic: (topic_id: string) =>
    api.get<CatalogTopic>(`/catalog/topics/${topic_id}`).then((r) => r.data),
};

// ---- System ----
export const SystemApi = {
  ollama: () => api.get<OllamaStatus>("/system/ollama").then((r) => r.data),
  pull: (name?: string) =>
    api.post("/system/ollama/pull", null, { params: name ? { name } : {} }).then((r) => r.data),
  agents: () => api.get<AgentMeta[]>("/system/agents").then((r) => r.data),
  policy: () =>
    api
      .get<{
        council_min_score: number;
        council_gate_enabled: boolean;
        council_daily_user_cap: number;
        council_daily_company_cap: number;
        can_master_override: boolean;
        can_select_rerank_model?: boolean;
        roles: string[];
      }>("/system/policy")
      .then((r) => r.data),
};

// ---- MASTER curation (global artifact versioning) ----
export type CurationKind = "ocr" | "tags" | "summary" | "objectives" | "program_office";

export interface CurationVersion {
  sha: string;
  source: "scout" | "human";
  author: string;
  note: string;
  model: string;
  created_at: string;
}

export interface CurationKindState {
  kind: CurationKind;
  model: string | null;
  slug?: string | null;
  published_sha: string | null;
  draft_sha: string | null;
  reviewed_sha?: string | null;
  /** reviewed_sha === published_sha */
  ok?: boolean;
  published: Record<string, any> | null;
  draft: Record<string, any> | null;
  versions: CurationVersion[];
  /** False = empty or migrate-only seed (not a real run) — UI must not select it. */
  available?: boolean;
  is_manual?: boolean;
  /** Flat live key TopicDetail reads (response.json / tags.json / …). */
  live?: Record<string, any> | null;
  live_key?: string;
  /** Every model namespace for this kind (examine / compare). */
  models?: CurationKindState[];
  active_model?: string | null;
}

export interface CurationTopicState {
  topic_id: string;
  kinds: Record<CurationKind, CurationKindState>;
}

export interface CurationListItem {
  topic_id: string;
  topic_code?: string;
  title?: string;
  topic_status?: string;
  has_draft: boolean;
  edited: boolean;
  updated_at: string;
  kinds: Record<
    string,
    { versions: number; draft: boolean; edited: boolean; published: boolean; model_count?: number }
  >;
}

export const MasterApi = {
  list: () => api.get<{ model: string; topics: CurationListItem[] }>("/curation/topics").then((r) => r.data),
  get: (id: string) => api.get<CurationTopicState>(`/curation/topics/${id}`).then((r) => r.data),
  generate: (id: string, kind: CurationKind, feedback = "", model?: string) =>
    api
      .post<CurationKindState>(`/curation/topics/${id}/${kind}/generate`, null, {
        params: { feedback, ...(model ? { model } : {}) },
      })
      .then((r) => r.data),
  saveDraft: (id: string, kind: CurationKind, payload: Record<string, any>, note = "", model?: string) =>
    api
      .put<CurationKindState>(`/curation/topics/${id}/${kind}`, payload, {
        params: { note, ...(model ? { model } : {}) },
      })
      .then((r) => r.data),
  publish: (id: string, kind: CurationKind, sha?: string, model?: string) =>
    api
      .post<CurationKindState>(`/curation/topics/${id}/${kind}/publish`, null, {
        params: { ...(sha ? { sha } : {}), ...(model ? { model } : {}) },
      })
      .then((r) => r.data),
  revert: (id: string, kind: CurationKind, sha: string, model?: string) =>
    api
      .post<CurationKindState>(`/curation/topics/${id}/${kind}/revert`, null, {
        params: { sha, ...(model ? { model } : {}) },
      })
      .then((r) => r.data),
  discard: (id: string, kind: CurationKind, model?: string) =>
    api
      .post<CurationKindState>(`/curation/topics/${id}/${kind}/discard`, null, {
        params: model ? { model } : {},
      })
      .then((r) => r.data),
  /** Certify this model namespace OK — does not change live. */
  markOk: (id: string, kind: CurationKind, model?: string, sha?: string) =>
    api
      .post<CurationKindState>(`/curation/topics/${id}/${kind}/ok`, null, {
        params: { ...(model ? { model } : {}), ...(sha ? { sha } : {}) },
      })
      .then((r) => r.data),
};

export interface AuthTokenResponse {
  token: string;
  refresh_token?: string | null;
  id_token?: string | null;
  expires_in?: number | null;
  user: ScoutUser;
}

export interface RegisterBody {
  username: string;
  company_id: string;
  company_name?: string;
  display_name?: string;
  password?: string;
  cage_code: string;
}

export interface RegisterResponse {
  ok: boolean;
  registered: boolean;
  manual_verification_required: boolean;
  verification_status?: string;
  next?: string;
  token?: string;
  user?: ScoutUser;
}

export const AuthApi = {
  status: () => api.get<AuthStatus>("/auth/status").then((r) => r.data),
  login: (username: string, password = "", company_id?: string) =>
    api
      .post<AuthTokenResponse>("/auth/login", { username, password, company_id })
      .then((r) => r.data),
  // Keycloak mode only: exchange a refresh token for a fresh access token.
  refresh: (refresh_token: string) =>
    api.post<AuthTokenResponse>("/auth/refresh", { refresh_token }).then((r) => r.data),
  me: () => api.get<ScoutUser>("/auth/me").then((r) => r.data),
  register: (body: RegisterBody) =>
    api.post<RegisterResponse>("/auth/register", body).then((r) => r.data),
};

export interface ProductProfile {
  id?: string;
  name: string;
  summary?: string;
  prompt?: string;
  keywords?: string[];
}

export const OrgApi = {
  company: () => api.get<OrgCompany>("/org/company").then((r) => r.data),
  saveMission: (text: string) => api.put("/org/company/mission", { text }).then((r) => r.data),
  saveProducts: (text: string) => api.put("/org/company/products", { text }).then((r) => r.data),
  productProfiles: () =>
    api
      .get<{ company_id: string; products: ProductProfile[] }>("/org/company/product-profiles")
      .then((r) => r.data.products),
  saveProductProfiles: (products: ProductProfile[]) =>
    api
      .put<{ ok: boolean; products: ProductProfile[] }>("/org/company/product-profiles", { products })
      .then((r) => r.data.products),
  saveMe: (body: { me?: string; skills?: string[]; display_name?: string }) =>
    api.put("/org/me", body).then((r) => r.data),
  hireEmployee: (
    user_id: string,
    body?: { display_name?: string; skills?: string[]; me?: string }
  ) =>
    api
      .post(`/org/company/employees/${encodeURIComponent(user_id)}`, body || {})
      .then((r) => r.data),
  editEmployee: (
    user_id: string,
    body: { display_name?: string; skills?: string[]; me?: string }
  ) =>
    api
      .put(`/org/company/employees/${encodeURIComponent(user_id)}`, body)
      .then((r) => r.data),
  unhireEmployee: (user_id: string) =>
    api.delete(`/org/company/employees/${encodeURIComponent(user_id)}`).then((r) => r.data),
  employeeResume: (user_id: string) =>
    api
      .get<{
        user_id: string;
        chars: number;
        filename?: string | null;
        resume_sha?: string;
        updated_at?: string;
        text: string;
      }>(`/org/company/employees/${encodeURIComponent(user_id)}/resume`)
      .then((r) => r.data),
  uploadEmployeeResume: (user_id: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return api
      .post<{
        ok: boolean;
        user_id: string;
        chars: number;
        filename?: string | null;
        resume_sha?: string;
      }>(`/org/company/employees/${encodeURIComponent(user_id)}/resume`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data);
  },
  deleteEmployeeResume: (user_id: string) =>
    api
      .delete(`/org/company/employees/${encodeURIComponent(user_id)}/resume`)
      .then((r) => r.data),
  sbirs: () => api.get<{ sbirs: SbirWorkspace[] }>("/org/sbir").then((r) => r.data.sbirs),
  workspace: (topic_id: string) =>
    api.get<SbirWorkspace>(`/org/sbir/${topic_id}`).then((r) => r.data),
  grant: (topic_id: string, meta?: Record<string, string>) =>
    api.post<SbirWorkspace>(`/org/sbir/${topic_id}/grant`, meta || { topic_id }).then((r) => r.data),
  saveShared: (topic_id: string, name: "proposal.md" | "notes.md", text: string, expected_sha?: string) =>
    api.put(`/org/sbir/${topic_id}/shared/${name}`, { text, expected_sha }).then((r) => r.data),
  saveMine: (topic_id: string, name: "draft.md" | "notes.md", text: string) =>
    api.put(`/org/sbir/${topic_id}/mine/${name}`, { text }).then((r) => r.data),
  collab: (topic_id: string) =>
    api.get<CollabReport>(`/org/sbir/${topic_id}/collab`).then((r) => r.data),
  refreshCollab: (topic_id: string, force = false) =>
    api
      .post<CollabReport>(`/org/sbir/${topic_id}/collab/refresh`, {}, { params: { force } })
      .then((r) => r.data),
  promoteCollab: (
    topic_id: string,
    body: { theme?: string; bullets?: string[]; expected_sha?: string }
  ) => api.post(`/org/sbir/${topic_id}/collab/promote`, body).then((r) => r.data),
};

// ---- Admin: storage backup / sync -----------------------------------------
export interface StorageTarget {
  name: string;
  kind: string;
  location: string;
  region?: string;
  reachable: boolean;
  primary?: boolean;
}

export interface SyncDiff {
  source: string;
  dest: string;
  src_total: number;
  dst_total: number;
  to_copy: number;
  in_sync: number;
  only_on_dest: number;
  bytes_to_copy: number;
  sample: string[];
}

export interface SyncJob {
  id: string;
  source: string;
  dest: string;
  prefixes: string[];
  dry_run: boolean;
  actor: string;
  status: string;
  started_at: string;
  finished_at?: string | null;
  planned: number;
  copied: number;
  failed: number;
  in_sync: number;
  src_total: number;
  dst_total: number;
  bytes_to_copy: number;
  errors: string[];
  sample?: string[];
  error?: string;
}

// ---- Admin: deployment metrics / KPIs -------------------------------------
export interface AdminMetrics {
  kpis: {
    tracked: number;
    submitted: number;
    reviewed: number;
    proposals: number;
    proposals_reviewed: number;
    council_runs: number;
    awarded: number;
    not_selected: number;
    win_rate: number;
    direct_to_phase2: number;
    debriefs: number;
  };
  funnel: { stage: string; count: number }[];
  outcomes: { awarded: number; not_selected: number; withdrawn: number; pending: number; decided: number; win_rate: number };
  council: { runs: number; topics: number; go: number; lean: number; nogo: number; unknown: number; go_rate: number; avg_fit: number };
  phases: { phase1: number; phase2: number; direct_to_phase2: number; total: number };
  activity: {
    users: { user_id: string; events: number; last_active: string | null; top_ops: { op: string; count: number }[] }[];
    op_totals: { op: string; count: number }[];
    by_day: { day: string; count: number }[];
    recent: { at: string; user_id: string; op: string; model: string; topic_id: string; company_id: string }[];
    total_events: number;
  };
}

export interface DeploymentUser {
  user_id: string;
  display_name: string;
  email?: string | null;
  enabled: boolean;
  groups: string[];
  in_keycloak: boolean;
  employed: boolean;
  skills: string[];
  sbirs: number;
}

export interface CreateUserBody {
  username: string;
  password: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  group?: string;
  temporary_password?: boolean;
  hire?: boolean;
}

export const AdminApi = {
  targets: () =>
    api
      .get<{ targets: StorageTarget[]; prefixes: string[] }>("/admin/storage/targets")
      .then((r) => r.data),
  diff: (source: string, dest: string, prefix = "") =>
    api
      .get<SyncDiff>("/admin/sync/diff", { params: { source, dest, prefix } })
      .then((r) => r.data),
  run: (body: { source: string; dest: string; prefixes?: string[]; dry_run: boolean }) =>
    api.post<SyncJob>("/admin/sync/run", body).then((r) => r.data),
  jobs: () => api.get<{ jobs: SyncJob[] }>("/admin/sync/jobs").then((r) => r.data.jobs),
  job: (id: string) => api.get<SyncJob>(`/admin/sync/jobs/${encodeURIComponent(id)}`).then((r) => r.data),

  metrics: () => api.get<AdminMetrics>("/admin/metrics").then((r) => r.data),
  users: () =>
    api
      .get<{ company_id: string; keycloak_configured: boolean; keycloak_error: string | null; users: DeploymentUser[] }>(
        "/admin/users",
      )
      .then((r) => r.data),
  groups: () =>
    api
      .get<{ configured: boolean; groups: { id: string; name: string }[] }>("/admin/keycloak/groups")
      .then((r) => r.data),
  createUser: (body: CreateUserBody) =>
    api.post<{ id: string; username: string; created: boolean; group?: string; hired_into?: string }>("/admin/users", body).then((r) => r.data),
};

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
