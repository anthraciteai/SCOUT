import { btn, card, cx, kv, row, spread, textMeta } from "../ui";
import { useEffect, useState } from "react";
import { MatchesApi, OrgApi, ResumeApi } from "../api";
import type { RerankOptions, ScanBody, ScanCacheStatus } from "../api";

/**
 * Modal that lets the user pick which resume + company blend to rank against.
 * Defaults to their own bundle (ME + Anthracite products) since that is what
 * the ranker was using implicitly before.
 *
 * Includes an in-dialog resume preview box (no browser popup) so the user can
 * confirm which ME is about to be re-ranked.
 */
export default function RerankDialog({
  open,
  onClose,
  onConfirm,
  running,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (body: ScanBody) => void;
  running: boolean;
}) {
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
            ].join("\n")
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
          const name =
            opts!.coworkers.find((c) => c.user_id === employeeId)?.display_name || employeeId;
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
            (r.content_sha ? ` · ${r.content_sha}` : "")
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

  if (!open) return null;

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(4, 8, 16, 0.72)",
        zIndex: 200,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        backdropFilter: "blur(4px)",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !running) onClose();
      }}
    >
      <div
        className={card}
        style={{
          width: "min(920px, 100%)",
          maxHeight: "92vh",
          overflow: "auto",
          borderColor: "var(--accent)",
          boxShadow: "0 40px 80px -20px rgba(255,122,26,0.35)",
        }}
      >
        <div className={cx(row, spread)} style={{ alignItems: "baseline" }}>
          <h2 style={{ margin: 0 }}>Re-rank Topics</h2>
          <button className={btn({ variant: "ghost", size: "sm" })} onClick={onClose} disabled={running}>
            close
          </button>
        </div>
        <p className={textMeta} style={{ margin: "4px 0 14px" }}>
          Ranking walks every open SBIR against your chosen matching pack. Preview the resume
          below before confirming.
        </p>

        {!opts ? (
          <div className={textMeta}>Loading options…</div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(260px, 1fr) minmax(280px, 1.15fr)",
              gap: 16,
              alignItems: "start",
            }}
          >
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
                  style={{
                    marginTop: 12,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    cursor: "pointer",
                  }}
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
                style={{
                  marginTop: 8,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  cursor: "pointer",
                }}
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

              {opts.can_select_model && (opts.models?.length ?? 0) > 0 && (
                <div style={{ marginTop: 14 }}>
                  <div className={kv}>LLM for this re-rank (Master)</div>
                  <p className={textMeta} style={{ margin: "4px 0 8px", fontSize: 12 }}>
                    Default env model: <code>{opts.default_model || "—"}</code>.
                  </p>
                  <div style={{ display: "grid", gap: 8 }}>
                    {opts.models!.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setLlmModel(m.id)}
                        style={{
                          textAlign: "left",
                          border: `1px solid ${llmModel === m.id ? "var(--accent)" : "var(--border)"}`,
                          background: llmModel === m.id ? "rgba(255,122,26,0.12)" : "transparent",
                          padding: "10px 12px",
                          borderRadius: 8,
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <strong style={{ fontSize: 14 }}>{m.label}</strong>
                          {m.recommended && (
                            <span className={textMeta} style={{ fontSize: 11, color: "var(--accent)" }}>
                              recommended
                            </span>
                          )}
                          <span className={textMeta} style={{ fontSize: 11, marginLeft: "auto" }}>
                            {m.api}
                          </span>
                        </div>
                        <div className={textMeta} style={{ fontSize: 12, marginTop: 4 }}>
                          {m.blurb}
                        </div>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setLlmModel("")}
                      style={{
                        textAlign: "left",
                        border: `1px solid ${!llmModel ? "var(--accent)" : "var(--border)"}`,
                        background: !llmModel ? "rgba(255,122,26,0.12)" : "transparent",
                        padding: "10px 12px",
                        borderRadius: 8,
                        cursor: "pointer",
                      }}
                    >
                      <strong style={{ fontSize: 14 }}>Env default</strong>
                      <div className={textMeta} style={{ fontSize: 12, marginTop: 4 }}>
                        Use <code>{opts.default_model || "BEDROCK_MODEL_ID / OLLAMA_MODEL"}</code>.
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Resume preview box — confirm which pack is ranked */}
            <div>
              <div className={cx(row, spread)} style={{ marginBottom: 6 }}>
                <div className={kv} style={{ margin: 0 }}>
                  Resume preview
                </div>
                {mode === "me" && (
                  <button
                    className={btn({ variant: "ghost", size: "sm" })}
                    onClick={() => (showPdf ? setShowPdf(false) : void loadPdf())}
                    disabled={pdfBusy || previewBusy || !previewText}
                  >
                    {pdfBusy ? "…" : showPdf ? "Show text" : "Show PDF"}
                  </button>
                )}
              </div>
              <div className={textMeta} style={{ marginBottom: 6, fontSize: 12 }}>
                {previewBusy ? "Loading…" : previewLabel || "—"}
              </div>
              {previewErr && (
                <div className={textMeta} style={{ color: "var(--danger, #ff6b6b)", marginBottom: 6 }}>
                  {previewErr}
                </div>
              )}
              <div
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  overflow: "hidden",
                  background: "rgba(0,0,0,0.25)",
                  minHeight: 320,
                }}
              >
                {showPdf && pdfUrl && mode === "me" ? (
                  <iframe
                    title="ME PDF preview"
                    src={pdfUrl}
                    style={{ width: "100%", height: 420, border: 0, display: "block" }}
                  />
                ) : (
                  <pre
                    style={{
                      margin: 0,
                      padding: 12,
                      maxHeight: 420,
                      overflow: "auto",
                      fontSize: 11.5,
                      lineHeight: 1.45,
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                      fontFamily: "ui-monospace, monospace",
                    }}
                  >
                    {previewBusy ? "Loading resume…" : previewText || "No preview."}
                  </pre>
                )}
              </div>
            </div>

            <div style={{ gridColumn: "1 / -1" }}>
              <div
                style={{
                  marginTop: 4,
                  padding: 10,
                  borderRadius: 6,
                  background: "rgba(255,122,26,0.08)",
                  borderLeft: "4px solid var(--accent)",
                  fontSize: 13,
                }}
              >
                <strong>Confirm:</strong> {summary}
              </div>

              {cacheBusy ? (
                <p className={textMeta} style={{ marginTop: 10 }}>
                  Checking for a cached ranking with this model…
                </p>
              ) : cacheHit ? (
                <div
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 6,
                    background: "rgba(53, 208, 127, 0.1)",
                    borderLeft: "4px solid #35d07f",
                    fontSize: 13,
                  }}
                >
                  <strong>Cached ranking found</strong> for this resume pack +{" "}
                  <strong>{cacheModelLabel}</strong>
                  {cacheWhen ? ` · ${cacheWhen}` : ""}
                  {cache?.match_count != null ? ` · ${cache.match_count} topics` : ""}. Load it
                  instead of spending another LLM pass — or re-rank fresh below.
                </div>
              ) : (
                <p className={textMeta} style={{ marginTop: 10, fontSize: 12 }}>
                  No cached ranking for this pack + model
                  {cache?.latest_scanned_at
                    ? ` (last scan used a different fingerprint${
                        cache.latest_llm_model ? `: ${cache.latest_llm_model}` : ""
                      })`
                    : ""}
                  .
                </p>
              )}

              <div className={row} style={{ marginTop: 14, justifyContent: "flex-end", gap: 8 }}>
                <button className={btn({ variant: "ghost" })} onClick={onClose} disabled={running}>
                  Cancel
                </button>
                {cacheHit && (
                  <button
                    className={btn()}
                    onClick={() => commit(true)}
                    disabled={running || (mode === "employee" && !employeeId)}
                  >
                    {running ? "Loading…" : "Load cached results"}
                  </button>
                )}
                <button
                  onClick={() => commit(false)}
                  disabled={running || (mode === "employee" && !employeeId)}
                  style={{
                    background: "var(--accent)",
                    color: "#0a0b0d",
                    borderColor: "var(--accent)",
                  }}
                >
                  {running ? "Ranking…" : cacheHit ? "Re-rank fresh" : "Rank now"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ModeCard({
  on,
  title,
  subtitle,
  accent,
  disabled,
  onClick,
}: {
  on: boolean;
  title: string;
  subtitle: string;
  accent: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        textAlign: "left",
        border: `1px solid ${on ? accent : "var(--border)"}`,
        background: on ? `${accent}18` : "transparent",
        padding: "10px 12px",
        borderRadius: 8,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: 999,
            background: on ? accent : "transparent",
            border: `2px solid ${accent}`,
            flexShrink: 0,
          }}
        />
        <strong style={{ fontSize: 14 }}>{title}</strong>
      </div>
      <div className={textMeta} style={{ fontSize: 12, marginTop: 4, paddingLeft: 18 }}>
        {subtitle}
      </div>
    </button>
  );
}
