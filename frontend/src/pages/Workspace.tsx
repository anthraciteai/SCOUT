import {
  btn, cacheDot, card, cx, kv, pill, row, scoreBig, segBar, segTab, textMeta,
} from "../ui";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { TopicsApi } from "../api";
import { statusClass, TopicDates } from "../lib/topicDisplay";
import { useToast } from "../toast";
import { fitBarTone, fitClass, type WorkspaceTab } from "./workspace/helpers";
import { useIntel } from "./workspace/useIntel";
import { useDraft } from "./workspace/useDraft";
import PdfTab from "./workspace/tabs/PdfTab";
import SummaryTab from "./workspace/tabs/SummaryTab";
import ReaderTab from "./workspace/tabs/ReaderTab";
import FitTab from "./workspace/tabs/FitTab";
import WriteTab from "./workspace/tabs/WriteTab";
import SourceTab from "./workspace/tabs/SourceTab";

const TABS: { id: WorkspaceTab; label: string }[] = [
  { id: "pdf", label: "PDF" },
  { id: "summary", label: "Summary" },
  { id: "reader", label: "Reader" },
  { id: "fit", label: "Fit vs you" },
  { id: "write", label: "Write" },
  { id: "source", label: "Source text" },
];

export default function Workspace() {
  const { id = "" } = useParams();
  const toast = useToast();
  const [tab, setTab] = useState<WorkspaceTab>("pdf");

  const intel = useIntel(id, tab);
  const { topic, summary, fit, err, meta, title, code, intel: cache } = intel;
  const draft = useDraft({ id, summary, fit, meta, setTab, toast });

  // Vault cache map → a green dot on tabs whose content is ready (no re-gen).
  const ready: Record<WorkspaceTab, boolean> = {
    pdf: true,
    summary: !!cache?.summary?.cached,
    reader: !!cache?.summary?.cached && !!cache?.text?.cached,
    fit: !!cache?.fit?.cached,
    write: !!cache?.fit?.cached,
    source: !!cache?.text?.cached,
  };

  return (
    <div>
      <div className={textMeta} style={{ marginBottom: 8 }}>
        <Link to="/">← Topics</Link> · <Link to="/?view=catalog">Catalog</Link>
      </div>

      {/* Hero header */}
      <div className={cx(card, "mb-4 p-5")}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className={kv} style={{ color: "var(--faint)" }}>
              {code ? code : "Solicitation"}
            </div>
            <h1 className="mb-1 mt-1 text-[24px] leading-tight">{title}</h1>
            <p className={cx(row, "mt-1")} style={{ gap: 8 }}>
              {topic?.component && <span className={textMeta}>{topic.component}</span>}
              {topic?.program && <span className={textMeta}>· {topic.program}</span>}
              {topic?.topicStatus && (
                <span className={pill(statusClass(topic.topicStatus))}>{topic.topicStatus}</span>
              )}
            </p>
            {topic && (
              <div className="mt-2.5">
                <TopicDates t={topic} />
              </div>
            )}
          </div>

          {/* Fit score badge / CTA */}
          {fit ? (
            <button
              onClick={() => setTab("fit")}
              className="flex flex-col items-center gap-0.5 rounded-2xl border border-hairstrong bg-surface2/60 px-5 py-3 transition-colors hover:border-muted"
              title="Open your fit breakdown"
            >
              <span className={kv} style={{ color: "var(--faint)" }}>
                Your fit
              </span>
              <span className={scoreBig(fitBarTone(fit.overall_fit))}>
                {Math.round(fit.overall_fit)}
              </span>
              <span className="text-[11px] text-faint">/ 100</span>
            </button>
          ) : (
            <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => setTab("fit")}>
              Score your fit →
            </button>
          )}
        </div>

        <div className={cx(row, "mt-4")} style={{ gap: 8 }}>
          <a
            className={btn({ variant: "ghost", size: "sm" })}
            href={TopicsApi.downloadUrl(id, "PDF")}
            target="_blank"
            rel="noreferrer"
          >
            ↓ PDF
          </a>
          <a
            className={btn({ variant: "ghost", size: "sm" })}
            href={TopicsApi.downloadUrl(id, "DOCX")}
            target="_blank"
            rel="noreferrer"
          >
            ↓ DOCX
          </a>
          <Link className={textMeta} to={`/topic/${id}`} state={{ topic }}>
            Classic view ↗
          </Link>
        </div>
      </div>

      {/* Segmented tabs with cache dots */}
      <div className={segBar}>
        {TABS.map((t) => (
          <button key={t.id} className={segTab(tab === t.id)} onClick={() => setTab(t.id)}>
            {t.label}
            {t.id === "fit" && fit && (
              <span className={pill(fitClass(fit.overall_fit))}>{Math.round(fit.overall_fit)}</span>
            )}
            {t.id !== "fit" && ready[t.id] && t.id !== "pdf" && <span className={cacheDot} />}
          </button>
        ))}
      </div>

      {err && (
        <div className={card} style={{ color: "var(--red)" }}>
          {err}
        </div>
      )}

      {tab === "pdf" && <PdfTab id={id} />}
      {tab === "summary" && <SummaryTab intel={intel} onSeed={draft.seedDraft} />}
      {tab === "reader" && <ReaderTab intel={intel} />}
      {tab === "fit" && <FitTab intel={intel} />}
      {tab === "write" && <WriteTab intel={intel} draft={draft} />}
      {tab === "source" && <SourceTab intel={intel} />}
    </div>
  );
}
