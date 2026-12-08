import { btn, card, cx, empty, pill, row, spread, textMeta } from "../../../ui";
import type { ProfileData } from "../useProfileData";

export default function MeVersionsCard({ pd }: { pd: ProfileData }) {
  const {
    versions, contentSha, selectedSha, selectVersion, downloadPdf, setPending,
    busy, loadPdfPreview, pdfUrl, setPdfUrl, pdfBusy,
  } = pd;

  if (!(versions.length > 0 || contentSha)) return null;

  return (
    <div className={card}>
      <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>ME versions</h2>
        <span className={textMeta}>current {contentSha || "—"}</span>
      </div>
      <p className={textMeta} style={{ marginTop: 0 }}>
        Select a version (radio). Preview stays in the box below — no browser popup.
      </p>
      {versions.length === 0 ? (
        <div className={empty} style={{ padding: 12 }}>No version snapshots yet — save ME once.</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th style={{ width: 36 }}></th>
              <th>sha</th>
              <th>source</th>
              <th>when</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {versions.slice(0, 12).map((v) => (
              <tr
                key={v.sha}
                onClick={() => selectVersion(v.sha)}
                style={{
                  cursor: "pointer",
                  background: selectedSha === v.sha ? "rgba(47, 207, 122, 0.08)" : undefined,
                }}
              >
                <td>
                  <input
                    type="radio"
                    name="me-version"
                    checked={selectedSha === v.sha}
                    onChange={() => selectVersion(v.sha)}
                    aria-label={`Select ${v.sha}`}
                  />
                </td>
                <td>
                  <code>{v.sha}</code>
                  {v.is_current ? <span className={pill("green")} style={{ marginLeft: 6 }}>current</span> : null}
                </td>
                <td>{v.source || "—"}</td>
                <td className={textMeta}>{v.created_at ? String(v.created_at).slice(0, 19) : "—"}</td>
                <td>
                  <button
                    className={btn({ variant: "ghost", size: "sm" })}
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadPdf(v.sha);
                    }}
                  >
                    download
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className={row} style={{ marginTop: 10 }}>
        <button
          className={btn()}
          disabled={!selectedSha || busy || selectedSha === contentSha}
          onClick={() => selectedSha && setPending({ kind: "restore", sha: selectedSha })}
        >
          Use selected as current
        </button>
        <button
          className={btn({ variant: "ghost" })}
          disabled={!selectedSha || pdfBusy}
          onClick={() => loadPdfPreview(selectedSha)}
        >
          {pdfBusy ? "Loading…" : "Show PDF in box"}
        </button>
      </div>
      {(pdfUrl || pdfBusy) && (
        <div style={{ marginTop: 12, border: "1px solid var(--border, #334)", borderRadius: 6, overflow: "hidden" }}>
          <div className={cx(row, spread)} style={{ padding: "6px 10px", background: "rgba(0,0,0,0.25)" }}>
            <span className={textMeta}>PDF · {selectedSha || contentSha || "current"}</span>
            <button
              className={btn({ variant: "ghost", size: "sm" })}
              onClick={() => {
                setPdfUrl((prev) => {
                  if (prev) URL.revokeObjectURL(prev);
                  return "";
                });
              }}
            >
              Close
            </button>
          </div>
          {pdfBusy && !pdfUrl ? (
            <div className={empty} style={{ padding: 24 }}>Loading PDF…</div>
          ) : (
            <iframe
              title="ME PDF preview"
              src={pdfUrl}
              style={{ width: "100%", height: 560, border: 0, background: "#111" }}
            />
          )}
        </div>
      )}
    </div>
  );
}
