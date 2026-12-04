import { btn, card, cx, empty, kv, pill, row, spread, subtitle, tagCls, textMeta } from "../ui";
import { useEffect, useRef, useState } from "react";
import { CatalogApi, MatchesApi, ResumeApi } from "../api";
import type { MatchingSignal } from "../api";
import type { ResumeInfo } from "../types";
import { useToast } from "../toast";
import { confirmRerank } from "../matchRank";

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
  const meFile = useRef<HTMLInputElement>(null);
  const companyFile = useRef<HTMLInputElement>(null);
  const toast = useToast();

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
  }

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
      await ResumeApi.fromText(name || "ME", text, "me");
      await loadAll();
      await loadSignal();
      toast("Saved as ME — re-tag or re-rank when ready");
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
      await loadAll();
      setStep("2/3 · Generating match tags…");
      await CatalogApi.refreshSignal();
      await loadSignal();
      setTimeout(loadSignal, 5000);
      setStep("3/3 · Done — review text + tags, then re-rank");
      toast(`OCR’d ${file.name} → ${(r.text || "").length.toLocaleString()} chars. Tags updating.`);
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
    if (!confirm("Delete this profile?")) return;
    await ResumeApi.remove(id);
    await loadAll();
  }

  async function rerank() {
    if (!confirmRerank()) return;
    setRanking(true);
    setStep("Re-ranking open topics against ME…");
    try {
      const data = await MatchesApi.scan({ force_extract: true });
      toast(`Cached ${data.matches.length} ranked topics`);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Re-rank failed", "error");
    } finally {
      setRanking(false);
      setStep("");
    }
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
          <button className={btn({ variant: "ghost" })} onClick={refreshSignal} disabled={signalBusy || busy}>
            {signalBusy ? "Tagging…" : "3 · Re-generate tags"}
          </button>
          <button className={btn()} onClick={rerank} disabled={ranking || busy || meChars < 200}>
            {ranking ? "Re-ranking…" : "4 · Re-rank open topics"}
          </button>
        </div>
        <p className={textMeta} style={{ margin: "8px 0 0" }}>
          Saving alone does not re-score SBIRs. Re-rank walks open topics against this ME pack.
        </p>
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
    </div>
  );
}
