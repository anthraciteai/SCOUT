import { useEffect, useState } from "react";
import { textMeta } from "../../ui";

export default function RateInput({
  label,
  value,
  onCommit,
  max,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
  max?: number;
}) {
  const [v, setV] = useState<string>(String(value));
  useEffect(() => setV(String(value)), [value]);
  return (
    <label className={textMeta} style={{ fontSize: 12 }}>
      {label}{" "}
      <input
        type="number"
        min={0}
        max={max}
        step="0.5"
        value={v}
        style={{ width: 66 }}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          const n = Number(v);
          if (!Number.isNaN(n) && n !== value) onCommit(n);
        }}
      />
    </label>
  );
}
