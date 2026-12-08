import { btn, cx, kv, row, spread, textMeta } from "../../ui";
import type { RerankState } from "./useRerankDialog";

export default function ResumePreview({ d }: { d: RerankState }) {
  const { mode, showPdf, setShowPdf, loadPdf, pdfBusy, previewBusy, previewText, previewLabel, previewErr, pdfUrl } = d;
  return (
    <div>
      <div className={cx(row, spread)} style={{ marginBottom: 6 }}>
        <div className={kv} style={{ margin: 0 }}>
          Resume preview
        </div>
        {mode === "me" && (
          <button
            className={btn({ variant: "ghost", size: "sm" })}
            onClick={() => (showPdf ? setShowPdf(false) : void loadPdf())}
            disabled={pdfBusy || previewBusy || !previewText}
          >
            {pdfBusy ? "…" : showPdf ? "Show text" : "Show PDF"}
          </button>
        )}
      </div>
      <div className={textMeta} style={{ marginBottom: 6, fontSize: 12 }}>
        {previewBusy ? "Loading…" : previewLabel || "—"}
      </div>
      {previewErr && (
        <div className={textMeta} style={{ color: "var(--danger, #ff6b6b)", marginBottom: 6 }}>
          {previewErr}
        </div>
      )}
      <div
        style={{
          border: "1px solid var(--border)",
          borderRadius: 8,
          overflow: "hidden",
          background: "rgba(0,0,0,0.25)",
          minHeight: 320,
        }}
      >
        {showPdf && pdfUrl && mode === "me" ? (
          <iframe
            title="ME PDF preview"
            src={pdfUrl}
            style={{ width: "100%", height: 420, border: 0, display: "block" }}
          />
        ) : (
          <pre
            style={{
              margin: 0,
              padding: 12,
              maxHeight: 420,
              overflow: "auto",
              fontSize: 11.5,
              lineHeight: 1.45,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontFamily: "ui-monospace, monospace",
            }}
          >
            {previewBusy ? "Loading resume…" : previewText || "No preview."}
          </pre>
        )}
      </div>
    </div>
  );
}
