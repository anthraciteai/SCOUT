import { btn, card, cx, row, spinner, spread, tab, tabs, textMeta } from "../../ui";
import { TopicsApi } from "../../api";
import type { MasterState } from "./useMaster";

export default function DocumentPane({ m }: { m: MasterState }) {
  const { selId, srcTab, setSrcTab, ocr, ocrBusy, questions, reloadOcr } = m;
  return (
    <section style={{ width: "38%", minWidth: 280, flexShrink: 0, display: "flex", flexDirection: "column" }}>
      <div className={cx(tabs)} style={{ marginBottom: 8 }}>
        <button className={tab(srcTab === "pdf")} onClick={() => setSrcTab("pdf")}>
          PDF
        </button>
        <button className={tab(srcTab === "ocr")} onClick={() => setSrcTab("ocr")}>
          OCR
        </button>
        <button className={tab(srcTab === "qa")} onClick={() => setSrcTab("qa")}>
          Q&amp;A ({questions.length})
        </button>
      </div>
      <div className={card} style={{ flex: 1, margin: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
        {srcTab === "pdf" && (
          <>
            <iframe
              title="Topic PDF"
              src={TopicsApi.downloadUrl(selId, "PDF", true)}
              style={{ width: "100%", flex: 1, minHeight: "70vh", border: "1px solid var(--border)", borderRadius: 8, background: "#fff" }}
            />
            <div className={textMeta} style={{ marginTop: 6 }}>
              <a href={TopicsApi.downloadUrl(selId, "PDF", true)} target="_blank" rel="noreferrer">
                Open PDF
              </a>
            </div>
          </>
        )}
        {srcTab === "ocr" && (
          <div style={{ flex: 1, overflow: "auto" }}>
            <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
              <span className={textMeta}>
                {ocr ? `${ocr.chars.toLocaleString()} chars · ${ocr.source}` : ocrBusy ? "Loading…" : "—"}
              </span>
              <button className={btn({ variant: "ghost", size: "sm" })} disabled={ocrBusy} onClick={() => reloadOcr(true)}>
                Re-OCR
              </button>
            </div>
            {ocrBusy && !ocr ? (
              <div className={spinner}>Extracting…</div>
            ) : (
              <div style={{ whiteSpace: "pre-wrap", fontSize: 13, lineHeight: 1.55 }}>{ocr?.text || "No OCR text."}</div>
            )}
          </div>
        )}
        {srcTab === "qa" && (
          <div style={{ flex: 1, overflow: "auto" }}>
            {questions.length === 0 ? (
              <div className={textMeta}>No Q&amp;A.</div>
            ) : (
              questions.map((qa: any, i: number) => (
                <div key={i} style={{ marginBottom: 12 }}>
                  <div className="text-[12.5px] font-bold">{qa.question || qa.q || `Q${i + 1}`}</div>
                  <div className={textMeta} style={{ whiteSpace: "pre-wrap" }}>
                    {qa.answer || qa.a || ""}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
}
