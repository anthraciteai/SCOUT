import { btn, card, cx, row, spinner, spread, stream, textMeta } from "../../../ui";
import type { WsIntel } from "../useIntel";

export default function SourceTab({ intel }: { intel: WsIntel }) {
  const { raw, rawBusy, doRaw } = intel;
  return (
    <div>
      {!raw && !rawBusy && (
        <div className={card}>
          <p style={{ marginTop: 0 }} className={textMeta}>
            The raw OCR text the summary and fit are built from.
          </p>
          <button className={btn()} onClick={() => doRaw(false)}>Load raw text</button>
        </div>
      )}
      {rawBusy && <div className={cx(card, spinner)}>Extracting…</div>}
      {raw && (
        <div className={card}>
          <div className={cx(row, spread)}>
            <span className={textMeta}>
              source: <strong>{raw.source}</strong> · {raw.chars.toLocaleString()} chars
            </span>
            <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => doRaw(true)} disabled={rawBusy}>
              Re-extract
            </button>
          </div>
          <pre className={stream} style={{ maxHeight: "70vh" }}>
            {raw.text || "(no text extracted)"}
          </pre>
        </div>
      )}
    </div>
  );
}
