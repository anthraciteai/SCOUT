import { api } from "./client";
import type { AgentMeta, OllamaStatus } from "../types";

// ---- System ----
export const SystemApi = {
  ollama: () => api.get<OllamaStatus>("/system/ollama").then((r) => r.data),
  pull: (name?: string) =>
    api.post("/system/ollama/pull", null, { params: name ? { name } : {} }).then((r) => r.data),
  agents: () => api.get<AgentMeta[]>("/system/agents").then((r) => r.data),
  policy: () =>
    api
      .get<{
        council_min_score: number;
        council_gate_enabled: boolean;
        council_daily_user_cap: number;
        council_daily_company_cap: number;
        can_master_override: boolean;
        can_select_rerank_model?: boolean;
        roles: string[];
      }>("/system/policy")
      .then((r) => r.data),
};
