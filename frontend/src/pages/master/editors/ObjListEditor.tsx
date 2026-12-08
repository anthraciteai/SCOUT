import { btn, cx, textMeta } from "../../../ui";

export default function ObjListEditor({
  items,
  fields,
  onChange,
  readOnly,
}: {
  items: Record<string, any>[];
  fields: { key: string; label: string; rows?: number }[];
  onChange?: (next: Record<string, any>[]) => void;
  readOnly?: boolean;
}) {
  if (readOnly) {
    return (
      <div className="flex flex-col gap-1.5">
        {items.length === 0 && <div className={textMeta}>—</div>}
        {items.map((it, i) => (
          <div key={i} className="rounded-[8px] border border-hair p-1.5 text-[12.5px]">
            {fields.map((f) =>
              it[f.key] ? (
                <div key={f.key} className="mb-0.5">
                  <span className="text-[10px] font-bold uppercase text-muted">{f.label}: </span>
                  {String(it[f.key])}
                </div>
              ) : null,
            )}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      {items.map((it, i) => (
        <div key={i} className="rounded-[8px] border border-hair p-1.5">
          {fields.map((f) => (
            <textarea
              key={f.key}
              rows={f.rows || 1}
              value={String(it[f.key] || "")}
              placeholder={f.label}
              onChange={(e) => onChange?.(items.map((x, j) => (j === i ? { ...x, [f.key]: e.target.value } : x)))}
              style={{ width: "100%", marginTop: 3, fontSize: 12.5 }}
            />
          ))}
          <button className={cx(btn({ variant: "ghost", size: "sm" }), "mt-1")} onClick={() => onChange?.(items.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      <button
        className={btn({ variant: "ghost", size: "sm" })}
        onClick={() => onChange?.([...items, Object.fromEntries(fields.map((f) => [f.key, ""]))])}
      >
        Add
      </button>
    </div>
  );
}
