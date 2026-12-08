import type { AnalysisRun, MatchItem, Topic } from "../../types";
import { bucketFor } from "../../components/MatchBreakdown";
import {
  applySbirFilter,
  clientPostPasses,
  sortMatches,
  type SbirFilter,
  type SortMode,
} from "../../lib/sbirFilter";

export const PAGE_SIZE = 10;

export const SORT_BY: Record<SortMode, string> = {
  match: "finalTopicCode,asc",
  new: "topicStartDate,desc",
  closing: "topicEndDate,asc",
};

export function scoreTextCls(n: number) {
  const key = bucketFor(n).key;
  if (key === "strong" || key === "good") return "text-green";
  if (key === "ok") return "text-amber";
  return "text-muted";
}

export function recClass(rec?: string) {
  const v = (rec || "").toUpperCase();
  if (v === "GO" || v === "LEAN GO") return "green";
  if (v === "LEAN NO-GO") return "yellow";
  if (v === "NO-GO") return "red";
  return "muted";
}

/** Most-recent council run per topic, from the (already newest-first) history. */
export function latestByTopicFrom(history: AnalysisRun[]) {
  const latest = new Map<string, AnalysisRun>();
  for (const h of history) if (!latest.has(h.topic_id)) latest.set(h.topic_id, h);
  return latest;
}

export interface PageRowsResult {
  pageRows: { t: Topic; m?: MatchItem }[];
  total: number;
  pages: number;
  pageSafe: number;
}

/**
 * Cache-first paging: the ranked cache already scores the whole open window, so
 * the default list is sorted/filtered/paged client-side. Only the "closed"
 * (DSIP) source is server-paged — those topics aren't in the ranked cache.
 */
export function buildPageRows(opts: {
  useDsip: boolean;
  dsipTopics: Topic[];
  dsipTotal: number;
  allMatches: MatchItem[];
  matchById: Map<string, MatchItem>;
  filters: SbirFilter;
  sort: SortMode;
  page: number;
}): PageRowsResult {
  const { useDsip, dsipTopics, dsipTotal, allMatches, matchById, filters, sort, page } = opts;
  const totalPages = (n: number) => Math.max(1, Math.ceil(n / PAGE_SIZE));
  let pageRows: { t: Topic; m?: MatchItem }[];
  let total: number;
  let pages: number;

  if (useDsip) {
    const items = dsipTopics.filter((t) => clientPostPasses(t, filters, matchById.get(t.topicId)?.score));
    const ordered =
      sort === "match"
        ? [...items].sort(
            (a, b) => (matchById.get(b.topicId)?.score ?? -1) - (matchById.get(a.topicId)?.score ?? -1),
          )
        : items;
    pageRows = ordered.map((t) => ({ t, m: matchById.get(t.topicId) }));
    total = dsipTotal;
    pages = totalPages(total);
  } else {
    const items = sortMatches(applySbirFilter(allMatches, filters), sort);
    total = items.length;
    pages = totalPages(total);
    const ps = Math.min(page, pages - 1);
    pageRows = items
      .slice(ps * PAGE_SIZE, ps * PAGE_SIZE + PAGE_SIZE)
      .map((m) => ({ t: m.topic as Topic, m }))
      .filter((r) => r.t);
  }
  const pageSafe = Math.min(page, pages - 1);
  return { pageRows, total, pages, pageSafe };
}
