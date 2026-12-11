import { colorFor, type AgentName } from "../agentWorkspace";

/** A clearly-clickable voice chip: colored dot + tinted fill + colored border.
 *  Selected = solid fill in the voice color. `has` marks voices already run. */
export default function AgentPill({
  name,
  on,
  has,
  onClick,
}: {
  name: AgentName;
  on: boolean;
  has: boolean;
  onClick: () => void;
}) {
  const color = colorFor(name);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className="group inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-all duration-150 hover:-translate-y-px"
      style={
        on
          ? {
              background: color,
              color: "#0a0b0d",
              borderColor: color,
              boxShadow: `0 8px 22px -10px ${color}`,
            }
          : {
              background: `${color}14`,
              color: "#e8eaed",
              borderColor: `${color}66`,
            }
      }
    >
      <span
        className="h-2 w-2 flex-none rounded-full"
        style={{
          background: on ? "#0a0b0d" : color,
          boxShadow: on ? "none" : `0 0 6px ${color}`,
        }}
      />
      {name}
      {has && (
        <span
          className="text-[11px] font-bold leading-none"
          style={{ color: on ? "#0a0b0d" : color, opacity: on ? 0.6 : 1 }}
          title="Already run"
        >
          ✓
        </span>
      )}
    </button>
  );
}
