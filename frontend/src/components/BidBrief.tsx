import { type TopicMeta } from "../api";
import { btn } from "../ui";
import { colorFor, roleFor } from "./agentWorkspace";
import JobProgress from "./JobProgress";
import ProductOdds from "./bid-brief/ProductOdds";
import TrlMeter from "./bid-brief/TrlMeter";
import { recColor } from "./bid-brief/helpers";
import { useBidBrief } from "./bid-brief/useBidBrief";

export default function BidBrief({
  topicId,
  topicsMeta,
  onPick,
}: {
  topicId: string;
  topicsMeta?: Record<string, TopicMeta>;
  onPick?: (product: string) => void;
}) {
  const { resp, active, err, job, run } = useBidBrief(topicId, topicsMeta, onPick);

  const brief = resp?.brief;
  const product = brief?.recommended_product || "";
  const isProduct = product && product.toLowerCase() !== "none";
  const color = isProduct ? colorFor(product) : "#a3a9b4";

  return (
    <div
      className="relative overflow-hidden rounded-2xl border p-5"
      style={{
        borderColor: isProduct ? color : "var(--border)",
        background: "linear-gradient(180deg, var(--surface-2), var(--bg-2))",
        boxShadow: isProduct ? `0 0 0 1px ${color}22, 0 24px 60px -34px ${color}66` : undefined,
      }}
    >
      {isProduct && (
        <span aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: color }} />
      )}

      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">
            Bid decision brief
          </div>
          <h3 className="m-0 mt-0.5 text-lg font-semibold tracking-tight">
            Which product should we bid — and are we ready?
          </h3>
        </div>
        <button
          className={btn({ variant: brief ? "ghost" : "primary", size: "sm" })}
          onClick={() => run(Boolean(brief))}
          disabled={active}
        >
          {active ? "Working…" : brief ? "Re-run" : "Recommend a bid"}
        </button>
      </div>

      {err && <div className="mt-3 rounded-xl border border-red/40 bg-red/10 px-3 py-2 text-[13px] text-red">{err}</div>}

      {job && (
        <div className="mt-3">
          <JobProgress status={job} label="Weighing the products" />
        </div>
      )}

      {!brief && !job && (
        <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-muted">
          Picks your products that best match this topic (up to 3), runs each one&apos;s voice plus
          a lift check, then names the single best product to bid with, says why, lists the work to
          do, and scores where you sit on TRL. One click instead of clicking each voice.
        </p>
      )}

      {brief && brief.raw && (
        <pre className="mt-3 overflow-auto rounded-xl bg-surface2 p-3 text-[12px]">{brief.raw}</pre>
      )}

      {brief && !brief.raw && (
        <div className="mt-4 flex flex-col gap-4">
          <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-start">
          <div className="flex flex-col gap-3">
          {/* verdict line */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isProduct ? (
              <span
                className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-bold"
                style={{ background: `${color}1c`, border: `1px solid ${color}`, color }}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
                Bid with {product}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-hairstrong px-3 py-1 text-sm font-bold text-muted">
                No product is a clean fit
              </span>
            )}
            <span
              className="rounded-full px-2.5 py-1 text-[12px] font-bold"
              style={{
                background: `${recColor(brief.recommendation)}1c`,
                border: `1px solid ${recColor(brief.recommendation)}`,
                color: recColor(brief.recommendation),
              }}
            >
              {brief.recommendation || "—"}
            </span>
            {typeof brief.confidence === "number" && (
              <span className="text-[12px] text-muted">{brief.confidence}% confidence</span>
            )}
            {isProduct && (
              <span className="text-[12px] text-faint">· {roleFor(product)}</span>
            )}
          </div>

          {brief.why && <p className="m-0 text-[14.5px] leading-relaxed">{brief.why}</p>}
          </div>
          {brief.completion_odds &&
            Object.values(brief.completion_odds).some((v) => v > 0) && (
              <ProductOdds odds={brief.completion_odds} recommended={product} />
            )}
          </div>

          {/* TRL */}
          {(brief.trl_current || brief.trl_target) && (
            <div className="rounded-xl border border-hair bg-bg2/40 p-3.5">
              <TrlMeter current={brief.trl_current || 1} target={brief.trl_target || 1} />
              {brief.trl_rationale && (
                <p className="mb-0 mt-2.5 text-[12.5px] leading-relaxed text-muted">{brief.trl_rationale}</p>
              )}
            </div>
          )}

          {/* work + gaps */}
          <div className="grid gap-4 sm:grid-cols-2">
            {brief.work_to_do && brief.work_to_do.length > 0 && (
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">
                  What needs to be done
                </div>
                <ol className="mt-2 flex flex-col gap-1.5 pl-0">
                  {brief.work_to_do.map((step, i) => (
                    <li key={i} className="flex gap-2.5 text-[13px] leading-snug">
                      <span
                        className="mt-px inline-flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px] font-bold"
                        style={{ background: `${color}1c`, color, border: `1px solid ${color}55` }}
                      >
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {brief.key_gaps && brief.key_gaps.length > 0 && (
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">
                  Gaps to close
                </div>
                <ul className="mt-2 flex flex-col gap-1.5 pl-0">
                  {brief.key_gaps.map((g, i) => (
                    <li key={i} className="flex gap-2 text-[13px] leading-snug text-muted">
                      <span className="mt-1.5 h-1.5 w-1.5 flex-none rounded-full bg-amber" />
                      <span>{g}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* runners-up */}
          {brief.runners_up && brief.runners_up.length > 0 && (
            <div className="border-t border-hair pt-3">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">
                Why not the others
              </div>
              <div className="mt-2 flex flex-col gap-1.5">
                {brief.runners_up.map((r, i) => (
                  <div key={i} className="text-[12.5px] text-muted">
                    <strong className="text-ink">{r.product}:</strong> {r.note}
                  </div>
                ))}
              </div>
            </div>
          )}

          {resp?.products_changed && (
            <div className="rounded-xl border border-amber/40 bg-amber/10 px-3 py-2 text-[12.5px] text-amber">
              Your product descriptions changed since this brief ran. Re-run to weigh the current versions.
            </div>
          )}

          {resp?.model && (
            <div className="text-[11px] text-faint">
              {resp.cached ? "cached" : "fresh"} · {resp.model}
              {resp.products_used && resp.products_used.length > 0 && (
                <> · weighed {resp.products_used.join(", ")}</>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
