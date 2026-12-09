import { btn, card, row, subtitle, textMeta } from "../ui";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { AuthApi } from "../api";
import { useToast } from "../toast";

export default function Login() {
  const { status, login } = useAuth();
  const [username, setUsername] = useState("ken");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [companyId, setCompanyId] = useState("anthracite");
  const [companyName, setCompanyName] = useState("Anthracite");
  const [displayName, setDisplayName] = useState("");
  const [cageCode, setCageCode] = useState("");
  const navigate = useNavigate();
  const toast = useToast();
  const noPass = Boolean(status?.auth_disabled);

  async function asUser(uid: string) {
    setBusy(true);
    setErr("");
    try {
      await login(uid, noPass ? "" : password || uid);
      navigate("/org");
    } catch (e: any) {
      setErr(e?.response?.data?.detail || e.message || "Login failed");
    } finally {
      setBusy(false);
    }
  }

  async function register() {
    setRegistering(true);
    setErr("");
    try {
      const res = await AuthApi.register({
        username: username.trim(),
        company_id: companyId.trim().toLowerCase(),
        company_name: companyName.trim(),
        display_name: displayName.trim() || username.trim(),
        password: noPass ? "" : password,
        cage_code: cageCode.trim().toUpperCase(),
      });
      if (res.token) {
        await login(username.trim(), noPass ? "" : password || username.trim());
        toast("Registered. Manual CAGE verification is pending.");
        navigate("/org");
        return;
      }
      toast(
        `Registration submitted. Verification status: ${res.verification_status || "pending_manual_review"}`,
      );
    } catch (e: any) {
      setErr(e?.response?.data?.detail || e.message || "Registration failed");
    } finally {
      setRegistering(false);
    }
  }

  return (
    <div
      className={card}
      style={{
        maxWidth: 520,
        margin: "60px auto",
        padding: 32,
        background: "linear-gradient(180deg, var(--surface), var(--bg-2))",
        boxShadow: "var(--shadow)",
      }}
    >
      <h1>Sign in to SCOUT</h1>
      <p className={subtitle}>
        Access is gated by <code>companies/&lt;id&gt;/employees/&lt;you&gt;</code> existing. Ken,
        Jake, and Matt share Anthracite — each keeps a private folder under{" "}
        <code>sbir/&#123;topic&#125;/anthracite/users/&#123;you&#125;</code>.
      </p>
      {noPass && (
        <p className={textMeta}>Stub auth is on (password = username). Pick a person to collaborate.</p>
      )}
      <div className={row} style={{ marginBottom: 14 }}>
        {(status?.users || []).map((u) => (
          <button
            key={u.user_id}
            className={btn({ variant: 'ghost' })}
            disabled={busy}
            onClick={() => asUser(u.user_id)}
          >
            {u.display_name}
          </button>
        ))}
      </div>
      <div className={row}>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="username"
        />
        {!noPass && (
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="password"
          />
        )}
        <button className={btn()} onClick={() => asUser(username)} disabled={busy || !username.trim()}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </div>
      <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
        <h3 style={{ margin: "0 0 8px 0" }}>Register company access</h3>
        <p className={textMeta} style={{ marginBottom: 8 }}>
          Registration requires a valid 5-character CAGE code. New registrations are marked{" "}
          <strong>pending manual verification</strong> before full access is granted.
        </p>
        <div className={row} style={{ marginBottom: 8 }}>
          <input
            value={companyId}
            onChange={(e) => setCompanyId(e.target.value)}
            placeholder="company_id"
          />
          <input
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="company name"
          />
        </div>
        <div className={row}>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="display name"
          />
          <input
            value={cageCode}
            onChange={(e) => setCageCode(e.target.value.toUpperCase())}
            placeholder="CAGE (5 alnum)"
            maxLength={5}
          />
          <button
            className={btn({ variant: "ghost" })}
            onClick={register}
            disabled={
              registering ||
              !username.trim() ||
              !companyId.trim() ||
              !cageCode.trim() ||
              !/^[A-Za-z0-9]{5}$/.test(cageCode.trim())
            }
            title="CAGE must be exactly 5 alphanumeric characters"
          >
            {registering ? "Registering…" : "Register"}
          </button>
        </div>
      </div>
      {err && (
        <p style={{ color: "var(--red)", marginTop: 10 }}>{err}</p>
      )}
    </div>
  );
}
