import { btn, card, cx, grow, row, spinner, spread, textMeta } from "../ui";
import { useCostStudio } from "./cost-studio/useCostStudio";
import ChatBubble from "./cost-studio/ChatBubble";
import BomTable from "./cost-studio/BomTable";
import PhaseSelector from "./cost-studio/PhaseSelector";
import RateInput from "./cost-studio/RateInput";
import RollupBadge from "./cost-studio/RollupBadge";
import RollupCard from "./cost-studio/RollupCard";

/**
 * Cost Studio for a proposal.
 *
 *   - Dynomite chat (left)  →  builds the BOM turn-by-turn. Every reply ends
 *     with a fenced JSON block; the backend parses it and persists the BOM.
 *   - Live BOM table (right) → editable, adds up subtotals as you type.
 *   - Budget Man rollup (bottom) → applies fringe/OH/G&A/fee, checks phase cap,
 *     and returns a short human summary of the math + warnings.
 */
export default function CostStudio({
  proposalId,
  proposalTitle,
}: {
  proposalId: number;
  proposalTitle: string;
}) {
  const cs = useCostStudio(proposalId);
  const {
    state, loading, error, msg, setMsg, streaming, liveTurn, rollupBusy,
    showAdvanced, setShowAdvanced, chatBoxRef,
    send, stop, runRollup, updatePhase, updateRate, saveBom, clearChat,
  } = cs;

  if (loading) return <div className={cx(card, spinner)}>Loading cost studio…</div>;
  if (!state) return null;

  return (
    <div className={card}>
      <div className={cx(row, spread)}>
        <div>
          <h3 style={{ margin: 0 }}>
            Cost studio — <span style={{ color: "var(--ember)" }}>Dynomite</span> ×{" "}
            <span style={{ color: "#8a7bff" }}>Budget Man</span>
          </h3>
          <p className={textMeta} style={{ margin: "4px 0 0" }}>
            Dynomite is the shop foreman — he chats you through every BOM line.
            Budget Man is the finance guy — he rolls it up with fringe / OH /
            G&amp;A / fee and yells if it's over the phase cap. Proposal:{" "}
            <em>{proposalTitle}</em>.
          </p>
        </div>
        <PhaseSelector value={state.phase} onChange={updatePhase} />
      </div>

      {error && (
        <div style={{ color: "var(--red)", marginTop: 8, fontSize: 13 }}>{error}</div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 12,
          marginTop: 12,
        }}
      >
        {/* --- Chat pane --------------------------------------------------- */}
        <div>
          <div
            ref={chatBoxRef}
            style={{
              height: 340,
              overflowY: "auto",
              background: "var(--panel-2)",
              borderRadius: 6,
              padding: 10,
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            {state.chat.length === 0 && !liveTurn && (
              <div className={textMeta}>
                Say hi to Dynomite. Something like:
                <br />
                <em>
                  "Phase I, 6 months. One senior SWE at ~$180/hr for 320 hours,
                  one PI at 20% for the whole phase, and we need a Xavier NX
                  dev kit ($2.5k) and one kickoff trip to Dahlgren."
                </em>
              </div>
            )}
            {state.chat.map((t, i) => (
              <ChatBubble key={i} role={t.role} content={t.content} />
            ))}
            {streaming && liveTurn && (
              <ChatBubble role="assistant" content={liveTurn} />
            )}
            {streaming && !liveTurn && (
              <div className={textMeta}>Dynomite is thinking…</div>
            )}
          </div>
          <div className={row} style={{ marginTop: 8 }}>
            <textarea
              className={grow}
              rows={2}
              value={msg}
              onChange={(e) => setMsg(e.target.value)}
              placeholder="Ask Dynomite: 'add a subK at $40k for optics polishing'…"
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
              }}
              disabled={streaming}
            />
            {streaming ? (
              <button className={btn({ variant: 'danger' })} onClick={stop}>
                Stop
              </button>
            ) : (
              <button className={btn()} onClick={send} disabled={!msg.trim()}>
                Send
              </button>
            )}
          </div>
          <div className={cx(row, spread)} style={{ marginTop: 4 }}>
            <span className={textMeta} style={{ fontSize: 11 }}>
              ⌘/Ctrl + Enter to send.
            </span>
            <button
              className={btn({ variant: 'ghost', size: 'sm' })}
              onClick={clearChat}
              disabled={state.chat.length === 0}
            >
              clear chat
            </button>
          </div>
        </div>

        {/* --- BOM table -------------------------------------------------- */}
        <div>
          <BomTable
            bom={state.bom}
            onChange={saveBom}
            disabled={streaming}
          />
        </div>
      </div>

      {/* --- Rates + Budget Man rollup ------------------------------------ */}
      <div style={{ marginTop: 12, borderTop: "1px solid var(--panel-2)", paddingTop: 12 }}>
        <div className={cx(row, spread)}>
          <div className={row} style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button className={btn()} onClick={runRollup} disabled={rollupBusy || state.bom.length === 0}>
              {rollupBusy ? "Budget Man is adding…" : "Ask Budget Man to roll it up"}
            </button>
            <span className={textMeta} style={{ fontSize: 12 }}>
              Cap: <strong>${(state.phase_cap || 0).toLocaleString()}</strong>{" "}
              ({state.phase_label})
            </span>
            <button
              className={btn({ variant: 'ghost', size: 'sm' })}
              onClick={() => setShowAdvanced((v) => !v)}
            >
              {showAdvanced ? "hide rates" : "edit rates"}
            </button>
          </div>
          {state.rollup && (
            <RollupBadge rollup={state.rollup} cap={state.phase_cap} />
          )}
        </div>

        {showAdvanced && (
          <div
            className={row}
            style={{
              gap: 12,
              marginTop: 8,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <RateInput
              label="Fringe %"
              value={state.rates.fringe_pct}
              onCommit={(v) => updateRate("fringe_pct", v)}
            />
            <RateInput
              label="Overhead %"
              value={state.rates.overhead_pct}
              onCommit={(v) => updateRate("overhead_pct", v)}
            />
            <RateInput
              label="G&A %"
              value={state.rates.ga_pct}
              onCommit={(v) => updateRate("ga_pct", v)}
            />
            <RateInput
              label="Fee %"
              value={state.rates.fee_pct}
              onCommit={(v) => updateRate("fee_pct", v)}
              max={7}
            />
            <span className={textMeta} style={{ fontSize: 11 }}>
              DoD SBIR fee is clamped at 7%.
            </span>
          </div>
        )}

        {state.rollup && <RollupCard rollup={state.rollup} cap={state.phase_cap} />}
      </div>
    </div>
  );
}
