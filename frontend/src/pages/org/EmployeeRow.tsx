import { Fragment } from "react";
import { btn, cx, row, spread, stream, tagCls, textMeta } from "../../ui";
import type { OrgEmployee } from "../../types";
import type { OrgState } from "./useOrg";

export default function EmployeeRow({ e, o }: { e: OrgEmployee; o: OrgState }) {
  const {
    user, editing, draft, setDraft, resumes, previewFor, previewText, busy,
    startEdit, cancelEdit, saveEdit, removeEmployee, attachResume, detachResume, togglePreview,
  } = o;
  const isEditing = editing === e.user_id;
  const isSelf = e.user_id === user?.user_id;
  const resume = resumes[e.user_id];
  const hasResume = (resume?.chars || 0) > 0;
  const isPreviewing = previewFor === e.user_id;

  return (
    <Fragment>
      <tr style={{ verticalAlign: "top" }}>
        <td>
          {isEditing ? (
            <input
              value={draft.display_name}
              onChange={(ev) => setDraft({ ...draft, display_name: ev.target.value })}
              placeholder="Display name"
              style={{ width: "100%" }}
            />
          ) : (
            <strong>{e.display_name}</strong>
          )}
          <div className={textMeta}>
            {e.user_id}
            {isSelf ? " · you" : ""}
          </div>
        </td>
        <td>
          {isEditing ? (
            <input
              value={draft.skills}
              onChange={(ev) => setDraft({ ...draft, skills: ev.target.value })}
              placeholder="PX4, ULog, ATAK, mission planning…"
              style={{ width: "100%" }}
            />
          ) : (
            <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
              {e.skills.length === 0 && (
                <span className={textMeta}>no skills yet — click Edit</span>
              )}
              {e.skills.map((s) => (
                <span className={tagCls} key={s}>
                  {s}
                </span>
              ))}
            </div>
          )}
        </td>
        <td>
          {hasResume ? (
            <div>
              <div style={{ fontSize: 12 }}>
                <strong style={{ wordBreak: "break-all" }}>
                  {resume?.filename || "resume"}
                </strong>
              </div>
              <div className={textMeta} style={{ fontSize: 11 }}>
                {resume?.chars.toLocaleString()} chars
              </div>
              <div className={row} style={{ gap: 4, marginTop: 4, flexWrap: "wrap" }}>
                <label
                  className={btn({ variant: 'ghost', size: 'sm' })}
                  style={{ cursor: "pointer", padding: "2px 8px", fontSize: 11 }}
                >
                  Replace
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md"
                    style={{ display: "none" }}
                    onChange={(ev) => attachResume(e.user_id, ev.target.files?.[0])}
                    disabled={busy === e.user_id}
                  />
                </label>
                <button
                  className={btn({ variant: 'ghost', size: 'sm' })}
                  style={{ fontSize: 11, padding: "2px 8px" }}
                  onClick={() => togglePreview(e.user_id)}
                >
                  {isPreviewing ? "Hide" : "Preview"}
                </button>
                <button
                  className={btn({ variant: 'danger', size: 'sm' })}
                  style={{ fontSize: 11, padding: "2px 8px" }}
                  onClick={() => detachResume(e.user_id)}
                  disabled={busy === e.user_id}
                >
                  clear
                </button>
              </div>
            </div>
          ) : (
            <label
              className={btn({ size: 'sm' })}
              style={{ cursor: "pointer", padding: "4px 10px", fontSize: 12, display: "inline-block" }}
            >
              {busy === e.user_id ? "Uploading…" : "+ Attach resume"}
              <input
                type="file"
                accept=".pdf,.docx,.txt,.md"
                style={{ display: "none" }}
                onChange={(ev) => attachResume(e.user_id, ev.target.files?.[0])}
                disabled={busy === e.user_id}
              />
            </label>
          )}
        </td>
        <td className={textMeta} style={{ textAlign: "right" }}>
          {e.sbirs.length}
        </td>
        <td style={{ textAlign: "right" }}>
          {isEditing ? (
            <div className={row} style={{ gap: 6, justifyContent: "flex-end" }}>
              <button className={btn({ size: 'sm' })} onClick={() => saveEdit(e.user_id)} disabled={busy === e.user_id}>
                {busy === e.user_id ? "Saving…" : "Save"}
              </button>
              <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={cancelEdit} disabled={busy === e.user_id}>
                Cancel
              </button>
            </div>
          ) : (
            <div className={row} style={{ gap: 6, justifyContent: "flex-end" }}>
              <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => startEdit(e)} disabled={busy === e.user_id}>
                Edit
              </button>
              {!isSelf && (
                <button className={btn({ variant: 'danger', size: 'sm' })} onClick={() => removeEmployee(e.user_id)} disabled={busy === e.user_id}>
                  remove
                </button>
              )}
            </div>
          )}
        </td>
      </tr>
      {isPreviewing && (
        <tr>
          <td colSpan={5} style={{ padding: 0 }}>
            <div
              style={{
                margin: "6px 8px 12px",
                padding: 10,
                borderRadius: 6,
                border: "1px solid var(--border)",
                background: "rgba(255,255,255,0.02)",
              }}
            >
              <div className={cx(row, spread)} style={{ marginBottom: 4 }}>
                <strong style={{ fontSize: 12 }}>
                  {e.display_name} · {resume?.filename || "resume"}
                </strong>
                <span className={textMeta} style={{ fontSize: 11 }}>
                  Extracted via Docling, stored as{" "}
                  <code>users/{e.user_id}/me.md</code>
                </span>
              </div>
              <pre
                className={stream}
                style={{ whiteSpace: "pre-wrap", fontSize: 12, maxHeight: 240, overflow: "auto", margin: 0 }}
              >
                {previewText}
              </pre>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}
