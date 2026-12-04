import type { MatchItem, Topic } from "../types";

export type StatusFilter = "all" | "open" | "prerelease" | "closed";

export interface SbirFilter {
  status: StatusFilter;
  solicitation: string;
  release: string;
  dueAfter: string;
  dueBefore: string;
  openedAfter: string;
  openedBefore: string;
  minScore: string;
  keyword: string;
  program: string;
}

export const EMPTY_FILTER: SbirFilter = {
  status: "all",
  solicitation: "",
  release: "",
  dueAfter: "",
  dueBefore: "",
  openedAfter: "",
  openedBefore: "",
  minScore: "",
  keyword: "",
  program: "",
};

export function releaseLabel(t?: Topic | null): string {
  const n = t?.releaseNumber;
  if (n == null || n === "") return "";
  return String(n);
}

export function filterActive(f: SbirFilter): boolean {
  return (
    f.status !== "all" ||
    Boolean(
      f.solicitation ||
        f.release ||
        f.dueAfter ||
        f.dueBefore ||
        f.openedAfter ||
        f.openedBefore ||
        f.minScore ||
        f.keyword ||
        f.program,
    )
  );
}

function dayStart(iso: string): number {
  return new Date(`${iso}T00:00:00`).getTime();
}

function dayEnd(iso: string): number {
  return new Date(`${iso}T23:59:59`).getTime();
}

function statusPasses(statusRaw: string, f: SbirFilter): boolean {
  const status = statusRaw.toLowerCase();
  if (f.status === "open" && (status.includes("pre") || !status.includes("open"))) return false;
  if (f.status === "prerelease" && !status.includes("pre")) return false;
  if (f.status === "closed") {
    const closed =
      status.includes("close") || status.includes("archiv") || status.includes("inactive");
    if (!closed) return false;
  }
  return true;
}

function keywordHaystack(parts: Array<string | undefined | null>): string {
  return parts.filter(Boolean).join(" ").toLowerCase();
}

function keywordPasses(hay: string, keyword: string): boolean {
  const q = keyword.trim().toLowerCase();
  if (!q) return true;
  return hay.includes(q);
}

function openDatePasses(open: number | undefined, f: SbirFilter): boolean {
  if (f.openedAfter) {
    if (!open || open < dayStart(f.openedAfter)) return false;
  }
  if (f.openedBefore) {
    if (!open || open > dayEnd(f.openedBefore)) return false;
  }
  return true;
}

function dueDatePasses(close: number | undefined, f: SbirFilter): boolean {
  if (f.dueAfter) {
    if (!close || close < dayStart(f.dueAfter)) return false;
  }
  if (f.dueBefore) {
    if (!close || close > dayEnd(f.dueBefore)) return false;
  }
  return true;
}

export function matchPasses(m: MatchItem, f: SbirFilter): boolean {
  const t = m.topic;
  const status = m.topic_status || t?.topicStatus || "";
  if (!statusPasses(status, f)) return false;
  // Solicitation filter value is a cycleName (live from DSIP); fall back to title.
  if (
    f.solicitation &&
    (t?.cycleName || "") !== f.solicitation &&
    (t?.solicitationTitle || "") !== f.solicitation
  ) {
    return false;
  }
  if (f.release && releaseLabel(t) !== f.release) return false;
  if (f.program && (t?.program || m.program || "") !== f.program) return false;
  if (!dueDatePasses(t?.topicEndDate, f)) return false;
  if (!openDatePasses(t?.topicStartDate, f)) return false;
  if (f.minScore) {
    const min = Number(f.minScore);
    if (!Number.isNaN(min) && (m.score ?? 0) < min) return false;
  }
  if (
    !keywordPasses(
      keywordHaystack([
        m.title,
        m.topic_code,
        t?.topicTitle,
        t?.title,
        t?.topicCode,
        t?.finalTopicCode,
        t?.solicitationTitle,
        t?.component,
        m.component,
      ]),
      f.keyword,
    )
  ) {
    return false;
  }
  return true;
}

export function topicPasses(t: Topic, f: SbirFilter, score?: number): boolean {
  if (!statusPasses(t.topicStatus || "", f)) return false;
  if (f.solicitation && (t.solicitationTitle || "") !== f.solicitation) return false;
  if (f.release && releaseLabel(t) !== f.release) return false;
  if (f.program && (t.program || "") !== f.program) return false;
  if (!dueDatePasses(t.topicEndDate, f)) return false;
  if (!openDatePasses(t.topicStartDate, f)) return false;
  if (f.minScore) {
    const min = Number(f.minScore);
    if (!Number.isNaN(min) && (score ?? 0) < min) return false;
  }
  if (
    !keywordPasses(
      keywordHaystack([
        t.topicTitle,
        t.title,
        t.topicCode,
        t.finalTopicCode,
        t.solicitationTitle,
        t.component,
      ]),
      f.keyword,
    )
  ) {
    return false;
  }
  return true;
}

export function applySbirFilter(matches: MatchItem[], f: SbirFilter): MatchItem[] {
  if (!filterActive(f)) return matches;
  return matches.filter((m) => matchPasses(m, f));
}

/**
 * Post-filter for the unified live list: the server already handled keyword,
 * status, solicitation (cycle), release, and program. Only score + open/due
 * dates are applied client-side over the current page of DSIP results.
 */
export function clientPostPasses(t: Topic, f: SbirFilter, score?: number): boolean {
  if (!dueDatePasses(t.topicEndDate, f)) return false;
  if (!openDatePasses(t.topicStartDate, f)) return false;
  if (f.minScore) {
    const min = Number(f.minScore);
    if (!Number.isNaN(min) && (score ?? 0) < min) return false;
  }
  return true;
}

export type SortMode = "match" | "new" | "closing";

/** Sort a cached match list by the chosen mode (client-side, global). */
export function sortMatches(items: MatchItem[], mode: SortMode): MatchItem[] {
  const arr = [...items];
  if (mode === "new") {
    arr.sort((a, b) => (b.topic?.topicStartDate ?? 0) - (a.topic?.topicStartDate ?? 0));
  } else if (mode === "closing") {
    arr.sort((a, b) => {
      const ae = a.topic?.topicEndDate ?? Infinity;
      const be = b.topic?.topicEndDate ?? Infinity;
      return ae - be;
    });
  } else {
    arr.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || String(a.topic_code).localeCompare(String(b.topic_code)));
  }
  return arr;
}

export function solicitationOptions(matches: MatchItem[]): string[] {
  const set = new Set<string>();
  for (const m of matches) {
    const title = m.topic?.solicitationTitle;
    if (title) set.add(title);
  }
  return Array.from(set).sort();
}

export function releaseOptions(matches: MatchItem[], solicitation: string): string[] {
  const set = new Set<string>();
  for (const m of matches) {
    if (solicitation && (m.topic?.solicitationTitle || "") !== solicitation) continue;
    const rel = releaseLabel(m.topic);
    if (rel) set.add(rel);
  }
  return Array.from(set).sort((a, b) => Number(a) - Number(b));
}

/** Map UI status filter → TopicsApi `scope`. */
export function statusToScope(status: StatusFilter): "open" | "openonly" | "prerelease" | "all" {
  if (status === "open") return "openonly";
  if (status === "prerelease") return "prerelease";
  if (status === "closed") return "all";
  return "open";
}
