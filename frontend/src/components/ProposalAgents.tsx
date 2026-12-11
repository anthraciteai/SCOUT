import { btn, card } from "../ui";
import { useState } from "react";
import AgentChat from "./AgentChat";
import AgentPill from "./agent-stepper/AgentPill";
import {
  CONTRIBUTES,
  SLICES,
  TEAM_VOICES,
  colorFor,
  roleFor,
  specFor,
  useProductVoices,
  type AgentName,
} from "./agentWorkspace";

export default function ProposalAgents({
  topicId,
  proposalText,
}: {
  topicId: string;
  proposalText: string;
}) {
  const [agent, setAgent] = useState<AgentName>("Flint");
  const [prefill, setPrefill] = useState("");
  const [prefillNonce, setPrefillNonce] = useState(0);

  const productVoices = useProductVoices().map((p) => p.name);
  const spec = specFor(agent);
  const accent = colorFor(agent);
  const sections = spec.contributes.map((id) => CONTRIBUTES[id].label).join(" + ");

  function draftWith() {
    const grounded = agent === "Flint" ? "the tools on my ME resume" : "what we already ship";
    setPrefill(
      `Draft the ${sections} for this proposal. Ground it strictly in the topic ` +
        `objective/description and ${grounded} — no invented tools or metrics. ` +
        `Return proposal-ready prose I can paste straight into the draft.`,
    );
    setPrefillNonce((n) => n + 1);
  }

  return (
    <div className={card} data-proposal-agents>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="m-0 text-[15px] font-bold text-ink">Draft a solution with a voice</h3>
          <p className="mt-1 mb-0 text-[12.5px] leading-relaxed text-muted">
            Pick a voice, then draft the sections it owns straight into this proposal. Product
            voices map a product to the SBIR; team voices shape how we&apos;d bid it.
          </p>
        </div>
      </div>

      {/* Voice picker — grouped, mirrors the topic workspace */}
      <div className="mt-3 flex flex-col gap-1.5 rounded-2xl border border-hair bg-surface2/40 p-4">
        <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">
          Product voices · does this SBIR map?
        </div>
        <div className="mt-0.5 flex flex-wrap gap-2">
          {productVoices.map((name) => (
            <AgentPill
              key={name}
              name={name}
              on={agent === name}
              has={false}
              onClick={() => setAgent(name)}
            />
          ))}
        </div>
        <div className="mt-3.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">
          Team voices · how would we bid it
        </div>
        <div className="mt-0.5 flex flex-wrap gap-2">
          {TEAM_VOICES.map((name) => (
            <AgentPill
              key={name}
              name={name}
              on={agent === name}
              has={false}
              onClick={() => setAgent(name)}
            />
          ))}
        </div>
      </div>

      {/* Selected voice + the draft action */}
      <div className="mt-3.5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full shadow-[0_0_8px_currentColor]"
              style={{ background: accent, color: accent }}
            />
            <strong className="text-[14px] text-ink">{agent}</strong>
            <span className="text-[12.5px] text-muted">· {roleFor(agent)}</span>
          </div>
          <p className="mt-1.5 mb-0 text-[12.5px] leading-relaxed text-muted">{spec.because}</p>
        </div>
        <button
          className={btn()}
          onClick={draftWith}
          style={{ background: accent, color: "#0a0b0d", borderColor: accent }}
          title={`Have ${agent} draft the ${sections} into this proposal`}
        >
          Draft a solution using {agent}
        </button>
      </div>

      {/* Reads */}
      <div className="mt-3 text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
        Reads
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {spec.reads.map((id) => (
          <span
            key={id}
            className="inline-flex items-center rounded-full border border-hairstrong bg-surface2 px-2.5 py-1 text-[11.5px] font-medium text-muted"
          >
            {SLICES[id].label}
          </span>
        ))}
      </div>

      {/* Writes */}
      <div className="mt-2.5 text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
        Writes into this draft
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {spec.contributes.map((id) => (
          <span
            key={id}
            title={CONTRIBUTES[id].hint}
            className="inline-flex items-center rounded-full border border-green/40 bg-green/10 px-2.5 py-1 text-[11.5px] font-medium text-green"
          >
            {CONTRIBUTES[id].label}
          </span>
        ))}
      </div>

      <div className="mt-3.5">
        <AgentChat
          topicId={topicId}
          agent={agent}
          proposalText={proposalText}
          prefill={prefill}
          prefillNonce={prefillNonce}
          prefillSend
        />
      </div>
    </div>
  );
}
