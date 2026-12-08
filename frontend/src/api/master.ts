import { api } from "./client";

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
