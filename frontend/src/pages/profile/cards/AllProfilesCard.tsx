import { btn, card, pill } from "../../../ui";
import type { ProfileData } from "../useProfileData";

export default function AllProfilesCard({ pd }: { pd: ProfileData }) {
  const { resumes, markMe, activate, remove } = pd;
  if (resumes.length === 0) return null;
  return (
    <div className={card}>
      <h2 style={{ marginTop: 0 }}>All profiles</h2>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Kind</th>
            <th>Chars</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {resumes.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              <td>
                {r.kind === "me" ? (
                  <span className={pill("green")}>ME</span>
                ) : (
                  <span className={pill("muted")}>company</span>
                )}
              </td>
              <td>{r.chars}</td>
              <td>
                {r.kind !== "me" && (
                  <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => markMe(r.id)}>
                    this is ME
                  </button>
                )}{" "}
                {!r.is_active && (
                  <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => activate(r.id)}>
                    activate
                  </button>
                )}{" "}
                <button className={btn({ variant: "danger", size: "sm" })} onClick={() => remove(r.id)}>
                  delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
