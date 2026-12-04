import { card, cx, row, spread, textMeta } from "../ui";
import { useState } from "react";
import AgentChat from "./AgentChat";
import { AGENTS, COLORS, CONTRIBUTES, ORDER, ROLES, SLICES, type AgentName } from "./agentWorkspace";

export default function ProposalAgents({
  topicId,
  proposalText,
}: {
  topicId: string;
  proposalText: string;
}) {
  const [agent, setAgent] = useState<AgentName>("Flint");
  const spec = AGENTS[agent];
  return (
    <div className={card}>
      <div className={cx(row, spread)}>
        <div>
          <h3 style={{ margin: 0 }}>Work the draft with an agent</h3>
          <div className={textMeta}>
            Product voices map that product to this SBIR. They write the sections that are theirs.
          </div>
        </div>
      </div>
      <div className={row} style={{ marginTop: 10, gap: 6, flexWrap: "wrap" }}>
        {ORDER.map((name) => (
          <button
            key={name}
            className={agent === name ? "small" : "ghost small"}
            style={
              agent === name
                ? { background: COLORS[name], color: "#04121f" }
                : { borderColor: COLORS[name], color: COLORS[name] }
            }
            onClick={() => setAgent(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <p className={textMeta} style={{ margin: "8px 0 6px" }}>
        {ROLES[agent]} — {spec.because}
      </p>
      <div className="mt-2 text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">Reads</div>
      <div className="mb-2 mt-1.5 flex flex-wrap gap-1.5">
        {spec.reads.map((id) => (
          <span
            key={id}
            className="inline-flex items-center rounded-full border border-hairstrong px-2.5 py-1 text-[11.5px] font-semibold text-ink"
          >
            {SLICES[id].label}
          </span>
        ))}
      </div>
      <div className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
        Writes into this draft
      </div>
      <div className="mb-2.5 mt-1.5 flex flex-wrap gap-1.5">
        {spec.contributes.map((id) => (
          <span
            key={id}
            title={CONTRIBUTES[id].hint}
            className="inline-flex items-center rounded-full border border-green/40 bg-green/10 px-2.5 py-1 text-[11.5px] font-semibold text-green"
          >
            {CONTRIBUTES[id].label}
          </span>
        ))}
      </div>
      <AgentChat topicId={topicId} agent={agent} proposalText={proposalText} />
    </div>
  );
}
