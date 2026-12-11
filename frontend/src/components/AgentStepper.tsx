import { useState } from "react";
import { btn, card, cx, tagCls } from "../ui";
import type { AgentResult, HewerResult, Topic } from "../types";
import BidBrief from "./BidBrief";
import ChatDrawer from "./ChatDrawer";
import { liftColor } from "./HewerCard";
import {
  CONTRIBUTES,
  SLICES,
  TEAM_VOICES,
  colorFor,
  roleFor,
  specFor,
  type AgentName,
  type SliceId,
} from "./agentWorkspace";
import AgentPill from "./agent-stepper/AgentPill";
import { renderAgent } from "./agent-stepper/renderAgent";
import { useAgentStepper } from "./agent-stepper/useAgentStepper";

export default function AgentStepper({
  topic,
  seed,
}: {
  topic: Topic;
  seed?: Record<string, AgentResult> | null;
}) {
  const s = useAgentStepper(topic, seed);
  const {
    topicId, results, busy, runningAll, chatOpen, setChatOpen, error,
    selected, setSelected, focus, setFocus, scoutPhrases, docRef,
    meta, docs, headings, data, running, spec, productVoices, scrollSlice, runOne, runAll,
  } = s;

  const [showVoices, setShowVoices] = useState(false);

  const voiceColor = colorFor(selected);
  const lift = selected === "Hewer" ? (data as HewerResult)?.heavy_lift : undefined;
  const accent = selected === "Hewer" && lift != null ? liftColor(lift) : voiceColor;

  return (
    <div className={cx(card, "w-full")} data-agent-workspace>
      <BidBrief
        topicId={topicId}
        topicsMeta={meta}
        onPick={(p: AgentName) => {
          setSelected(p);
          setShowVoices(true);
        }}
      />

      <div className="mt-6 flex items-center justify-between gap-4 border-t border-hair pt-5">
        <button
          type="button"
          onClick={() => setShowVoices((v) => !v)}
          className="flex items-start gap-2.5 text-left"
          aria-expanded={showVoices}
        >
          <span
            aria-hidden
            className="mt-0.5 text-muted transition-transform duration-150"
            style={{ transform: showVoices ? "rotate(90deg)" : "none" }}
          >
            ▸
          </span>
          <span>
            <span className="block text-[15px] font-bold text-ink">Work it voice-by-voice</span>
            <span className="mt-1 block max-w-xl text-[12.5px] leading-relaxed text-muted">
              Optional — the brief above already picks a product. Expand to hear each voice against
              the source: each of your products maps itself to this SBIR; the team voices shape
              how we&apos;d bid it.
            </span>
          </span>
        </button>
        {showVoices && (
          <button
            className={btn({ variant: "ghost" })}
            onClick={runAll}
            disabled={runningAll || busy != null}
          >
            {runningAll ? "Running all…" : "Run all in order"}
          </button>
        )}
      </div>

      {showVoices && (
        <>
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
              {productVoices.map((name) => (
                <AgentPill
                  key={name}
                  name={name}
                  on={selected === name}
                  has={Boolean(results[name])}
                  onClick={() => {
                    setSelected(name);
                    setFocus(specFor(name).reads[0] || null);
                  }}
                />
              ))}
              {productVoices.length === 0 && (
                <span className="text-[12.5px] text-muted">
                  No products yet — add them on the Company page.
                </span>
              )}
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
                    setFocus(specFor(name).reads[0] || null);
                  }}
                />
              ))}
            </div>
          </div>

          <div
            className={cx(card, "relative overflow-hidden bg-surface2")}
            style={{
              borderColor: accent,
              boxShadow: `0 0 0 1px ${voiceColor}22, 0 24px 60px -30px ${voiceColor}55`,
            }}
          >
            <span
              aria-hidden
              className="absolute inset-x-0 top-0 h-[3px]"
              style={{ background: voiceColor }}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full shadow-[0_0_8px_currentColor]"
                  style={{ background: voiceColor, color: voiceColor }}
                />
                <strong className="text-[15px] text-ink">{selected}</strong>
                <span className="text-[12.5px] text-muted">· {roleFor(selected)}</span>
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
        </>
      )}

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
