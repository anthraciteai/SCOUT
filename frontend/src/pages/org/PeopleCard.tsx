import { btn, card, cx, row, spread, textMeta } from "../../ui";
import EmployeeRow from "./EmployeeRow";
import type { OrgState } from "./useOrg";

export default function PeopleCard({ o }: { o: OrgState }) {
  const { co, hireOpen, setHireOpen, hireDraft, setHireDraft, busy, hire } = o;
  if (!co) return null;
  return (
    <div className={card}>
      <div className={cx(row, spread)} style={{ alignItems: "baseline" }}>
        <div>
          <h2 style={{ margin: 0 }}>People in {co.company_id}</h2>
          <p className={textMeta} style={{ marginTop: 4 }}>
            From companies/{co.company_id}/employees/&lt;you&gt; — complementary stacks for a bid.
            Editing anyone re-tags their matching pack against the company products.
          </p>
        </div>
        <button
          className={btn({ size: 'sm' })}
          onClick={() => {
            setHireOpen((x) => !x);
            setHireDraft({ user_id: "", display_name: "", skills: "" });
          }}
        >
          {hireOpen ? "Cancel" : "+ Hire"}
        </button>
      </div>

      {hireOpen && (
        <div
          style={{
            marginTop: 10,
            padding: 10,
            border: "1px dashed var(--accent)",
            borderRadius: 6,
            display: "grid",
            gridTemplateColumns: "1fr 1fr 2fr auto",
            gap: 8,
            alignItems: "center",
          }}
        >
          <input
            value={hireDraft.user_id}
            onChange={(e) => setHireDraft({ ...hireDraft, user_id: e.target.value })}
            placeholder="user_id (e.g. tim)"
          />
          <input
            value={hireDraft.display_name}
            onChange={(e) => setHireDraft({ ...hireDraft, display_name: e.target.value })}
            placeholder="Display name"
          />
          <input
            value={hireDraft.skills}
            onChange={(e) => setHireDraft({ ...hireDraft, skills: e.target.value })}
            placeholder="Skills (comma separated): PX4, ULog, ATAK…"
          />
          <button className={btn({ size: "sm" })} onClick={hire} disabled={busy === hireDraft.user_id}>
            {busy === hireDraft.user_id ? "Hiring…" : "Hire"}
          </button>
        </div>
      )}

      <table style={{ marginTop: 10, width: "100%" }}>
        <thead>
          <tr>
            <th style={{ width: "20%" }}>Name</th>
            <th>Skills</th>
            <th style={{ width: 220 }}>Resume</th>
            <th style={{ width: 55, textAlign: "right" }}>SBIRs</th>
            <th style={{ width: 160, textAlign: "right" }}></th>
          </tr>
        </thead>
        <tbody>
          {co.employees.map((e) => (
            <EmployeeRow key={e.user_id} e={e} o={o} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
