import { Link } from "react-router-dom";
import { agentGrid, btn, card, cx, pill, row, spinner, spread, textMeta } from "../../../ui";
import JobProgress from "../../../components/JobProgress";
import { fitClass, recClass } from "../helpers";
import type { WsIntel } from "../useIntel";

export default function FitTab({ intel }: { intel: WsIntel }) {
  const { fit, fitBusy, fitJob, doFit } = intel;
  return (
    <div>
      {!fit && !fitBusy && (
        <div className={card}>
          <p style={{ marginTop: 0 }} className={textMeta}>
            Score each requirement against your profile — meets / partial / gap.
          </p>
          <button onClick={() => doFit(false)}>Score fit vs your profile</button>
        </div>
      )}
      {fitJob ? (
        <JobProgress status={fitJob} label="Scoring fit" />
      ) : (
        fitBusy && <div className={cx(card, spinner)}>Comparing requirements to your profile…</div>
      )}
      {fit && (
        <>
          <div className={card}>
            <div className={cx(row, spread)}>
              <div>
                <div className={`score ${fitClass(fit.overall_fit)}`}>
                  {Math.round(fit.overall_fit)}
                  <span style={{ fontSize: 13, color: "var(--muted)" }}> / 100 fit</span>
                </div>
                {fit.recommendation && (
                  <span className={pill(recClass(fit.recommendation))} style={{ marginTop: 6 }}>
                    {fit.recommendation}
                  </span>
                )}
              </div>
              <div className={row}>
                <span className={textMeta}>
                  Scored for {fit.scope?.display_name || "you"} · profile: {fit.cap_source}
                </span>
                <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => doFit(true)} disabled={fitBusy}>
                  Re-score
                </button>
              </div>
            </div>
            {fit.summary && <p style={{ marginBottom: 0 }}>{fit.summary}</p>}
          </div>

          <div className={card}>
            <h3 style={{ marginTop: 0 }}>Requirement-by-requirement</h3>
            <div className="req-list">
              {fit.requirements.map((r, i) => (
                <div className="req-row" key={i}>
                  <span className={`req-badge ${r.status}`}>{r.status}</span>
                  <div className="req-body">
                    <div className="req-need">{r.need}</div>
                    {r.evidence && <div className="req-evi">{r.evidence}</div>}
                    {r.matched_capability && (
                      <div className="req-match">✓ {r.matched_capability}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={agentGrid}>
            <div className={card}>
              <h3 style={{ marginTop: 0 }}>Strengths</h3>
              <ul className="tight">
                {fit.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
            <div className={card}>
              <h3 style={{ marginTop: 0, color: "var(--red)" }}>Gaps to close</h3>
              <ul className="tight">
                {fit.gaps.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </div>
          </div>
          <p className={textMeta}>
            Weak fit? Add the missing capability on{" "}
            <Link to="/org">Company & products</Link> or your <Link to="/profile">Profile</Link>,
            then re-score.
          </p>
        </>
      )}
    </div>
  );
}
