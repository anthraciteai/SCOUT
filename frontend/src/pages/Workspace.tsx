import { card, kv, pill, row, subtitle, tabs, tagCls, textMeta } from "../ui";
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
  const { topic, summary, fit, intel: cache, err, meta, title, code } = intel;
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

      {cache && (
        <div
          className={card}
          style={{ marginBottom: 12, padding: "10px 14px", background: "var(--panel-2)" }}
        >
          <div className={row} style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span className={kv}>Cache</span>
            <span className={pill(cache.text.cached ? "green" : "muted")}>
              OCR {cache.text.cached ? `cached${cache.text.chars ? ` · ${cache.text.chars.toLocaleString()} chars` : ""}` : "not yet"}
            </span>
            <span className={pill(cache.summary.cached ? "green" : "yellow")}>
              Summary {cache.summary.cached ? "shared · reuse for everyone" : "needs LLM"}
            </span>
            <span className={pill(cache.fit.cached ? "green" : "muted")}>
              Fit {cache.fit.cached ? "yours · cached" : "not scored"}
            </span>
            <span className={textMeta} style={{ marginLeft: "auto" }}>
              {cache.storage}
              {cache.storage_endpoint ? ` · ${cache.storage_endpoint}` : " vault"} · model {cache.model}
            </span>
          </div>
          <div className={textMeta} style={{ marginTop: 6 }}>
            OCR + summary live under <code>sbirs/…/intel/</code> and are shared across users.
            Fit is private. Seaweed/S3 uses the same keys when <code>STORAGE_ENDPOINT</code> is set.
          </div>
        </div>
      )}

      <div className={tabs}>
        <button className={`tab ${tab === "pdf" ? "active" : ""}`} onClick={() => setTab("pdf")}>
          PDF
        </button>
        <button className={`tab ${tab === "summary" ? "active" : ""}`} onClick={() => setTab("summary")}>
          Summary
        </button>
        <button className={`tab ${tab === "reader" ? "active" : ""}`} onClick={() => setTab("reader")}>
          Reader
        </button>
        <button className={`tab ${tab === "fit" ? "active" : ""}`} onClick={() => setTab("fit")}>
          Fit vs you
          {fit && (
            <span className={pill(fitClass(fit.overall_fit))}>{Math.round(fit.overall_fit)}</span>
          )}
        </button>
        <button className={`tab ${tab === "write" ? "active" : ""}`} onClick={() => setTab("write")}>
          Write
        </button>
        <button className={`tab ${tab === "source" ? "active" : ""}`} onClick={() => setTab("source")}>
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
