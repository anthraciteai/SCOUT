import { COLORS, type AgentName } from "../agentWorkspace";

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
  const color = COLORS[name];
  const style: React.CSSProperties = on
    ? {
        background: color,
        color: "#0a0b0d",
        borderColor: color,
        boxShadow: `0 10px 26px -12px ${color}, 0 0 0 1px ${color}`,
      }
    : has
      ? { borderColor: `${color}80`, color, background: `${color}14` }
      : {};
  return (
    <button
      className={`${on ? "small" : "ghost small"} inline-flex items-center gap-1.5`}
      style={style}
      onClick={onClick}
    >
      {name}
      {has && (
        <span
          className="inline-block w-1.5 h-1.5 rounded-full"
          style={{ background: on ? "#0a0b0d" : color, opacity: on ? 0.55 : 1 }}
        />
      )}
    </button>
  );
}
