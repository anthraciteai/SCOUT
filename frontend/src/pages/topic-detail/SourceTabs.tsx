import { btn, card, cx, kv, rich, row, spinner, spread, tab, tabs, tagCls, textMeta } from "../../ui";
import { TopicsApi } from "../../api";
import { sanitizeHtml, parseAnswer } from "../../util/html";
import { stripHtml } from "./helpers";
import type { TopicDetailState } from "./useTopicDetail";

export default function SourceTabs({ d }: { d: TopicDetailState }) {
  const { id, topic, questions, srcTab, setSrcTab, ocr, ocrBusy, ocrErr, loadOcr } = d;
  const objective = stripHtml(topic?.objective || (topic as any)?.topicObjective);
  const description = stripHtml(topic?.description || (topic as any)?.topicDescription);

  return (
    <div className={card} style={{ margin: 0 }}>
      <div className={cx(tabs)} style={{ marginBottom: 12 }}>
        <button className={tab(srcTab === "text")} onClick={() => setSrcTab("text")}>
          Topic text
        </button>
        <button className={tab(srcTab === "pdf")} onClick={() => setSrcTab("pdf")}>
          PDF
        </button>
        <button className={tab(srcTab === "qa")} onClick={() => setSrcTab("qa")}>
          Q&amp;A ({questions.length})
        </button>
      </div>

      {srcTab === "text" && (
        <div>
          <div className={cx(row, spread)} style={{ marginBottom: 10 }}>
            <span className={textMeta}>
              {ocr
                ? (() => {
                    const label =
                      ocr.source === "pdf-ocr"
                        ? "Docling OCR of the official PDF"
                        : ocr.source === "dsip-json"
                          ? "DSIP JSON (PDF not OCR-able)"
                          : "no text";
                    return (
                      <>
                        Source: <strong className="text-ink">{label}</strong>
                        {ocr.chars ? ` · ${ocr.chars.toLocaleString()} chars` : ""}
                      </>
                    );
                  })()
                : ocrBusy
                  ? "Extracting…"
                  : ""}
            </span>
            <button
              className={btn({ variant: "ghost", size: "sm" })}
              onClick={() => loadOcr(true)}
              disabled={ocrBusy}
              title="Re-run Docling OCR on the PDF"
            >
              {ocrBusy ? "Working…" : "Re-OCR"}
            </button>
          </div>

          {ocrErr && (
            <div className={textMeta} style={{ color: "var(--red)", marginBottom: 8 }}>{ocrErr}</div>
          )}

          {ocrBusy && !ocr ? (
            <div className={spinner}>OCR extracting the full solicitation (first run downloads &amp; reads the PDF)…</div>
          ) : ocr && ocr.text ? (
            <div
              style={{
                whiteSpace: "pre-wrap",
                fontSize: 14,
                lineHeight: 1.65,
                maxHeight: "72vh",
                overflow: "auto",
              }}
            >
              {ocr.text}
            </div>
          ) : objective || description ? (
            // Endpoint returned nothing usable — fall back to the short DSIP fields.
            <div>
              <div className={textMeta} style={{ marginBottom: 10 }}>
                Full-text OCR unavailable — showing the DSIP objective/description fields.
              </div>
              {objective && (
                <>
                  <div className={kv} style={{ marginBottom: 4 }}>Objective</div>
                  <p style={{ marginTop: 0, fontSize: 14, lineHeight: 1.6 }}>{objective}</p>
                </>
              )}
              {description && (
                <>
                  <div className={kv} style={{ marginBottom: 4, marginTop: 14 }}>Description</div>
                  <p style={{ marginTop: 0, fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{description}</p>
                </>
              )}
            </div>
          ) : (
            <div className={textMeta}>No text content available — try the PDF tab.</div>
          )}
        </div>
      )}

      {srcTab === "pdf" && (
        <div>
          <iframe
            title="Topic PDF"
            src={TopicsApi.downloadUrl(id, "PDF", true)}
            style={{ width: "100%", height: "78vh", border: "1px solid var(--border)", borderRadius: 8, background: "#fff" }}
          />
          <div className={textMeta} style={{ marginTop: 6 }}>
            If the PDF doesn't render,{" "}
            <a href={TopicsApi.downloadUrl(id, "PDF", true)} target="_blank" rel="noreferrer">
              open it in a new tab
            </a>
            .
          </div>
        </div>
      )}

      {srcTab === "qa" && (
        <div>
          {questions.length === 0 && <div className={textMeta}>No published questions.</div>}
          {questions.map((q: any, i: number) => {
            const answers: string[] = (q.answers || [])
              .map((a: any) => parseAnswer(a.answer))
              .filter((s: string) => s && s.trim());
            return (
              <div key={q.questionId ?? i} style={{ borderBottom: "1px solid var(--border)", padding: "10px 0" }}>
                <div className={row} style={{ gap: 8, marginBottom: 4 }}>
                  <span className={tagCls}>Q{q.questionNo ?? i + 1}</span>
                  {q.questionStatusDisplay && <span className={textMeta}>{q.questionStatusDisplay}</span>}
                </div>
                <div
                  className={rich}
                  style={{ fontSize: 14 }}
                  dangerouslySetInnerHTML={{ __html: sanitizeHtml(q.question || q.questionText || q.text || "") }}
                />
                {answers.length > 0 ? (
                  answers.map((ans, j) => (
                    <div
                      key={j}
                      className={rich}
                      style={{ fontSize: 14, marginTop: 6, paddingLeft: 12, borderLeft: "3px solid var(--green)" }}
                    >
                      <div className={kv} style={{ color: "var(--green)" }}>Answer</div>
                      <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(ans) }} />
                    </div>
                  ))
                ) : (
                  <div className={textMeta} style={{ marginTop: 4 }}>
                    Not yet answered.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
