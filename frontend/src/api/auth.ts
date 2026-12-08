import { api } from "./client";
import type { AuthStatus, ScoutUser } from "../types";

export interface AuthTokenResponse {
  token: string;
  refresh_token?: string | null;
  id_token?: string | null;
  expires_in?: number | null;
  user: ScoutUser;
}

export interface RegisterBody {
  username: string;
  company_id: string;
  company_name?: string;
  display_name?: string;
  password?: string;
  cage_code: string;
}

export interface RegisterResponse {
  ok: boolean;
  registered: boolean;
  manual_verification_required: boolean;
  verification_status?: string;
  next?: string;
  token?: string;
  user?: ScoutUser;
}

export const AuthApi = {
  status: () => api.get<AuthStatus>("/auth/status").then((r) => r.data),
  login: (username: string, password = "", company_id?: string) =>
    api
      .post<AuthTokenResponse>("/auth/login", { username, password, company_id })
      .then((r) => r.data),
  // Keycloak mode only: exchange a refresh token for a fresh access token.
  refresh: (refresh_token: string) =>
    api.post<AuthTokenResponse>("/auth/refresh", { refresh_token }).then((r) => r.data),
  me: () => api.get<ScoutUser>("/auth/me").then((r) => r.data),
  register: (body: RegisterBody) =>
    api.post<RegisterResponse>("/auth/register", body).then((r) => r.data),
};
