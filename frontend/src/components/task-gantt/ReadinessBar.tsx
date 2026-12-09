import { matchBar, textMeta } from "../../ui";

export default function ReadinessBar({ current, min }: { current: number; min: number }) {
  const pct = Math.min(100, Math.round((current / min) * 100));
  return (
    <div style={{ marginTop: 14 }}>
      <div className={textMeta} style={{ marginBottom: 4, fontSize: 12 }}>
        Draft readiness: {current.toLocaleString()} / {min.toLocaleString()} chars
      </div>
      <div className={matchBar} style={{ height: 8 }}>
        <span
          style={{
            width: `${pct}%`,
            background: pct >= 100 ? "var(--green)" : "var(--amber)",
          }}
        />
      </div>
      <div className={textMeta} style={{ marginTop: 6, fontSize: 12 }}>
        Come back once the Technical Approach + Functional Requirements
        sections have real substance — slicing a stub wastes an LLM turn.
      </div>
    </div>
  );
}
