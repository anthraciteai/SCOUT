import { test, expect } from "./fixtures";

/** ken is an owner (super_admin), so the full deployment console renders. */
test.describe("Deployment admin", () => {
  test("shows live metrics, users, and storage sections", async ({ page }) => {
    await page.goto("admin", { waitUntil: "domcontentloaded" });

    await expect(page.getByRole("heading", { name: "Deployment admin" })).toBeVisible();
    await expect(page.getByText(/Live metrics for this deployment/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: /Users & access/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Storage & backup/i })).toBeVisible();
  });
});
