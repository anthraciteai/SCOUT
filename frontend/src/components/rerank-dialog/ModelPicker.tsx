import { kv, textMeta } from "../../ui";
import type { RerankState } from "./useRerankDialog";

export default function ModelPicker({ d }: { d: RerankState }) {
  const { opts, llmModel, setLlmModel } = d;
  if (!opts?.can_select_model || (opts.models?.length ?? 0) === 0) return null;
  return (
    <div style={{ marginTop: 14 }}>
      <div className={kv}>LLM for this re-rank (Master)</div>
      <p className={textMeta} style={{ margin: "4px 0 8px", fontSize: 12 }}>
        Default env model: <code>{opts.default_model || "—"}</code>.
      </p>
      <div style={{ display: "grid", gap: 8 }}>
        {opts.models!.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setLlmModel(m.id)}
            style={{
              textAlign: "left",
              border: `1px solid ${llmModel === m.id ? "var(--accent)" : "var(--border)"}`,
              background: llmModel === m.id ? "rgba(255,122,26,0.12)" : "transparent",
              padding: "10px 12px",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <strong style={{ fontSize: 14 }}>{m.label}</strong>
              {m.recommended && (
                <span className={textMeta} style={{ fontSize: 11, color: "var(--accent)" }}>
                  recommended
                </span>
              )}
              <span className={textMeta} style={{ fontSize: 11, marginLeft: "auto" }}>
                {m.api}
              </span>
            </div>
            <div className={textMeta} style={{ fontSize: 12, marginTop: 4 }}>
              {m.blurb}
            </div>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setLlmModel("")}
          style={{
            textAlign: "left",
            border: `1px solid ${!llmModel ? "var(--accent)" : "var(--border)"}`,
            background: !llmModel ? "rgba(255,122,26,0.12)" : "transparent",
            padding: "10px 12px",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          <strong style={{ fontSize: 14 }}>Env default</strong>
          <div className={textMeta} style={{ fontSize: 12, marginTop: 4 }}>
            Use <code>{opts.default_model || "BEDROCK_MODEL_ID / OLLAMA_MODEL"}</code>.
          </div>
        </button>
      </div>
    </div>
  );
}
