import { btn, card, cx, empty, kv, pill, row, spread, subtitle, tagCls, textMeta } from "../ui";
import { useEffect, useRef, useState } from "react";
import { CatalogApi, MatchesApi, ResumeApi, type MeUpdateResponse } from "../api";
import type { MatchingSignal } from "../api";
import type { MeVersionMeta, ResumeInfo } from "../types";
import { useToast } from "../toast";
import ConfirmBox from "../components/ConfirmBox";
import RerankDialog from "../components/RerankDialog";
import type { ScanBody } from "../api";

const SLOT_LABELS: Record<string, string> = {
  tools: "Tools / stack",
  outcome: "Outcome / metric",
  why: "Why it matters",
};

type PendingConfirm =
  | { kind: "restore"; sha: string }
  | { kind: "delete"; id: number }
  | null;

export default function Profile() {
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

  // Update-ME chat (hard-capped: slots → confirm → 1 draft)
  const [updNote, setUpdNote] = useState("");
  const [updThread, setUpdThread] = useState("");
  const [updStatus, setUpdStatus] = useState<MeUpdateResponse["status"] | "">("");
  const [updQuestions, setUpdQuestions] = useState<{ slot: string; text: string }[]>([]);
  const [updAnswers, setUpdAnswers] = useState<Record<string, string>>({});
  const [updFacts, setUpdFacts] = useState<string[]>([]);
  const [updWarnings, setUpdWarnings] = useState<string[]>([]);
  const [updDraft, setUpdDraft] = useState("");
  const [updSummary, setUpdSummary] = useState("");
  const [updBusy, setUpdBusy] = useState(false);
  const [editingFacts, setEditingFacts] = useState(false);
  const [factsEdit, setFactsEdit] = useState("");

  const meFile = useRef<HTMLInputElement>(null);
  const companyFile = useRef<HTMLInputElement>(null);
  const toast = useToast();

  function toastPublish(r: ResumeInfo | { deduped?: boolean; content_sha?: string | null; sha?: string }) {
    const sha = ("content_sha" in r && r.content_sha) || ("sha" in r && r.sha) || "";
    if (r.deduped) toast(`Already on file (same content)${sha ? ` · ${sha}` : ""}`);
    else toast(sha ? `Saved new version ${sha}` : "Saved ME");
  }

  function applyUpdate(res: MeUpdateResponse) {
    setUpdThread(res.thread_id);
    setUpdStatus(res.status);
    setUpdQuestions(res.questions || []);
    setUpdFacts(res.facts || []);
    setUpdWarnings(res.warnings || []);
    setUpdDraft(res.draft_me || "");
    setUpdSummary(res.change_summary || "");
    if (res.status === "confirm") setEditingFacts(false);
  }

  function resetUpdate() {
    setUpdNote("");
    setUpdThread("");
    setUpdStatus("");
    setUpdQuestions([]);
    setUpdAnswers({});
    setUpdFacts([]);
    setUpdWarnings([]);
    setUpdDraft("");
    setUpdSummary("");
    setEditingFacts(false);
    setFactsEdit("");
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

  useEffect(() => {
    return () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    };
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
  async function remove(id: number) {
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

  async function startUpdate() {
    if (!updNote.trim()) {
      toast("Describe the project or change first", "error");
      return;
    }
    setUpdBusy(true);
    try {
      const res = await ResumeApi.updateStart(updNote.trim());
      applyUpdate(res);
      if (res.status === "need_info") toast("Fill the slot fields (Return 1)");
      else toast("Confirm facts before polish (Return 2)");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Update start failed", "error");
    } finally {
      setUpdBusy(false);
    }
  }

  async function submitAnswers(skip = false) {
    if (!updThread) return;
    setUpdBusy(true);
    try {
      const res = await ResumeApi.updateAnswer(updThread, updAnswers, skip);
      applyUpdate(res);
      toast("Confirm: polish only these facts");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Answer failed", "error");
    } finally {
      setUpdBusy(false);
    }
  }

  async function confirmPolish() {
    if (!updThread) return;
    setUpdBusy(true);
    setStep("Polishing ME (one LLM call)…");
    try {
      const facts = editingFacts
        ? factsEdit.split("\n").map((s) => s.trim()).filter(Boolean)
        : undefined;
      const res = await ResumeApi.updateConfirm(updThread, true, facts);
      applyUpdate(res);
      toast(res.change_summary || "Draft ready — accept or reject");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Confirm/draft failed", "error");
    } finally {
      setUpdBusy(false);
      setStep("");
    }
  }

  async function acceptDraft() {
    if (!updThread) return;
    setUpdBusy(true);
    try {
      const res = await ResumeApi.updateAccept(updThread);
      toastPublish(res);
      if (res.text) setText(res.text);
      resetUpdate();
      await loadAll();
      await loadSignal();
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Accept failed", "error");
    } finally {
      setUpdBusy(false);
    }
  }

  async function rejectDraft() {
    if (!updThread) return;
    setUpdBusy(true);
    try {
      await ResumeApi.updateReject(updThread);
      resetUpdate();
      toast("Draft discarded");
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Reject failed", "error");
    } finally {
      setUpdBusy(false);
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

  const confirmCopy: {
    title: string;
    body?: string;
    confirmLabel?: string;
    danger?: boolean;
  } | null =
    pending?.kind === "restore"
      ? {
          title: "Use this ME version?",
          body: `Make ${pending.sha} the live ME (matcher / Flint read this).`,
          confirmLabel: "Use selected",
        }
      : pending?.kind === "delete"
        ? {
            title: "Delete this profile?",
            body: "Removes the SQLite resume row. Vault ME versions stay.",
            confirmLabel: "Delete",
            danger: true,
          }
        : null;

  const extractData = (me || active)?.extract;
  const company = resumes.find((r) => r.kind !== "me");
  const resumePhrases = signal?.resume?.phrases || [];
  const companyPhrases = signal?.company?.phrases || [];
  const meChars = text.trim().length || me?.chars || signal?.resume?.chars || 0;
  const looksLikeStub = meChars > 0 && meChars < 800;

  return (
    <div>
      <h1>Profile</h1>
      <p className={subtitle}>
        Same idea as Master topics: <strong>upload → OCR → tags</strong>, then re-rank.
        Flint only invents from tools in your ME text.
      </p>

      {step && (
        <div className={card} style={{ borderColor: "var(--ember, #2fcf7a)" }}>
          <span className="text-ember" style={{ fontSize: 13.5 }}>{step}</span>
        </div>
      )}

      {looksLikeStub && (
        <div className={card} style={{ borderColor: "var(--amber, #ffc24b)" }}>
          <strong className="text-amber">ME looks like a seed stub ({meChars} chars)</strong>
          <div className={textMeta} style={{ marginTop: 4 }}>
            Upload your real PDF below — the demo Ken pack is not your resume and will tank match quality.
          </div>
        </div>
      )}

      <div className={card} style={{ borderColor: "var(--accent)" }}>
        <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>ME — resume OCR</h2>
          <span className={pill(meChars > 800 ? "green" : "yellow")}>
            {meChars.toLocaleString()} chars
            {contentSha ? ` · ${contentSha}` : ""}
          </span>
        </div>
        <p className={textMeta} style={{ marginTop: 0 }}>
          PDF/DOCX → Docling OCR → editable markdown → match tags.
          {lastFile ? ` Last file: ${lastFile}.` : ""}
          {me ? ` Loaded: ${me.name}.` : " Nothing marked ME yet."}
        </p>

        <div className={kv} style={{ marginBottom: 6 }}>1 · Upload &amp; OCR</div>
        <div className={row} style={{ marginBottom: 12 }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ME" style={{ maxWidth: 100 }} />
          <input type="file" ref={meFile} accept=".pdf,.docx,.txt" />
          <button className={btn()} onClick={uploadMe} disabled={busy}>
            {busy ? "Working…" : "Upload → OCR → tags"}
          </button>
        </div>

        <div className={kv} style={{ marginBottom: 6 }}>2 · Extracted text (edit if OCR missed something)</div>
        <textarea
          rows={16}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste or upload — should read like your real resume (jobs, clearance, languages, platforms…)."
          style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 12.5, lineHeight: 1.45 }}
        />
        <div style={{ marginTop: 10 }} className={row}>
          <button className={btn({ variant: "ghost" })} onClick={saveMe} disabled={busy || !text.trim()}>
            Save ME text
          </button>
          <button
            className={btn({ variant: "ghost" })}
            onClick={() => loadPdfPreview(selectedSha || contentSha || undefined)}
            disabled={!text.trim() || pdfBusy}
          >
            {pdfBusy ? "Loading PDF…" : "Preview PDF"}
          </button>
          <button className={btn({ variant: "ghost" })} onClick={() => downloadPdf(selectedSha || undefined)} disabled={!text.trim()}>
            Download PDF
          </button>
          <button className={btn({ variant: "ghost" })} onClick={refreshSignal} disabled={signalBusy || busy}>
            {signalBusy ? "Tagging…" : "3 · Re-generate tags"}
          </button>
          <button className={btn()} onClick={rerank} disabled={ranking || busy || meChars < 200}>
            {ranking ? "Re-ranking…" : "4 · Re-rank open topics"}
          </button>
        </div>
        <p className={textMeta} style={{ margin: "8px 0 0" }}>
          Saving alone does not re-score SBIRs. Re-rank walks open topics against this ME pack.
          Duplicate content reuses the same checksum version.
        </p>
      </div>

      {(versions.length > 0 || contentSha) && (
        <div className={card}>
          <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>ME versions</h2>
            <span className={textMeta}>current {contentSha || "—"}</span>
          </div>
          <p className={textMeta} style={{ marginTop: 0 }}>
            Select a version (radio). Preview stays in the box below — no browser popup.
          </p>
          {versions.length === 0 ? (
            <div className={empty} style={{ padding: 12 }}>No version snapshots yet — save ME once.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th style={{ width: 36 }}></th>
                  <th>sha</th>
                  <th>source</th>
                  <th>when</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {versions.slice(0, 12).map((v) => (
                  <tr
                    key={v.sha}
                    onClick={() => selectVersion(v.sha)}
                    style={{
                      cursor: "pointer",
                      background: selectedSha === v.sha ? "rgba(47, 207, 122, 0.08)" : undefined,
                    }}
                  >
                    <td>
                      <input
                        type="radio"
                        name="me-version"
                        checked={selectedSha === v.sha}
                        onChange={() => selectVersion(v.sha)}
                        aria-label={`Select ${v.sha}`}
                      />
                    </td>
                    <td>
                      <code>{v.sha}</code>
                      {v.is_current ? <span className={pill("green")} style={{ marginLeft: 6 }}>current</span> : null}
                    </td>
                    <td>{v.source || "—"}</td>
                    <td className={textMeta}>{v.created_at ? String(v.created_at).slice(0, 19) : "—"}</td>
                    <td>
                      <button
                        className={btn({ variant: "ghost", size: "sm" })}
                        onClick={(e) => {
                          e.stopPropagation();
                          downloadPdf(v.sha);
                        }}
                      >
                        download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className={row} style={{ marginTop: 10 }}>
            <button
              className={btn()}
              disabled={!selectedSha || busy || selectedSha === contentSha}
              onClick={() => selectedSha && setPending({ kind: "restore", sha: selectedSha })}
            >
              Use selected as current
            </button>
            <button
              className={btn({ variant: "ghost" })}
              disabled={!selectedSha || pdfBusy}
              onClick={() => loadPdfPreview(selectedSha)}
            >
              {pdfBusy ? "Loading…" : "Show PDF in box"}
            </button>
          </div>
          {(pdfUrl || pdfBusy) && (
            <div style={{ marginTop: 12, border: "1px solid var(--border, #334)", borderRadius: 6, overflow: "hidden" }}>
              <div className={cx(row, spread)} style={{ padding: "6px 10px", background: "rgba(0,0,0,0.25)" }}>
                <span className={textMeta}>PDF · {selectedSha || contentSha || "current"}</span>
                <button
                  className={btn({ variant: "ghost", size: "sm" })}
                  onClick={() => {
                    setPdfUrl((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return "";
                    });
                  }}
                >
                  Close
                </button>
              </div>
              {pdfBusy && !pdfUrl ? (
                <div className={empty} style={{ padding: 24 }}>Loading PDF…</div>
              ) : (
                <iframe
                  title="ME PDF preview"
                  src={pdfUrl}
                  style={{ width: "100%", height: 560, border: 0, background: "#111" }}
                />
              )}
            </div>
          )}
        </div>
      )}

      <div className={card}>
        <h2 style={{ marginTop: 0 }}>Update ME</h2>
        <p className={textMeta} style={{ marginTop: 0 }}>
          Short project note → optional slot fields → confirm polish-only → one draft. Never invents tools or metrics.
        </p>

        {(!updStatus || updStatus === "rejected") && (
          <>
            <textarea
              rows={4}
              value={updNote}
              onChange={(e) => setUpdNote(e.target.value)}
              placeholder="What changed? e.g. Shipped PX4 GCS bridge on Android NDK; cut latency 30% for ATAK edge ops…"
              style={{ width: "100%", fontSize: 13.5 }}
            />
            <div className={row} style={{ marginTop: 8 }}>
              <button className={btn()} onClick={startUpdate} disabled={updBusy || !updNote.trim()}>
                {updBusy ? "…" : "Start update"}
              </button>
            </div>
          </>
        )}

        {updStatus === "need_info" && (
          <div style={{ marginTop: 12 }}>
            <div className={kv} style={{ marginBottom: 8 }}>Return 1 — fill slots (or skip)</div>
            {updQuestions.map((q) => (
              <div key={q.slot} style={{ marginBottom: 10 }}>
                <label className={textMeta}>{SLOT_LABELS[q.slot] || q.slot}</label>
                <div style={{ fontSize: 13, margin: "2px 0 4px" }}>{q.text}</div>
                <input
                  value={updAnswers[q.slot] || ""}
                  onChange={(e) => setUpdAnswers((a) => ({ ...a, [q.slot]: e.target.value }))}
                  style={{ width: "100%" }}
                  placeholder="Optional — leave blank to omit"
                />
              </div>
            ))}
            <div className={row}>
              <button className={btn()} onClick={() => submitAnswers(false)} disabled={updBusy}>
                Continue to confirm
              </button>
              <button className={btn({ variant: "ghost" })} onClick={() => submitAnswers(true)} disabled={updBusy}>
                Skip missing
              </button>
              <button className={btn({ variant: "ghost" })} onClick={resetUpdate} disabled={updBusy}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {updStatus === "confirm" && (
          <div style={{ marginTop: 12 }}>
            <div className={kv} style={{ marginBottom: 8 }}>Return 2 — Facts I will polish into ME (nothing else)</div>
            {editingFacts ? (
              <textarea
                rows={6}
                value={factsEdit}
                onChange={(e) => setFactsEdit(e.target.value)}
                style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 12.5 }}
              />
            ) : (
              <ul style={{ margin: "0 0 8px", paddingLeft: 18, fontSize: 13.5 }}>
                {updFacts.map((f) => (
                  <li key={f}>{f}</li>
                ))}
                {updWarnings.map((w) => (
                  <li key={w} className="text-amber">{w}</li>
                ))}
              </ul>
            )}
            <p className={textMeta}>I will not invent tools, metrics, employers, or outcomes.</p>
            <div className={row} style={{ marginTop: 8 }}>
              <button className={btn()} onClick={confirmPolish} disabled={updBusy}>
                {updBusy ? "Polishing…" : "Yes — polish only these facts"}
              </button>
              <button
                className={btn({ variant: "ghost" })}
                onClick={() => {
                  if (!editingFacts) {
                    setFactsEdit(updFacts.join("\n"));
                    setEditingFacts(true);
                  } else {
                    setUpdFacts(factsEdit.split("\n").map((s) => s.trim()).filter(Boolean));
                    setEditingFacts(false);
                  }
                }}
                disabled={updBusy}
              >
                {editingFacts ? "Done editing" : "Edit facts"}
              </button>
              <button className={btn({ variant: "ghost" })} onClick={resetUpdate} disabled={updBusy}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {updStatus === "draft" && (
          <div style={{ marginTop: 12 }}>
            <div className={kv} style={{ marginBottom: 6 }}>Draft preview</div>
            {updSummary && <p className={textMeta}>{updSummary}</p>}
            <textarea
              rows={14}
              value={updDraft}
              readOnly
              style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 12.5, lineHeight: 1.45 }}
            />
            <div className={row} style={{ marginTop: 8 }}>
              <button className={btn()} onClick={acceptDraft} disabled={updBusy}>
                Accept → publish
              </button>
              <button className={btn({ variant: "danger" })} onClick={rejectDraft} disabled={updBusy}>
                Reject
              </button>
              <button
                className={btn({ variant: "ghost" })}
                onClick={() => loadPdfPreview(contentSha || undefined)}
                disabled={updBusy || pdfBusy}
              >
                Preview PDF in box
              </button>
            </div>
          </div>
        )}
      </div>

      {signal?.identity && (
        <div className={card}>
          <div className={cx(row, spread)} style={{ marginBottom: 6 }}>
            <div>
              <h2 style={{ margin: 0 }}>Match tags</h2>
              <div className={textMeta}>
                <strong>{signal.identity.user_id}</strong> @{" "}
                <strong>{signal.identity.company_id}</strong> · source{" "}
                {signal.resume?.source || "—"}
                {contentSha ? ` · sha ${contentSha}` : ""}
              </div>
            </div>
            <button className={btn({ variant: "ghost", size: "sm" })} onClick={refreshSignal} disabled={signalBusy}>
              {signalBusy ? "Re-tagging…" : "Refresh tags"}
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
            <div>
              <div className={kv}>You ({signal.identity.user_id})</div>
              <div className={textMeta} style={{ margin: "2px 0 6px" }}>
                {signal.resume?.chars || 0} chars ME
              </div>
              <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
                {resumePhrases.length ? (
                  resumePhrases.map((p) => (
                    <span key={p} className={tagCls}>{p}</span>
                  ))
                ) : (
                  <span className={textMeta}>No resume tags — upload ME above.</span>
                )}
              </div>
            </div>
            <div>
              <div className={kv}>{signal.identity.company_id} products</div>
              <div className={textMeta} style={{ margin: "2px 0 6px" }}>
                mission {signal.company?.mission_chars || 0} · products{" "}
                {signal.company?.product_chars || 0}
              </div>
              <div className={row} style={{ gap: 6, flexWrap: "wrap" }}>
                {companyPhrases.length ? (
                  companyPhrases.map((p) => (
                    <span key={p} className={pill("vein")} style={{ fontSize: 11 }}>{p}</span>
                  ))
                ) : (
                  <span className={textMeta}>No company tags — edit under Company.</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className={card}>
        <h2 style={{ marginTop: 0 }}>Company / products</h2>
        <p className={textMeta} style={{ marginTop: 0 }}>
          VEIN / CANARI / DAVY pack for inbox ranking — separate from ME.
          {company ? ` Active: ${company.name}.` : ""}
        </p>
        <div className={row}>
          <input type="file" ref={companyFile} accept=".pdf,.docx,.txt" />
          <button className={btn({ variant: "ghost" })} onClick={uploadCompany} disabled={busy}>
            Upload company pack
          </button>
        </div>
      </div>

      {resumes.length > 0 && (
        <div className={card}>
          <h2 style={{ marginTop: 0 }}>All profiles</h2>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Kind</th>
                <th>Chars</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {resumes.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td>
                  <td>
                    {r.kind === "me" ? (
                      <span className={pill("green")}>ME</span>
                    ) : (
                      <span className={pill("muted")}>company</span>
                    )}
                  </td>
                  <td>{r.chars}</td>
                  <td>
                    {r.kind !== "me" && (
                      <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => markMe(r.id)}>
                        this is ME
                      </button>
                    )}{" "}
                    {!r.is_active && (
                      <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => activate(r.id)}>
                        activate
                      </button>
                    )}{" "}
                    <button className={btn({ variant: "danger", size: "sm" })} onClick={() => remove(r.id)}>
                      delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className={card}>
        <div className={cx(row, spread)}>
          <h2 style={{ marginTop: 0 }}>Matcher keywords (legacy extract)</h2>
          <button className={btn({ variant: "ghost", size: "sm" })} onClick={extract} disabled={extracting}>
            {extracting ? "Extracting…" : "Refresh extract"}
          </button>
        </div>
        {extractData?.summary && <p style={{ fontSize: 14 }}>{extractData.summary}</p>}
        {(extractData?.search_queries || []).length > 0 ? (
          <div className={row} style={{ gap: 6 }}>
            {extractData!.search_queries!.map((q) => (
              <span className={tagCls} key={q}>{q}</span>
            ))}
          </div>
        ) : (
          !extractData?.summary && <div className={empty} style={{ padding: 16 }}>No legacy extract yet.</div>
        )}
      </div>

      <ConfirmBox
        open={!!pending && !!confirmCopy}
        title={confirmCopy?.title || ""}
        body={confirmCopy?.body}
        confirmLabel={confirmCopy?.confirmLabel}
        danger={!!confirmCopy?.danger}
        busy={busy || ranking}
        onConfirm={() => void applyPending()}
        onCancel={() => setPending(null)}
      />

      <RerankDialog
        open={rerankOpen}
        onClose={() => setRerankOpen(false)}
        onConfirm={(body) => void runRerank(body)}
        running={ranking}
      />
    </div>
  );
}
