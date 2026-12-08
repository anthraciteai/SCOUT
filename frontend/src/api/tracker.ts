import { api } from "./client";
import type { TrackedTopic } from "../types";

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
