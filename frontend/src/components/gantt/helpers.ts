import type { GanttRow } from "../../api";

/** Color map for persona checkpoint dots — matches PastReviews.tsx. */
export const PERSONA_COLORS: Record<string, string> = {
  technical: "#5aa9ff",
  military: "#ff7a1a",
  researcher: "#8a7bff",
};

export const STAGE_COLORS: Record<string, string> = {
  watching: "rgba(138, 123, 255, 0.35)",
  drafting: "rgba(255, 122, 26, 0.55)",
  submitted: "rgba(53, 208, 127, 0.55)",
  awarded: "rgba(53, 208, 127, 0.85)",
  not_selected: "rgba(255, 93, 93, 0.55)",
  withdrawn: "rgba(160, 160, 160, 0.45)",
};

export function fmtDate(ms?: number | null) {
  if (!ms) return "—";
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "2-digit",
  });
}

/** Fit `bar` into [minMs, maxMs] and return {leftPct, widthPct}. */
export function span(start: number | null, end: number | null, minMs: number, maxMs: number) {
  if (!start || !end || end <= start) return null;
  const clip0 = Math.max(start, minMs);
  const clip1 = Math.min(end, maxMs);
  if (clip1 <= clip0) return null;
  const total = maxMs - minMs;
  return {
    leftPct: ((clip0 - minMs) / total) * 100,
    widthPct: ((clip1 - clip0) / total) * 100,
  };
}

/** Marker (single point) percentage across the window. */
export function markerPct(at: number | null | undefined, minMs: number, maxMs: number) {
  if (!at || at < minMs || at > maxMs) return null;
  return ((at - minMs) / (maxMs - minMs)) * 100;
}

/** Build a shared [minMs, maxMs] window across every row so the axis is fair.
 * We include prerelease..close plus a small pad, and always include `now`. */
export function computeWindow(rows: GanttRow[], now: number) {
  const stamps: number[] = [now];
  for (const r of rows) {
    for (const t of [r.prerelease_ms, r.open_ms, r.close_ms]) {
      if (t) stamps.push(t);
    }
    for (const rv of r.reviews) {
      if (rv.created_ms) stamps.push(rv.created_ms);
    }
    if (r.verdict?.at_ms) stamps.push(r.verdict.at_ms);
  }
  if (stamps.length < 2) {
    // No dates known — show ±30 days around now so the chart isn't empty.
    return { minMs: now - 30 * 86400000, maxMs: now + 30 * 86400000 };
  }
  const raw_min = Math.min(...stamps);
  const raw_max = Math.max(...stamps);
  const pad = Math.max((raw_max - raw_min) * 0.05, 3 * 86400000);
  return { minMs: raw_min - pad, maxMs: raw_max + pad };
}

/** Emit vertical grid ticks at month boundaries. */
export function monthTicks(minMs: number, maxMs: number) {
  const ticks: { at: number; label: string }[] = [];
  const start = new Date(minMs);
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  for (let t = start.getTime(); t < maxMs; ) {
    if (t >= minMs) {
      ticks.push({
        at: t,
        label: new Date(t).toLocaleDateString(undefined, {
          month: "short",
          year: "2-digit",
        }),
      });
    }
    const d = new Date(t);
    d.setMonth(d.getMonth() + 1);
    t = d.getTime();
  }
  return ticks;
}
