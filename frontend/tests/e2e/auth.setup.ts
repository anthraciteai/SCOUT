import { test as setup, expect } from "@playwright/test";

const AUTH_STATE = "tests/e2e/.auth/state.json";

/**
 * Log in once as `ken` (an owner → super_admin) and persist the token so the
 * rest of the suite starts authenticated. We talk straight to the API, then
 * seed the token into localStorage via storageState.
 */
setup("authenticate as ken", async ({ page, request, baseURL }) => {
  const apiBase = new URL("api/auth/login", baseURL).toString();
  const res = await request.post(apiBase, {
    data: { username: "ken", password: "ken" },
    headers: { "Content-Type": "application/json" },
  });
  expect(res.ok(), `login failed (${res.status()}) — is the stack up?`).toBeTruthy();
  const body = await res.json();
  const token: string = body.token;
  expect(token, "no token returned from /auth/login").toBeTruthy();

  // Seed the token the way the app stores it, then snapshot storage state.
  const origin = new URL(baseURL!).origin;
  await page.goto(baseURL!);
  await page.evaluate((t) => localStorage.setItem("scout_token", t), token);
  await page.context().storageState({ path: AUTH_STATE });
  expect(origin).toContain("http");
});
