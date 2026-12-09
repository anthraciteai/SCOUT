import {
  agentGrid, btn, card, cx, reqBadge, reqEvi, reqList, reqNeed, reqRow,
  row, spread, spinner, tagCls, textMeta, tightList,
} from "../../../ui";
import JobProgress from "../../../components/JobProgress";
import { sameText } from "../helpers";
import type { WsIntel } from "../useIntel";

export default function SummaryTab({ intel, onSeed }: { intel: WsIntel; onSeed: () => void }) {
  const { summary, summaryBusy, summaryJob, fitBusy, doSummary, doFit } = intel;
  return (
    <div>
      {!summary && !summaryBusy && (
        <div className={card}>
          <p style={{ marginTop: 0 }} className={textMeta}>
            Read the PDF and condense it into a brief + requirements.
          </p>
          <button className={btn()} onClick={() => doSummary(false)}>Summarize this topic</button>
        </div>
      )}
      {summaryJob ? (
        <JobProgress status={summaryJob} label="Reading the topic" />
      ) : (
        summaryBusy && (
          <div className={cx(card, spinner)}>
            OCR + summarizing (first run downloads & reads the PDF)…
          </div>
        )
      )}
      {summary && (
        <>
          <div className={card}>
            <div className={cx(row, spread)}>
              <h2 style={{ margin: 0 }}>TL;DR</h2>
              <div className={row}>
                <span className={textMeta}>
                  source: {summary.source} · {summary.chars?.toLocaleString()} chars
                  {summary.model ? ` · ${summary.model}` : ""}
                </span>
                <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => doSummary(true)} disabled={summaryBusy}>
                  Re-summarize
                </button>
              </div>
            </div>
            <p style={{ fontSize: 15 }}>{summary.tldr}</p>
            <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
              {summary.keywords.map((k) => (
                <span className={tagCls} key={k}>
                  {k}
                </span>
              ))}
            </div>
          </div>

          <div className={agentGrid}>
            <div className={card}>
              <h3 style={{ marginTop: 0 }}>Problem / gap</h3>
              <p>{summary.problem}</p>
            </div>
            <div className={card}>
              <h3 style={{ marginTop: 0 }}>Objective</h3>
              <p>{summary.objective}</p>
            </div>
          </div>

          <div className={card}>
            <h3 style={{ marginTop: 0 }}>Who cares / transition</h3>
            <p style={{ margin: 0 }}>{summary.who_cares}</p>
            {summary.phases.length > 0 && (
              <>
                <h3>Phases</h3>
                <ul className={tightList}>
                  {summary.phases.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className={card}>
            <div className={cx(row, spread)}>
              <h3 style={{ margin: 0 }}>Key requirements ({summary.requirements.length})</h3>
              <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => doFit(false)} disabled={fitBusy}>
                Score fit vs you →
              </button>
            </div>
            <div className={reqList}>
              {summary.requirements.map((r, i) => (
                <div className={reqRow} key={i}>
                  <span className={reqBadge()}>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className={reqNeed}>{r.need}</div>
                    {r.evidence && !sameText(r.evidence, r.need) && (
                      <div className={reqEvi}>{r.evidence}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className={row} style={{ marginTop: 12 }}>
              <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={onSeed}>
                Start a proposal from this →
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
