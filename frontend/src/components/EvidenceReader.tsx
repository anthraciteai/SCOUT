import { useMemo, useRef, useState } from "react";
import {
  buildEvidenceModel,
  colorForReq,
  rgba,
  type EvidenceInput,
} from "../lib/evidence";

export type FitStatus = "meets" | "partial" | "gap";

export interface EvidenceRequirement extends EvidenceInput {
  need: string;
  evidence?: string;
  /** When present, the reader colors by fit and shows the coverage note. */
  status?: FitStatus;
  /** Why it fits (your matched capability) or what's missing. */
  note?: string;
}

const STATUS_COLOR: Record<FitStatus, string> = {
  meets: "#35d07f",
  partial: "#ffc24b",
  gap: "#ff5d5d",
};

const STATUS_LABEL: Record<FitStatus, string> = {
  meets: "You meet this",
  partial: "Partial",
  gap: "Gap",
};

/**
 * Two-pane evidence reader. Left: the extracted requirements. Right: the raw
 * OCR text with each requirement's source sentence highlighted. Interaction is
 * click-to-pin: click a requirement (or a highlighted sentence) to lock the
 * pairing and scroll it into view; click again to clear. Nothing moves while
 * you're reading.
 *
 * When requirements carry a fit `status`, highlights are colored by fit
 * (green = you meet it, amber = partial, red = gap) and the sidebar explains
 * *why* — turning the source text into a fit heat-map.
 */
export default function EvidenceReader({
  text,
  requirements,
}: {
  text: string;
  requirements: EvidenceRequirement[];
}) {
  const model = useMemo(
    () => buildEvidenceModel(text, requirements),
    [text, requirements]
  );
  const [active, setActive] = useState<number | null>(null);
  const segRefs = useRef<Record<number, HTMLSpanElement | null>>({});
  const reqRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const hasStatus = requirements.some((r) => r.status);
  const colorFor = (ri: number): string => {
    const st = requirements[ri]?.status;
    return st ? STATUS_COLOR[st] : colorForReq(ri);
  };

  // Click a requirement: pin it and bring its sentence into view (toggle off
  // if it was already the pinned one).
  function pickReq(ri: number) {
    const next = active === ri ? null : ri;
    setActive(next);
    if (next == null) return;
    const si = model.segmentByReq[next]?.[0];
    if (si != null) segRefs.current[si]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  // Click a highlighted sentence: pin its requirement and scroll the matching
  // requirement card into view on the left.
  function pickSeg(ri: number) {
    const next = active === ri ? null : ri;
    setActive(next);
    if (next == null) return;
    reqRefs.current[next]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(260px,340px)_1fr] items-start">
      {/* Requirements (color key + click targets) */}
      <div className="flex flex-col gap-2 md:max-h-[74vh] md:overflow-y-auto pr-1">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] text-faint font-bold uppercase tracking-[0.1em]">
            {model.locatedCount}/{requirements.length} grounded in the text
          </div>
          {active != null && (
            <button
              type="button"
              onClick={() => setActive(null)}
              className="rounded-full border border-hairstrong px-2 py-0.5 text-[10.5px] font-bold text-muted transition-colors hover:text-ink"
            >
              clear
            </button>
          )}
        </div>
        {hasStatus && (
          <div className="flex flex-wrap gap-2 pb-1">
            {(Object.keys(STATUS_COLOR) as FitStatus[]).map((st) => (
              <span key={st} className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLOR[st] }} />
                {STATUS_LABEL[st]}
              </span>
            ))}
          </div>
        )}
        {requirements.map((r, ri) => {
          const color = colorFor(ri);
          const located = (model.segmentByReq[ri]?.length ?? 0) > 0;
          const on = active === ri;
          const dim = active != null && !on;
          return (
            <div
              key={ri}
              ref={(el) => {
                reqRefs.current[ri] = el;
              }}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              onClick={() => pickReq(ri)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  pickReq(ri);
                }
              }}
              className="rounded-xl p-3 cursor-pointer transition-all"
              style={{
                border: `1px solid ${on ? color : "var(--border)"}`,
                background: on ? rgba(color, 0.14) : "var(--surface-2)",
                boxShadow: on ? `0 0 0 1px ${color}, inset 3px 0 0 ${color}` : undefined,
                opacity: dim ? 0.55 : 1,
              }}
            >
              <div className="flex items-start gap-2.5">
                <span
                  className="mt-1 h-2.5 w-2.5 rounded-full flex-none"
                  style={{ background: color }}
                />
                <div className="min-w-0">
                  {r.status && (
                    <span
                      className="mb-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                      style={{ border: `1px solid ${color}`, color }}
                    >
                      {STATUS_LABEL[r.status]}
                    </span>
                  )}
                  <div className="text-[13.5px] leading-snug text-ink">{r.need}</div>
                  {r.note && (
                    <div className="text-[12.5px] mt-1.5 font-medium" style={{ color }}>
                      {r.status === "gap" ? "Missing: " : "You have: "}
                      <span className="font-normal text-muted">{r.note}</span>
                    </div>
                  )}
                  {!located && (
                    <div className="text-[11px] text-faint mt-1">
                      no matching sentence in the source
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Raw OCR with highlighted evidence sentences */}
      <div
        className="rounded-xl p-5 text-[14.5px] leading-[1.95] whitespace-pre-wrap break-words md:max-h-[74vh] overflow-y-auto"
        style={{ border: "1px solid var(--border)", background: "var(--surface-2)" }}
      >
        {model.segments.map((seg, si) => {
          if (seg.reqs.length === 0) {
            return <span key={si}>{seg.text}</span>;
          }
          const primary = seg.reqs[0];
          const color = colorFor(primary);
          const on = active != null && seg.reqs.includes(active);
          const dim = active != null && !on;
          const tip = seg.reqs
            .map((ri) => {
              const r = requirements[ri];
              if (!r) return "";
              const label = r.status ? `[${STATUS_LABEL[r.status]}] ` : "";
              const why = r.note ? ` — ${r.status === "gap" ? "missing" : "you have"}: ${r.note}` : "";
              return `${label}${r.need}${why}`;
            })
            .filter(Boolean)
            .join("\n");
          return (
            <span
              key={si}
              ref={(el) => {
                segRefs.current[si] = el;
              }}
              title={tip}
              onClick={() => pickSeg(primary)}
              className="rounded cursor-pointer transition-colors"
              style={{
                background: rgba(color, on ? 0.45 : dim ? 0.08 : 0.18),
                boxShadow: on ? `inset 0 -2px 0 ${color}` : `inset 0 -2px 0 ${rgba(color, 0.45)}`,
                padding: "1px 2px",
              }}
            >
              {seg.text}
            </span>
          );
        })}
      </div>
    </div>
  );
}
