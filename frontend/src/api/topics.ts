import { api, API_BASE } from "./client";
import type { SearchResponse, Topic } from "../types";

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
