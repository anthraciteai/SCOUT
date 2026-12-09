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
