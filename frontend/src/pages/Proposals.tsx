import { card, grow, row, spinner, stream, subtitle } from "../ui";
import TeamCard from "../components/TeamCard";
import ProposalAgents from "../components/ProposalAgents";
import PastReviews from "../components/PastReviews";
import ProposalStatusChart from "../components/ProposalStatusChart";
import TaskGantt from "../components/TaskGantt";
import CostStudio from "../components/CostStudio";
import { useProposals } from "./proposals/useProposals";
import ProposalList from "./proposals/ProposalList";
import ProposalEditor from "./proposals/ProposalEditor";
import ReferenceLibrary from "./proposals/ReferenceLibrary";

export default function Proposals() {
  const p = useProposals();

  return (
    <div>
      <h1>Proposals</h1>
      <p className={subtitle}>
        Draft proposals and get live LLM feedback while you write. Every persona review
        (Technical, Military, Researcher) is snapshotted so you can browse past reads and
        watch how the proposal improves.
      </p>

      <ProposalStatusChart proposals={p.list} reviewCounts={p.reviewCounts} />

      <ReferenceLibrary />

      <div className={row} style={{ alignItems: "flex-start", gap: 16 }}>
        {/* List */}
        <ProposalList p={p} />

        {/* Editor */}
        <div className={grow}>
          <ProposalEditor p={p} />

          {(p.teamRec || p.teamLoading) && (
            <div className={card} style={{ borderColor: "#c98b3a" }}>
              <h3 style={{ marginTop: 0 }}>
                Team recommendations{" "}
                {p.teamLoading && <span className={spinner}>· Collier is thinking…</span>}
              </h3>
              {p.teamRec && <TeamCard rec={p.teamRec} />}
            </div>
          )}

          {p.current && (
            <TaskGantt
              proposalId={p.current.id}
              proposalChars={p.content.length}
              proposalSha={p.contentSha}
            />
          )}

          {p.current && (
            <CostStudio proposalId={p.current.id} proposalTitle={p.title} />
          )}

          {p.current && (
            <PastReviews
              proposalId={p.current.id}
              currentSha={p.contentSha}
              proposalChars={p.content.length}
            />
          )}

          {p.topicId && <ProposalAgents topicId={p.topicId} proposalText={p.content} />}

          {(p.feedback || p.streaming) && (
            <div className={card}>
              <h3>LLM feedback {p.streaming && <span className={spinner}>· generating…</span>}</h3>
              <pre className={stream}>{p.feedback || "…"}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
