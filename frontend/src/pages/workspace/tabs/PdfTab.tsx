import { btn, card, cx, row, spread, textMeta } from "../../../ui";
import { TopicsApi } from "../../../api";

export default function PdfTab({ id }: { id: string }) {
  return (
    <div className={card}>
      <div className={cx(row, spread)} style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>Official solicitation</h2>
        <div className={row} style={{ gap: 8 }}>
          <a className={btn({ variant: 'ghost', size: 'sm' })} href={TopicsApi.downloadUrl(id, "PDF")} target="_blank" rel="noreferrer">
            Download PDF
          </a>
          <a className={btn({ variant: 'ghost', size: 'sm' })} href={TopicsApi.downloadUrl(id, "DOCX")} target="_blank" rel="noreferrer">
            Download DOCX
          </a>
        </div>
      </div>
      <iframe
        title="Topic PDF"
        src={TopicsApi.downloadUrl(id, "PDF", true)}
        style={{
          width: "100%",
          height: "80vh",
          border: "1px solid var(--border)",
          borderRadius: 8,
          background: "#fff",
        }}
      />
      <div className={textMeta} style={{ marginTop: 6 }}>
        If the PDF does not render here,{" "}
        <a href={TopicsApi.downloadUrl(id, "PDF", true)} target="_blank" rel="noreferrer">
          open it in a new tab
        </a>
        .
      </div>
    </div>
  );
}
