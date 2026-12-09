import { card, cx, pill, row, subtitle, tabs, tab as tabBtn, tagCls, textMeta } from "../ui";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { TopicsApi } from "../api";
import { statusClass, TopicDates } from "../lib/topicDisplay";
import { useToast } from "../toast";
import { fitClass, type WorkspaceTab } from "./workspace/helpers";
import { useIntel } from "./workspace/useIntel";
import { useDraft } from "./workspace/useDraft";
import PdfTab from "./workspace/tabs/PdfTab";
import SummaryTab from "./workspace/tabs/SummaryTab";
import ReaderTab from "./workspace/tabs/ReaderTab";
import FitTab from "./workspace/tabs/FitTab";
import WriteTab from "./workspace/tabs/WriteTab";
import SourceTab from "./workspace/tabs/SourceTab";

export default function Workspace() {
  const { id = "" } = useParams();
  const toast = useToast();
  const [tab, setTab] = useState<WorkspaceTab>("pdf");

  const intel = useIntel(id, tab);
  const { topic, summary, fit, err, meta, title, code } = intel;
  const draft = useDraft({ id, summary, fit, meta, setTab, toast });

  return (
    <div>
      <div className={textMeta} style={{ marginBottom: 6 }}>
        <Link to="/">← Topics</Link> · <Link to="/?view=catalog">Catalog</Link>
      </div>
      <h1 style={{ marginBottom: 2 }}>
        {code ? `${code} — ` : ""}
        {title}
      </h1>
      <p className={subtitle} style={{ marginBottom: 12 }}>
        {topic?.component && <>{topic.component} · </>}
        {topic?.program && <>{topic.program} · </>}
        {topic?.topicStatus && (
          <span className={pill(statusClass(topic.topicStatus))}>{topic.topicStatus}</span>
        )}
      </p>

      {topic && (
        <div style={{ marginBottom: 10 }}>
          <TopicDates t={topic} />
        </div>
      )}

      <div className={row} style={{ marginBottom: 10, gap: 10, flexWrap: "wrap" }}>
        <a className={tagCls} href={TopicsApi.downloadUrl(id, "PDF")} target="_blank" rel="noreferrer">
          Download PDF
        </a>
        <a className={tagCls} href={TopicsApi.downloadUrl(id, "DOCX")} target="_blank" rel="noreferrer">
          Download DOCX
        </a>
        <Link className={textMeta} to={`/topic/${id}`} state={{ topic }}>
          Classic view ↗
        </Link>
      </div>

      <div className={tabs}>
        <button className={tabBtn(tab === "pdf")} onClick={() => setTab("pdf")}>
          PDF
        </button>
        <button className={tabBtn(tab === "summary")} onClick={() => setTab("summary")}>
          Summary
        </button>
        <button className={tabBtn(tab === "reader")} onClick={() => setTab("reader")}>
          Reader
        </button>
        <button className={cx("inline-flex items-center gap-1.5", tabBtn(tab === "fit"))} onClick={() => setTab("fit")}>
          Fit vs you
          {fit && (
            <span className={pill(fitClass(fit.overall_fit))}>{Math.round(fit.overall_fit)}</span>
          )}
        </button>
        <button className={tabBtn(tab === "write")} onClick={() => setTab("write")}>
          Write
        </button>
        <button className={tabBtn(tab === "source")} onClick={() => setTab("source")}>
          Source text
        </button>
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
