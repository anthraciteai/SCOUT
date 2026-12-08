import { test, expect } from "./fixtures";
import { mockLlm } from "./mocks";

const TOPIC = process.env.SCOUT_E2E_TOPIC || "285351e69db346c3a943f1ee022295f2_86719";

test.describe("Workspace — guided drafting coach", () => {
  test.beforeEach(async ({ page }) => {
    await mockLlm(page);
  });

  test("deficiency cards drive suggest → check → add, plus initial draft", async ({ page }) => {
    await page.goto(`work/${TOPIC}`, { waitUntil: "domcontentloaded" });

    // Open the Write tab.
    await page.getByRole("button", { name: "Write", exact: true }).first().click();

    // Mocked Fit yields one partial + one gap (the "meets" one is a strength).
    await expect(page.getByRole("heading", { name: "Address each requirement" })).toBeVisible();
    await expect(page.getByText("Operate in a contested RF environment")).toBeVisible();
    await expect(page.getByText("Formal verification of the safety case")).toBeVisible();

    // Make initial draft (draft is empty) assembles a Volume 2 with placeholders.
    const draft = page.getByPlaceholder(/After the huddle/i);
    await page.getByRole("button", { name: /Make initial draft/i }).click();
    await expect(draft).toHaveValue(/Technical Volume \(Volume 2\)/);
    await expect(draft).toHaveValue(/\[ADDRESS\]/);

    // First card: suggest from experience fills the answer box + shows a suggestion.
    const firstAnswer = page.getByPlaceholder(/How do you address this/i).first();
    await page.getByRole("button", { name: /Suggest from my experience/i }).first().click();
    await expect(page.getByText(/Suggestion/i).first()).toBeVisible();
    await expect(firstAnswer).not.toHaveValue("");

    // Advisory check returns a verdict (never blocks).
    await page.getByRole("button", { name: /Check .* enough/i }).first().click();
    await expect(page.getByText("Needs more").first()).toBeVisible();
    await expect(page.getByText(/confidence 72%/i)).toBeVisible();

    // Add to draft folds the answer in and marks the card.
    await page.getByRole("button", { name: /^Add to draft$/ }).first().click();
    await expect(page.getByText(/· added/).first()).toBeVisible();
    await expect(draft).toHaveValue(/extend it to the RF-contested case|bench test characterizing/);
  });

  test("tabs switch and expose the drafting surface", async ({ page }) => {
    await page.goto(`work/${TOPIC}`, { waitUntil: "domcontentloaded" });
    for (const name of ["Summary", "Fit vs you", "Write"]) {
      await page.getByRole("button", { name, exact: true }).first().click();
    }
    // The huddle pitch box is the entry to the Write surface.
    await expect(page.getByRole("heading", { name: "Talk through your plan" })).toBeVisible();
  });
});
