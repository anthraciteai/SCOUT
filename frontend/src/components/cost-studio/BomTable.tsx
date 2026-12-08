import { useEffect, useState } from "react";
import { btn, cx, row, spread, textMeta } from "../../ui";
import type { BomCategory, BomLine } from "../../api";

const CATEGORY_META: Record<BomCategory, { label: string; color: string }> = {
  labor: { label: "Labor", color: "#ff7a1a" },
  materials: { label: "Materials", color: "#5aa9ff" },
  equipment: { label: "Equipment", color: "#8a7bff" },
  travel: { label: "Travel", color: "#35d07f" },
  subcontract: { label: "Subcontract", color: "#e6c07b" },
  odc: { label: "ODC", color: "#a0a0a0" },
};

export default function BomTable({
  bom,
  onChange,
  disabled,
}: {
  bom: BomLine[];
  onChange: (bom: BomLine[]) => void;
  disabled?: boolean;
}) {
  const [local, setLocal] = useState<BomLine[]>(bom);
  useEffect(() => setLocal(bom), [bom]);

  function commit(next: BomLine[]) {
    setLocal(next);
    onChange(next);
  }

  function updateLine(i: number, patch: Partial<BomLine>) {
    const next = local.map((ln, idx) => (idx === i ? { ...ln, ...patch } : ln));
    setLocal(next);
  }

  function addBlank() {
    const nextId = `L${local.length + 1}`;
    commit([
      ...local,
      { id: nextId, category: "labor", name: "", qty: 0, unit: "hours", unit_cost: 0 },
    ]);
  }

  function removeLine(i: number) {
    commit(local.filter((_, idx) => idx !== i));
  }

  const total = local.reduce((s, ln) => s + (ln.qty || 0) * (ln.unit_cost || 0), 0);

  return (
    <div>
      <div className={cx(row, spread)} style={{ marginBottom: 6 }}>
        <strong style={{ fontSize: 13 }}>BOM ({local.length})</strong>
        <span className={textMeta} style={{ fontSize: 12 }}>
          Direct subtotal <strong>${total.toLocaleString()}</strong>
        </span>
      </div>
      <div
        style={{
          background: "var(--panel-2)",
          borderRadius: 6,
          maxHeight: 340,
          overflowY: "auto",
        }}
      >
        {local.length === 0 && (
          <div className={textMeta} style={{ padding: 12 }}>
            No lines yet. Chat with Dynomite or add one manually.
          </div>
        )}
        {local.map((ln, i) => (
          <div
            key={ln.id || i}
            style={{
              display: "grid",
              gridTemplateColumns: "auto 1fr 60px 60px 90px 32px",
              gap: 6,
              alignItems: "center",
              padding: "6px 8px",
              borderBottom: "1px solid rgba(255,255,255,0.05)",
              fontSize: 12,
            }}
          >
            <select
              value={ln.category}
              onChange={(e) => updateLine(i, { category: e.target.value as BomCategory })}
              onBlur={() => commit(local)}
              disabled={disabled}
              style={{
                background: `${CATEGORY_META[ln.category].color}20`,
                color: CATEGORY_META[ln.category].color,
                fontWeight: 700,
                fontSize: 11,
              }}
            >
              {(Object.keys(CATEGORY_META) as BomCategory[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </select>
            <input
              value={ln.name}
              onChange={(e) => updateLine(i, { name: e.target.value })}
              onBlur={() => commit(local)}
              placeholder="Line item"
              disabled={disabled}
            />
            <input
              type="number"
              min={0}
              step="any"
              value={ln.qty}
              onChange={(e) => updateLine(i, { qty: Number(e.target.value) })}
              onBlur={() => commit(local)}
              disabled={disabled}
              title="qty"
            />
            <input
              value={ln.unit}
              onChange={(e) => updateLine(i, { unit: e.target.value })}
              onBlur={() => commit(local)}
              disabled={disabled}
              title="unit"
            />
            <input
              type="number"
              min={0}
              step="any"
              value={ln.unit_cost}
              onChange={(e) => updateLine(i, { unit_cost: Number(e.target.value) })}
              onBlur={() => commit(local)}
              disabled={disabled}
              title="unit cost ($)"
            />
            <button
              className={btn({ variant: 'danger', size: 'sm' })}
              onClick={() => removeLine(i)}
              disabled={disabled}
              title="remove"
            >
              ×
            </button>
            {ln.notes && (
              <div
                className={textMeta}
                style={{
                  gridColumn: "2 / -1",
                  fontSize: 11,
                  marginTop: -2,
                  marginBottom: 2,
                }}
                title={ln.notes}
              >
                {ln.notes}
              </div>
            )}
          </div>
        ))}
      </div>
      <button
        className={btn({ variant: 'ghost', size: 'sm' })}
        onClick={addBlank}
        disabled={disabled}
        style={{ marginTop: 6 }}
      >
        + line
      </button>
    </div>
  );
}
