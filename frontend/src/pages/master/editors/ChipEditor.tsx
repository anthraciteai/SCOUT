import { useState } from "react";
import { btn, cx, row, tagCls } from "../../../ui";

/** Add/remove string chips (phrases, keywords, phases). */
export default function ChipEditor({ items, onChange }: { items: string[]; onChange: (next: string[]) => void }) {
  const [draft, setDraft] = useState("");
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((it, i) => (
          <span key={`${it}-${i}`} className={cx(tagCls, "normal-case flex items-center gap-1.5 lowercase")}>
            <span className="normal-case">{it}</span>
            <button className="text-faint hover:text-red" onClick={() => onChange(items.filter((_, j) => j !== i))} title="Remove">
              ×
            </button>
          </span>
        ))}
      </div>
      <div className={cx(row, "mt-2")}>
        <input
          value={draft}
          placeholder="Add, Enter"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && draft.trim()) {
              onChange([...items, draft.trim()]);
              setDraft("");
            }
          }}
          style={{ minWidth: 140, fontSize: 12 }}
        />
        <button
          className={btn({ variant: "ghost", size: "sm" })}
          onClick={() => {
            if (draft.trim()) {
              onChange([...items, draft.trim()]);
              setDraft("");
            }
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}
