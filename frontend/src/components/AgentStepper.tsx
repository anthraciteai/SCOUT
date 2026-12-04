import { badge, btn, card, cx, stream, tagCls } from "../ui";
import { useEffect, useRef, useState } from "react";
import { AnalysisApi, CatalogApi, OrgApi } from "../api";
import type { AgentResult, HewerResult, Topic, TeamRecommendation } from "../types";
import { topicMeta } from "../lib/topicDisplay";
import HewerCard, { liftColor } from "./HewerCard";
import TeamCard from "./TeamCard";
import FlintCard, { type FlintResult } from "./FlintCard";
import ChatDrawer from "./ChatDrawer";
import BidBrief from "./BidBrief";
import ErrorBoundary from "./ErrorBoundary";
import {
  AGENTS,
  COLORS,
  CONTRIBUTES,
  ORDER,
  PRODUCT_VOICES,
  ROLES,
  SLICES,
  TEAM_VOICES,
  type AgentName,
  type ContributeId,
  type SliceId,
  asList,
  normalizeAgentResults,
  productHeadings,
  stripHtml,
} from "./agentWorkspace";

function AgentPill({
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

// A verdict word derived from the agent's signal / risk rating.
const SIGNAL_META: Record<string, { label: string; color: string }> = {
  green: { label: "Strong fit", color: "#35d07f" },
  yellow: { label: "Partial fit", color: "#ffc24b" },
  red: { label: "Weak fit", color: "#e0704f" },
  low: { label: "Low risk", color: "#35d07f" },
  medium: { label: "Some risk", color: "#ffc24b" },
  high: { label: "High risk", color: "#e0704f" },
};

// Per-requirement status → badge label + color.
const REQ_STATUS: Record<string, { label: string; color: string }> = {
  meets: { label: "Meets", color: "#35d07f" },
  partial: { label: "Partial", color: "#ffc24b" },
  gap: { label: "Gap", color: "#ff5d5d" },
};

// Fields that carry the agent's core reasoning — this is the "why".
const WHY_KEYS = [
  "quick_take",
  "technical_summary",
  "rationale",
  "lift_rationale",
  "decision_summary",
  "strategic_value",
  "persona_read",
];

// Arrays framed as positives, shown up front.
const STRENGTH_LABELS: Record<string, string> = {
  objective_matches: "Where it lines up",
  capability_matches: "Capabilities that fit",
  capabilities_in_play: "Capabilities in play",
  reuse_as_is: "Reuse as-is",
  top_strengths: "Top strengths",
  covered_by_you: "Already covered by you",
  suggested_approach: "Suggested approach",
};

// Arrays framed as caveats — tucked into a collapsed section, not alarming.
const CAVEAT_LABELS: Record<string, string> = {
  gaps: "Gaps to close",
  capability_gaps: "Capability gaps",
  top_risks: "Watch-outs",
  risks: "Watch-outs",
  do_not_fake: "Don’t overclaim",
};

// Scalar prose fields worth a label.
const PROSE_LABELS: Record<string, string> = {
  customer_need: "Customer need",
  competition_landscape: "Competition",
  transition_path: "Transition path",
  notes: "Notes",
};

// Numeric scores rendered as small chips.
const SCORE_LABELS: Record<string, string> = {
  confidence: "confidence",
  technical_fit_score: "fit",
  win_probability: "win prob",
  fit_score: "fit",
};

/** Human-friendly result: verdict + a prominent "Why", strengths, then caveats. */
function SmartResult({ name, data }: { name: string; data: AgentResult }) {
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

function renderAgent(name: string, data: AgentResult) {
  // Cards self-wrap in their own boundary; SmartResult needs one here so a
  // malformed generic result can't white-screen the workspace.
  if (name === "Hewer") return <HewerCard rec={data as HewerResult} />;
  if (name === "Collier") return <TeamCard rec={data as TeamRecommendation} />;
  if (name === "Flint") return <FlintCard rec={data as FlintResult} />;
  return (
    <ErrorBoundary label={`${name}’s take`} resetKey={data}>
      <SmartResult name={name} data={data} />
    </ErrorBoundary>
  );
}

export default function AgentStepper({
  topic,
  seed,
}: {
  topic: Topic;
  seed?: Record<string, AgentResult> | null;
}) {
  const topicId = topic.topicId || topic.topicCode || "";
  const [results, setResults] = useState<Record<string, AgentResult>>(
    normalizeAgentResults(seed || {}),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<AgentName>("Canari");
  const [focus, setFocus] = useState<SliceId | ContributeId | null>("objective");
  const [mission, setMission] = useState("");
  const [products, setProducts] = useState("");
  const [scoutPhrases, setScoutPhrases] = useState<string[]>([]);
  const docRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (seed && Object.keys(seed).length) setResults(normalizeAgentResults(seed));
  }, [topicId, seed]);

  useEffect(() => {
    OrgApi.company()
      .then((c) => {
        setMission((c.mission || "").trim());
        setProducts((c.products || "").trim());
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!topicId) return;
    CatalogApi.topic(topicId)
      // Phrases come from a cached extract that occasionally carries raw HTML
      // fragments (e.g. a "<p>…</p>" keyword blob). Strip tags so the chips read
      // as plain text instead of showing literal markup.
      .then((t) => setScoutPhrases((t.phrases || []).map((p) => stripHtml(String(p))).filter(Boolean)))
      .catch(() => setScoutPhrases([]));
  }, [topicId]);

  const meta = { [topicId]: topicMeta(topic) };
  const spec = AGENTS[selected];

  const docs: Record<SliceId, string> = {
    component: [topic.component, topic.command, topic.program].filter(Boolean).join(" · "),
    objective: stripHtml(String(topic.objective || topic.topicObjective || "")),
    description: stripHtml(String(topic.description || topic.topicDescription || "")),
    keywords: stripHtml(String(topic.keywords || "")),
    scout_tags: scoutPhrases.join(" · "),
    company_mission: mission,
    products: products,
    me: "Flint / Hewer / Collier read users/{you}/me.md — the ME resume, not the company brochure.",
  };

  function scrollSlice(id: SliceId) {
    setFocus(id);
    const el = docRef.current?.querySelector(`[data-slice="${id}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function runOne(name: string, acc?: Record<string, AgentResult>) {
    const prior = acc || results;
    setBusy(name);
    setError("");
    setSelected(name as AgentName);
    try {
      const context =
        Object.keys(prior).length > 0 ? JSON.stringify(prior).slice(0, 6000) : undefined;
      const resp = await AnalysisApi.runAgent(topicId, name, meta, context, Boolean(prior[name]));
      const next = { ...prior, [name]: resp.result };
      setResults(next);
      return next;
    } catch (e: unknown) {
      const err = e as { response?: { data?: { detail?: string } }; message?: string };
      setError(err?.response?.data?.detail || err.message || `${name} failed`);
      return prior;
    } finally {
      setBusy(null);
    }
  }

  async function runAll() {
    setRunningAll(true);
    setResults({});
    let acc: Record<string, AgentResult> = {};
    for (const name of ORDER) {
      acc = await runOne(name, acc);
    }
    setRunningAll(false);
  }

  const headings = productHeadings(products);
  const data = results[selected];
  const running = busy === selected;
  const lift = selected === "Hewer" ? (data as HewerResult)?.heavy_lift : undefined;

  const accent =
    selected === "Hewer" && lift != null ? liftColor(lift) : COLORS[selected];

  return (
    <div className={cx(card, "w-full")} data-agent-workspace>
      <BidBrief
        topicId={topicId}
        topicsMeta={meta}
        onPick={(p) => setSelected(p as AgentName)}
      />

      <div className="mt-6 mb-1 flex items-center justify-between gap-4 border-t border-hair pt-5">
        <div>
          <h3 className="m-0 text-[15px] font-bold text-ink">Or work it voice-by-voice</h3>
          <p className="mt-1 mb-0 text-[12.5px] leading-relaxed text-muted">
            Canari, Vein, and Davy each ask whether that product maps to this SBIR. They read the
            topic and our products.md — not a branch-mission gate.
          </p>
        </div>
        <button className={btn({ variant: 'ghost' })} onClick={runAll} disabled={runningAll || busy != null}>
          {runningAll ? "Running all…" : "Run all in order"}
        </button>
      </div>

      {error && (
        <div className={cx(card, "mt-2 border-red text-ink")}>{error}</div>
      )}

      <div className="mt-3 grid items-start gap-[18px] grid-cols-1 lg:grid-cols-[minmax(280px,0.6fr)_minmax(460px,1.6fr)]">
        {/* Source doc rail — sticky on desktop, stacks below voices on mobile */}
        <div
          ref={docRef}
          className="order-2 flex max-h-none flex-col gap-2 overflow-visible pr-1 lg:order-1 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto"
        >
          <div className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
            Document they are parsing
          </div>
          {(Object.keys(SLICES) as SliceId[]).map((id) => {
            const cited = spec.reads.includes(id);
            const text = docs[id];
            if (!text && id !== "me" && id !== "scout_tags") return null;
            const focused = focus === id;
            return (
              <button
                type="button"
                key={id}
                data-slice={id}
                onClick={() => scrollSlice(id)}
                className={[
                  "block w-full cursor-pointer rounded-xl border px-3.5 py-3 text-left transition-colors duration-150",
                  "border-hair bg-surface2/50 hover:border-hairstrong hover:bg-surface2",
                  // Cite/focus: quiet hairline only — no neon wash over the copy
                  cited ? "border-hairstrong bg-surface2" : "",
                  focused ? "border-muted ring-1 ring-white/10" : "",
                ].join(" ")}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <strong className="text-[13px] font-semibold text-ink">
                    {SLICES[id].label}
                  </strong>
                  <span className="shrink-0 text-[11px] text-faint">{SLICES[id].source}</span>
                </div>
                {id === "products" && headings.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {headings.map((h) => (
                      <span className={tagCls} key={h}>
                        {h}
                      </span>
                    ))}
                  </div>
                ) : id === "scout_tags" && scoutPhrases.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {scoutPhrases.map((h) => (
                      <span className={tagCls} key={h}>
                        {h}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1.5 mb-0 text-[13.5px] font-normal leading-[1.55] text-ink">
                    {text.length > 420 ? `${text.slice(0, 420).trim()}…` : text || "—"}
                  </p>
                )}
                {cited && (
                  <div className="mt-2 text-[11px] font-medium tracking-wide text-muted">
                    {selected} is reading this
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <div className="order-1 lg:order-2">
          <div className="mb-2.5 flex flex-col gap-1.5 rounded-2xl border border-hair bg-surface2/40 p-4">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">
              Product voices · does this SBIR map?
            </div>
            <div className="mt-0.5 flex flex-wrap gap-2">
              {PRODUCT_VOICES.map((name) => (
                <AgentPill
                  key={name}
                  name={name}
                  on={selected === name}
                  has={Boolean(results[name])}
                  onClick={() => {
                    setSelected(name);
                    setFocus(AGENTS[name].reads[0] || null);
                  }}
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
                  on={selected === name}
                  has={Boolean(results[name])}
                  onClick={() => {
                    setSelected(name);
                    setFocus(AGENTS[name].reads[0] || null);
                  }}
                />
              ))}
            </div>
          </div>

          <div
            className={cx(card, "relative overflow-hidden bg-surface2")}
            style={{
              borderColor: accent,
              boxShadow: `0 0 0 1px ${COLORS[selected]}22, 0 24px 60px -30px ${COLORS[selected]}55`,
            }}
          >
            <span
              aria-hidden
              className="absolute inset-x-0 top-0 h-[3px]"
              style={{ background: COLORS[selected] }}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full shadow-[0_0_8px_currentColor]"
                  style={{ background: COLORS[selected], color: COLORS[selected] }}
                />
                <strong className="text-[15px] text-ink">{selected}</strong>
                <span className="text-[12.5px] text-muted">· {ROLES[selected]}</span>
              </div>
              <div className="flex gap-1.5">
                <button
                  className={btn({ variant: 'ghost', size: 'sm' })}
                  onClick={() => setChatOpen(true)}
                  title={`Open a chat with ${selected}`}
                >
                  Discuss response
                </button>
                <button
                  className={btn({ size: 'sm' })}
                  onClick={() => runOne(selected)}
                  disabled={running || runningAll}
                >
                  {running ? "Running…" : data ? "Re-run" : "Run"}
                </button>
              </div>
            </div>
            <p className="mt-2 mb-0 text-[12.5px] leading-relaxed text-muted">{spec.because}</p>

            <div className="mt-2.5 text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
              Reads
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {spec.reads.map((id) => {
                const on = focus === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => scrollSlice(id)}
                    className={[
                      "inline-flex cursor-pointer items-center rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                      on
                        ? "border-muted bg-white/8 text-ink"
                        : "border-hair bg-transparent text-muted hover:border-hairstrong hover:text-ink",
                    ].join(" ")}
                  >
                    {SLICES[id].label}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted">
              Can contribute
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {spec.contributes.map((id) => (
                <span
                  key={id}
                  title={CONTRIBUTES[id].hint}
                  className="inline-flex items-center rounded-full border border-hairstrong bg-surface2 px-2.5 py-1 text-[11.5px] font-medium text-muted"
                >
                  {CONTRIBUTES[id].label}
                </span>
              ))}
            </div>

            {data && (
              <div className="mt-4 border-t border-hair pt-4">
                {renderAgent(selected, data)}
              </div>
            )}
          </div>
        </div>
      </div>

      <ChatDrawer
        open={chatOpen}
        topicId={topicId}
        agent={selected}
        topicsMeta={meta}
        onClose={() => setChatOpen(false)}
      />
    </div>
  );
}
