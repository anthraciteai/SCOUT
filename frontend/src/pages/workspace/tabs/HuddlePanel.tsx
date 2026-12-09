import { agentGrid, btn, card, cx, row, spread, textMeta, tightList } from "../../../ui";
import type { SolicitationType } from "../../../api";
import type { WsDraft } from "../useDraft";

export default function HuddlePanel({ draft }: { draft: WsDraft }) {
  const {
    pitch, setPitch, solicitationType, setSolicitationType,
    huddle, huddleBusy, writerReply, setWriterReply, huddleErr, runHuddle,
  } = draft;
  return (
    <>
      <div className={card}>
        <div className={cx(row, spread)} style={{ marginBottom: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>Talk through your plan</h3>
            <p className={textMeta} style={{ margin: "6px 0 0" }}>
              Say how you would bid this (stack, approach, who you need). The coach will push
              back, point at roster people, and only nag Flint/fit gaps your pitch left open.
            </p>
          </div>
          <div className={row}>
            <label className={textMeta} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              Solicitation
              <select
                value={solicitationType}
                onChange={(e) => setSolicitationType(e.target.value as SolicitationType)}
                style={{ minWidth: 88 }}
              >
                <option value="CSO">CSO</option>
                <option value="BAA">BAA</option>
              </select>
            </label>
            <button
              className={btn({ variant: "primary", size: "sm" })}
              onClick={() => runHuddle(false)}
              disabled={huddleBusy || !pitch.trim()}
            >
              {huddleBusy ? "Thinking…" : "Run huddle"}
            </button>
          </div>
        </div>
        <textarea
          rows={7}
          value={pitch}
          onChange={(e) => setPitch(e.target.value)}
          placeholder={
            'Example: "I\'m looking to draft this. Using NiFi flows for ETL we can display the information on an Esri backbone."'
          }
        />
        {huddleErr && (
          <p style={{ color: "var(--red)", marginBottom: 0 }}>{huddleErr}</p>
        )}
        {huddle?.meta && (
          <p className={textMeta} style={{ marginBottom: 0 }}>
            Gaps source: <strong>{huddle.meta.flint_status}</strong>
            {" · "}
            roster {huddle.meta.roster_count ?? 0}
            {" · "}
            ME {huddle.meta.me_chars ?? 0} chars
            {" · "}
            {huddle.meta.solicitation_type}
          </p>
        )}
      </div>

      {huddle && (
        <div className={agentGrid}>
          <div className={card}>
            <h3 style={{ marginTop: 0 }}>Mirror</h3>
            <p style={{ marginBottom: 0 }}>{huddle.mirror || "—"}</p>
            {huddle.hard_warn ? (
              <p style={{ color: "var(--orange, #c47a00)", marginBottom: 0 }}>
                <strong>Hard warn:</strong> {huddle.hard_warn}
              </p>
            ) : null}
          </div>

          <div className={card}>
            <h3 style={{ marginTop: 0 }}>Challenges to your stack</h3>
            {huddle.challenges.length === 0 ? (
              <p className={textMeta}>No stack challenges this turn.</p>
            ) : (
              <ul className={tightList}>
                {huddle.challenges.map((c, i) => (
                  <li key={i}>
                    <strong>{c.current_choice || "Choice"}</strong>
                    {c.concern ? ` — ${c.concern}` : ""}
                    {c.suggested_alternative ? (
                      <>
                        <br />
                        <span className={textMeta}>
                          Try instead: {c.suggested_alternative}
                          {c.why_stronger_for_sbir ? ` (${c.why_stronger_for_sbir})` : ""}
                        </span>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={card}>
            <h3 style={{ marginTop: 0 }}>Go talk to / leverage</h3>
            {huddle.leverage.length === 0 ? (
              <p className={textMeta}>
                No roster match called out. Add skills on Team / Profile if someone should appear
                here.
              </p>
            ) : (
              <ul className={tightList}>
                {huddle.leverage.map((L, i) => (
                  <li key={i}>
                    <strong>{L.person || L.user_id}</strong>
                    {L.suggested_role ? ` · ${L.suggested_role}` : ""}
                    <br />
                    <span className={textMeta}>
                      {L.skills_evidence}
                      {L.ask_them_about ? ` · Ask about: ${L.ask_them_about}` : ""}
                      {L.replaces_or_augments ? ` · ${L.replaces_or_augments}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={card}>
            <h3 style={{ marginTop: 0, color: "var(--red)" }}>Gaps still open</h3>
            {huddle.unaddressed_gaps.length === 0 ? (
              <p className={textMeta}>Pitch covered the known Flint/fit gaps (or none were loaded).</p>
            ) : (
              <ul className={tightList}>
                {huddle.unaddressed_gaps.map((g, i) => (
                  <li key={i}>
                    <strong>{g.gap}</strong>
                    {g.why_still_open ? ` — ${g.why_still_open}` : ""}
                    <br />
                    <span className={textMeta}>
                      {g.fill_how_prompt || "What's your plan to fill this?"}
                      {g.vol2_section ? ` · Vol2: ${g.vol2_section}` : ""}
                      {g.bid_risk ? ` · Risk: ${g.bid_risk}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {huddle.covered_gaps.length > 0 && (
              <>
                <h3>Already covered by your pitch</h3>
                <ul className={tightList}>
                  {huddle.covered_gaps.map((g, i) => (
                    <li key={i}>
                      {g.gap}
                      {g.how_pitch_covers ? (
                        <span className={textMeta}> — {g.how_pitch_covers}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className={card} style={{ gridColumn: "1 / -1" }}>
            <h3 style={{ marginTop: 0 }}>What&apos;s your plan?</h3>
            {huddle.ask_writer.length > 0 && (
              <ul className={tightList}>
                {huddle.ask_writer.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            )}
            <textarea
              rows={4}
              value={writerReply}
              onChange={(e) => setWriterReply(e.target.value)}
              placeholder="Reply: who you'll talk to, stack you'll take, how you'll fill each open gap…"
            />
            <div className={row} style={{ marginTop: 8 }}>
              <button
                className={btn({ variant: "primary", size: "sm" })}
                onClick={() => runHuddle(true)}
                disabled={huddleBusy || !writerReply.trim()}
              >
                {huddleBusy ? "Updating…" : "Send reply"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
