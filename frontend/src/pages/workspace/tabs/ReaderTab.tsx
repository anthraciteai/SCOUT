import { btn, card, cx, spinner, textMeta } from "../../../ui";
import EvidenceReader from "../../../components/EvidenceReader";
import type { WsIntel } from "../useIntel";

export default function ReaderTab({ intel }: { intel: WsIntel }) {
  const { summary, summaryBusy, raw, rawBusy, fit, fitBusy, doSummary, doFit } = intel;
  return (
    <div>
      {!summary ? (
        <div className={card}>
          <p style={{ marginTop: 0 }} className={textMeta}>
            Summarize first — the reader highlights the sentence each requirement came from.
          </p>
          <button className={btn()} onClick={() => doSummary(false)} disabled={summaryBusy}>
            {summaryBusy ? "Summarizing…" : "Summarize this topic"}
          </button>
        </div>
      ) : rawBusy || !raw ? (
        <div className={cx(card, spinner)}>Loading the source text…</div>
      ) : !raw.text ? (
        <div className={cx(card, textMeta)}>No source text could be extracted for this topic.</div>
      ) : (
        <div className={card}>
          {fit?.requirements?.length ? (
            <p className={textMeta} style={{ marginTop: 0 }}>
              Fit heat-map: the source text is highlighted by how you stack up —{" "}
              <span style={{ color: "var(--green)" }}>green = you meet it</span>,{" "}
              <span style={{ color: "var(--yellow)" }}>amber = partial</span>,{" "}
              <span style={{ color: "var(--red)" }}>red = gap</span>. Click any
              requirement or highlight to pin it and jump to its match.
            </p>
          ) : (
            <p className={textMeta} style={{ marginTop: 0 }}>
              Click a requirement to find its source sentence — or click the highlighted
              text to see which requirement it drove.{" "}
              <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => doFit(false)} disabled={fitBusy}>
                Score fit vs you
              </button>{" "}
              to color the text by where you’re strong vs. have gaps.
            </p>
          )}
          <EvidenceReader
            text={raw.text}
            requirements={
              fit?.requirements?.length
                ? fit.requirements.map((r) => ({
                    need: r.need,
                    evidence: r.evidence,
                    status: r.status,
                    note: r.matched_capability,
                  }))
                : summary.requirements
            }
          />
        </div>
      )}
    </div>
  );
}
