// A verdict word derived from the agent's signal / risk rating.
export const SIGNAL_META: Record<string, { label: string; color: string }> = {
  green: { label: "Strong fit", color: "#35d07f" },
  yellow: { label: "Partial fit", color: "#ffc24b" },
  red: { label: "Weak fit", color: "#e0704f" },
  low: { label: "Low risk", color: "#35d07f" },
  medium: { label: "Some risk", color: "#ffc24b" },
  high: { label: "High risk", color: "#e0704f" },
};

// Per-requirement status → badge label + color.
export const REQ_STATUS: Record<string, { label: string; color: string }> = {
  meets: { label: "Meets", color: "#35d07f" },
  partial: { label: "Partial", color: "#ffc24b" },
  gap: { label: "Gap", color: "#ff5d5d" },
};

// Fields that carry the agent's core reasoning — this is the "why".
export const WHY_KEYS = [
  "quick_take",
  "technical_summary",
  "rationale",
  "lift_rationale",
  "decision_summary",
  "strategic_value",
  "persona_read",
];

// Arrays framed as positives, shown up front.
export const STRENGTH_LABELS: Record<string, string> = {
  objective_matches: "Where it lines up",
  capability_matches: "Capabilities that fit",
  capabilities_in_play: "Capabilities in play",
  reuse_as_is: "Reuse as-is",
  top_strengths: "Top strengths",
  covered_by_you: "Already covered by you",
  suggested_approach: "Suggested approach",
};

// Arrays framed as caveats — tucked into a collapsed section, not alarming.
export const CAVEAT_LABELS: Record<string, string> = {
  gaps: "Gaps to close",
  capability_gaps: "Capability gaps",
  top_risks: "Watch-outs",
  risks: "Watch-outs",
  do_not_fake: "Don’t overclaim",
};

// Scalar prose fields worth a label.
export const PROSE_LABELS: Record<string, string> = {
  customer_need: "Customer need",
  competition_landscape: "Competition",
  transition_path: "Transition path",
  notes: "Notes",
};

// Numeric scores rendered as small chips.
export const SCORE_LABELS: Record<string, string> = {
  confidence: "confidence",
  technical_fit_score: "fit",
  win_probability: "win prob",
  fit_score: "fit",
};
