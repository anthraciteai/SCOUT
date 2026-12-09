import type { RefObject } from "react";
import { btn, card, row, textMeta } from "../../ui";

export default function MeGate({
  fileRef,
  uploadResume,
  uploading,
  onPaste,
}: {
  fileRef: RefObject<HTMLInputElement>;
  uploadResume: () => void;
  uploading: boolean;
  onPaste: () => void;
}) {
  return (
    <div>
      <h1>Topics</h1>
      <p className={textMeta} style={{ marginBottom: 16 }}>
        Drop your resume. This is you. Qualified work comes to you.
      </p>
      <div className={card} style={{ borderColor: "var(--accent)" }}>
        <h2 style={{ marginTop: 0 }}>This is ME</h2>
        <p className={textMeta} style={{ marginBottom: 12 }}>
          Upload <em>your</em> resume — jobs, languages, platforms, hardware. Matching stays local.
        </p>
        <div className={row}>
          <input type="file" ref={fileRef} accept=".pdf,.docx,.txt" />
          <button className={btn()} onClick={uploadResume} disabled={uploading}>
            {uploading ? "Uploading…" : "Upload as ME"}
          </button>
          <button className={btn({ variant: "ghost" })} onClick={onPaste}>
            Paste instead
          </button>
        </div>
      </div>
    </div>
  );
}
