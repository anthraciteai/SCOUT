import { card } from "../../ui";
import type { CostRollup } from "../../api";

export default function RollupCard({
  rollup,
  cap,
}: {
  rollup: CostRollup;
  cap: number | null;
}) {
  const rows: [string, number][] = [
    ["Direct labor", rollup.labor],
    ["Fringe", rollup.fringe],
    ["Overhead", rollup.overhead],
    ["Non-labor direct", rollup.direct_non_labor],
    ["G&A", rollup.g_and_a],
    ["Fee", rollup.fee],
  ];
  const over = cap != null && rollup.total > cap;
  return (
    <div
      className={card}
      style={{
        marginTop: 10,
        borderColor: over ? "var(--red)" : "var(--panel-2)",
        background: "var(--panel-2)",
        padding: 12,
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 12,
        }}
      >
        <div>
          <strong style={{ fontSize: 13 }}>Budget Man rollup</strong>
          <table
            style={{
              width: "100%",
              fontSize: 12,
              marginTop: 6,
              borderCollapse: "collapse",
            }}
          >
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k}>
                  <td style={{ padding: "2px 4px", color: "var(--muted)" }}>
                    {k}
                  </td>
                  <td style={{ padding: "2px 4px", textAlign: "right" }}>
                    ${Math.round(v).toLocaleString()}
                  </td>
                </tr>
              ))}
              <tr
                style={{
                  borderTop: "1px solid rgba(255,255,255,0.08)",
                  fontWeight: 700,
                }}
              >
                <td style={{ padding: "4px" }}>Total</td>
                <td
                  style={{
                    padding: "4px",
                    textAlign: "right",
                    color: over ? "var(--red)" : "var(--green)",
                  }}
                >
                  ${Math.round(rollup.total).toLocaleString()}
                </td>
              </tr>
              {cap != null && (
                <tr>
                  <td style={{ padding: "2px 4px", color: "var(--muted)" }}>
                    Phase cap
                  </td>
                  <td style={{ padding: "2px 4px", textAlign: "right" }}>
                    ${cap.toLocaleString()}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {rollup.warnings && rollup.warnings.length > 0 && (
            <ul
              style={{
                marginTop: 8,
                marginBottom: 0,
                paddingLeft: 18,
                color: "var(--amber)",
                fontSize: 12,
              }}
            >
              {rollup.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <strong style={{ fontSize: 13 }}>Budget Man says</strong>
          <div
            style={{
              marginTop: 6,
              fontSize: 13,
              whiteSpace: "pre-wrap",
              lineHeight: 1.5,
            }}
          >
            {rollup.narrative || "(no narrative)"}
          </div>
        </div>
      </div>
    </div>
  );
}
