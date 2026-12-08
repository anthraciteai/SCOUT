import { useEffect, useState } from "react";
import { MatchesApi, OrgApi, ResumeApi } from "../../api";
import type { RerankOptions, ScanBody, ScanCacheStatus } from "../../api";

/** All RerankDialog state: which pack (ME / coworker / company-only) + model,
 * the cache probe for that combo, and the in-dialog resume/PDF preview. */
export function useRerankDialog(open: boolean, onConfirm: (body: ScanBody) => void) {
  const [opts, setOpts] = useState<RerankOptions | null>(null);
  const [mode, setMode] = useState<"me" | "employee" | "company">("me");
  const [employeeId, setEmployeeId] = useState<string>("");
  const [includeCompany, setIncludeCompany] = useState(true);
  const [forceExtract, setForceExtract] = useState(true);
  const [llmModel, setLlmModel] = useState<string>("");

  const [previewLabel, setPreviewLabel] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [previewSha, setPreviewSha] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewErr, setPreviewErr] = useState("");
  const [showPdf, setShowPdf] = useState(false);
  const [pdfUrl, setPdfUrl] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [cache, setCache] = useState<ScanCacheStatus | null>(null);
  const [cacheBusy, setCacheBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    MatchesApi.rerankOptions()
      .then((r) => {
        setOpts(r);
        setMode("me");
        setIncludeCompany(true);
        setShowPdf(false);
        if (r.coworkers.length && !employeeId) setEmployeeId(r.coworkers[0].user_id);
        if (r.can_select_model && r.models?.length) {
          const preferred =
            r.models.find((m) => m.recommended)?.id ||
            r.models.find((m) => m.id.includes("gemma"))?.id ||
            r.models[0]?.id ||
            "";
          setLlmModel(preferred);
        } else {
          setLlmModel("");
        }
      })
      .catch(() => setOpts(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Check whether this pack + model already has a Topics ranking cached.
  useEffect(() => {
    if (!open || !opts) return;
    let cancelled = false;
    setCacheBusy(true);
    MatchesApi.scanCache({
      mode,
      employee_id: mode === "employee" ? employeeId : undefined,
      include_company: mode === "company" ? true : includeCompany,
      llm_model: llmModel || undefined,
    })
      .then((r) => {
        if (!cancelled) setCache(r);
      })
      .catch(() => {
        if (!cancelled) setCache(null);
      })
      .finally(() => {
        if (!cancelled) setCacheBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, opts, mode, employeeId, includeCompany, llmModel]);

  // Load the resume text for whatever pack is selected.
  useEffect(() => {
    if (!open || !opts) return;
    let cancelled = false;

    async function loadPreview() {
      setPreviewBusy(true);
      setPreviewErr("");
      setShowPdf(false);
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      try {
        if (mode === "company") {
          // Company-only: no personal ME — show a short note, not a fake resume.
          if (cancelled) return;
          setPreviewLabel(`${opts!.company_id || "Company"} products / mission only`);
          setPreviewText(
            [
              "No personal ME will be used.",
              "",
              `Company: ${opts!.company_id || "—"}`,
              `Mission chars: ${opts!.company.mission_chars.toLocaleString()}`,
              `Product chars: ${opts!.company.product_chars.toLocaleString()}`,
              "",
              "Open Company / Org to edit the products pack if this looks wrong.",
            ].join("\n"),
          );
          setPreviewSha("");
          return;
        }
        if (mode === "employee") {
          if (!employeeId) {
            setPreviewLabel("");
            setPreviewText("");
            setPreviewSha("");
            return;
          }
          const r = await OrgApi.employeeResume(employeeId);
          if (cancelled) return;
          const name = opts!.coworkers.find((c) => c.user_id === employeeId)?.display_name || employeeId;
          setPreviewLabel(`${name} (${employeeId}) · ${(r.chars || 0).toLocaleString()} chars`);
          setPreviewText((r.text || "").trim() || "(empty ME)");
          setPreviewSha(r.resume_sha || "");
          return;
        }
        // mode === me
        const r = await ResumeApi.me();
        if (cancelled) return;
        if (!r?.text?.trim()) {
          setPreviewLabel(opts!.you?.display_name || "You");
          setPreviewText("(no ME on file — upload on Profile before re-ranking)");
          setPreviewSha("");
          return;
        }
        setPreviewLabel(
          `${r.name || opts!.you?.display_name || "ME"} · ${(r.chars || r.text.length).toLocaleString()} chars` +
            (r.content_sha ? ` · ${r.content_sha}` : ""),
        );
        setPreviewText(r.text);
        setPreviewSha(r.content_sha || "");
      } catch (e: any) {
        if (cancelled) return;
        setPreviewErr(e?.response?.data?.detail || e.message || "Could not load resume preview");
        setPreviewText("");
        setPreviewSha("");
      } finally {
        if (!cancelled) setPreviewBusy(false);
      }
    }

    void loadPreview();
    return () => {
      cancelled = true;
    };
  }, [open, opts, mode, employeeId]);

  useEffect(() => {
    return () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    };
  }, [pdfUrl]);

  const you = opts?.you;
  const chosenEmployee = opts?.coworkers.find((c) => c.user_id === employeeId);

  const modelLabel =
    opts?.models?.find((m) => m.id === llmModel)?.label ||
    (llmModel ? llmModel : opts?.default_model || "default");

  const summary = (() => {
    let base = "";
    if (mode === "company") {
      base = `Rank against ${opts?.company_id || "the company"} mission + products only. No personal resume.`;
    } else if (mode === "employee") {
      if (!chosenEmployee) return "Pick a coworker to rank as.";
      const parts = [chosenEmployee.display_name];
      if (includeCompany) parts.push("+ company products");
      base = `Rank as ${parts.join(" ")} — ${chosenEmployee.me_chars.toLocaleString()} chars of their ME resume.`;
    } else if (!you) {
      base = "Rank against your ME resume.";
    } else {
      const parts = [`${you.display_name}'s ME (${you.me_chars.toLocaleString()} chars)`];
      if (includeCompany) parts.push(`+ ${opts?.company_id || "company"} products`);
      base = `Rank against ${parts.join(" ")}.`;
    }
    if (previewSha && mode !== "company") base += ` Version ${previewSha}.`;
    if (opts?.can_select_model && llmModel) {
      base += ` Model: ${modelLabel}.`;
    }
    return base;
  })();

  function commit(reuseCache: boolean) {
    const body: ScanBody = {
      mode,
      force_extract: reuseCache ? false : forceExtract,
      reuse_cache: reuseCache,
      include_company: mode === "company" ? true : includeCompany,
    };
    if (mode === "employee") body.employee_id = employeeId;
    if (opts?.can_select_model && llmModel) body.llm_model = llmModel;
    // Fresh re-rank always bypasses cache even if force_extract is off.
    if (!reuseCache) body.reuse_cache = false;
    onConfirm(body);
  }

  const cacheHit = !!cache?.hit && !forceExtract;
  const cacheWhen = cache?.scanned_at
    ? new Date(cache.scanned_at).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
  const cacheModelLabel =
    opts?.models?.find((m) => m.id === (cache?.llm_model || llmModel))?.label ||
    cache?.llm_model ||
    cache?.model ||
    (llmModel ? modelLabel : "env default");

  async function loadPdf() {
    if (mode !== "me") return;
    setPdfBusy(true);
    try {
      const url = await ResumeApi.previewPdfBlobUrl(previewSha || undefined);
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setShowPdf(true);
    } catch (e: any) {
      setPreviewErr(e?.response?.data?.detail || e.message || "PDF preview failed");
    } finally {
      setPdfBusy(false);
    }
  }

  return {
    opts, mode, setMode, employeeId, setEmployeeId, includeCompany, setIncludeCompany,
    forceExtract, setForceExtract, llmModel, setLlmModel,
    previewLabel, previewText, previewSha, previewBusy, previewErr, showPdf, setShowPdf, pdfUrl, pdfBusy,
    cache, cacheBusy, you, chosenEmployee, modelLabel, summary, cacheHit, cacheWhen, cacheModelLabel,
    commit, loadPdf,
  };
}

export type RerankState = ReturnType<typeof useRerankDialog>;
