import { row, textMeta } from "../ui";
import type { Topic } from "../types";

export function topicCode(t: Topic) {
  return t.topicCode || t.finalTopicCode || "";
}

export function topicTitle(t: Topic) {
  return t.topicTitle || t.title || "(untitled)";
}

export function statusClass(s?: string) {
  const v = (s || "").toLowerCase();
  if (v.includes("open")) return "green";
  if (v.includes("pre")) return "yellow";
  return "muted";
}

export function fmtDate(ms?: number): string {
  if (!ms || typeof ms !== "number") return "—";
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "—";
  }
}

/** Render the key release + due/close dates for a topic. */
export function TopicDates({ t }: { t: Topic }) {
  const preStart = t.topicPreReleaseStartDate;
  const openStart = t.topicStartDate;
  const close = t.topicEndDate;
  return (
    <div className={row} style={{ gap: 14, flexWrap: "wrap" }}>
      {preStart && (
        <span className={textMeta}>
          <strong>Pre-release:</strong> {fmtDate(preStart)}
        </span>
      )}
      {openStart && (
        <span className={textMeta}>
          <strong>Opens:</strong> {fmtDate(openStart)}
        </span>
      )}
      <span className={textMeta} style={{ color: close ? "var(--text)" : "var(--muted)" }}>
        <strong>Due/Close:</strong> {fmtDate(close)}
      </span>
    </div>
  );
}

export function topicMeta(t: Topic) {
  return {
    topic_code: topicCode(t) || undefined,
    title: t.topicTitle || t.title || undefined,
    component: t.component,
    program: t.program,
    topic_status: t.topicStatus,
    solicitation_title: t.solicitationTitle,
  };
}
