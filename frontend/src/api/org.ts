import { api } from "./client";
import type { CollabReport, OrgCompany, SbirWorkspace } from "../types";

export interface ProductProfile {
  id?: string;
  name: string;
  summary?: string;
  prompt?: string;
  keywords?: string[];
  enabled?: boolean;
}

export interface CompanyUsage {
  month: string;
  company_id: string;
  council_runs: number;
  usd: number;
  usd_by_op: Record<string, number>;
  tokens: Record<string, { calls: number; input: number; output: number; usd: number }>;
  plan: { plan: string; council_monthly: number; max_product_agents_per_run: number; max_products: number };
}

export const OrgApi = {
  company: () => api.get<OrgCompany>("/org/company").then((r) => r.data),
  saveMission: (text: string) => api.put("/org/company/mission", { text }).then((r) => r.data),
  saveProducts: (text: string) => api.put("/org/company/products", { text }).then((r) => r.data),
  productProfiles: () =>
    api
      .get<{ company_id: string; products: ProductProfile[] }>("/org/company/product-profiles")
      .then((r) => r.data.products),
  usage: () => api.get<CompanyUsage>("/org/company/usage").then((r) => r.data),
  saveProductProfiles: (products: ProductProfile[]) =>
    api
      .put<{ ok: boolean; products: ProductProfile[] }>("/org/company/product-profiles", { products })
      .then((r) => r.data.products),
  saveMe: (body: { me?: string; skills?: string[]; display_name?: string }) =>
    api.put("/org/me", body).then((r) => r.data),
  hireEmployee: (
    user_id: string,
    body?: { display_name?: string; skills?: string[]; me?: string }
  ) =>
    api
      .post(`/org/company/employees/${encodeURIComponent(user_id)}`, body || {})
      .then((r) => r.data),
  editEmployee: (
    user_id: string,
    body: { display_name?: string; skills?: string[]; me?: string }
  ) =>
    api
      .put(`/org/company/employees/${encodeURIComponent(user_id)}`, body)
      .then((r) => r.data),
  unhireEmployee: (user_id: string) =>
    api.delete(`/org/company/employees/${encodeURIComponent(user_id)}`).then((r) => r.data),
  employeeResume: (user_id: string) =>
    api
      .get<{
        user_id: string;
        chars: number;
        filename?: string | null;
        resume_sha?: string;
        updated_at?: string;
        text: string;
      }>(`/org/company/employees/${encodeURIComponent(user_id)}/resume`)
      .then((r) => r.data),
  uploadEmployeeResume: (user_id: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return api
      .post<{
        ok: boolean;
        user_id: string;
        chars: number;
        filename?: string | null;
        resume_sha?: string;
      }>(`/org/company/employees/${encodeURIComponent(user_id)}/resume`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data);
  },
  deleteEmployeeResume: (user_id: string) =>
    api
      .delete(`/org/company/employees/${encodeURIComponent(user_id)}/resume`)
      .then((r) => r.data),
  sbirs: () => api.get<{ sbirs: SbirWorkspace[] }>("/org/sbir").then((r) => r.data.sbirs),
  workspace: (topic_id: string) =>
    api.get<SbirWorkspace>(`/org/sbir/${topic_id}`).then((r) => r.data),
  grant: (topic_id: string, meta?: Record<string, string>) =>
    api.post<SbirWorkspace>(`/org/sbir/${topic_id}/grant`, meta || { topic_id }).then((r) => r.data),
  saveShared: (topic_id: string, name: "proposal.md" | "notes.md", text: string, expected_sha?: string) =>
    api.put(`/org/sbir/${topic_id}/shared/${name}`, { text, expected_sha }).then((r) => r.data),
  saveMine: (topic_id: string, name: "draft.md" | "notes.md", text: string) =>
    api.put(`/org/sbir/${topic_id}/mine/${name}`, { text }).then((r) => r.data),
  collab: (topic_id: string) =>
    api.get<CollabReport>(`/org/sbir/${topic_id}/collab`).then((r) => r.data),
  refreshCollab: (topic_id: string, force = false) =>
    api
      .post<CollabReport>(`/org/sbir/${topic_id}/collab/refresh`, {}, { params: { force } })
      .then((r) => r.data),
  promoteCollab: (
    topic_id: string,
    body: { theme?: string; bullets?: string[]; expected_sha?: string }
  ) => api.post(`/org/sbir/${topic_id}/collab/promote`, body).then((r) => r.data),
};
