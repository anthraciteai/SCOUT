import { btn, card, cx, spinner, selbar, textMeta } from "../ui";
import { useNavigate } from "react-router-dom";
import { useToast } from "../toast";
import { useAuth } from "../auth";
import { useSelection } from "../selection";
import MatchBreakdown from "../components/MatchBreakdown";
import JobProgress from "../components/JobProgress";
import RerankDialog from "../components/RerankDialog";
import TopicScatter from "../components/TopicScatter";
import SbirFilterBar from "../components/SbirFilterBar";
import { buildTopicPoints } from "../lib/opportunity";
import { CouncilCard } from "./Analysis";
import { buildPageRows, latestByTopicFrom } from "./topics/helpers";
import { useTopicsRanking } from "./topics/useTopicsRanking";
import { useTopicsBoard } from "./topics/useTopicsBoard";
import MeGate from "./topics/MeGate";
import RankBar from "./topics/RankBar";
import TopicsTable from "./topics/TopicsTable";

export default function Topics() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const selection = useSelection();

  const ranking = useTopicsRanking(toast);
  const board = useTopicsBoard({ inbox: ranking.inbox, setInbox: ranking.setInbox, me: ranking.me, toast });

  const { inbox, loading, scanning, scanJob, error, rerankOpen, setRerankOpen, runScan } = ranking;

  if (loading && !inbox) {
    return <div className={spinner}>Loading topics…</div>;
  }

  const hasResume = Boolean(inbox?.resume && inbox.resume.chars > 0);
  if (!hasResume) {
    return (
      <MeGate
        fileRef={ranking.fileRef}
        uploadResume={ranking.uploadResume}
        uploading={ranking.uploading}
        onPaste={() => navigate("/profile")}
      />
    );
  }

  const allMatches = inbox?.matches || [];
  const latestByTopic = latestByTopicFrom(board.history);
  const { pageRows, total, pages, pageSafe } = buildPageRows({
    useDsip: board.useDsip,
    dsipTopics: board.dsipTopics,
    dsipTotal: board.dsipTotal,
    allMatches,
    matchById: board.matchById,
    filters: board.filters,
    sort: board.sort,
    page: board.page,
  });
  const scatterPoints = buildTopicPoints(
    allMatches,
    new Map(Array.from(latestByTopic, ([k, v]) => [k, { fit_score: v.fit_score, recommendation: v.recommendation }])),
  );

  return (
    <div>
      <RerankDialog open={rerankOpen} onClose={() => setRerankOpen(false)} onConfirm={(body) => runScan(body)} running={scanning} />

      <RankBar ranking={ranking} board={board} user={user} />

      {(error || board.dsipError) && (
        <div className={card} style={{ color: "var(--red)" }}>
          {error || board.dsipError}
        </div>
      )}

      {scanJob ? (
        <JobProgress status={scanJob} label="Re-ranking" />
      ) : (
        scanning && <div className={cx(card, spinner)}>Scanning open topics against your profile…</div>
      )}
      {board.deepProgress && <div className={cx(card, spinner)}>{board.deepProgress}</div>}

      {board.showChart && allMatches.length > 0 && (
        <div className={card}>
          <MatchBreakdown matches={allMatches} />
          {scatterPoints.length > 0 && (
            <>
              <p className={textMeta} style={{ marginTop: 12 }}>
                Match score (x) vs Council fit (y). Gold ring = you&apos;ve scored fit.
              </p>
              <TopicScatter points={scatterPoints} scoredIds={board.scoredIds} />
            </>
          )}
        </div>
      )}

      <SbirFilterBar
        filters={board.filters}
        onChange={board.setFilter}
        onClear={board.clearFilters}
        sort={board.sort}
        onSort={board.setSortMode}
        solicitations={board.solicitations}
        releases={board.releases}
        releasesLoading={board.releasesLoading}
        onSearch={() => board.goPage(0)}
        searching={board.dsipLoading}
      />

      {board.useDsip && board.dsipLoading && <div className={cx(card, spinner)}>Searching DSIP…</div>}

      <TopicsTable
        pageRows={pageRows}
        latestByTopic={latestByTopic}
        total={total}
        pages={pages}
        pageSafe={pageSafe}
        board={board}
        selection={selection}
      />

      {selection.ids.length > 0 && (
        <div className={selbar}>
          <span>
            <strong>{selection.ids.length}</strong> topic{selection.ids.length > 1 ? "s" : ""} selected
          </span>
          <button className={btn()} type="button" onClick={() => navigate("/analysis")}>
            Run council →
          </button>
        </div>
      )}

      {board.deepRuns.map((r) => (
        <CouncilCard key={r.id} run={r} />
      ))}
    </div>
  );
}
