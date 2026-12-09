import { btn, card, cx, empty, kv, row, spread, textMeta } from "../../ui";
import type { OrgState } from "./useOrg";

export default function ProductsCard({ o }: { o: OrgState }) {
  const { products, savingProducts, updateProduct, addProduct, removeProduct, saveProducts } = o;
  return (
    <div className={card}>
      <div className={cx(row, spread)} style={{ alignItems: "baseline" }}>
        <div>
          <h2 style={{ margin: 0 }}>Products</h2>
          <p className={textMeta} style={{ marginTop: 4, maxWidth: 680 }}>
            Give each product a <strong>build prompt</strong> — what kind of SBIR/STTR work fits
            it and what to look for — plus keywords. Scout folds these into matching so it finds
            topics that fit <em>each</em> product. This is how a new org tunes Scout to its own
            lineup.
          </p>
        </div>
        <button className={btn({ size: 'sm' })} onClick={addProduct}>
          + Add product
        </button>
      </div>

      {products.length === 0 && (
        <div className={empty} style={{ marginTop: 10 }}>
          No products yet. Add one — e.g. name “VEIN”, a one-line summary, then a build prompt
          like “Fits C2 / common-operating-picture / TAK-integration / fleet-telemetry topics.”
        </div>
      )}

      <div className="flex flex-col gap-3" style={{ marginTop: 10 }}>
        {products.map((p, i) => (
          <div
            key={i}
            className="rounded-xl p-3"
            style={{ border: "1px solid var(--border)", background: "var(--surface-2)" }}
          >
            <div className={cx(row, spread)} style={{ gap: 8 }}>
              <input
                value={p.name}
                onChange={(e) => updateProduct(i, { name: e.target.value })}
                placeholder="Product name (e.g. VEIN)"
                style={{ fontWeight: 700, flex: 1 }}
              />
              <button
                className={btn({ variant: 'danger', size: 'sm' })}
                onClick={() => removeProduct(i)}
                title="Remove product"
              >
                remove
              </button>
            </div>
            <input
              value={p.summary}
              onChange={(e) => updateProduct(i, { summary: e.target.value })}
              placeholder="One-line summary — what it is"
              style={{ width: "100%", marginTop: 8 }}
            />
            <label className={kv} style={{ display: "block", marginTop: 10 }}>
              Build prompt
            </label>
            <textarea
              rows={3}
              value={p.prompt}
              onChange={(e) => updateProduct(i, { prompt: e.target.value })}
              placeholder="What kind of topics fit this product, and how to judge fit. e.g. 'Fits fleet C2 / COP / TAK-plugin / signed-command / DDIL topics. Strong when the topic needs an operator-facing common operating picture.'"
              style={{ width: "100%" }}
            />
            <label className={kv} style={{ display: "block", marginTop: 10 }}>
              Keywords (comma separated — these directly steer matching)
            </label>
            <input
              value={p.keywords}
              onChange={(e) => updateProduct(i, { keywords: e.target.value })}
              placeholder="TAK, ATAK, common operating picture, mission planning, signed commands"
              style={{ width: "100%" }}
            />
          </div>
        ))}
      </div>

      <div style={{ marginTop: 10 }}>
        <button className={btn()} onClick={saveProducts} disabled={savingProducts}>
          {savingProducts ? "Saving…" : "Save products"}
        </button>
      </div>
    </div>
  );
}
