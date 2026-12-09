import { cx, kv, pill, textMeta } from "../../ui";
import type { RerankLlmModel } from "../../api";
import type { RerankState } from "./useRerankDialog";

function ModelButton({
  m,
  active,
  onPick,
}: {
  m: { id: string; label: string; api: string; blurb: string; recommended?: boolean };
  active: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={cx(
        "w-full rounded-xl border p-3 text-left transition-colors",
        active
          ? "border-ember bg-ember/10"
          : "border-hair bg-surface2/50 hover:border-hairstrong hover:bg-white/[0.04]",
      )}
    >
      <div className="flex items-center gap-2">
        <span className="text-[13.5px] font-bold text-ink">{m.label}</span>
        {m.recommended && <span className={pill("green")}>recommended</span>}
        <span className={cx(textMeta, "ml-auto text-[11px]")}>{m.api}</span>
      </div>
      <div className={cx(textMeta, "mt-1 text-[12px]")}>{m.blurb}</div>
    </button>
  );
}

export default function ModelPicker({ d }: { d: RerankState }) {
  const { opts, llmModel, setLlmModel } = d;
  if (!opts?.can_select_model || (opts.models?.length ?? 0) === 0) return null;

  // Group by provider family, preserving first-seen order.
  const groups: { family: string; models: RerankLlmModel[] }[] = [];
  for (const m of opts.models!) {
    const fam = m.family || "Other";
    let g = groups.find((x) => x.family === fam);
    if (!g) {
      g = { family: fam, models: [] };
      groups.push(g);
    }
    g.models.push(m);
  }

  return (
    <div className="mt-3.5">
      <div className={kv}>LLM for this re-rank (Master)</div>
      <p className={cx(textMeta, "mb-2 mt-1 text-[12px]")}>
        Pick a model to score with — each re-rank is cached as its own column so you can A/B the
        results. Env default: <code>{opts.default_model || "—"}</code>.
      </p>

      <div className="flex flex-col gap-3">
        {groups.map((g) => (
          <div key={g.family}>
            <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">
              {g.family}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {g.models.map((m) => (
                <ModelButton
                  key={m.id}
                  m={m}
                  active={llmModel === m.id}
                  onPick={() => setLlmModel(m.id)}
                />
              ))}
            </div>
          </div>
        ))}

        <button
          type="button"
          onClick={() => setLlmModel("")}
          className={cx(
            "w-full rounded-xl border p-3 text-left transition-colors",
            !llmModel
              ? "border-ember bg-ember/10"
              : "border-hair bg-surface2/50 hover:border-hairstrong hover:bg-white/[0.04]",
          )}
        >
          <div className="text-[13.5px] font-bold text-ink">Env default</div>
          <div className={cx(textMeta, "mt-1 text-[12px]")}>
            Use <code>{opts.default_model || "BEDROCK_MODEL_ID / OLLAMA_MODEL"}</code>.
          </div>
        </button>
      </div>
    </div>
  );
}
