import { test, expect } from "./fixtures";
import type { Route } from "@playwright/test";

const json = (route: Route, body: unknown) =>
  route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

const COMPANY = {
  company_id: "anthracite",
  company_name: "Anthracite",
  mission: "On-prem SBIR/STTR capture for DoD unmanned aviation.",
  employees: [],
  groups: [],
  sbirs: [],
  verification_status: "verified",
  cage_code: "ABCDE",
};

const PRODUCTS = ["VEIN", "CANARI", "DAVY", "SCOUT"].map((name) => ({
  id: name.toLowerCase(),
  name,
  summary: `${name} summary`,
  prompt: `${name} build prompt`,
  keywords: ["x", "y"],
}));

test.describe("Company (Org)", () => {
  test.beforeEach(async ({ page }) => {
    // The org load() is Promise.all([company, sbirs, productProfiles]) — all
    // S3-heavy. Mock them so the page is deterministic; we're testing the UI.
    await page.route("**/api/org/company", (r) => json(r, COMPANY));
    await page.route("**/api/org/sbir", (r) => json(r, { sbirs: [] }));
    await page.route("**/api/org/company/product-profiles", (r) =>
      json(r, { company_id: "anthracite", products: PRODUCTS }),
    );
  });

  test("shows mission + the seeded product build-prompts", async ({ page }) => {
    await page.goto("org", { waitUntil: "domcontentloaded" });

    await expect(page.getByText("Loading org…")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Mission" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save mission" })).toBeVisible();

    // The four products render as editable name fields.
    const names = page.getByPlaceholder("Product name (e.g. VEIN)");
    await expect(names).toHaveCount(4);
    const values = await names.evaluateAll((els) =>
      els.map((e) => (e as HTMLInputElement).value),
    );
    for (const name of ["VEIN", "CANARI", "DAVY", "SCOUT"]) {
      expect(values).toContain(name);
    }
  });
});
