import { btn, collabOverlap, collabPanel, cx, kv, row, spread, tagCls, textMeta, tightList } from "../../ui";
import type { CollabReport } from "../../types";
import { nameOf } from "./helpers";
import type { OrgDeskState } from "./useOrgDesk";

export default function OverlapPanel({
  d,
  collab,
}: {
  d: OrgDeskState;
  collab?: CollabReport;
}) {
  const { busy, promote, matchApproaches } = d;
  const overlaps = collab?.overlaps || [];
  return (
    <div className={collabPanel}>
      <div className={cx(row, spread)} style={{ marginBottom: 6 }}>
        <div>
          <h3 style={{ margin: 0 }}>Approach overlap</h3>
          <p className={textMeta} style={{ margin: "4px 0 0" }}>
            Private drafts stay private. The desk only sees approach cards (Flint sparks + section names).
          </p>
        </div>
        <button
          className={btn({ variant: 'ghost', size: 'sm' })}
          disabled={busy !== null || (collab?.cards?.length || 0) < 2}
          onClick={matchApproaches}
        >
          {busy === "collab" ? "Matching…" : "Match approaches"}
        </button>
      </div>

      {(collab?.cards?.length || 0) < 2 && (
        <div className={textMeta}>
          Flags appear once two people run Flint or save a headed draft. Ken / Jake / Matt each keep their own
          prose.
        </div>
      )}

      {overlaps.map((o, i) => (
        <div className={collabOverlap} key={`${o.theme}-${i}`}>
          <div className={cx(row, spread)}>
            <strong>{o.theme}</strong>
            <span className={textMeta}>{o.who.map((uid) => nameOf(collab, uid)).join(" · ")}</span>
          </div>
          {o.split && <p style={{ fontSize: 13, margin: "6px 0 0" }}>{o.split}</p>}
          {!!o.tools?.length && (
            <div className={row} style={{ gap: 6, marginTop: 8 }}>
              {o.tools.map((t) => (
                <span className={tagCls} key={t}>
                  {t}
                </span>
              ))}
            </div>
          )}
          <div style={{ marginTop: 8 }}>
            <button
              className={btn({ size: 'sm' })}
              disabled={busy !== null}
              onClick={() => promote(o)}
            >
              Insert into shared
            </button>
          </div>
        </div>
      ))}

      {(collab?.gaps || []).map((g) => (
        <div className={textMeta} key={g} style={{ marginTop: 6 }}>
          {g}
        </div>
      ))}

      {!!collab?.promote?.length && (
        <div style={{ marginTop: 10 }}>
          <div className={kv}>Collier — promote to shared/proposal.md</div>
          <ul className={tightList}>
            {collab.promote.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <button className={btn({ variant: 'ghost', size: 'sm' })} disabled={busy !== null} onClick={() => promote()}>
            Insert all suggestions
          </button>
        </div>
      )}
    </div>
  );
}
