import { api } from "./client";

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
