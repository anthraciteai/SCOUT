import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests for the SCOUT UI.
 *
 * These run against the LIVE stack (frontend + backend) so the real API shapes
 * and data are exercised. Start it first:
 *     docker compose -f docker-compose.winhybrid.yml up -d
 * then:
 *     npm run test:e2e
 *
 * Auth: the `setup` project logs in once (as `ken`, an owner → super_admin) and
 * saves the token to storageState, which every other test reuses. Expensive /
 * non-deterministic LLM endpoints (fit, coach, huddle, reviews) are mocked per
 * spec via page.route so the UI flows stay fast and deterministic.
 */
const BASE = process.env.SCOUT_E2E_BASE || "http://localhost:8080/Scout/";
const AUTH_STATE = "tests/e2e/.auth/state.json";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 1,
  // The suite runs against ONE live backend that does slow S3 vault reads;
  // too many parallel sessions starve it. Keep concurrency modest.
  workers: process.env.CI ? 1 : 3,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 90_000,
  // Live backend reads the S3 vault, so give assertions room before failing.
  expect: { timeout: 20_000 },
  use: {
    baseURL: BASE,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], storageState: AUTH_STATE },
      dependencies: ["setup"],
    },
  ],
});
