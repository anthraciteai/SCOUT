import { kv, textMeta } from "../../ui";
import ModeCard from "./ModeCard";
import ModelPicker from "./ModelPicker";
import type { RerankState } from "./useRerankDialog";

export default function OptionsColumn({ d }: { d: RerankState }) {
  const {
    opts, mode, setMode, employeeId, setEmployeeId, includeCompany, setIncludeCompany,
    forceExtract, setForceExtract, you, chosenEmployee,
  } = d;
  if (!opts) return null;

  return (
    <div>
      <div style={{ display: "grid", gap: 8 }}>
        <ModeCard
          on={mode === "me"}
          title={`You — ${you?.display_name || "sign in required"}`}
          subtitle={
            you
              ? `${you.me_chars.toLocaleString()} chars of ME · Anthracite products merge in by default (recommended)`
              : "No signed-in user"
          }
          accent="#ff7a1a"
          disabled={!you}
          onClick={() => setMode("me")}
        />
        <ModeCard
          on={mode === "employee"}
          title="A coworker"
          subtitle={
            opts.coworkers.length
              ? `Pick someone from ${opts.company_id} — great for "would this SBIR fit Jake's stack?"`
              : "No other employees on file yet."
          }
          accent="#35d07f"
          disabled={!opts.coworkers.length}
          onClick={() => setMode("employee")}
        />
        <ModeCard
          on={mode === "company"}
          title={`${opts.company_id || "Company"} only`}
          subtitle={`Products + mission only (${opts.company.product_chars.toLocaleString()} + ${opts.company.mission_chars.toLocaleString()} chars). Ignore personal ME.`}
          accent="#8a7bff"
          onClick={() => setMode("company")}
        />
      </div>

      {mode === "employee" && (
        <div style={{ marginTop: 12 }}>
          <div className={kv}>Rank as</div>
          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            style={{ width: "100%", marginTop: 4 }}
          >
            {opts.coworkers.map((c) => (
              <option key={c.user_id} value={c.user_id}>
                {c.display_name} ({c.user_id}) — {c.me_chars.toLocaleString()} chars
                {c.has_resume ? "" : " · no resume"}
              </option>
            ))}
          </select>
          {chosenEmployee && !chosenEmployee.has_resume && (
            <p className={textMeta} style={{ color: "var(--yellow)", marginTop: 6 }}>
              Heads up: {chosenEmployee.display_name} has no ME resume attached. The
              ranker will fall back to their skills tags + company products.
            </p>
          )}
        </div>
      )}

      {mode !== "company" && (
        <label
          style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}
        >
          <input
            type="checkbox"
            checked={includeCompany}
            onChange={(e) => setIncludeCompany(e.target.checked)}
          />
          <span>
            Also blend in <strong>{opts.company_id || "company"}</strong> mission +
            products
            <span className={textMeta} style={{ marginLeft: 6, fontSize: 12 }}>
              (default on — turn off to score against personal ME only)
            </span>
          </span>
        </label>
      )}

      <label
        style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}
      >
        <input
          type="checkbox"
          checked={forceExtract}
          onChange={(e) => setForceExtract(e.target.checked)}
        />
        <span>
          Force LLM re-extract
          <span className={textMeta} style={{ marginLeft: 6, fontSize: 12 }}>
            (recommended when the source changes; slower but accurate)
          </span>
        </span>
      </label>

      <ModelPicker d={d} />
    </div>
  );
}
