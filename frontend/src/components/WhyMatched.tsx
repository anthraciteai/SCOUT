import { btn, card, cx, pill, row, spread, textMeta } from "../ui";
import { useEffect, useRef, useState } from "react";
import { MatchesApi } from "../api";

/**
 * The reason the re-rank (or this open) got back from the model.
 * Keyword tags stay on the card; this is the sentence a person can read.
 */
export default function WhyMatched({
  topicId,
  topicCode,
  reason,
  open,
  onReason,
}: {
  topicId: string;
  topicCode?: string;
  reason?: string | null;
  open: boolean;
  onReason: (text: string) => void;
}) {
  const [text, setText] = useState(reason || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const onReasonRef = useRef(onReason);
  onReasonRef.current = onReason;

  useEffect(() => {
    setText(reason || "");
  }, [reason, topicId]);

  useEffect(() => {
    if (!open || reason) return;
    let cancel = false;
    setBusy(true);
    setError("");
    MatchesApi.reason(topicId)
      .then((res) => {
        if (cancel) return;
        setText(res.llm_reason);
        onReasonRef.current(res.llm_reason);
      })
      .catch((e: any) => {
        if (cancel) return;
        setError(e?.response?.data?.detail || e?.message || "Could not write a reason");
      })
      .finally(() => {
        if (!cancel) setBusy(false);
      });
    return () => {
      cancel = true;
    };
  }, [open, topicId, reason]);

  if (!open) return null;

  const { body, verdict } = splitVerdict(text);

  async function regenerate() {
    setBusy(true);
    setError("");
    try {
      const res = await MatchesApi.reason(topicId, true);
      setText(res.llm_reason);
      onReason(res.llm_reason);
    } catch (e: any) {
      setError(e?.response?.data?.detail || e?.message || "Could not write a reason");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={card}
      style={{
        marginTop: 10,
        background: "var(--panel-2)",
        borderColor: "#e6c07b",
        padding: 12,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className={cx(row, spread)} style={{ marginBottom: 6 }}>
        <strong style={{ fontSize: 13 }}>Why {topicCode || topicId} matched</strong>
        <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={regenerate} disabled={busy}>
          {busy ? "Writing…" : "Rewrite"}
        </button>
      </div>
      {error && <div style={{ color: "var(--red)", fontSize: 13 }}>{error}</div>}
      {busy && !text && <div className={textMeta}>Asking the model why this resume lined up…</div>}
      {body && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "flex-start",
            gap: 8,
            fontSize: 13.5,
            lineHeight: 1.5,
          }}
        >
          {verdict && <span className={pill(verdictClass(verdict))}>{verdict}</span>}
          <span style={{ flex: "1 1 12rem" }}>{body}</span>
        </div>
      )}
    </div>
  );
}

function splitVerdict(text: string): { body: string; verdict?: string } {
  const match = text.match(/^(.*)\s+Verdict:\s*(write today|worth a look|stretch)\.?\s*$/is);
  if (!match) return { body: text };
  return { body: match[1].trim(), verdict: match[2].toLowerCase() };
}

function verdictClass(verdict: string) {
  if (verdict === "write today") return "green";
  if (verdict === "worth a look") return "yellow";
  return "muted";
}
