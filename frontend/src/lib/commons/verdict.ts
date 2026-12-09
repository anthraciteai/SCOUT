/**
 * Go/no-go verdict helpers. Canonical home for the GO / LEAN GO / LEAN NO-GO /
 * NO-GO branching that was copy-pasted across the Analysis, Topics, Workspace,
 * Tracker and Bid-brief surfaces. Portable (no SCOUT domain).
 */

/** Verdict → pill class name (`green` / `yellow` / `red` / `muted`). */
export function recClass(rec?: string): string {
  const v = (rec || "").toUpperCase();
  if (v === "GO" || v === "LEAN GO") return "green";
  if (v === "LEAN NO-GO") return "yellow";
  if (v === "NO-GO") return "red";
  return "muted";
}

/** Verdict → hex color (used where a raw color, not a pill class, is needed). */
export function recColor(rec?: string): string {
  const v = (rec || "").toUpperCase();
  if (v === "GO") return "#35d07f";
  if (v === "LEAN GO") return "#8fd14f";
  if (v === "LEAN NO-GO") return "#ffc24b";
  if (v === "NO-GO") return "#ff5d5d";
  return "#a3a9b4";
}
