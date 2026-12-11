import { useEffect, useState } from "react";
import { OrgApi, type ProductProfile } from "../../api";
import type { OrgCompany, OrgEmployee, SbirWorkspace } from "../../types";
import { useAuth } from "../../auth";
import { useToast } from "../../toast";
import { resetProductVoices } from "../../components/agentWorkspace";
import { toDraft, type EmployeeDraft, type ProductDraft, type ResumeMeta } from "./helpers";

/** All Company (Org) state + actions: company/mission, product profiles,
 * employee roster (edit/hire/remove) with per-employee resume attach/preview,
 * and the federated SBIR list. */
export function useOrg() {
  const { user } = useAuth();
  const [co, setCo] = useState<OrgCompany | null>(null);
  const [sbirs, setSbirs] = useState<SbirWorkspace[]>([]);
  const [mission, setMission] = useState("");
  const [products, setProducts] = useState<ProductDraft[]>([]);
  const [savingProducts, setSavingProducts] = useState(false);
  const [editing, setEditing] = useState<string | null>(null); // user_id being edited
  const [draft, setDraft] = useState<EmployeeDraft>({ display_name: "", skills: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [hireOpen, setHireOpen] = useState(false);
  const [hireDraft, setHireDraft] = useState<{ user_id: string; display_name: string; skills: string }>({
    user_id: "",
    display_name: "",
    skills: "",
  });
  const [resumes, setResumes] = useState<Record<string, ResumeMeta>>({});
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string>("");
  const toast = useToast();

  async function load() {
    const [c, s, profiles] = await Promise.all([
      OrgApi.company(),
      OrgApi.sbirs(),
      OrgApi.productProfiles().catch(() => [] as ProductProfile[]),
    ]);
    setCo(c);
    setMission(c.mission);
    setProducts(profiles.map(toDraft));
    setSbirs(s);
    loadResumes(c.employees.map((e) => e.user_id));
  }

  function updateProduct(i: number, patch: Partial<ProductDraft>) {
    setProducts((ps) => ps.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }

  function addProduct() {
    setProducts((ps) => [...ps, { name: "", summary: "", prompt: "", keywords: "", enabled: true }]);
  }

  function removeProduct(i: number) {
    setProducts((ps) => ps.filter((_, idx) => idx !== i));
  }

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
      toast("Products saved — re-tagging matching in the background.");
    } catch (err: any) {
      toast(err?.response?.data?.detail || err.message || "Save failed", "error");
    } finally {
      setSavingProducts(false);
    }
  }

  async function loadResumes(uids: string[]) {
    const entries = await Promise.all(
      uids.map(async (uid) => {
        try {
          const r = await OrgApi.employeeResume(uid);
          return [uid, { filename: r.filename, chars: r.chars, resume_sha: r.resume_sha, updated_at: r.updated_at } as ResumeMeta] as const;
        } catch {
          return [uid, { chars: 0 } as ResumeMeta] as const;
        }
      }),
    );
    setResumes(Object.fromEntries(entries));
  }

  async function attachResume(uid: string, file: File | null | undefined) {
    if (!file) return;
    setBusy(uid);
    try {
      const res = await OrgApi.uploadEmployeeResume(uid, file);
      toast(`Attached ${res.filename || file.name} (${res.chars} chars) to ${uid}. Re-tagging.`);
      await loadResumes([uid]);
    } catch (err: any) {
      toast(err?.response?.data?.detail || err.message || "Upload failed", "error");
    } finally {
      setBusy(null);
    }
  }

  async function detachResume(uid: string) {
    if (!confirm(`Remove ${uid}'s resume? Their tag pack will drop back to just company products.`)) {
      return;
    }
    setBusy(uid);
    try {
      await OrgApi.deleteEmployeeResume(uid);
      toast(`Cleared ${uid}'s resume`);
      await loadResumes([uid]);
      if (previewFor === uid) {
        setPreviewFor(null);
        setPreviewText("");
      }
    } catch (err: any) {
      toast(err?.response?.data?.detail || err.message || "Delete failed", "error");
    } finally {
      setBusy(null);
    }
  }

  async function togglePreview(uid: string) {
    if (previewFor === uid) {
      setPreviewFor(null);
      setPreviewText("");
      return;
    }
    setPreviewFor(uid);
    setPreviewText("Loading…");
    try {
      const r = await OrgApi.employeeResume(uid);
      setPreviewText(r.text || "(empty)");
    } catch (err: any) {
      setPreviewText(err?.response?.data?.detail || err.message || "Failed to load");
    }
  }

  function startEdit(e: OrgEmployee) {
    setEditing(e.user_id);
    setDraft({ display_name: e.display_name, skills: e.skills.join(", ") });
  }

  function cancelEdit() {
    setEditing(null);
    setDraft({ display_name: "", skills: "" });
  }

  async function saveEdit(uid: string) {
    setBusy(uid);
    try {
      await OrgApi.editEmployee(uid, {
        display_name: draft.display_name.trim() || uid,
        skills: draft.skills.split(",").map((s) => s.trim()).filter(Boolean),
      });
      toast(`Saved ${uid}. Re-tagging their pack in the background.`);
      cancelEdit();
      await load();
    } catch (err: any) {
      toast(err?.response?.data?.detail || err.message || "Save failed", "error");
    } finally {
      setBusy(null);
    }
  }

  async function removeEmployee(uid: string) {
    if (uid === user?.user_id) {
      toast("You can't remove yourself.", "error");
      return;
    }
    if (!confirm(`Remove ${uid} from ${co?.company_id}? Their user files stay; only the gate is removed.`)) {
      return;
    }
    setBusy(uid);
    try {
      await OrgApi.unhireEmployee(uid);
      toast(`${uid} removed`);
      await load();
    } catch (err: any) {
      toast(err?.response?.data?.detail || err.message || "Remove failed", "error");
    } finally {
      setBusy(null);
    }
  }

  async function hire() {
    const uid = hireDraft.user_id.trim().toLowerCase();
    if (!uid) {
      toast("user_id is required", "error");
      return;
    }
    setBusy(uid);
    try {
      await OrgApi.hireEmployee(uid, {
        display_name: hireDraft.display_name.trim() || uid,
        skills: hireDraft.skills.split(",").map((s) => s.trim()).filter(Boolean),
      });
      toast(`Hired ${uid}. They now inherit the company product terms.`);
      setHireDraft({ user_id: "", display_name: "", skills: "" });
      setHireOpen(false);
      await load();
    } catch (err: any) {
      toast(err?.response?.data?.detail || err.message || "Hire failed", "error");
    } finally {
      setBusy(null);
    }
  }

  async function saveMission() {
    await OrgApi.saveMission(mission);
    toast("Mission saved for the org");
  }

  useEffect(() => {
    load().catch(() => {});
  }, []);

  return {
    user, co, sbirs, mission, setMission, products, savingProducts,
    editing, draft, setDraft, busy, hireOpen, setHireOpen, hireDraft, setHireDraft,
    resumes, previewFor, previewText,
    updateProduct, addProduct, removeProduct, saveProducts,
    attachResume, detachResume, togglePreview,
    startEdit, cancelEdit, saveEdit, removeEmployee, hire, saveMission,
  };
}

export type OrgState = ReturnType<typeof useOrg>;
