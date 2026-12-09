import { btn, cx, pill, row, spread, tagCls, textMeta } from "../../ui";
import { TopicsApi } from "../../api";
import { topicCode, topicTitle, statusClass, TopicDates } from "../../lib/topicDisplay";
import type { TopicDetailState } from "./useTopicDetail";

export default function TopicHeader({ d }: { d: TopicDetailState }) {
  const { id, navigate, topic } = d;
  if (!topic) return null;
  return (
    <div>
      <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => navigate(-1)}>
        ← Back
      </button>
      <div className={cx(row, spread)} style={{ alignItems: "flex-start", marginTop: 12, gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <div className={row} style={{ gap: 8, marginBottom: 6 }}>
            <span className={tagCls}>{topicCode(topic)}</span>
            {topic.topicStatus && (
              <span className={pill(statusClass(topic.topicStatus))}>{topic.topicStatus}</span>
            )}
            {topic.component && <span className={tagCls}>{topic.component}</span>}
            {topic.program && <span className={tagCls}>{topic.program}</span>}
          </div>
          <h1 style={{ margin: 0, fontSize: 22, lineHeight: 1.2 }}>{topicTitle(topic)}</h1>
          {topic.solicitationTitle && (
            <div className={textMeta} style={{ marginTop: 4 }}>
              {topic.solicitationTitle}
            </div>
          )}
        </div>
        <div className={row} style={{ flexShrink: 0 }}>
          <button className={btn({ size: "sm" })} onClick={() => navigate(`/work/${id}`)}>
            Open workbench →
          </button>
          <a className={btn({ variant: "ghost", size: "sm" })} href={TopicsApi.downloadUrl(id, "PDF")} target="_blank" rel="noreferrer">
            PDF
          </a>
          <a className={btn({ variant: "ghost", size: "sm" })} href={TopicsApi.downloadUrl(id, "DOCX")} target="_blank" rel="noreferrer">
            DOCX
          </a>
        </div>
      </div>
      <div className={row} style={{ gap: 14, marginTop: 10 }}>
        <TopicDates t={topic} />
      </div>
    </div>
  );
}
