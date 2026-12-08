import type { AgentResult, HewerResult, TeamRecommendation } from "../../types";
import HewerCard from "../HewerCard";
import TeamCard from "../TeamCard";
import FlintCard, { type FlintResult } from "../FlintCard";
import ErrorBoundary from "../ErrorBoundary";
import SmartResult from "./SmartResult";

export function renderAgent(name: string, data: AgentResult) {
  // Cards self-wrap in their own boundary; SmartResult needs one here so a
  // malformed generic result can't white-screen the workspace.
  if (name === "Hewer") return <HewerCard rec={data as HewerResult} />;
  if (name === "Collier") return <TeamCard rec={data as TeamRecommendation} />;
  if (name === "Flint") return <FlintCard rec={data as FlintResult} />;
  return (
    <ErrorBoundary label={`${name}’s take`} resetKey={data}>
      <SmartResult name={name} data={data} />
    </ErrorBoundary>
  );
}
