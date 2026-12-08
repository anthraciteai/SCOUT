import { Fragment } from "react";
import { Link } from "react-router-dom";
import { btn, card, cx, pill, row, tagCls, textMeta, topicTitleCls } from "../../ui";
import type { AnalysisRun, MatchItem, SbirWorkspace, Topic } from "../../types";
import { fmtDate, topicCode, topicMeta, topicTitle, statusClass, TopicDates } from "../../lib/topicDisplay";
import { matchBadge } from "../../matchRank";
import { releaseLabel } from "../../lib/sbirFilter";
import FlintCard from "../../components/FlintCard";
import AgentChat from "../../components/AgentChat";
import WhyMatched from "../../components/WhyMatched";
import { recClass, scoreTextCls } from "./helpers";
import type { TopicsBoard } from "./useTopicsBoard";

export default function TopicRow({
  t,
  m,
  prior,
  ws,
  expanded,
  selected,
  onToggleSelect,
  board,
}: {
  t: Topic;
  m?: MatchItem;
  prior?: AnalysisRun;
  ws?: SbirWorkspace;
  expanded: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  board: TopicsBoard;
}) {
  const {
    toggleOpen, trackTopic, flintOne, councilOne, flintBusy, deepRunning,
    councilThreshold, canMasterOverride, flintByTopic, rememberReason,
  } = board;
  const badge = m ? matchBadge(m.score) : null;

  return (
    <Fragment>
      <tr className={cx("align-top transition-colors hover:bg-white/[0.03]", expanded && "bg-white/[0.04]")}>
        <td>
          <input type="checkbox" checked={selected} onChange={onToggleSelect} style={{ width: 16, height: 16 }} />
        </td>
        <td>
          {m ? (
            <span className={cx("font-extrabold", scoreTextCls(m.score))} style={{ fontSize: 18 }}>
              {Math.round(m.score)}
            </span>
          ) : (
            <span className={textMeta}>—</span>
          )}
        </td>
        <td>
          <Link to={`/topic/${t.topicId}`} state={{ topic: t }} className={topicTitleCls}>
            {topicCode(t)} — {topicTitle(t)}
          </Link>
          <div className={textMeta} style={{ marginTop: 2 }}>
            {t.solicitationTitle || ""}
            {releaseLabel(t) ? ` · Release ${releaseLabel(t)}` : ""}
            {badge ? ` · ${badge.text}` : ""}
          </div>
        </td>
        <td>
          <div>{t.program}</div>
          <div className={textMeta}>{t.component}</div>
        </td>
        <td>
          <span className={pill(statusClass(t.topicStatus))}>{t.topicStatus}</span>
          {prior?.recommendation && (
            <div style={{ marginTop: 4 }}>
              <span className={pill(recClass(prior.recommendation))}>{prior.recommendation}</span>
            </div>
          )}
          {ws?.cached_council && (
            <div style={{ marginTop: 4 }}>
              <span className={pill("green")}>cached</span>
            </div>
          )}
        </td>
        <td>
          <span className={textMeta}>{fmtDate(t.topicEndDate)}</span>
        </td>
        <td>
          <div className={row} style={{ gap: 6, flexWrap: "nowrap" }}>
            <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => trackTopic(t)} title="Add to pipeline">
              Track
            </button>
            <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => toggleOpen(t.topicId)} title="Details">
              {expanded ? "▲" : "▼"}
            </button>
          </div>
        </td>
      </tr>
      {expanded && (
        <tr className="bg-white/[0.02]">
          <td colSpan={7}>
            <div style={{ marginBottom: 8 }}>
              <TopicDates t={t} />
            </div>
            {m && (m.phrases?.length || m.reasons?.length) ? (
              <div className={row} style={{ gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                {(m.phrases || []).slice(0, 8).map((p) => (
                  <span className={tagCls} key={p}>
                    {p}
                  </span>
                ))}
                {(m.reasons || []).slice(0, 4).map((r) => (
                  <span className={tagCls} key={r}>
                    {r}
                  </span>
                ))}
              </div>
            ) : null}
            <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
              <button
                className={btn({ variant: "ghost", size: "sm" })}
                onClick={() => flintOne(t)}
                disabled={flintBusy != null || deepRunning}
                title="Creative sparks from tools on the ME resume only."
              >
                {flintBusy === t.topicId ? "Flint thinking…" : "Flint this topic"}
              </button>
              <button
                className={btn({ variant: "ghost", size: "sm" })}
                onClick={() => councilOne(t)}
                disabled={deepRunning || (Number(m?.score ?? 0) < councilThreshold && !canMasterOverride)}
                title={
                  Number(m?.score ?? 0) < councilThreshold && !canMasterOverride
                    ? `Requires score >= ${councilThreshold} or Master role`
                    : ""
                }
              >
                Council this topic
              </button>
              <Link
                to={`/work/${t.topicId}`}
                state={{ topic: t }}
                className={btn({ variant: "ghost", size: "sm" })}
                style={{ textDecoration: "none" }}
              >
                Open workspace →
              </Link>
              <Link to={`/topic/${t.topicId}`} state={{ topic: t }} className={textMeta}>
                Classic view
              </Link>
            </div>
            <div className={textMeta} style={{ marginTop: 6 }}>
              Cost hint: full council is ~12 model calls (~$0.02/topic on gpt-oss-120b from live
              run metrics). Fit/reason first is usually cheaper.
            </div>
            {m && (
              <>
                {Number(m.score ?? 0) < councilThreshold && !canMasterOverride && (
                  <div className={textMeta} style={{ marginTop: 6 }}>
                    Council blocked: score {Number(m.score ?? 0).toFixed(1)} &lt;{" "}
                    {councilThreshold}. Master/user_Master/super_admin required.
                  </div>
                )}
                <WhyMatched
                  topicId={t.topicId}
                  topicCode={m.topic_code}
                  reason={m.llm_reason}
                  open
                  onReason={(text) => rememberReason(t.topicId, text)}
                />
              </>
            )}
            {flintByTopic[t.topicId] && (
              <div className={card} style={{ marginTop: 10, background: "var(--panel-2)", borderColor: "#e6c07b" }}>
                <FlintCard rec={flintByTopic[t.topicId]} />
                <div style={{ marginTop: 10 }}>
                  <AgentChat topicId={t.topicId} agent="Flint" topicsMeta={{ [t.topicId]: topicMeta(t) }} compact />
                </div>
              </div>
            )}
          </td>
        </tr>
      )}
    </Fragment>
  );
}
