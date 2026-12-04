/** Public URL prefix — Vite `base`, ALB path, and React Router basename. */
export const SCOUT_PUBLIC_PREFIX = "/Scout";

/** Always `/Scout` — nested routes must share this prefix with asset URLs. */
export function routerBasename(): string {
  return SCOUT_PUBLIC_PREFIX;
}

/** Axios / stream base: `/Scout/api`. */
export function apiBaseUrl(): string {
  return `${SCOUT_PUBLIC_PREFIX}/api`;
}
