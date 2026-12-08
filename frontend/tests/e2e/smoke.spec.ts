import { test, expect } from "./fixtures";

/** Every primary route renders the app shell without crashing. */
const ROUTES = [
  { path: "", nav: "Topics" },
  { path: "tracker", nav: "Pipeline" },
  { path: "analysis", nav: "Council" },
  { path: "proposals", nav: "Proposals" },
  { path: "desk", nav: "Team room" },
  { path: "debriefs", nav: "Debriefs" },
  { path: "org", nav: "Company" },
  { path: "master", nav: "Master" },
  { path: "admin", nav: "Deployment" },
  { path: "profile", nav: null },
  { path: "settings", nav: null },
];

for (const { path, nav } of ROUTES) {
  test(`route /${path || "(inbox)"} renders without crashing`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto(path, { waitUntil: "domcontentloaded" });

    // Shell is up and we're not stuck on the loading splash.
    await expect(page.getByText("SCOUT", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Loading SCOUT…")).toHaveCount(0);

    // The sidebar nav link for this route is present (owner sees all of them).
    if (nav) await expect(page.getByRole("link", { name: nav, exact: false }).first()).toBeVisible();

    // Main content painted something.
    await expect(page.locator("main")).not.toBeEmpty();

    expect(errors, `uncaught errors on /${path}: ${errors.join(" | ")}`).toHaveLength(0);
  });
}
