/** 1–9 DoD TRL track with a "now" fill and a hollow "target" reach. */
export default function TrlMeter({ current, target }: { current: number; target: number }) {
  const cur = Math.max(1, Math.min(9, current || 1));
  const tgt = Math.max(cur, Math.min(9, target || cur));
  return (
    <div>
      <div className="flex items-end justify-between">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">
          Technology Readiness
        </span>
        <span className="text-[12px] text-muted">
          now <strong className="text-ink">TRL {cur}</strong> → target{" "}
          <strong style={{ color: "#35d07f" }}>TRL {tgt}</strong>
        </span>
      </div>
      <div className="mt-2 flex gap-1">
        {Array.from({ length: 9 }, (_, i) => {
          const n = i + 1;
          const filled = n <= cur;
          const reach = n > cur && n <= tgt;
          return (
            <div key={n} className="flex-1" title={`TRL ${n}`}>
              <div
                className="h-2 rounded-full transition-colors"
                style={{
                  background: filled ? "#ff7a1a" : reach ? "rgba(53,208,127,0.35)" : "var(--surface-2)",
                  border: reach ? "1px solid rgba(53,208,127,0.6)" : "1px solid var(--border)",
                }}
              />
              <div className="mt-1 text-center text-[9px] text-faint">{n}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
