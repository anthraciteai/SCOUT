import { btn, card, row, textMeta } from "../../../ui";
import type { ProfileData } from "../useProfileData";

export default function CompanyPackCard({ pd }: { pd: ProfileData }) {
  const { company, companyFile, uploadCompany, busy } = pd;
  return (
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
  );
}
