import { api } from "./client";

// ---- Reference past proposals (token-cheap "Addressed before?") ----
export interface PastProposalRow {
  id: number;
  title: string;
  filename?: string | null;
  topic_code?: string | null;
  source: string; // upload | scout
  chars: number;
  chunk_count: number;
  embedded: boolean;
  embed_model: string;
  created_at: string;
}

export interface PastMatch {
  proposal_id: number;
  title: string;
  topic_code?: string | null;
  source: string;
  heading: string;
  excerpt: string;
  score: number;
}

export interface PastMatchResult {
  query: string;
  results: PastMatch[];
  indexed: number;
}

export const PastProposalsApi = {
  list: () => api.get<PastProposalRow[]>("/proposals/past").then((r) => r.data),
  upload: (file: File, meta: { title?: string; topic_code?: string } = {}) => {
    const fd = new FormData();
    fd.append("file", file);
    if (meta.title) fd.append("title", meta.title);
    if (meta.topic_code) fd.append("topic_code", meta.topic_code);
    return api
      .post<PastProposalRow>("/proposals/past", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data);
  },
  remove: (id: number) => api.delete(`/proposals/past/${id}`).then((r) => r.data),
  indexExisting: () =>
    api
      .post<{ imported: number; skipped: number }>("/proposals/past/index-existing")
      .then((r) => r.data),
  match: (query: string, topic_id?: string, k = 3) =>
    api
      .post<PastMatchResult>("/proposals/past/match", { query, topic_id, k })
      .then((r) => r.data),
};
