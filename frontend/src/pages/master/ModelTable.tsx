import { btn, card, cx, pill, row, spread, tab, tabs, textMeta } from "../../ui";
import { isAvailable, KINDS } from "./helpers";
import Editor from "./editors/Editor";
import ModelColumn from "./ModelColumn";
import type { MasterState } from "./useMaster";

export default function ModelTable({ ms }: { ms: MasterState }) {
  const { state, kind, switchKind, columns, livePayload, examine, showAdvanced, setShowAdvanced } = ms;
  if (!state || !examine) return null;

  return (
    <section style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
      <div className={cx(tabs)} style={{ marginBottom: 8 }}>
        {KINDS.map((k) => {
          const n = (state.kinds[k.id].models || []).filter((m) => isAvailable(m) || m.is_manual).length;
          return (
            <button key={k.id} className={tab(kind === k.id)} onClick={() => switchKind(k.id)}>
              {k.label}
              {k.id !== "ocr" && <span className="ml-1 text-faint">({n})</span>}
            </button>
          );
        })}
      </div>

      <div style={{ overflowX: "auto", flex: 1 }}>
        <div className="flex gap-3" style={{ minWidth: "max-content", alignItems: "flex-start", paddingBottom: 12 }}>
          {columns.map((m) => (
            <ModelColumn key={m.model || m.slug || "default"} m={m} ms={ms} />
          ))}

          {/* Live column — read-only */}
          <div className={card} style={{ width: 300, flexShrink: 0, margin: 0, opacity: 0.92 }}>
            <div className={cx(row, spread)} style={{ marginBottom: 6 }}>
              <div>
                <div className="text-[13px] font-bold">Live</div>
                <div className={textMeta} style={{ fontSize: 11 }}>
                  TopicDetail / agents cache
                </div>
              </div>
              {livePayload ? <span className={pill("vein")}>present</span> : <span className={pill("muted")}>empty</span>}
            </div>
            {examine.live_key && (
              <div className={textMeta} style={{ fontSize: 10, marginBottom: 8, wordBreak: "break-all" }}>
                {examine.live_key}
              </div>
            )}
            {livePayload ? (
              <Editor kind={kind} payload={livePayload} readOnly dense />
            ) : (
              <div className={textMeta}>Nothing published to live yet.</div>
            )}
          </div>
        </div>
      </div>

      <button className={btn({ variant: "ghost", size: "sm" })} style={{ alignSelf: "flex-start" }} onClick={() => setShowAdvanced((x) => !x)}>
        {showAdvanced ? "Hide history" : "Show version history"}
      </button>
    </section>
  );
}
