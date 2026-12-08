import { useEffect, useRef, useState } from "react";
import { CatalogApi, MatchesApi, ResumeApi } from "../../api";
import type { MatchingSignal, ScanBody } from "../../api";
import type { MeVersionMeta, ResumeInfo } from "../../types";
import { useToast } from "../../toast";
import type { PendingConfirm } from "./helpers";

/** Core Profile state: ME resume + versions + PDF preview, company pack, all
 * profiles, matcher signal, re-rank. Update-ME chat lives in useMeUpdate. */
export function useProfileData(toast: ReturnType<typeof useToast>) {
  const [resumes, setResumes] = useState<ResumeInfo[]>([]);
  const [me, setMe] = useState<ResumeInfo | null>(null);
  const [active, setActive] = useState<ResumeInfo | null>(null);
  const [text, setText] = useState("");
  const [name, setName] = useState("ME");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(""); // OCR / tags / rank feedback
  const [extracting, setExtracting] = useState(false);
  const [ranking, setRanking] = useState(false);
  const [signal, setSignal] = useState<MatchingSignal | null>(null);
  const [signalBusy, setSignalBusy] = useState(false);
  const [lastFile, setLastFile] = useState("");
  const [versions, setVersions] = useState<MeVersionMeta[]>([]);
  const [contentSha, setContentSha] = useState<string>("");
  const [selectedSha, setSelectedSha] = useState<string>("");
  const [pdfUrl, setPdfUrl] = useState<string>("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pending, setPending] = useState<PendingConfirm>(null);
  const [rerankOpen, setRerankOpen] = useState(false);

  const meFile = useRef<HTMLInputElement>(null);
  const companyFile = useRef<HTMLInputElement>(null);

  function toastPublish(r: ResumeInfo | { deduped?: boolean; content_sha?: string | null; sha?: string }) {
    const sha = ("content_sha" in r && r.content_sha) || ("sha" in r && r.sha) || "";
    if (r.deduped) toast(`Already on file (same content)${sha ? ` · ${sha}` : ""}`);
    else toast(sha ? `Saved new version ${sha}` : "Saved ME");
  }

  async function loadSignal() {
    try {
      setSignal(await CatalogApi.signal());
    } catch {
      /* signed-out */
    }
  }

  async function loadAll() {
    const [rs, act, mine] = await Promise.all([
      ResumeApi.list(),
      ResumeApi.active(),
      ResumeApi.me(),
    ]);
    setResumes(rs);
    setActive(act);
    setMe(mine);
    if (mine?.text) {
      setText(mine.text);
      setName(mine.name || "ME");
    } else if (act?.text && act.kind !== "company") {
      setText(act.text);
    }
    const sha = mine?.content_sha || "";
    setContentSha(sha);
    setVersions(mine?.versions || []);
    if (sha) setSelectedSha((prev) => prev || sha);
    try {
      const v = await ResumeApi.versions();
      setVersions(v.versions || []);
      if (v.current?.sha) {
        setContentSha(String(v.current.sha));
        setSelectedSha((prev) => prev || String(v.current.sha));
      }
    } catch {
      /* optional when signed out */
    }
  }

  async function reload() {
    await loadAll();
    await loadSignal();
  }

  useEffect(() => () => {
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  }, [pdfUrl]);

  useEffect(() => {
    loadAll();
    loadSignal();
  }, []);

  async function refreshSignal() {
    setSignalBusy(true);
    setStep("Re-tagging ME + company…");
    try {
      await CatalogApi.refreshSignal();
      toast("Tags refreshed from ME + company");
      await loadSignal();
      setTimeout(loadSignal, 4000);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Retag failed", "error");
    } finally {
      setSignalBusy(false);
      setStep("");
    }
  }

  async function saveMe() {
    setBusy(true);
    setStep("Saving ME markdown…");
    try {
      const r = await ResumeApi.fromText(name || "ME", text, "me");
      toastPublish(r);
      await loadAll();
      await loadSignal();
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Save failed", "error");
    } finally {
      setBusy(false);
      setStep("");
    }
  }

  /** Same pipeline as topics: upload → OCR extract → tags → ready to rank. */
  async function uploadMe() {
    const file = meFile.current?.files?.[0];
    if (!file) {
      toast("Pick a PDF/DOCX first", "error");
      return;
    }
    setBusy(true);
    setLastFile(file.name);
    try {
      setStep("1/3 · OCR extracting resume text…");
      const r = await ResumeApi.upload(file, "ME", "me");
      setText(r.text || "");
      if (meFile.current) meFile.current.value = "";
      toastPublish(r);
      await loadAll();
      setStep("2/3 · Generating match tags…");
      await CatalogApi.refreshSignal();
      await loadSignal();
      setTimeout(loadSignal, 5000);
      setStep("3/3 · Done — review text + tags, then re-rank");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Upload/OCR failed", "error");
      setStep("");
    } finally {
      setBusy(false);
      setTimeout(() => setStep(""), 4000);
    }
  }

  async function uploadCompany() {
    const file = companyFile.current?.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      await ResumeApi.upload(file, file.name, "company");
      if (companyFile.current) companyFile.current.value = "";
      await loadAll();
      await loadSignal();
      toast("Company pack updated");
    } finally {
      setBusy(false);
    }
  }

  async function activate(id: number) {
    await ResumeApi.update(id, { is_active: true });
    await loadAll();
  }
  async function markMe(id: number) {
    await ResumeApi.update(id, { kind: "me", is_active: true });
    await loadAll();
    toast("Marked as ME");
  }
  function remove(id: number) {
    setPending({ kind: "delete", id });
  }

  async function runRerank(body: ScanBody) {
    setRanking(true);
    setStep("Re-ranking open topics against chosen pack…");
    try {
      const data = await MatchesApi.scan(body);
      toast(
        data.cached
          ? `Loaded cached ranking (${data.matches.length} topics)`
          : `Cached ${data.matches.length} ranked topics`
      );
      setRerankOpen(false);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Re-rank failed", "error");
    } finally {
      setRanking(false);
      setStep("");
    }
  }

  function rerank() {
    setRerankOpen(true);
  }

  async function extract() {
    setExtracting(true);
    try {
      const r = await ResumeApi.extract(undefined, true);
      setActive(r);
      toast("Matcher keywords refreshed");
      await loadAll();
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Extract failed", "error");
    } finally {
      setExtracting(false);
    }
  }

  async function restoreSha(sha: string) {
    setBusy(true);
    try {
      const r = await ResumeApi.restoreVersion(sha);
      toastPublish(r);
      setSelectedSha(r.sha || sha);
      await loadAll();
      await loadSignal();
      await loadPdfPreview(r.sha || sha);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Restore failed", "error");
    } finally {
      setBusy(false);
    }
  }

  async function downloadPdf(sha?: string) {
    try {
      await ResumeApi.downloadPdf(sha);
      toast("PDF download started");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "PDF export failed", "error");
    }
  }

  async function loadPdfPreview(sha?: string) {
    setPdfBusy(true);
    try {
      const url = await ResumeApi.previewPdfBlobUrl(sha);
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "PDF preview failed", "error");
    } finally {
      setPdfBusy(false);
    }
  }

  function selectVersion(sha: string) {
    setSelectedSha(sha);
    void loadPdfPreview(sha);
  }

  async function applyPending() {
    const p = pending;
    setPending(null);
    if (!p) return;
    if (p.kind === "restore") {
      await restoreSha(p.sha);
      return;
    }
    if (p.kind === "delete") {
      await ResumeApi.remove(p.id);
      await loadAll();
    }
  }

  const extractData = (me || active)?.extract;
  const company = resumes.find((r) => r.kind !== "me");
  const resumePhrases = signal?.resume?.phrases || [];
  const companyPhrases = signal?.company?.phrases || [];
  const meChars = text.trim().length || me?.chars || signal?.resume?.chars || 0;
  const looksLikeStub = meChars > 0 && meChars < 800;

  return {
    resumes, me, active, text, setText, name, setName, busy, step, setStep, toastPublish,
    extracting, ranking, signal, signalBusy, lastFile, versions, contentSha,
    selectedSha, pdfUrl, setPdfUrl, pdfBusy, pending, setPending, rerankOpen, setRerankOpen,
    meFile, companyFile,
    loadAll, loadSignal, reload, refreshSignal, saveMe, uploadMe, uploadCompany,
    activate, markMe, remove, runRerank, rerank, extract, downloadPdf,
    loadPdfPreview, selectVersion, applyPending,
    extractData, company, resumePhrases, companyPhrases, meChars, looksLikeStub,
  };
}

export type ProfileData = ReturnType<typeof useProfileData>;
