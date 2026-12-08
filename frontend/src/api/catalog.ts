import { api } from "./client";
import type { CatalogTopic } from "../types";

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
