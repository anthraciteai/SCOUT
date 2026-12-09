import { Link } from "react-router-dom";
import { btn, card, cx, empty, kv, pill, row, spread, tagCls, textMeta } from "../../ui";
import { actByUserMap, timeAgo } from "./helpers";
import type { AdminState } from "./useAdmin";

export default function UsersSection({ a }: { a: AdminState }) {
  const {
    user, co, users, kcConfigured, kcError, groups, editing, setEditing, eDraft, setEDraft,
    pBusy, addOpen, setAddOpen, addDraft, setAddDraft, adding,
    saveEmployee, removeEmployee, addUser, metrics,
  } = a;
  const actByUser = actByUserMap(metrics);

  return (
    <div className={card}>
      <div className={cx(row, spread)} style={{ alignItems: "baseline" }}>
        <div>
          <h2 style={{ margin: 0 }}>Users &amp; access {co ? `· ${co.company_id}` : ""}</h2>
          <p className={textMeta} style={{ marginTop: 4 }}>
            Sign-in accounts (Keycloak) merged with who's employed in this company. Resume upload lives on the{" "}
            <Link to="/org">Company</Link> page.
          </p>
        </div>
        <button className={btn({ size: "sm" })} onClick={() => setAddOpen((x) => !x)}>{addOpen ? "Cancel" : "+ Add user"}</button>
      </div>

      {!kcConfigured && (
        <div className="rounded-xl p-3" style={{ border: "1px solid var(--border)", background: "var(--surface-2)", marginTop: 10 }}>
          <span className={pill("yellow")}>Keycloak admin not configured</span>
          <span className={textMeta} style={{ marginLeft: 8 }}>
            Set KEYCLOAK_ADMIN_USER / KEYCLOAK_ADMIN_PASSWORD to create sign-in accounts here. You can still manage the
            vault roster below.
          </span>
        </div>
      )}
      {kcError && <div className={textMeta} style={{ color: "var(--red)", marginTop: 8 }}>Keycloak: {kcError}</div>}

      {addOpen && (
        <div className="rounded-xl p-3" style={{ border: "1px solid var(--border)", background: "var(--surface-2)", marginTop: 10 }}>
          <div className="grid gap-8" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", display: "grid", gap: 8 }}>
            <label className="flex flex-col gap-1"><span className={kv}>Username *</span>
              <input value={addDraft.username} onChange={(e) => setAddDraft({ ...addDraft, username: e.target.value })} placeholder="jdoe" /></label>
            <label className="flex flex-col gap-1"><span className={kv}>First name</span>
              <input value={addDraft.first_name} onChange={(e) => setAddDraft({ ...addDraft, first_name: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className={kv}>Last name</span>
              <input value={addDraft.last_name} onChange={(e) => setAddDraft({ ...addDraft, last_name: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className={kv}>Email</span>
              <input value={addDraft.email} onChange={(e) => setAddDraft({ ...addDraft, email: e.target.value })} placeholder="jdoe@company.com" /></label>
            <label className="flex flex-col gap-1"><span className={kv}>Temp password *</span>
              <input value={addDraft.password} onChange={(e) => setAddDraft({ ...addDraft, password: e.target.value })} placeholder="they reset on first login" /></label>
            <label className="flex flex-col gap-1"><span className={kv}>Group</span>
              <select value={addDraft.group} onChange={(e) => setAddDraft({ ...addDraft, group: e.target.value })}>
                <option value="">(none)</option>
                {groups.map((g) => <option key={g} value={g}>{g}</option>)}
              </select></label>
          </div>
          <div className={row} style={{ gap: 16, marginTop: 10, flexWrap: "wrap" }}>
            <label className={row} style={{ gap: 6 }}>
              <input type="checkbox" checked={addDraft.temporary_password} onChange={(e) => setAddDraft({ ...addDraft, temporary_password: e.target.checked })} />
              <span className={textMeta}>require password reset on first login</span>
            </label>
            <label className={row} style={{ gap: 6 }}>
              <input type="checkbox" checked={addDraft.hire} onChange={(e) => setAddDraft({ ...addDraft, hire: e.target.checked })} />
              <span className={textMeta}>also hire into {co?.company_id || "this company"}</span>
            </label>
            <button className={btn()} onClick={addUser} disabled={adding || !kcConfigured}>{adding ? "Creating…" : "Create account"}</button>
          </div>
        </div>
      )}

      <table style={{ width: "100%", marginTop: 12 }}>
        <thead>
          <tr>
            <th style={{ textAlign: "left", width: "24%" }}>Name</th>
            <th style={{ textAlign: "left" }}>Account</th>
            <th style={{ textAlign: "left" }}>Skills</th>
            <th style={{ textAlign: "left", width: 120 }}>Activity</th>
            <th style={{ textAlign: "right", width: 150 }}></th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const isEditing = editing === u.user_id;
            const isSelf = u.user_id === user?.user_id;
            const act = actByUser[u.user_id];
            return (
              <tr key={u.user_id} style={{ verticalAlign: "top" }}>
                <td>
                  {isEditing ? (
                    <input value={eDraft.display_name} onChange={(ev) => setEDraft({ ...eDraft, display_name: ev.target.value })} style={{ width: "100%" }} />
                  ) : (
                    <strong>{u.display_name}</strong>
                  )}
                  <div className={textMeta}>{u.user_id}{isSelf ? " · you" : ""}</div>
                </td>
                <td>
                  <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
                    {u.in_keycloak ? <span className={pill("green")}>sign-in</span> : <span className={pill("yellow")}>no login</span>}
                    {u.employed ? <span className={pill()}>employed</span> : <span className={pill()}>not hired</span>}
                    {!u.enabled && <span className={pill("red")}>disabled</span>}
                  </div>
                  {u.groups.length > 0 && (
                    <div className={textMeta} style={{ marginTop: 4 }}>{u.groups.join(", ")}</div>
                  )}
                </td>
                <td>
                  {isEditing ? (
                    <input value={eDraft.skills} onChange={(ev) => setEDraft({ ...eDraft, skills: ev.target.value })} style={{ width: "100%" }} placeholder="PX4, ULog, ATAK…" />
                  ) : (
                    <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
                      {u.skills.length === 0 && <span className={textMeta}>—</span>}
                      {u.skills.slice(0, 6).map((s) => <span className={tagCls} key={s}>{s}</span>)}
                    </div>
                  )}
                </td>
                <td className={textMeta}>
                  {act ? <>{act.events} ops<br />{timeAgo(act.last_active)}</> : "—"}
                </td>
                <td style={{ textAlign: "right" }}>
                  {isEditing ? (
                    <div className={row} style={{ gap: 6, justifyContent: "flex-end" }}>
                      <button className={btn({ size: "sm" })} onClick={() => saveEmployee(u.user_id)} disabled={pBusy === u.user_id}>Save</button>
                      <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  ) : (
                    <div className={row} style={{ gap: 6, justifyContent: "flex-end" }}>
                      {u.employed && (
                        <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => { setEditing(u.user_id); setEDraft({ display_name: u.display_name, skills: u.skills.join(", ") }); }}>Edit</button>
                      )}
                      {u.employed && !isSelf && (
                        <button className={btn({ variant: "danger", size: "sm" })} onClick={() => removeEmployee(u.user_id)} disabled={pBusy === u.user_id}>unhire</button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
          {users.length === 0 && (
            <tr><td colSpan={5}><div className={empty} style={{ margin: "10px 0" }}>No users yet.</div></td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
