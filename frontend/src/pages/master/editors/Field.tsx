export default function Field({
  label,
  value,
  onChange,
  rows = 2,
  readOnly,
}: {
  label: string;
  value: string;
  onChange?: (v: string) => void;
  rows?: number;
  readOnly?: boolean;
}) {
  return (
    <label className="block">
      <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted">{label}</div>
      {readOnly ? (
        <div style={{ fontSize: 12.5, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{value || "—"}</div>
      ) : (
        <textarea rows={rows} value={value} onChange={(e) => onChange?.(e.target.value)} style={{ width: "100%", fontSize: 12.5 }} />
      )}
    </label>
  );
}
