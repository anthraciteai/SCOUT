import { card, cx, spinner, subtitle } from "../ui";
import { Link } from "react-router-dom";
import { CouncilCard } from "./analysis/CouncilCard";
import { useAnalysis } from "./analysis/useAnalysis";
import SelectedTopics from "./analysis/SelectedTopics";
import HistoryTable from "./analysis/HistoryTable";

export { CouncilCard } from "./analysis/CouncilCard";

export default function Analysis() {
  const a = useAnalysis();

  return (
    <div>
      <h1>Council</h1>
      <p className={subtitle}>
        Optional deep pass — <strong>Canari</strong>, <strong>Vein</strong>, and{" "}
        <strong>Davy</strong> each map that product to the SBIR; then{" "}
        <strong>Anthracite</strong>, <strong>Collier</strong>, <strong>Hewer</strong>,{" "}
        <strong>Flint</strong>. Topics ranking does not run this automatically.
      </p>

      {a.hasResume === false && (
        <div className={card} style={{ borderColor: "var(--yellow)" }}>
          No active resume found. Add your capabilities in{" "}
          <Link to="/profile">Profile</Link> so the agents can judge fit.
        </div>
      )}
      {a.hasResume && a.hasMe === false && (
        <div className={card} style={{ borderColor: "#e6c07b" }}>
          Flint needs a resume marked <strong>ME</strong> or it will only spark from the
          company pack. Upload yours on <Link to="/profile">Profile</Link>.
        </div>
      )}

      <SelectedTopics a={a} />

      {a.progress && <div className={cx(card, spinner)}>{a.progress}</div>}

      {a.runs.map((r) => (
        <CouncilCard key={r.id} run={r} />
      ))}

      {a.runs.length === 0 && a.history.length > 0 && <HistoryTable history={a.history} />}
    </div>
  );
}
