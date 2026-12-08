import { btn, row, textMeta } from "../../ui";
import type { RerankState } from "./useRerankDialog";

export default function ConfirmFooter({
  d,
  onClose,
  running,
}: {
  d: RerankState;
  onClose: () => void;
  running: boolean;
}) {
  const { mode, employeeId, summary, cacheBusy, cacheHit, cacheWhen, cacheModelLabel, cache, commit } = d;
  return (
    <div style={{ gridColumn: "1 / -1" }}>
      <div
        style={{
          marginTop: 4,
          padding: 10,
          borderRadius: 6,
          background: "rgba(255,122,26,0.08)",
          borderLeft: "4px solid var(--accent)",
          fontSize: 13,
        }}
      >
        <strong>Confirm:</strong> {summary}
      </div>

      {cacheBusy ? (
        <p className={textMeta} style={{ marginTop: 10 }}>
          Checking for a cached ranking with this model…
        </p>
      ) : cacheHit ? (
        <div
          style={{
            marginTop: 10,
            padding: 10,
            borderRadius: 6,
            background: "rgba(53, 208, 127, 0.1)",
            borderLeft: "4px solid #35d07f",
            fontSize: 13,
          }}
        >
          <strong>Cached ranking found</strong> for this resume pack +{" "}
          <strong>{cacheModelLabel}</strong>
          {cacheWhen ? ` · ${cacheWhen}` : ""}
          {cache?.match_count != null ? ` · ${cache.match_count} topics` : ""}. Load it
          instead of spending another LLM pass — or re-rank fresh below.
        </div>
      ) : (
        <p className={textMeta} style={{ marginTop: 10, fontSize: 12 }}>
          No cached ranking for this pack + model
          {cache?.latest_scanned_at
            ? ` (last scan used a different fingerprint${
                cache.latest_llm_model ? `: ${cache.latest_llm_model}` : ""
              })`
            : ""}
          .
        </p>
      )}

      <div className={row} style={{ marginTop: 14, justifyContent: "flex-end", gap: 8 }}>
        <button className={btn({ variant: "ghost" })} onClick={onClose} disabled={running}>
          Cancel
        </button>
        {cacheHit && (
          <button
            className={btn()}
            onClick={() => commit(true)}
            disabled={running || (mode === "employee" && !employeeId)}
          >
            {running ? "Loading…" : "Load cached results"}
          </button>
        )}
        <button
          onClick={() => commit(false)}
          disabled={running || (mode === "employee" && !employeeId)}
          style={{
            background: "var(--accent)",
            color: "#0a0b0d",
            borderColor: "var(--accent)",
          }}
        >
          {running ? "Ranking…" : cacheHit ? "Re-rank fresh" : "Rank now"}
        </button>
      </div>
    </div>
  );
}
