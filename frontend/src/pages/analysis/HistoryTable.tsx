import { pill, textMeta } from "../../ui";
import { Link } from "react-router-dom";
import { liftColor } from "../../components/HewerCard";
import type { AnalysisRun } from "../../types";
import { recClass } from "./helpers";

export default function HistoryTable({ history }: { history: AnalysisRun[] }) {
  return (
    <>
      <h2>Recent analyses</h2>
      <table>
        <thead>
          <tr>
            <th>Topic</th>
            <th>Score</th>
            <th>Lift</th>
            <th>Rec</th>
            <th>When</th>
          </tr>
        </thead>
        <tbody>
          {history.slice(0, 25).map((h) => (
            <tr key={h.id}>
              <td>
                <Link to={`/topic/${h.topic_id}`}>
                  {h.topic_code} — {h.title}
                </Link>
              </td>
              <td>{h.fit_score != null ? Math.round(h.fit_score) : "—"}</td>
              <td style={{ color: liftColor(h.heavy_lift) }}>
                {h.heavy_lift != null ? h.heavy_lift : "—"}
              </td>
              <td>
                <span className={pill(recClass(h.recommendation))}>
                  {h.recommendation || "—"}
                </span>
              </td>
              <td className={textMeta}>{new Date(h.created_at).toLocaleDateString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
