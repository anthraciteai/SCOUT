import { test as base, expect } from "@playwright/test";
import type { Route } from "@playwright/test";

/**
 * Shared test fixture.
 *
 * The app re-runs its auth bootstrap (`/auth/status` + `/auth/me`) on every
 * navigation, and those read the S3-backed vault — slow and a source of
 * flakiness under load. We mock ONLY that bootstrap (fast + deterministic, as
 * owner `ken` → super_admin) so the shell always renders; every other endpoint
 * still hits the live backend with real data.
 */
const USER = {
  user_id: "ken",
  display_name: "Ken",
  company_id: "anthracite",
  roles: ["capture", "super_admin"],
  groups: ["anthracite"],
  in_company: true,
};

const STATUS = {
  auth_disabled: true,
  default_company: "anthracite",
  keycloak_url: "",
  keycloak_realm: "scout",
  keycloak_client_id: "scout-frontend",
  users: [{ user_id: "ken", display_name: "Ken" }],
};

const json = (route: Route, body: unknown) =>
  route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route("**/api/auth/status", (r) => json(r, STATUS));
    await page.route("**/api/auth/me", (r) => json(r, USER));
    await page.route("**/api/auth/login", (r) => json(r, { token: "e2e-token", user: USER }));
    await use(page);
  },
});

export { expect };
