import { btn, card, cx, empty, row, spread, textMeta } from "../../ui";
import type { AdminState } from "./useAdmin";

export default function ProductsSection({ a }: { a: AdminState }) {
  const { products, savingProducts, updateProduct, addProduct, removeProduct, saveProducts } = a;
  return (
    <div className={card}>
      <div className={cx(row, spread)} style={{ alignItems: "baseline" }}>
        <div>
          <h2 style={{ margin: 0 }}>Company products</h2>
          <p className={textMeta} style={{ marginTop: 4 }}>Each product is its own agent. Build prompts + keywords steer matching, and the prompt is that agent&apos;s instructions in the Council.</p>
        </div>
        <button className={btn({ size: "sm" })} onClick={addProduct}>+ Add product</button>
      </div>
      <div className="flex flex-col gap-3" style={{ marginTop: 10 }}>
        {products.map((p, i) => (
          <div key={i} className="rounded-xl p-3" style={{ border: "1px solid var(--border)", background: "var(--surface-2)" }}>
            <div className={cx(row, spread)} style={{ gap: 8 }}>
              <input value={p.name} onChange={(e) => updateProduct(i, { name: e.target.value })} placeholder="Product name" style={{ fontWeight: 700, flex: 1 }} />
              <label className={textMeta} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={p.enabled} onChange={(e) => updateProduct(i, { enabled: e.target.checked })} />
                active
              </label>
              <button className={btn({ variant: "danger", size: "sm" })} onClick={() => removeProduct(i)}>remove</button>
            </div>
            <input value={p.summary} onChange={(e) => updateProduct(i, { summary: e.target.value })} placeholder="One-line summary" style={{ width: "100%", marginTop: 8 }} />
            <textarea rows={2} value={p.prompt} onChange={(e) => updateProduct(i, { prompt: e.target.value })} placeholder="Build prompt — what topics fit, how to judge fit" style={{ width: "100%", marginTop: 8 }} />
            <input value={p.keywords} onChange={(e) => updateProduct(i, { keywords: e.target.value })} placeholder="Keywords, comma separated" style={{ width: "100%", marginTop: 8 }} />
          </div>
        ))}
        {products.length === 0 && <div className={empty}>No products yet.</div>}
      </div>
      <div style={{ marginTop: 10 }}>
        <button className={btn()} onClick={saveProducts} disabled={savingProducts}>{savingProducts ? "Saving…" : "Save products"}</button>
      </div>
    </div>
  );
}
