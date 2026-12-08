import { btn, card, cx, kv, pill, row, spread, tagCls, textMeta } from "../../../ui";
import type { ProfileData } from "../useProfileData";

export default function MatchTagsCard({ pd }: { pd: ProfileData }) {
  const { signal, refreshSignal, signalBusy, contentSha, resumePhrases, companyPhrases } = pd;
  if (!signal?.identity) return null;
  return (
    <div className={card}>
      <div className={cx(row, spread)} style={{ marginBottom: 6 }}>
        <div>
          <h2 style={{ margin: 0 }}>Match tags</h2>
          <div className={textMeta}>
            <strong>{signal.identity.user_id}</strong> @{" "}
            <strong>{signal.identity.company_id}</strong> · source{" "}
            {signal.resume?.source || "—"}
            {contentSha ? ` · sha ${contentSha}` : ""}
          </div>
        </div>
        <button className={btn({ variant: "ghost", size: "sm" })} onClick={refreshSignal} disabled={signalBusy}>
          {signalBusy ? "Re-tagging…" : "Refresh tags"}
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
        <div>
          <div className={kv}>You ({signal.identity.user_id})</div>
          <div className={textMeta} style={{ margin: "2px 0 6px" }}>
            {signal.resume?.chars || 0} chars ME
          </div>
          <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
            {resumePhrases.length ? (
              resumePhrases.map((p) => (
                <span key={p} className={tagCls}>{p}</span>
              ))
            ) : (
              <span className={textMeta}>No resume tags — upload ME above.</span>
            )}
          </div>
        </div>
        <div>
          <div className={kv}>{signal.identity.company_id} products</div>
          <div className={textMeta} style={{ margin: "2px 0 6px" }}>
            mission {signal.company?.mission_chars || 0} · products{" "}
            {signal.company?.product_chars || 0}
          </div>
          <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
            {companyPhrases.length ? (
              companyPhrases.map((p) => (
                <span key={p} className={pill("vein")} style={{ fontSize: 11 }}>{p}</span>
              ))
            ) : (
              <span className={textMeta}>No company tags — edit under Company.</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
