import { btn, card, cx, empty, row, spread, tagCls } from "../../../ui";
import type { ProfileData } from "../useProfileData";

export default function MatcherKeywordsCard({ pd }: { pd: ProfileData }) {
  const { extractData, extract, extracting } = pd;
  return (
    <div className={card}>
      <div className={cx(row, spread)}>
        <h2 style={{ marginTop: 0 }}>Matcher keywords (legacy extract)</h2>
        <button className={btn({ variant: "ghost", size: "sm" })} onClick={extract} disabled={extracting}>
          {extracting ? "Extracting…" : "Refresh extract"}
        </button>
      </div>
      {extractData?.summary && <p style={{ fontSize: 14 }}>{extractData.summary}</p>}
      {(extractData?.search_queries || []).length > 0 ? (
        <div className={row} style={{ gap: 6 }}>
          {extractData!.search_queries!.map((q) => (
            <span className={tagCls} key={q}>{q}</span>
          ))}
        </div>
      ) : (
        !extractData?.summary && <div className={empty} style={{ padding: 16 }}>No legacy extract yet.</div>
      )}
    </div>
  );
}
