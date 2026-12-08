import { api } from "./client";
import type { Debrief } from "../types";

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
