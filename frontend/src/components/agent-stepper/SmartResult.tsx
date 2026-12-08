import { stream } from "../../ui";
import type { AgentResult } from "../../types";
import { COLORS, asList, type AgentName } from "../agentWorkspace";
import {
  CAVEAT_LABELS,
  PROSE_LABELS,
  REQ_STATUS,
  SCORE_LABELS,
  SIGNAL_META,
  STRENGTH_LABELS,
  WHY_KEYS,
} from "./smartResultMeta";

/** Human-friendly result: verdict + a prominent "Why", strengths, then caveats. */
export default function SmartResult({ name, data }: { name: string; data: AgentResult }) {
  if (data?.raw) return <pre className={stream}>{String(data.raw)}</pre>;
  const d = data as Record<string, unknown>;

  const signal = typeof d.signal === "string" ? (d.signal as string).toLowerCase() : "";
  const sig = SIGNAL_META[signal];
  const mapsBool = typeof d.maps_to_canari === "boolean" ? (d.maps_to_canari as boolean) : undefined;
  const recommendation = typeof d.recommendation === "string" ? (d.recommendation as string) : "";
  const risk = typeof d.technical_risk === "string" ? (d.technical_risk as string) : "";
  const riskMeta = risk ? SIGNAL_META[risk.toLowerCase()] : undefined;

  const whyKey = WHY_KEYS.find((k) => typeof d[k] === "string" && (d[k] as string).trim());
  const why = whyKey ? String(d[whyKey]) : "";

  // Requirement-by-requirement grounding: each need cites the SBIR text (evidence)
  // and where it appears, so gaps point at the exact part of the topic.
  const requirements = Array.isArray(d.requirements)
    ? (d.requirements as Record<string, unknown>[]).filter((r) => r && typeof r === "object")
    : [];

  const scoreChips = Object.entries(SCORE_LABELS)
    .filter(([k]) => typeof d[k] === "number")
    .map(([k, lbl]) => `${d[k]} ${lbl}`);

  const verdictLabel =
    sig?.label ||
    (mapsBool === true ? "Maps" : mapsBool === false ? "Doesn’t map" : "") ||
    recommendation;
  const verdictColor =
    sig?.color ||
    (mapsBool === true ? "#35d07f" : mapsBool === false ? "#e0704f" : COLORS[name as AgentName] || "#8a7bff");

  const handled = new Set<string>([
    "_role",
    "signal",
    "maps_to_canari",
    "recommendation",
    "technical_risk",
    "requirements",
    ...(whyKey ? [whyKey] : []),
    ...Object.keys(SCORE_LABELS),
  ]);
  // When we have grounded requirements, they subsume the flat match/gap lists.
  if (requirements.length) {
    ["objective_matches", "capability_matches", "gaps", "capability_gaps"].forEach((k) =>
      handled.add(k),
    );
  }

  const strengths = Object.entries(STRENGTH_LABELS)
    .map(([k, lbl]) => {
      handled.add(k);
      return { lbl, items: asList(d[k]) };
    })
    .filter((s) => s.items.length);

  const caveats = Object.entries(CAVEAT_LABELS)
    .map(([k, lbl]) => {
      handled.add(k);
      return { lbl, items: asList(d[k]) };
    })
    .filter((s) => s.items.length);

  const prose = Object.entries(PROSE_LABELS)
    .map(([k, lbl]) => {
      handled.add(k);
      const v = d[k];
      return { lbl, text: typeof v === "string" ? v.trim() : "" };
    })
    .filter((p) => p.text);

  // Keep anything we didn't explicitly place, but quietly at the end.
  const leftover = Object.entries(d).filter(
    ([k, v]) => !handled.has(k) && v != null && v !== "" && !(Array.isArray(v) && v.length === 0),
  );

  return (
    <div className="flex flex-col gap-2.5">
      {(verdictLabel || riskMeta || scoreChips.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {verdictLabel && (
            <span
              className="inline-block rounded-full border px-2.5 py-[3px] text-[11.5px] font-semibold tracking-[0.01em]"
              style={{
                background: `${verdictColor}22`,
                borderColor: verdictColor,
                color: verdictColor,
              }}
            >
              {verdictLabel}
            </span>
          )}
          {riskMeta && (
            <span
              className="inline-block rounded-full border px-2.5 py-[3px] text-[11.5px] font-semibold"
              style={{ borderColor: riskMeta.color, color: riskMeta.color }}
            >
              {riskMeta.label}
            </span>
          )}
          {scoreChips.map((c) => (
            <span key={c} className="text-[12.5px] text-muted">
              {c}
            </span>
          ))}
        </div>
      )}

      {why && (
        <p className="m-0 text-[14px] leading-relaxed text-ink">
          <strong className="font-semibold text-muted">Why: </strong>
          {why}
        </p>
      )}

      {requirements.length > 0 && (
        <div className="mt-1">
          <div className="mb-1.5 text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
            Requirements ↔ {name} (from the SBIR)
          </div>
          <div className="mt-1.5 flex flex-col gap-2">
            {requirements.map((r, i) => {
              const status = String(r.status || "").toLowerCase();
              const sm = REQ_STATUS[status] || REQ_STATUS.partial;
              const evidence = typeof r.evidence === "string" ? r.evidence.trim() : "";
              const where = typeof r.where === "string" ? r.where.trim() : "";
              const need =
                (typeof r.need === "string" && r.need) ||
                (typeof r.point === "string" && r.point) ||
                "";
              return (
                <div key={i} className="flex items-start gap-2.5">
                  <span
                    className="mt-px w-[58px] shrink-0 rounded-full border px-2 py-0.5 text-center text-[10.5px] font-bold uppercase tracking-[0.03em]"
                    style={{ background: `${sm.color}22`, borderColor: sm.color, color: sm.color }}
                  >
                    {sm.label}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] leading-snug text-ink">{String(need)}</div>
                    {evidence && (
                      <div className="mt-0.5 pl-2 text-[12.5px] italic text-muted">
                        “{evidence}”
                        {where && <span className="not-italic"> — {where}</span>}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {strengths.map((s) => (
        <div key={s.lbl}>
          <div className="mb-1 text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
            {s.lbl}
          </div>
          <ul className="m-0 list-disc space-y-0.5 pl-4 text-[13px] text-ink">
            {s.items.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      ))}

      {prose.map((p) => (
        <div key={p.lbl}>
          <div className="mb-1 text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
            {p.lbl}
          </div>
          <div className="text-[13px] leading-relaxed text-ink">{p.text}</div>
        </div>
      ))}

      {caveats.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer text-[12.5px] text-muted">
            Caveats ({caveats.reduce((n, c) => n + c.items.length, 0)})
          </summary>
          {caveats.map((c) => (
            <div key={c.lbl} className="mt-1.5">
              <div className="mb-1 text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
                {c.lbl}
              </div>
              <ul className="m-0 list-disc space-y-0.5 pl-4 text-[13px] text-ink">
                {c.items.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      )}

      {leftover.map(([k, v]) => (
        <div key={k}>
          <div className="mb-1 text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
            {k.replace(/_/g, " ")}
          </div>
          {Array.isArray(v) ? (
            <ul className="m-0 list-disc space-y-0.5 pl-4 text-[13px] text-ink">
              {asList(v).map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          ) : (
            <div className="text-[13px] leading-relaxed text-ink">
              {typeof v === "object" ? JSON.stringify(v) : String(v)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
