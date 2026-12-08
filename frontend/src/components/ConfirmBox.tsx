import { btn, card, cx, row, spread, textMeta } from "../ui";

/** In-app yes/no box. Prefer this over window.confirm / browser prompts. */
export default function ConfirmBox({
  open,
  title,
  body,
  confirmLabel = "Yes",
  cancelLabel = "Cancel",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(4, 8, 16, 0.72)",
        zIndex: 220,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        backdropFilter: "blur(4px)",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className={card} style={{ width: "min(420px, 100%)" }}>
        <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>{title}</h2>
        </div>
        {body ? <p className={textMeta} style={{ marginTop: 0 }}>{body}</p> : null}
        <div className={row} style={{ marginTop: 14, justifyContent: "flex-end" }}>
          <button className={btn({ variant: "ghost" })} onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            className={btn({ variant: danger ? "danger" : undefined })}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
