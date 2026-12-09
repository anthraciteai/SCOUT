import { btn, card, cx, empty, kv, pill, row, spread, textMeta } from "../../ui";
import { fmtBytes, PREFIX_LABELS } from "./helpers";
import type { AdminState } from "./useAdmin";

export default function StorageSection({ a }: { a: AdminState }) {
  const {
    targets, prefixes, source, setSource, dest, setDest, picked, setPicked,
    job, history, busy, runDiff, runSync,
  } = a;
  const running = job?.status === "running";

  return (
    <div className={card}>
      <h2 style={{ marginTop: 0 }}>Storage &amp; backup</h2>
      <div className="grid grid-cols-3 gap-3 max-[760px]:grid-cols-1" style={{ marginTop: 6 }}>
        {targets.map((t) => (
          <div key={t.name} className="rounded-xl p-3" style={{ border: "1px solid var(--border)", background: "var(--surface-2)" }}>
            <div className={cx(row, spread)}>
              <strong style={{ textTransform: "capitalize" }}>{t.name}</strong>
              <span className={pill(t.reachable ? "green" : "red")}>{t.reachable ? "reachable" : "down"}</span>
            </div>
            <div className={textMeta} style={{ marginTop: 4, wordBreak: "break-all" }}>
              {t.kind} · {t.location}{t.region ? ` · ${t.region}` : ""}
            </div>
            {t.primary && <span className={pill()} style={{ marginTop: 6, display: "inline-block" }}>primary</span>}
          </div>
        ))}
        {targets.length === 0 && <div className={empty}>Loading targets…</div>}
      </div>

      <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label className="flex flex-col gap-1">
          <span className={kv}>Source</span>
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            {targets.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
          </select>
        </label>
        <span style={{ paddingBottom: 6 }}>→</span>
        <label className="flex flex-col gap-1">
          <span className={kv}>Destination</span>
          <select value={dest} onChange={(e) => setDest(e.target.value)}>
            {targets.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
          </select>
        </label>
        <button className={btn({ variant: "ghost" })} onClick={runDiff} disabled={busy !== null || running}>
          {busy === "diff" ? "Diffing…" : "Dry-run diff"}
        </button>
        <button className={btn()} onClick={() => runSync(false)} disabled={busy !== null || running}>
          {running ? "Syncing…" : "Run sync"}
        </button>
        <button
          className={btn({ variant: "ghost" })}
          title="Shortcut: push the whole local vault to the on-prem SeaweedFS mirror"
          onClick={() => {
            setSource("local");
            setDest("seaweed");
            setPicked(Object.fromEntries(prefixes.map((p) => [p, true])));
            runSync(false, { source: "local", dest: "seaweed" });
          }}
          disabled={busy !== null || running}
        >
          Sync stack → SeaweedFS
        </button>
      </div>

      <div className={row} style={{ gap: 12, flexWrap: "wrap", marginTop: 12 }}>
        {prefixes.map((p) => (
          <label key={p} className={row} style={{ gap: 6 }}>
            <input type="checkbox" checked={!!picked[p]} onChange={(e) => setPicked((prev) => ({ ...prev, [p]: e.target.checked }))} />
            <span className={textMeta}>{PREFIX_LABELS[p] || p}</span>
          </label>
        ))}
      </div>

      {job && (
        <div className="rounded-xl p-3" style={{ border: "1px solid var(--border)", background: "var(--surface-2)", marginTop: 14 }}>
          <div className={cx(row, spread)}>
            <strong>{job.source} → {job.dest} · {job.dry_run ? "dry run" : "live"}</strong>
            <span className={pill(job.status === "complete" ? "green" : job.status === "error" ? "red" : "yellow")}>{job.status}</span>
          </div>
          <div className={textMeta} style={{ marginTop: 6 }}>
            source {job.src_total} keys · dest {job.dst_total} keys · in-sync {job.in_sync}
          </div>
          <div className={row} style={{ gap: 16, marginTop: 6, flexWrap: "wrap" }}>
            <span>to copy: <strong>{job.planned}</strong> ({fmtBytes(job.bytes_to_copy)})</span>
            {!job.dry_run && <span>copied: <strong>{job.copied}</strong></span>}
            {job.failed > 0 && <span style={{ color: "var(--red)" }}>failed: {job.failed}</span>}
          </div>
          {!job.dry_run && job.planned > 0 && (
            <div style={{ marginTop: 8, height: 6, background: "var(--border)", borderRadius: 4, overflow: "hidden" }}>
              <div style={{ width: `${Math.min(100, Math.round(((job.copied + job.failed) / job.planned) * 100))}%`, height: "100%", background: "var(--accent, #2fcf7a)", transition: "width .3s" }} />
            </div>
          )}
          {job.sample && job.sample.length > 0 && (
            <details style={{ marginTop: 8 }}>
              <summary className={textMeta}>sample of {job.sample.length} key(s) to copy</summary>
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, maxHeight: 180, overflow: "auto", margin: "6px 0 0" }}>{job.sample.join("\n")}</pre>
            </details>
          )}
          {job.errors && job.errors.length > 0 && (
            <details style={{ marginTop: 8 }}>
              <summary style={{ color: "var(--red)" }}>{job.errors.length} error(s)</summary>
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, maxHeight: 180, overflow: "auto", margin: "6px 0 0" }}>{job.errors.join("\n")}</pre>
            </details>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <h3 style={{ margin: "0 0 6px" }}>Recent runs</h3>
          <table style={{ width: "100%" }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>When</th>
                <th style={{ textAlign: "left" }}>Route</th>
                <th style={{ textAlign: "left" }}>Mode</th>
                <th style={{ textAlign: "right" }}>Copied / Planned</th>
                <th style={{ textAlign: "left" }}>Status</th>
                <th style={{ textAlign: "left" }}>By</th>
              </tr>
            </thead>
            <tbody>
              {history.map((j) => (
                <tr key={j.id}>
                  <td className={textMeta}>{new Date(j.started_at).toLocaleString()}</td>
                  <td className={textMeta}>{j.source} → {j.dest}</td>
                  <td className={textMeta}>{j.dry_run ? "dry" : "live"}</td>
                  <td className={textMeta} style={{ textAlign: "right" }}>{j.dry_run ? j.planned : `${j.copied} / ${j.planned}`}</td>
                  <td><span className={pill(j.status === "complete" ? "green" : j.status === "error" ? "red" : undefined)}>{j.status}</span></td>
                  <td className={textMeta}>{j.actor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
