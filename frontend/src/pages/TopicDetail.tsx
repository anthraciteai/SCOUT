import { empty, spinner } from "../ui";
import AgentStepper from "../components/AgentStepper";
import { useTopicDetail } from "./topic-detail/useTopicDetail";
import TopicHeader from "./topic-detail/TopicHeader";
import BidStatusBar from "./topic-detail/BidStatusBar";
import FullCouncilCard from "./topic-detail/FullCouncilCard";
import ObjectivesCard from "./topic-detail/ObjectivesCard";
import ProgramOfficeCard from "./topic-detail/ProgramOfficeCard";
import SourceTabs from "./topic-detail/SourceTabs";

export default function TopicDetail() {
  const d = useTopicDetail();
  const { loading, topic, run } = d;

  if (loading) return <div className={spinner}>Loading topic…</div>;
  if (!topic) return <div className={empty}>Topic not found.</div>;

  return (
    <div className="flex flex-col gap-4">
      <TopicHeader d={d} />
      <BidStatusBar d={d} />

      {/* The decision workspace: bid brief + collapsible per-voice drill-down */}
      <AgentStepper topic={topic} seed={run?.result?.agents} />

      {/* What the topic actually wants — read this to understand the SBIR */}
      <ObjectivesCard d={d} />
      <ProgramOfficeCard d={d} />

      <FullCouncilCard d={d} />
      <SourceTabs d={d} />
    </div>
  );
}
