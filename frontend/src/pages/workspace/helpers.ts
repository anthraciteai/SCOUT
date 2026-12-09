export type WorkspaceTab = "pdf" | "summary" | "reader" | "fit" | "write" | "source";

export { recClass } from "../../lib/commons/verdict";

export function fitClass(n: number) {
  if (n >= 70) return "green";
  if (n >= 45) return "yellow";
  return "muted";
}

/** Bar/accent tone for a fit score — like fitClass but low scores read red. */
export function fitBarTone(n: number): "green" | "amber" | "red" {
  if (n >= 70) return "green";
  if (n >= 45) return "amber";
  return "red";
}

/** True when two strings are the same once whitespace/case are normalized. */
export function sameText(a?: string, b?: string): boolean {
  const n = (s?: string) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();
  return !!a && n(a) === n(b);
}
