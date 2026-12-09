const OWNER_COLORS: Record<string, string> = {
  pm: "#8a7bff",
  swe: "#5aa9ff",
  se: "#5aa9ff",
  rf_engineer: "#ff7a1a",
  ml_engineer: "#ff9c48",
  hw_engineer: "#ff7a1a",
  systems: "#8a7bff",
  qa: "#35d07f",
  ops: "#35d07f",
  test: "#35d07f",
};

export function ownerColor(role?: string) {
  if (!role) return "var(--muted)";
  return OWNER_COLORS[role] || "#c9c1ff";
}
