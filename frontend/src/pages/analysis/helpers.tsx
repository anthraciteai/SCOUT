import { card, kv, textMeta } from "../../ui";
import type { AgentResult } from "../../types";

export const AGENT_COLORS: Record<string, string> = {
  Canari: "#35d07f",
  Vein: "#ff7a1a",
  Vien: "#ff7a1a",
  Anthracite: "#a3a9b4",
  Collier: "#c98b3a",
  Hewer: "#e0704f",
  Flint: "#ffc24b",
  Davy: "#8a7bff",
};

export function recClass(rec?: string) {
  const v = (rec || "").toUpperCase();
  if (v === "GO") return "green";
  if (v === "LEAN GO") return "green";
  if (v === "LEAN NO-GO") return "yellow";
  if (v === "NO-GO") return "red";
  return "muted";
}

export function List({ items }: { items?: unknown }) {
  if (!Array.isArray(items) || items.length === 0) return <span className={textMeta}>—</span>;
  return (
    <ul className="tight">
      {items.map((x, i) => (
        <li key={i}>{String(x)}</li>
      ))}
    </ul>
  );
}

export function AgentCard({ name, data }: { name: string; data: AgentResult }) {
  const color = AGENT_COLORS[name] || "#8b949e";
  return (
    <div className={card}>
      <div className="mb-1.5 flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 rounded-full shadow-[0_0_8px_currentColor]"
          style={{ background: color, color }}
        />
        <strong className="text-ink">{name}</strong>
        <span className="text-[12.5px] text-muted">· {data._role}</span>
      </div>
      {Object.entries(data)
        .filter(([k]) => k !== "_role")
        .map(([k, v]) => (
          <div key={k} style={{ marginBottom: 6 }}>
            <div className={kv}>{k.replace(/_/g, " ")}</div>
            {Array.isArray(v) ? (
              <List items={v} />
            ) : (
              <div style={{ fontSize: 13 }}>{String(v)}</div>
            )}
          </div>
        ))}
    </div>
  );
}
