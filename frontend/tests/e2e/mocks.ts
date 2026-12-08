import type { Page, Route } from "@playwright/test";

/** A deterministic Fit result with one meets / one partial / one gap. */
export const FIT_FIXTURE = {
  topic_id: "mock",
  overall_fit: 58,
  recommendation: "LEAN GO",
  summary: "Mocked fit for E2E.",
  requirements: [
    {
      need: "Edge inference on a companion computer",
      status: "meets",
      evidence: "Jetson Orin deployments in the résumé.",
      matched_capability: "On-device ML on Jetson",
    },
    {
      need: "Operate in a contested RF environment",
      status: "partial",
      evidence: "Some DDIL exposure, not RF-specific.",
      matched_capability: "DDIL store-and-forward",
    },
    {
      need: "Formal verification of the safety case",
      status: "gap",
      evidence: "",
      matched_capability: "",
    },
  ],
  strengths: ["On-device ML", "DDIL"],
  gaps: ["Formal verification"],
};

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/**
 * Mock the expensive / non-deterministic LLM endpoints so Write-tab flows are
 * fast and repeatable. Everything else still hits the live backend.
 */
export async function mockLlm(page: Page) {
  // Cached fit (GET) + scoring (POST) both return the fixture.
  await page.route("**/api/topics/*/fit", (route) => json(route, FIT_FIXTURE));
  // The reconnect poll — report nothing running so the UI doesn't spin.
  await page.route("**/api/topics/*/fit/status", (route) =>
    json(route, { state: "idle", result: null }),
  );

  // Per-requirement coach: recommend (no answer) vs judge (with answer).
  await page.route("**/api/proposals/coach", async (route) => {
    const post = route.request().postDataJSON?.() ?? {};
    const hasAnswer = Boolean((post.user_answer || "").trim());
    if (!hasAnswer) {
      return json(route, {
        sufficient: false,
        verdict: "Starting point from your experience.",
        missing: [],
        suggestion:
          "Our Jetson Orin edge stack already runs on-device inference; we will extend it to the RF-contested case in Phase I.",
        grounded: true,
        is_true_gap: false,
        confidence: 0.0,
      });
    }
    return json(route, {
      sufficient: false,
      verdict: "Close, but it needs a concrete test to prove the RF claim.",
      missing: ["A measurable RF-contested test and pass/fail criteria"],
      suggestion:
        "Add a Phase I bench test characterizing link degradation vs range, with store-and-forward recovery targets.",
      grounded: true,
      is_true_gap: false,
      confidence: 0.72,
    });
  });
}
