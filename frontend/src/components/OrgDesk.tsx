import { btn, card, cx, kv, pill, row, spread, tagCls, textMeta } from "../ui";
import type { FlintResult } from "./FlintCard";
import FlintCard from "./FlintCard";
import AgentChat from "./AgentChat";
import { useOrgDesk } from "./org-desk/useOrgDesk";
import OverlapPanel from "./org-desk/OverlapPanel";

export default function OrgDesk({
  topicId,
  title,
  topicCode,
}: {
  topicId: string;
  title?: string;
  topicCode?: string;
}) {
  const d = useOrgDesk(topicId, title, topicCode);
  const { ws, shared, setShared, draft, setDraft, busy } = d;

  if (!ws) return null;
  const flint = ws.my_flint?.result as FlintResult | undefined;
  const collab = ws.collab;
  const overlaps = collab?.overlaps || [];
  const involved = new Set(overlaps.flatMap((o) => o.who));

  return (
    <div className={card} style={{ borderColor: "#e6c07b" }}>
      <div className={cx(row, spread)}>
        <div>
          <h3 style={{ margin: 0 }}>{topicCode || title || topicId}</h3>
          <div className={textMeta}>
            {ws.paths?.shared} (federated) · {ws.paths?.mine} (yours)
          </div>
        </div>
        <div className={row}>
          {ws.cached_council && <span className={pill('green')}>council cached</span>}
          {ws.cached_flint && <span className={pill('yellow')}>flint cached</span>}
          {(ws.chat_turns || 0) > 0 && (
            <span className={pill()}>{ws.chat_turns} chat turns</span>
          )}
          {overlaps.length > 0 && (
            <span className={pill('yellow')}>{overlaps.length} overlap{overlaps.length === 1 ? "" : "s"}</span>
          )}
        </div>
      </div>

      {ws.teammates && ws.teammates.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className={kv}>Teammates on this org</div>
          <div className={row} style={{ gap: 8, marginTop: 6 }}>
            {ws.teammates.map((t) => (
              <span className={tagCls} key={t.user_id} title={t.skills.join(", ")}>
                {t.display_name}
                {t.has_draft ? " · writing" : ""}
                {t.has_flint ? " · flint" : ""}
                {involved.has(t.user_id) ? " · overlap" : ""}
              </span>
            ))}
          </div>
        </div>
      )}

      <OverlapPanel d={d} collab={collab} />

      <h3>Shared proposal</h3>
      <p className={textMeta}>Everyone with an employees/&lt;you&gt; file can edit this. Helps Ken / Jake / Matt write together.</p>
      <textarea rows={8} value={shared} onChange={(e) => setShared(e.target.value)} />
      <div style={{ marginTop: 8 }}>
        <button
          className={btn({ variant: 'ghost', size: 'sm' })}
          disabled={busy !== null}
          onClick={d.saveShared}
        >
          Save shared
        </button>
      </div>

      <h3>My private draft</h3>
      <p className={textMeta}>Only you. Teammates see that you have a draft, not the text. Saving refreshes your approach card.</p>
      <textarea rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} />
      <div style={{ marginTop: 8 }}>
        <button
          className={btn({ variant: 'ghost', size: 'sm' })}
          disabled={busy !== null}
          onClick={d.saveMine}
        >
          Save my draft
        </button>
      </div>

      {flint && (
        <div style={{ marginTop: 12 }}>
          <FlintCard rec={flint} />
          <div style={{ marginTop: 10 }}>
            <AgentChat topicId={topicId} agent="Flint" compact />
          </div>
        </div>
      )}
    </div>
  );
}
