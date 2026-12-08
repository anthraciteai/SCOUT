import { btn, card, cx, row, spread, textMeta } from "../ui";
import type { ScanBody } from "../api";
import { useRerankDialog } from "./rerank-dialog/useRerankDialog";
import OptionsColumn from "./rerank-dialog/OptionsColumn";
import ResumePreview from "./rerank-dialog/ResumePreview";
import ConfirmFooter from "./rerank-dialog/ConfirmFooter";

/**
 * Modal that lets the user pick which resume + company blend to rank against.
 * Defaults to their own bundle (ME + Anthracite products) since that is what
 * the ranker was using implicitly before.
 *
 * Includes an in-dialog resume preview box (no browser popup) so the user can
 * confirm which ME is about to be re-ranked.
 */
export default function RerankDialog({
  open,
  onClose,
  onConfirm,
  running,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (body: ScanBody) => void;
  running: boolean;
}) {
  const d = useRerankDialog(open, onConfirm);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(4, 8, 16, 0.72)",
        zIndex: 200,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        backdropFilter: "blur(4px)",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !running) onClose();
      }}
    >
      <div
        className={card}
        style={{
          width: "min(920px, 100%)",
          maxHeight: "92vh",
          overflow: "auto",
          borderColor: "var(--accent)",
          boxShadow: "0 40px 80px -20px rgba(255,122,26,0.35)",
        }}
      >
        <div className={cx(row, spread)} style={{ alignItems: "baseline" }}>
          <h2 style={{ margin: 0 }}>Re-rank Topics</h2>
          <button className={btn({ variant: "ghost", size: "sm" })} onClick={onClose} disabled={running}>
            close
          </button>
        </div>
        <p className={textMeta} style={{ margin: "4px 0 14px" }}>
          Ranking walks every open SBIR against your chosen matching pack. Preview the resume
          below before confirming.
        </p>

        {!d.opts ? (
          <div className={textMeta}>Loading options…</div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(260px, 1fr) minmax(280px, 1.15fr)",
              gap: 16,
              alignItems: "start",
            }}
          >
            <OptionsColumn d={d} />
            <ResumePreview d={d} />
            <ConfirmFooter d={d} onClose={onClose} running={running} />
          </div>
        )}
      </div>
    </div>
  );
}
