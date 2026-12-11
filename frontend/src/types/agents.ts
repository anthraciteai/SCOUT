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
  best_product?: string;
  customer_need?: string;
  competition_landscape?: string;
  transition_path?: string;
  win_probability?: number;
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
  /** A product this cached run used was edited or removed since. */
  products_changed?: boolean;
  result?: {
    agents: Record<string, AgentResult>;
    council: CouncilResult;
    model: string;
    products_used?: string[];
    product_scores?: Record<string, number>;
  };
}

export interface AgentRunResponse {
  agent: string;
  result: AgentResult;
  model: string;
  cached?: boolean;
  cached_at?: string;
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

export interface AgentMeta {
  name: string;
  role: string;
  kind?: "product" | "team";
  id?: string;
  enabled?: boolean;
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
