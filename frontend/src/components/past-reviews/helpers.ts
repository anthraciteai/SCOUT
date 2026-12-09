import type { ReviewPersona } from "../../api";

// One color per persona so past reviews are visually scannable in the list.
export const PERSONA_COLORS: Record<ReviewPersona, string> = {
  technical: "#ff7a1a", // ember — engineering
  military: "#a3a9b4", // steel — mission / BD
  researcher: "#35d07f", // green — academic rigor
};

export const PERSONA_ORDER: ReviewPersona[] = ["technical", "military", "researcher"];

export function parseScore(body: string): number | null {
  // Personas end with a line "SCORE: <0-100>". Grab the last one so a mid-stream
  // "score" mention doesn't fool the parser.
  const matches = [...(body || "").matchAll(/^\s*SCORE:\s*(\d{1,3})/gim)];
  if (!matches.length) return null;
  const raw = Number(matches[matches.length - 1][1]);
  if (!Number.isFinite(raw)) return null;
  return Math.max(0, Math.min(100, raw));
}

export function scoreColor(n: number | null): string {
  if (n == null) return "#3a3a44";
  if (n >= 75) return "#ff7a1a";
  if (n >= 60) return "#35d07f";
  if (n >= 40) return "#8a7bff";
  return "#3a3a44";
}

export function timeAgo(iso: string): string {
  const d = new Date(iso);
  const secs = (Date.now() - d.getTime()) / 1000;
  if (secs < 60) return `${Math.round(secs)}s ago`;
  if (secs < 3600) return `${Math.round(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.round(secs / 3600)}h ago`;
  return d.toLocaleDateString();
}
