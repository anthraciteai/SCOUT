import { btn, card, cx, kv, pill, row, spread, textMeta } from "../../../ui";
import type { ProfileData } from "../useProfileData";

export default function MeResumeCard({ pd }: { pd: ProfileData }) {
  const {
    name, setName, meFile, uploadMe, busy, text, setText, saveMe,
    loadPdfPreview, selectedSha, contentSha, pdfBusy, downloadPdf,
    refreshSignal, signalBusy, rerank, ranking, meChars, lastFile, me,
  } = pd;
  return (
    <div className={card} style={{ borderColor: "var(--accent)" }}>
      <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>ME — resume OCR</h2>
        <span className={pill(meChars > 800 ? "green" : "yellow")}>
          {meChars.toLocaleString()} chars
          {contentSha ? ` · ${contentSha}` : ""}
        </span>
      </div>
      <p className={textMeta} style={{ marginTop: 0 }}>
        PDF/DOCX → Docling OCR → editable markdown → match tags.
        {lastFile ? ` Last file: ${lastFile}.` : ""}
        {me ? ` Loaded: ${me.name}.` : " Nothing marked ME yet."}
      </p>

      <div className={kv} style={{ marginBottom: 6 }}>1 · Upload &amp; OCR</div>
      <div className={row} style={{ marginBottom: 12 }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ME" style={{ maxWidth: 100 }} />
        <input type="file" ref={meFile} accept=".pdf,.docx,.txt" />
        <button className={btn()} onClick={uploadMe} disabled={busy}>
          {busy ? "Working…" : "Upload → OCR → tags"}
        </button>
      </div>

      <div className={kv} style={{ marginBottom: 6 }}>2 · Extracted text (edit if OCR missed something)</div>
      <textarea
        rows={16}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Paste or upload — should read like your real resume (jobs, clearance, languages, platforms…)."
        style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 12.5, lineHeight: 1.45 }}
      />
      <div style={{ marginTop: 10 }} className={row}>
        <button className={btn({ variant: "ghost" })} onClick={saveMe} disabled={busy || !text.trim()}>
          Save ME text
        </button>
        <button
          className={btn({ variant: "ghost" })}
          onClick={() => loadPdfPreview(selectedSha || contentSha || undefined)}
          disabled={!text.trim() || pdfBusy}
        >
          {pdfBusy ? "Loading PDF…" : "Preview PDF"}
        </button>
        <button className={btn({ variant: "ghost" })} onClick={() => downloadPdf(selectedSha || undefined)} disabled={!text.trim()}>
          Download PDF
        </button>
        <button className={btn({ variant: "ghost" })} onClick={refreshSignal} disabled={signalBusy || busy}>
          {signalBusy ? "Tagging…" : "3 · Re-generate tags"}
        </button>
        <button className={btn()} onClick={rerank} disabled={ranking || busy || meChars < 200}>
          {ranking ? "Re-ranking…" : "4 · Re-rank open topics"}
        </button>
      </div>
      <p className={textMeta} style={{ margin: "8px 0 0" }}>
        Saving alone does not re-score SBIRs. Re-rank walks open topics against this ME pack.
        Duplicate content reuses the same checksum version.
      </p>
    </div>
  );
}
