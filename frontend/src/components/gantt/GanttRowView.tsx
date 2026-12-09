import { Link } from "react-router-dom";
import { textMeta, topicTitleCls } from "../../ui";
import type { GanttRow } from "../../api";
import { PERSONA_COLORS, STAGE_COLORS, fmtDate, markerPct, span } from "./helpers";

export default function GanttRowView({
  row,
  minMs,
  maxMs,
  nowPct,
}: {
  row: GanttRow;
  minMs: number;
  maxMs: number;
  nowPct: number | null;
}) {
  const preOpen = span(row.prerelease_ms, row.open_ms, minMs, maxMs);
  const openClose = span(row.open_ms, row.close_ms, minMs, maxMs);
  // If we only know one of open/close, still draw a hair-line so the row isn't blank
  const singleOpen = markerPct(row.open_ms, minMs, maxMs);
  const singleClose = markerPct(row.close_ms, minMs, maxMs);

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "220px 1fr 90px",
        alignItems: "center",
        gap: 12,
        padding: "8px 0",
        borderTop: "1px solid var(--panel-2)",
      }}
    >
      <div style={{ minWidth: 0 }}>
        <Link
          to={`/topic/${row.topic_id}`}
          className={topicTitleCls}
          style={{
            display: "block",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontSize: 13,
          }}
          title={row.title || row.topic_code}
        >
          {row.topic_code || row.topic_id}
        </Link>
        <div className={textMeta} style={{ fontSize: 11 }}>
          {row.component || "—"} · <StageBadge stage={row.stage} />
        </div>
      </div>

      <div
        style={{
          position: "relative",
          height: 26,
          background: "var(--panel-2)",
          borderRadius: 6,
        }}
      >
        {nowPct != null && (
          <div
            title="Today"
            style={{
              position: "absolute",
              top: -2,
              bottom: -2,
              left: `${nowPct}%`,
              width: 1,
              background: "var(--ember)",
              opacity: 0.7,
            }}
          />
        )}
        {preOpen && (
          <div
            title={`Pre-release: ${fmtDate(row.prerelease_ms)} → ${fmtDate(row.open_ms)}`}
            style={{
              position: "absolute",
              top: 6,
              bottom: 6,
              left: `${preOpen.leftPct}%`,
              width: `${preOpen.widthPct}%`,
              background: "rgba(138, 123, 255, 0.35)",
              border: "1px dashed rgba(138, 123, 255, 0.7)",
              borderRadius: 4,
            }}
          />
        )}
        {openClose ? (
          <div
            title={`Open: ${fmtDate(row.open_ms)} → ${fmtDate(row.close_ms)}`}
            style={{
              position: "absolute",
              top: 3,
              bottom: 3,
              left: `${openClose.leftPct}%`,
              width: `${openClose.widthPct}%`,
              background: STAGE_COLORS[row.stage] || "rgba(255, 122, 26, 0.5)",
              borderRadius: 4,
              boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.05)",
            }}
          />
        ) : singleOpen != null ? (
          <div
            title={`Opens ${fmtDate(row.open_ms)}`}
            style={{
              position: "absolute",
              top: 3,
              bottom: 3,
              left: `${singleOpen}%`,
              width: 3,
              background: STAGE_COLORS[row.stage] || "rgba(255, 122, 26, 0.6)",
              borderRadius: 2,
            }}
          />
        ) : null}
        {singleClose != null && openClose && (
          <div
            title={`Closes ${fmtDate(row.close_ms)}`}
            style={{
              position: "absolute",
              top: -3,
              bottom: -3,
              left: `${singleClose}%`,
              width: 2,
              background: "var(--red)",
            }}
          />
        )}
        {row.reviews.map((rv) => {
          const pct = markerPct(rv.created_ms, minMs, maxMs);
          if (pct == null) return null;
          return (
            <div
              key={rv.id}
              title={`${rv.persona} review · ${rv.created_at ? new Date(rv.created_at).toLocaleString() : ""}`}
              style={{
                position: "absolute",
                top: "50%",
                left: `${pct}%`,
                transform: "translate(-50%, -50%)",
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: PERSONA_COLORS[rv.persona] || "#aaa",
                border: "2px solid var(--panel)",
              }}
            />
          );
        })}
        {row.verdict?.at_ms && (
          <div
            title={`Council: ${row.verdict.recommendation || "—"} · fit ${row.verdict.fit_score ?? "—"}`}
            style={{
              position: "absolute",
              top: 0,
              left: `${markerPct(row.verdict.at_ms, minMs, maxMs)}%`,
              transform: "translateX(-50%)",
              width: 0,
              height: 0,
              borderLeft: "6px solid transparent",
              borderRight: "6px solid transparent",
              borderTop: "8px solid var(--ember)",
            }}
          />
        )}
      </div>

      <div className={textMeta} style={{ fontSize: 11, textAlign: "right" }}>
        {row.close_ms ? (
          <span title={new Date(row.close_ms).toLocaleString()}>
            close {fmtDate(row.close_ms)}
          </span>
        ) : (
          <span>no close date</span>
        )}
      </div>
    </div>
  );
}

function StageBadge({ stage }: { stage: string }) {
  return (
    <span
      style={{
        display: "inline-block",
        width: 8,
        height: 8,
        borderRadius: 2,
        marginRight: 4,
        background: STAGE_COLORS[stage] || "var(--muted)",
        verticalAlign: "middle",
      }}
    />
  );
}
