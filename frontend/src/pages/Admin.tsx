import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AdminApi,
  OrgApi,
  type AdminMetrics,
  type DeploymentUser,
  type ProductProfile,
  type StorageTarget,
  type SyncJob,
} from "../api";
import type { OrgCompany } from "../types";
import { useAuth } from "../auth";
import { useToast } from "../toast";
import { btn, card, cx, empty, kv, pill, row, spinner, spread, subtitle, tagCls, textMeta } from "../ui";
import KpiBarChart, { type BarDatum } from "../components/KpiBars";

const ACCENT = "#2fcf7a";
const ACCENT_LIGHT = "#7be3a6";
const GOLD = "#ffc24b";
const RED = "#ff6b6b";

const PREFIX_LABELS: Record<string, string> = {
  "companies/": "Company",
  "users/": "Users",
  "sbir/": "SBIR work",
  "sbirs/": "Solicitations",
  "groups/": "Groups",
  "blobs/": "Run blobs",
  "admin/": "Admin config",
};

const STAGE_LABELS: Record<string, string> = {
  watching: "Watching",
  analyzing: "Analyzing",
  decided_bid: "Decided to bid",
  writing: "Writing",
  submitted: "Submitted",
  awarded: "Awarded",
  not_selected: "Not selected",
};

function fmtBytes(n: number): string {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
}

function timeAgo(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return "—";
  const s = Math.max(0, Math.floor((Date.now() - d) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

interface ProductDraft {
  id?: string;
  name: string;
  summary: string;
  prompt: string;
  keywords: string;
}

const toDraft = (p: ProductProfile): ProductDraft => ({
  id: p.id,
  name: p.name || "",
  summary: p.summary || "",
  prompt: p.prompt || "",
  keywords: (p.keywords || []).join(", "),
});

// ---- tiny presentational helpers (inline styles match the rest of the page) ----

function KpiTile({ label, value, sub, accent }: { label: string; value: string | number; sub?: string; accent?: string }) {
  return (
    <div
      className="rounded-xl p-3"
      style={{ border: "1px solid var(--border)", background: "var(--surface-2)", minWidth: 0 }}
    >
      <div className={textMeta} style={{ textTransform: "uppercase", letterSpacing: ".04em", fontSize: 11 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, marginTop: 2, color: accent || "var(--text)" }}>{value}</div>
      {sub && <div className={textMeta} style={{ marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

export default function Admin() {
  const { user } = useAuth();
  const toast = useToast();
  const roles = (user?.roles || []).map((r) => r.toLowerCase());
  const isAdmin = roles.includes("super_admin") || roles.includes("master") || roles.includes("user_master");

  // ---- metrics ----
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);

  // ---- users & activity ----
  const [users, setUsers] = useState<DeploymentUser[]>([]);
  const [kcConfigured, setKcConfigured] = useState(true);
  const [kcError, setKcError] = useState<string | null>(null);
  const [groups, setGroups] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [eDraft, setEDraft] = useState<{ display_name: string; skills: string }>({ display_name: "", skills: "" });
  const [pBusy, setPBusy] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addDraft, setAddDraft] = useState({
    username: "",
    first_name: "",
    last_name: "",
    email: "",
    password: "",
    group: "",
    temporary_password: true,
    hire: true,
  });
  const [adding, setAdding] = useState(false);

  // ---- storage / sync ----
  const [targets, setTargets] = useState<StorageTarget[]>([]);
  const [prefixes, setPrefixes] = useState<string[]>([]);
  const [source, setSource] = useState("local");
  const [dest, setDest] = useState("seaweed");
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [job, setJob] = useState<SyncJob | null>(null);
  const [history, setHistory] = useState<SyncJob[]>([]);
  const [busy, setBusy] = useState<"diff" | "run" | null>(null);
  const poll = useRef<number | null>(null);

  // ---- company / products ----
  const [co, setCo] = useState<OrgCompany | null>(null);
  const [products, setProducts] = useState<ProductDraft[]>([]);
  const [savingProducts, setSavingProducts] = useState(false);

  async function loadMetrics() {
    try {
      setMetrics(await AdminApi.metrics());
    } catch (e: any) {
      toast(e?.response?.data?.detail || "Failed to load metrics", "error");
    }
  }

  async function loadUsers() {
    try {
      const u = await AdminApi.users();
      setUsers(u.users);
      setKcConfigured(u.keycloak_configured);
      setKcError(u.keycloak_error);
    } catch (e: any) {
      toast(e?.response?.data?.detail || "Failed to load users", "error");
    }
    try {
      const g = await AdminApi.groups();
      setGroups(g.groups.map((x) => x.name));
      if (!addDraft.group && g.groups.length) setAddDraft((d) => ({ ...d, group: g.groups[0].name }));
    } catch {
      /* ignore */
    }
  }

  async function loadStorage() {
    try {
      const t = await AdminApi.targets();
      setTargets(t.targets);
      setPrefixes(t.prefixes);
      setPicked((prev) => (Object.keys(prev).length ? prev : Object.fromEntries(t.prefixes.map((p) => [p, true]))));
    } catch (e: any) {
      toast(e?.response?.data?.detail || "Failed to load storage targets", "error");
    }
    try {
      setHistory(await AdminApi.jobs());
    } catch {
      /* ignore */
    }
  }

  async function loadCompany() {
    try {
      const [c, profiles] = await Promise.all([
        OrgApi.company(),
        OrgApi.productProfiles().catch(() => [] as ProductProfile[]),
      ]);
      setCo(c);
      setProducts(profiles.map(toDraft));
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    if (!isAdmin) return;
    loadMetrics();
    loadUsers();
    loadStorage();
    loadCompany();
    return () => {
      if (poll.current) window.clearInterval(poll.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const chosenPrefixes = () => prefixes.filter((p) => picked[p]);

  // ---- sync ----
  async function runDiff() {
    if (source === dest) return toast("Source and destination must differ", "error");
    setBusy("diff");
    setJob(null);
    try {
      const d = await AdminApi.diff(source, dest);
      setJob({
        id: "diff", source, dest, prefixes: chosenPrefixes(), dry_run: true, actor: user?.user_id || "",
        status: "diff", started_at: new Date().toISOString(), planned: d.to_copy, copied: 0, failed: 0,
        in_sync: d.in_sync, src_total: d.src_total, dst_total: d.dst_total, bytes_to_copy: d.bytes_to_copy,
        errors: [], sample: d.sample,
      });
    } catch (e: any) {
      toast(e?.response?.data?.detail || "Diff failed", "error");
    } finally {
      setBusy(null);
    }
  }

  function watchJob(id: string) {
    if (poll.current) window.clearInterval(poll.current);
    poll.current = window.setInterval(async () => {
      try {
        const j = await AdminApi.job(id);
        setJob(j);
        if (j.status !== "running") {
          if (poll.current) window.clearInterval(poll.current);
          poll.current = null;
          setHistory(await AdminApi.jobs());
          if (j.status === "complete") toast(`Sync complete — copied ${j.copied}, failed ${j.failed}`);
        }
      } catch {
        if (poll.current) window.clearInterval(poll.current);
        poll.current = null;
      }
    }, 1200);
  }

  async function runSync(dryRun: boolean, override?: { source: string; dest: string }) {
    const s = override?.source || source;
    const d = override?.dest || dest;
    if (s === d) return toast("Source and destination must differ", "error");
    setBusy("run");
    try {
      const j = await AdminApi.run({ source: s, dest: d, prefixes: chosenPrefixes(), dry_run: dryRun });
      setJob(j);
      if (j.status === "running") watchJob(j.id);
      else setHistory(await AdminApi.jobs());
    } catch (e: any) {
      toast(e?.response?.data?.detail || "Sync failed to start", "error");
    } finally {
      setBusy(null);
    }
  }

  // ---- products ----
  const updateProduct = (i: number, patch: Partial<ProductDraft>) =>
    setProducts((ps) => ps.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  const addProduct = () => setProducts((ps) => [...ps, { name: "", summary: "", prompt: "", keywords: "" }]);
  const removeProduct = (i: number) => setProducts((ps) => ps.filter((_, idx) => idx !== i));

  async function saveProducts() {
    setSavingProducts(true);
    try {
      const payload: ProductProfile[] = products
        .filter((p) => p.name.trim())
        .map((p) => ({
          id: p.id,
          name: p.name.trim(),
          summary: p.summary.trim(),
          prompt: p.prompt.trim(),
          keywords: p.keywords.split(",").map((k) => k.trim()).filter(Boolean),
        }));
      const saved = await OrgApi.saveProductProfiles(payload);
      setProducts(saved.map(toDraft));
      toast("Products saved — re-tagging in the background.");
    } catch (e: any) {
      toast(e?.response?.data?.detail || "Save failed", "error");
    } finally {
      setSavingProducts(false);
    }
  }

  // ---- users ----
  async function saveEmployee(uid: string) {
    setPBusy(uid);
    try {
      await OrgApi.editEmployee(uid, {
        display_name: eDraft.display_name.trim() || uid,
        skills: eDraft.skills.split(",").map((s) => s.trim()).filter(Boolean),
      });
      setEditing(null);
      await loadUsers();
      toast(`Saved ${uid}`);
    } catch (e: any) {
      toast(e?.response?.data?.detail || "Save failed", "error");
    } finally {
      setPBusy(null);
    }
  }

  async function removeEmployee(uid: string) {
    if (uid === user?.user_id) return toast("You can't remove yourself.", "error");
    if (!confirm(`Remove ${uid} from ${co?.company_id || "this company"}? Their files and sign-in stay; only the employment gate is removed.`)) return;
    setPBusy(uid);
    try {
      await OrgApi.unhireEmployee(uid);
      await loadUsers();
      toast(`${uid} unhired`);
    } catch (e: any) {
      toast(e?.response?.data?.detail || "Remove failed", "error");
    } finally {
      setPBusy(null);
    }
  }

  async function addUser() {
    const uname = addDraft.username.trim().toLowerCase();
    if (!uname) return toast("username is required", "error");
    if (!addDraft.password) return toast("a temporary password is required", "error");
    setAdding(true);
    try {
      await AdminApi.createUser({
        username: uname,
        password: addDraft.password,
        email: addDraft.email.trim() || undefined,
        first_name: addDraft.first_name.trim() || undefined,
        last_name: addDraft.last_name.trim() || undefined,
        group: addDraft.group || undefined,
        temporary_password: addDraft.temporary_password,
        hire: addDraft.hire,
      });
      setAddOpen(false);
      setAddDraft((d) => ({ ...d, username: "", first_name: "", last_name: "", email: "", password: "" }));
      await Promise.all([loadUsers(), loadMetrics()]);
      toast(`Created ${uname}${addDraft.hire ? ` and hired into ${co?.company_id || "company"}` : ""}`);
    } catch (e: any) {
      toast(e?.response?.data?.detail || "Create user failed", "error");
    } finally {
      setAdding(false);
    }
  }

  if (!isAdmin) {
    return (
      <div className={card} style={{ maxWidth: 560, margin: "40px auto" }}>
        <h1>Admin</h1>
        <p className={subtitle}>This page is for deployment admins (super_admin). You are signed in as {user?.user_id}.</p>
      </div>
    );
  }

  const running = job?.status === "running";
  const k = metrics?.kpis;
  const actByUser: Record<string, AdminMetrics["activity"]["users"][number]> = {};
  for (const a of metrics?.activity.users || []) actByUser[a.user_id] = a;

  const funnelData: BarDatum[] = (metrics?.funnel || [])
    .filter((f) => f.count > 0 || STAGE_LABELS[f.stage])
    .map((f) => ({
      label: STAGE_LABELS[f.stage] || f.stage,
      value: f.count,
      color: f.stage === "awarded" ? ACCENT : f.stage === "not_selected" ? RED : ACCENT_LIGHT,
    }));
  const phaseData: BarDatum[] = metrics
    ? [
        { label: "Phase I", value: metrics.phases.phase1, color: ACCENT_LIGHT },
        { label: "Phase II", value: metrics.phases.phase2, color: ACCENT },
        { label: "Direct to Phase II", value: metrics.phases.direct_to_phase2, color: GOLD },
      ]
    : [];
  const councilData: BarDatum[] = metrics
    ? [
        { label: "GO", value: metrics.council.go, color: ACCENT },
        { label: "LEAN", value: metrics.council.lean, color: GOLD },
        { label: "NO-GO", value: metrics.council.nogo, color: RED },
      ].concat(metrics.council.unknown ? [{ label: "other", value: metrics.council.unknown, color: ACCENT_LIGHT }] : [])
    : [];
  const activityData: BarDatum[] = (metrics?.activity.by_day || []).map((d) => ({
    label: d.day.slice(5), // MM-DD
    value: d.count,
    color: ACCENT,
  }));

  return (
    <div>
      <h1>Deployment admin</h1>
      <p className={subtitle}>
        Live metrics for this deployment, the people who can access it, and backup/sync of the vault across
        local disk, your AWS S3 cloud, and the on-prem SeaweedFS mirror.
      </p>

      {/* ---------------- KPIs ---------------- */}
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        <KpiTile label="Tracked SBIRs" value={k?.tracked ?? "…"} sub="in the pipeline" />
        <KpiTile label="Submitted" value={k?.submitted ?? "…"} sub={`${k?.proposals ?? 0} proposals`} />
        <KpiTile label="Reviewed" value={k?.reviewed ?? "…"} sub={`${k?.council_runs ?? 0} council runs`} />
        <KpiTile label="Direct → Phase II" value={k?.direct_to_phase2 ?? "…"} sub="straight-to-II bids" accent="#7be3a6" />
        <KpiTile label="Awarded" value={k?.awarded ?? "…"} sub={`${k?.win_rate ?? 0}% win rate`} accent="#2fcf7a" />
        <KpiTile label="Debriefs" value={k?.debriefs ?? "…"} sub="loss feedback on file" />
      </div>

      {/* ---------------- Pipeline / outcomes / council / phases ---------------- */}
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", marginTop: 12 }}>
        <div className={card} style={{ margin: 0 }}>
          <h3 style={{ marginTop: 0 }}>Pipeline funnel</h3>
          {!metrics ? (
            <div className={spinner}>Loading…</div>
          ) : funnelData.every((f) => f.value === 0) ? (
            <div className={empty}>No tracked SBIRs yet.</div>
          ) : (
            <KpiBarChart data={funnelData} ariaLabel="SBIR pipeline funnel by stage" height={220} />
          )}
        </div>

        <div className={card} style={{ margin: 0 }}>
          <h3 style={{ marginTop: 0 }}>Council verdicts</h3>
          {metrics ? (
            <>
              <KpiBarChart data={councilData} ariaLabel="Council verdicts GO, LEAN, NO-GO" height={150} />
              <div className={cx(row, spread)} style={{ marginTop: 10, alignItems: "baseline" }}>
                <div>
                  <div className={kv}>Average fit score</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: ACCENT }}>
                    {metrics.council.avg_fit}
                    <span style={{ fontSize: 13, color: "var(--muted)" }}>/100</span>
                  </div>
                </div>
                <div className={textMeta} style={{ textAlign: "right" }}>
                  {metrics.council.runs} runs · {metrics.council.topics} topics
                  <br />
                  {metrics.council.go_rate}% lean GO or better
                </div>
              </div>
            </>
          ) : (
            <div className={spinner}>Loading…</div>
          )}
        </div>

        <div className={card} style={{ margin: 0 }}>
          <h3 style={{ marginTop: 0 }}>Phase mix</h3>
          {metrics ? (
            metrics.phases.total === 0 ? (
              <div className={empty}>No cost workbooks started yet.</div>
            ) : (
              <>
                <KpiBarChart data={phaseData} ariaLabel="Proposal phase mix" height={150} />
                <div className={textMeta} style={{ marginTop: 8 }}>
                  A direct-to-Phase-II pursuit skips Phase I when the solicitation allows it — recorded here so you can
                  stand behind it.
                </div>
              </>
            )
          ) : (
            <div className={spinner}>Loading…</div>
          )}
        </div>

        <div className={card} style={{ margin: 0 }}>
          <h3 style={{ marginTop: 0 }}>Activity</h3>
          {metrics ? (
            <>
              <div className={cx(row, spread)} style={{ alignItems: "baseline" }}>
                <div style={{ fontSize: 26, fontWeight: 800 }}>{metrics.activity.total_events}</div>
                <div className={textMeta}>recorded LLM operations</div>
              </div>
              {activityData.length > 1 && (
                <KpiBarChart data={activityData} ariaLabel="Activity by day" height={130} horizontal={false} />
              )}
              <div className={row} style={{ gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                {metrics.activity.op_totals.slice(0, 6).map((o) => (
                  <span className={tagCls} key={o.op}>{o.op} · {o.count}</span>
                ))}
                {metrics.activity.op_totals.length === 0 && <span className={textMeta}>No activity recorded yet.</span>}
              </div>
              {metrics.activity.recent.length > 0 && (
                <details style={{ marginTop: 10 }}>
                  <summary className={textMeta}>recent events</summary>
                  <div style={{ maxHeight: 180, overflow: "auto", marginTop: 6 }}>
                    {metrics.activity.recent.slice(0, 25).map((r, i) => (
                      <div key={i} className={textMeta} style={{ padding: "2px 0" }}>
                        <strong>{r.user_id}</strong> · {r.op} {r.model ? `· ${r.model}` : ""} · {timeAgo(r.at)}
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </>
          ) : (
            <div className={spinner}>Loading…</div>
          )}
        </div>
      </div>

      {/* ---------------- Users & activity ---------------- */}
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
              <button onClick={addUser} disabled={adding || !kcConfigured}>{adding ? "Creating…" : "Create account"}</button>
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

      {/* ---------------- Storage & backup ---------------- */}
      <div className={card}>
        <h2 style={{ marginTop: 0 }}>Storage &amp; backup</h2>
        <div className="grid grid-cols-3 gap-3 max-[760px]:grid-cols-1" style={{ marginTop: 6 }}>
          {targets.map((t) => (
            <div key={t.name} className="rounded-xl p-3" style={{ border: "1px solid var(--border)", background: "var(--surface-2)" }}>
              <div className={cx(row, spread)}>
                <strong style={{ textTransform: "capitalize" }}>{t.name}</strong>
                <span className={pill(t.reachable ? "green" : "red")}>{t.reachable ? "reachable" : "down"}</span>
              </div>
              <div className={textMeta} style={{ marginTop: 4, wordBreak: "break-all" }}>
                {t.kind} · {t.location}{t.region ? ` · ${t.region}` : ""}
              </div>
              {t.primary && <span className={pill()} style={{ marginTop: 6, display: "inline-block" }}>primary</span>}
            </div>
          ))}
          {targets.length === 0 && <div className={empty}>Loading targets…</div>}
        </div>

        <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label className="flex flex-col gap-1">
            <span className={kv}>Source</span>
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              {targets.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
            </select>
          </label>
          <span style={{ paddingBottom: 6 }}>→</span>
          <label className="flex flex-col gap-1">
            <span className={kv}>Destination</span>
            <select value={dest} onChange={(e) => setDest(e.target.value)}>
              {targets.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
            </select>
          </label>
          <button className={btn({ variant: "ghost" })} onClick={runDiff} disabled={busy !== null || running}>
            {busy === "diff" ? "Diffing…" : "Dry-run diff"}
          </button>
          <button onClick={() => runSync(false)} disabled={busy !== null || running}>
            {running ? "Syncing…" : "Run sync"}
          </button>
          <button
            className={btn({ variant: "ghost" })}
            title="Shortcut: push the whole local vault to the on-prem SeaweedFS mirror"
            onClick={() => {
              setSource("local");
              setDest("seaweed");
              setPicked(Object.fromEntries(prefixes.map((p) => [p, true])));
              runSync(false, { source: "local", dest: "seaweed" });
            }}
            disabled={busy !== null || running}
          >
            Sync stack → SeaweedFS
          </button>
        </div>

        <div className={row} style={{ gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          {prefixes.map((p) => (
            <label key={p} className={row} style={{ gap: 6 }}>
              <input type="checkbox" checked={!!picked[p]} onChange={(e) => setPicked((prev) => ({ ...prev, [p]: e.target.checked }))} />
              <span className={textMeta}>{PREFIX_LABELS[p] || p}</span>
            </label>
          ))}
        </div>

        {job && (
          <div className="rounded-xl p-3" style={{ border: "1px solid var(--border)", background: "var(--surface-2)", marginTop: 14 }}>
            <div className={cx(row, spread)}>
              <strong>{job.source} → {job.dest} · {job.dry_run ? "dry run" : "live"}</strong>
              <span className={pill(job.status === "complete" ? "green" : job.status === "error" ? "red" : "yellow")}>{job.status}</span>
            </div>
            <div className={textMeta} style={{ marginTop: 6 }}>
              source {job.src_total} keys · dest {job.dst_total} keys · in-sync {job.in_sync}
            </div>
            <div className={row} style={{ gap: 16, marginTop: 6, flexWrap: "wrap" }}>
              <span>to copy: <strong>{job.planned}</strong> ({fmtBytes(job.bytes_to_copy)})</span>
              {!job.dry_run && <span>copied: <strong>{job.copied}</strong></span>}
              {job.failed > 0 && <span style={{ color: "var(--red)" }}>failed: {job.failed}</span>}
            </div>
            {!job.dry_run && job.planned > 0 && (
              <div style={{ marginTop: 8, height: 6, background: "var(--border)", borderRadius: 4, overflow: "hidden" }}>
                <div style={{ width: `${Math.min(100, Math.round(((job.copied + job.failed) / job.planned) * 100))}%`, height: "100%", background: "var(--accent, #2fcf7a)", transition: "width .3s" }} />
              </div>
            )}
            {job.sample && job.sample.length > 0 && (
              <details style={{ marginTop: 8 }}>
                <summary className={textMeta}>sample of {job.sample.length} key(s) to copy</summary>
                <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, maxHeight: 180, overflow: "auto", margin: "6px 0 0" }}>{job.sample.join("\n")}</pre>
              </details>
            )}
            {job.errors && job.errors.length > 0 && (
              <details style={{ marginTop: 8 }}>
                <summary style={{ color: "var(--red)" }}>{job.errors.length} error(s)</summary>
                <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, maxHeight: 180, overflow: "auto", margin: "6px 0 0" }}>{job.errors.join("\n")}</pre>
              </details>
            )}
          </div>
        )}

        {history.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <h3 style={{ margin: "0 0 6px" }}>Recent runs</h3>
            <table style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left" }}>When</th>
                  <th style={{ textAlign: "left" }}>Route</th>
                  <th style={{ textAlign: "left" }}>Mode</th>
                  <th style={{ textAlign: "right" }}>Copied / Planned</th>
                  <th style={{ textAlign: "left" }}>Status</th>
                  <th style={{ textAlign: "left" }}>By</th>
                </tr>
              </thead>
              <tbody>
                {history.map((j) => (
                  <tr key={j.id}>
                    <td className={textMeta}>{new Date(j.started_at).toLocaleString()}</td>
                    <td className={textMeta}>{j.source} → {j.dest}</td>
                    <td className={textMeta}>{j.dry_run ? "dry" : "live"}</td>
                    <td className={textMeta} style={{ textAlign: "right" }}>{j.dry_run ? j.planned : `${j.copied} / ${j.planned}`}</td>
                    <td><span className={pill(j.status === "complete" ? "green" : j.status === "error" ? "red" : undefined)}>{j.status}</span></td>
                    <td className={textMeta}>{j.actor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ---------------- Products ---------------- */}
      <div className={card}>
        <div className={cx(row, spread)} style={{ alignItems: "baseline" }}>
          <div>
            <h2 style={{ margin: 0 }}>Company products</h2>
            <p className={textMeta} style={{ marginTop: 4 }}>Build prompts + keywords steer how SCOUT matches topics to each product.</p>
          </div>
          <button className={btn({ size: "sm" })} onClick={addProduct}>+ Add product</button>
        </div>
        <div className="flex flex-col gap-3" style={{ marginTop: 10 }}>
          {products.map((p, i) => (
            <div key={i} className="rounded-xl p-3" style={{ border: "1px solid var(--border)", background: "var(--surface-2)" }}>
              <div className={cx(row, spread)} style={{ gap: 8 }}>
                <input value={p.name} onChange={(e) => updateProduct(i, { name: e.target.value })} placeholder="Product name" style={{ fontWeight: 700, flex: 1 }} />
                <button className={btn({ variant: "danger", size: "sm" })} onClick={() => removeProduct(i)}>remove</button>
              </div>
              <input value={p.summary} onChange={(e) => updateProduct(i, { summary: e.target.value })} placeholder="One-line summary" style={{ width: "100%", marginTop: 8 }} />
              <textarea rows={2} value={p.prompt} onChange={(e) => updateProduct(i, { prompt: e.target.value })} placeholder="Build prompt — what topics fit, how to judge fit" style={{ width: "100%", marginTop: 8 }} />
              <input value={p.keywords} onChange={(e) => updateProduct(i, { keywords: e.target.value })} placeholder="Keywords, comma separated" style={{ width: "100%", marginTop: 8 }} />
            </div>
          ))}
          {products.length === 0 && <div className={empty}>No products yet.</div>}
        </div>
        <div style={{ marginTop: 10 }}>
          <button onClick={saveProducts} disabled={savingProducts}>{savingProducts ? "Saving…" : "Save products"}</button>
        </div>
      </div>
    </div>
  );
}
