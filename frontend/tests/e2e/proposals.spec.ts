import { test, expect } from "./fixtures";

test.describe("Proposals", () => {
  test("can start a draft and type into the editor", async ({ page }) => {
    await page.goto("proposals", { waitUntil: "domcontentloaded" });

    await expect(page.getByText(/Draft proposals and get live LLM feedback/i)).toBeVisible();
    await page.getByRole("button", { name: /\+ New draft/i }).click();

    const editor = page.getByPlaceholder("Write your proposal here…");
    await expect(editor).toBeVisible();
    await editor.fill("E2E draft body — technical approach and objectives.");
    await expect(editor).toHaveValue(/technical approach and objectives/);
  });
});
