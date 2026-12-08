import { api, API_BASE } from "./client";
import type { ResumeInfo, MeVersionMeta } from "../types";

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
