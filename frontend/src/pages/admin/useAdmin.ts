import { useEffect, useRef, useState } from "react";
import {
  AdminApi,
  OrgApi,
  type AdminMetrics,
  type DeploymentUser,
  type ProductProfile,
  type StorageTarget,
  type SyncJob,
} from "../../api";
import type { OrgCompany } from "../../types";
import { useAuth } from "../../auth";
import { useToast } from "../../toast";
import { resetProductVoices } from "../../components/agentWorkspace";
import { toDraft, type ProductDraft } from "./helpers";

/** All Deployment-admin state + actions: metrics, users/Keycloak roster,
 * storage targets + vault sync jobs, and company products. */
export function useAdmin() {
  const { user } = useAuth();
  const toast = useToast();
  const roles = (user?.roles || []).map((r) => r.toLowerCase());
  const isAdmin = roles.includes("super_admin") || roles.includes("master") || roles.includes("user_master");

  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);

  const [users, setUsers] = useState<DeploymentUser[]>([]);
  const [kcConfigured, setKcConfigured] = useState(true);
  const [kcError, setKcError] = useState<string | null>(null);
  const [groups, setGroups] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [eDraft, setEDraft] = useState<{ display_name: string; skills: string }>({ display_name: "", skills: "" });
  const [pBusy, setPBusy] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addDraft, setAddDraft] = useState({
    username: "", first_name: "", last_name: "", email: "",
    password: "", group: "", temporary_password: true, hire: true,
  });
  const [adding, setAdding] = useState(false);

  const [targets, setTargets] = useState<StorageTarget[]>([]);
  const [prefixes, setPrefixes] = useState<string[]>([]);
  const [source, setSource] = useState("local");
  const [dest, setDest] = useState("seaweed");
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [job, setJob] = useState<SyncJob | null>(null);
  const [history, setHistory] = useState<SyncJob[]>([]);
  const [busy, setBusy] = useState<"diff" | "run" | null>(null);
  const poll = useRef<number | null>(null);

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

  const updateProduct = (i: number, patch: Partial<ProductDraft>) =>
    setProducts((ps) => ps.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  const addProduct = () =>
    setProducts((ps) => [...ps, { name: "", summary: "", prompt: "", keywords: "", enabled: true }]);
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
          enabled: p.enabled,
        }));
      const saved = await OrgApi.saveProductProfiles(payload);
      setProducts(saved.map(toDraft));
      resetProductVoices();
      toast("Products saved — re-tagging in the background.");
    } catch (e: any) {
      toast(e?.response?.data?.detail || "Save failed", "error");
    } finally {
      setSavingProducts(false);
    }
  }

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

  return {
    user, isAdmin, metrics,
    users, kcConfigured, kcError, groups, editing, setEditing, eDraft, setEDraft,
    pBusy, addOpen, setAddOpen, addDraft, setAddDraft, adding,
    targets, prefixes, source, setSource, dest, setDest, picked, setPicked, job, history, busy,
    co, products, savingProducts,
    runDiff, runSync, updateProduct, addProduct, removeProduct, saveProducts,
    saveEmployee, removeEmployee, addUser,
  };
}

export type AdminState = ReturnType<typeof useAdmin>;
