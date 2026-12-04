import axios from "axios";
import { apiBaseUrl } from "../lib/basePath";

const baseURL = apiBaseUrl();

/**
 * Shared HTTP client for the UI.
 *
 * Prefer `api` (axios) for JSON. Only `streamPost` may use browser fetch, and
 * only for token-stream endpoints — it still attaches the same Bearer token.
 * Do not call `fetch` or hard-code absolute backends from pages/components.
 *
 * Base is `/api` locally and `/Scout/api` when the app is served at
 * https://anthracite.ai/Scout (see `lib/basePath.ts`).
 */
export const api = axios.create({
  baseURL,
  timeout: 1_800_000, // LLM calls can be slow (20b council on a GPU card)
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem("scout_token");
  if (t) {
    cfg.headers = cfg.headers || {};
    cfg.headers.Authorization = `Bearer ${t}`;
  }
  return cfg;
});

// Keycloak access tokens are short-lived. On a 401, try one silent refresh with
// the stored refresh token, then replay the original request. In dev (stub
// tokens, no refresh token) this is a no-op.
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const cfg = error.config || {};
    const status = error.response?.status;
    const refresh = localStorage.getItem("scout_refresh");
    const isRefreshCall = (cfg.url || "").includes("/auth/refresh");
    if (status === 401 && refresh && !cfg._retry && !isRefreshCall) {
      cfg._retry = true;
      try {
        const r = await api.post("/auth/refresh", { refresh_token: refresh });
        const next = r.data as { token: string; refresh_token?: string };
        localStorage.setItem("scout_token", next.token);
        if (next.refresh_token) localStorage.setItem("scout_refresh", next.refresh_token);
        cfg.headers = cfg.headers || {};
        cfg.headers.Authorization = `Bearer ${next.token}`;
        return api(cfg);
      } catch {
        localStorage.removeItem("scout_token");
        localStorage.removeItem("scout_refresh");
      }
    }
    return Promise.reject(error);
  }
);

export const API_BASE = baseURL;

function authHeaders(): HeadersInit {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const t = localStorage.getItem("scout_token");
  if (t) headers.Authorization = `Bearer ${t}`;
  return headers;
}

/** Browser token streams only. Path is under the axios baseURL (e.g. `/matches/...`). */
export async function streamPost(
  path: string,
  body: unknown | undefined,
  onChunk: (text: string) => void,
  signal?: AbortSignal
): Promise<void> {
  const url = `${baseURL.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: authHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (!resp.ok || !resp.body) {
    const detail = await resp.text().catch(() => "");
    throw new Error(detail || `Stream failed: ${resp.status}`);
  }
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    onChunk(decoder.decode(value, { stream: true }));
  }
}
