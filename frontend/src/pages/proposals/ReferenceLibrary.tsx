import { useEffect, useRef, useState } from "react";
import { btn, card, cx, empty, pill, row, spread, textMeta } from "../../ui";
import { PastProposalsApi, type PastProposalRow } from "../../api";
import { useToast } from "../../toast";

// Compact uploader for the reference corpus. Files are OCR-extracted, chunked
// and embedded on the server — nothing here hits a chat model, so a big PDF is
// a cheap one-time embed, not a massive token ingest.
export default function ReferenceLibrary() {
  const toast = useToast();
  const [rows, setRows] = useState<PastProposalRow[]>([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [topicCode, setTopicCode] = useState("");
  const [uploading, setUploading] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function load() {
    try {
      setRows(await PastProposalsApi.list());
    } catch {
      /* not signed in / endpoint cold — stay quiet */
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function upload() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await PastProposalsApi.upload(file, {
        title: title || undefined,
        topic_code: topicCode || undefined,
      });
      if (fileRef.current) fileRef.current.value = "";
      setTitle("");
      setTopicCode("");
      toast("Indexed into reference library");
      await load();
    } catch (e: any) {
      toast(e?.response?.data?.detail || e?.message || "Upload failed", "error");
    } finally {
      setUploading(false);
    }
  }

  async function indexExisting() {
    setIndexing(true);
    try {
      const r = await PastProposalsApi.indexExisting();
      toast(`Indexed ${r.imported} saved proposal(s)` + (r.skipped ? `, skipped ${r.skipped}` : ""));
      await load();
    } catch (e: any) {
      toast(e?.response?.data?.detail || e?.message || "Indexing failed", "error");
    } finally {
      setIndexing(false);
    }
  }

  async function remove(id: number) {
    if (!confirm("Remove this proposal from the reference library?")) return;
    try {
      await PastProposalsApi.remove(id);
      setRows((prev) => prev.filter((r) => r.id !== id));
    } catch (e: any) {
      toast(e?.response?.data?.detail || e?.message || "Delete failed", "error");
    }
  }

  return (
    <div className={card}>
      <div className={cx(row, spread)}>
        <div>
          <strong>Reference library</strong>{" "}
          <span className={textMeta}>
            {rows.length} indexed · powers "Addressed before?" on red flags &amp; requirements
          </span>
        </div>
        <button className={btn({ variant: "ghost", size: "sm" })} onClick={() => setOpen((o) => !o)}>
          {open ? "Hide" : "Manage"}
        </button>
      </div>

      {open && (
        <>
          <div className={row} style={{ marginTop: 12 }}>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" />
            <input
              value={topicCode}
              onChange={(e) => setTopicCode(e.target.value)}
              placeholder="Topic code (optional)"
            />
            <input type="file" ref={fileRef} accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.tiff" />
            <button className={btn({ size: "sm" })} onClick={upload} disabled={uploading}>
              {uploading ? "Indexing…" : "Add & index"}
            </button>
            <button
              className={btn({ variant: "ghost", size: "sm" })}
              onClick={indexExisting}
              disabled={indexing}
            >
              {indexing ? "Indexing…" : "Index my saved proposals"}
            </button>
          </div>

          <p className={textMeta} style={{ marginTop: 8 }}>
            Text is extracted, chunked and embedded once — lookups are a local cosine search, so
            referencing a past proposal costs no chat tokens.
          </p>

          {rows.length === 0 ? (
            <div className={empty}>Nothing indexed yet.</div>
          ) : (
            <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
              {rows.map((r) => (
                <div key={r.id} className={cx(row, spread, "rounded-lg border border-hair p-2.5")}>
                  <div>
                    <strong style={{ fontSize: 13.5 }}>{r.title}</strong>{" "}
                    <span className={textMeta}>
                      {r.chunk_count} chunks · {(r.chars / 1000).toFixed(1)}k chars
                      {r.topic_code ? ` · ${r.topic_code}` : ""}
                    </span>
                  </div>
                  <div className={row} style={{ gap: 8 }}>
                    <span className={pill(r.source === "scout" ? "davy" : "muted")}>
                      {r.source === "scout" ? "Scout draft" : "upload"}
                    </span>
                    {!r.embedded && <span className={pill("amber")}>keyword only</span>}
                    <button className={btn({ variant: "danger", size: "sm" })} onClick={() => remove(r.id)}>
                      remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
