import { Link } from "react-router-dom";
import { btn, card, cx, pill, row, scoreBig, spinner, spread, textMeta, tightList } from "../../../ui";
import JobProgress from "../../../components/JobProgress";
import AddressedBefore from "../../../components/AddressedBefore";
import { fitBarTone, recClass, sameText } from "../helpers";
import type { WsIntel } from "../useIntel";
import type { FitRequirement } from "../../../api";

const STATUS: Record<
  FitRequirement["status"],
  { label: string; text: string; border: string; dot: string; accent: string }
> = {
  meets: { label: "Meets", text: "text-green", border: "border-green/40", dot: "bg-green", accent: "border-l-green" },
  partial: { label: "Partial", text: "text-amber", border: "border-amber/40", dot: "bg-amber", accent: "border-l-amber" },
  gap: { label: "Gap", text: "text-red", border: "border-red/40", dot: "bg-red", accent: "border-l-red" },
};
const ORDER: FitRequirement["status"][] = ["gap", "partial", "meets"];

export default function FitTab({ intel }: { intel: WsIntel }) {
  const { id, fit, fitBusy, fitJob, doFit } = intel;

  if (!fit) {
    return (
      <div>
        {!fitBusy && !fitJob && (
          <div className={card}>
            <p style={{ marginTop: 0 }} className={textMeta}>
              Score each requirement against your profile — meets / partial / gap.
            </p>
            <button className={btn()} onClick={() => doFit(false)}>
              Score fit vs your profile
            </button>
          </div>
        )}
        {fitJob ? (
          <JobProgress status={fitJob} label="Scoring fit" />
        ) : (
          fitBusy && <div className={cx(card, spinner)}>Comparing requirements to your profile…</div>
        )}
      </div>
    );
  }

  const tone = fitBarTone(fit.overall_fit);
  const barCls = tone === "green" ? "bg-green" : tone === "amber" ? "bg-amber" : "bg-red";
  const counts = { meets: 0, partial: 0, gap: 0 } as Record<FitRequirement["status"], number>;
  for (const r of fit.requirements) counts[r.status] = (counts[r.status] ?? 0) + 1;
  const sorted = [...fit.requirements].sort(
    (a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status),
  );

  return (
    <div className="flex flex-col gap-3.5">
      {/* Hero score */}
      <div className={cx(card, "mb-0")}>
        <div className={cx(row, spread)} style={{ alignItems: "flex-start" }}>
          <div className="min-w-0">
            <div className="flex items-end gap-2">
              <span className={scoreBig(tone)}>{Math.round(fit.overall_fit)}</span>
              <span className="pb-1 text-[13px] font-semibold text-muted">/ 100 fit</span>
            </div>
            {fit.recommendation && (
              <span className={cx(pill(recClass(fit.recommendation)), "mt-1.5")}>
                {fit.recommendation}
              </span>
            )}
          </div>
          <div className={row} style={{ justifyContent: "flex-end" }}>
            <span className={textMeta}>
              Scored for {fit.scope?.display_name || "you"} · {fit.cap_source}
            </span>
            <button
              className={btn({ variant: "ghost", size: "sm" })}
              onClick={() => doFit(true)}
              disabled={fitBusy}
            >
              Re-score
            </button>
          </div>
        </div>

        {/* Fit meter */}
        <div className="mt-3 h-2 overflow-hidden rounded-full border border-hair bg-surface2">
          <div className={cx("h-full rounded-full", barCls)} style={{ width: `${Math.max(2, Math.min(100, fit.overall_fit))}%` }} />
        </div>

        {/* Status tally */}
        <div className="mt-3 flex flex-wrap gap-2">
          {ORDER.map((st) => (
            <span
              key={st}
              className={cx(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold",
                STATUS[st].border,
                STATUS[st].text,
              )}
            >
              <span className={cx("h-2 w-2 rounded-full", STATUS[st].dot)} />
              {counts[st]} {STATUS[st].label.toLowerCase()}
            </span>
          ))}
        </div>

        {fit.summary && <p className="mb-0 mt-3 text-[14px] leading-relaxed">{fit.summary}</p>}
      </div>

      {/* Requirement-by-requirement */}
      <div className={cx(card, "mb-0")}>
        <h3 style={{ marginTop: 0 }}>Requirement-by-requirement</h3>
        <div className="mt-2.5 flex flex-col gap-2.5">
          {sorted.map((r, i) => {
            const s = STATUS[r.status];
            const showEvidence = r.evidence && !sameText(r.evidence, r.need);
            return (
              <div
                key={i}
                className={cx(
                  "rounded-xl border border-l-4 border-hair bg-surface2/50 p-3.5",
                  s.accent,
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="text-[14px] font-semibold leading-snug text-ink">{r.need}</div>
                  <span
                    className={cx(
                      "inline-flex flex-none items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide",
                      s.border,
                      s.text,
                    )}
                  >
                    <span className={cx("h-1.5 w-1.5 rounded-full", s.dot)} />
                    {s.label}
                  </span>
                </div>
                {r.matched_capability && (
                  <div className={cx("mt-2 text-[13px] leading-relaxed", r.status === "gap" ? "text-muted" : s.text)}>
                    {r.status === "gap" ? "Closest you have: " : "✓ You have: "}
                    <span className="text-muted">{r.matched_capability}</span>
                  </div>
                )}
                {showEvidence && (
                  <div className="mt-1.5 border-l-2 border-hairstrong pl-2.5 text-[12.5px] italic leading-relaxed text-faint">
                    {r.evidence}
                  </div>
                )}
                {r.status !== "meets" && <AddressedBefore query={r.need} topicId={id} />}
              </div>
            );
          })}
        </div>
      </div>

      {/* Strengths / gaps */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        <div className={cx(card, "mb-0")}>
          <h3 style={{ marginTop: 0 }} className="text-green">
            Strengths
          </h3>
          <ul className={tightList}>
            {fit.strengths.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
        <div className={cx(card, "mb-0")}>
          <h3 style={{ marginTop: 0 }} className="text-red">
            Gaps to close
          </h3>
          <ul className={tightList}>
            {fit.gaps.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        </div>
      </div>

      <p className={textMeta}>
        Weak fit? Add the missing capability on <Link to="/org">Company &amp; products</Link> or your{" "}
        <Link to="/profile">Profile</Link>, then re-score.
      </p>
    </div>
  );
}
