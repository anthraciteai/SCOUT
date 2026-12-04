import { type ReactNode, useState } from "react";
import type { ReleaseOption, SolicitationOption } from "../api";
import { filterActive, type SbirFilter, type SortMode } from "../lib/sbirFilter";
import { btn, card, cx, row, spread, textMeta } from "../ui";

type Props = {
  filters: SbirFilter;
  onChange: <K extends keyof SbirFilter>(key: K, value: SbirFilter[K]) => void;
  onClear: () => void;
  sort: SortMode;
  onSort: (s: SortMode) => void;
  solicitations: SolicitationOption[];
  releases: ReleaseOption[];
  releasesLoading?: boolean;
  /** Keyword / submit — hits the live DSIP query when browsing closed topics. */
  onSearch?: () => void;
  searching?: boolean;
  /** Extra summary line under the controls. */
  summary?: ReactNode;
};

const labelCls = "text-[12px] text-faint grid gap-1";
const seg = "inline-flex items-center gap-0.5 rounded-lg border border-hairstrong bg-surface2 p-0.5";

function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "rounded-md px-3 py-1 text-xs font-bold transition-colors",
        active ? "bg-ember-grad text-[#0a0b0d]" : "text-muted hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

export default function SbirFilterBar({
  filters,
  onChange,
  onClear,
  sort,
  onSort,
  solicitations,
  releases,
  releasesLoading,
  onSearch,
  searching,
  summary,
}: Props) {
  const [showMore, setShowMore] = useState(false);
  const moreActive = Boolean(
    filters.program || filters.openedAfter || filters.openedBefore || filters.dueAfter || filters.dueBefore,
  );

  return (
    <div className={card}>
      {/* Row 1: quick sort + score */}
      <div className={cx(row, spread)} style={{ alignItems: "center" }}>
        <div className={row} style={{ gap: 8 }}>
          <span className={textMeta}>Sort</span>
          <div className={seg}>
            <Seg active={sort === "match"} onClick={() => onSort("match")}>
              Best match
            </Seg>
            <Seg active={sort === "new"} onClick={() => onSort("new")}>
              Newest
            </Seg>
            <Seg active={sort === "closing"} onClick={() => onSort("closing")}>
              Closing soon
            </Seg>
          </div>
        </div>
        <div className={row} style={{ gap: 8 }}>
          <span className={textMeta}>Score</span>
          <div className={seg}>
            <Seg active={filters.minScore === ""} onClick={() => onChange("minScore", "")}>
              Any
            </Seg>
            <Seg active={filters.minScore === "10"} onClick={() => onChange("minScore", "10")}>
              10+
            </Seg>
            <Seg active={filters.minScore === "20"} onClick={() => onChange("minScore", "20")}>
              Strong 20+
            </Seg>
          </div>
        </div>
      </div>

      <div className="my-3 border-t border-hair" />

      {/* Row 2: filters */}
      <div className={row} style={{ flexWrap: "wrap", alignItems: "end" }}>
        <label className={labelCls} style={{ minWidth: 200, flex: "1 1 220px" }}>
          Keyword
          <input
            value={filters.keyword}
            placeholder="Title, code, agency…"
            onChange={(e) => onChange("keyword", e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && onSearch) {
                e.preventDefault();
                onSearch();
              }
            }}
          />
        </label>
        <label className={labelCls}>
          Release status
          <select
            value={filters.status}
            onChange={(e) => onChange("status", e.target.value as SbirFilter["status"])}
          >
            <option value="all">Open + pre-release</option>
            <option value="open">Open only</option>
            <option value="prerelease">Pre-release only</option>
            <option value="closed">All (incl. closed)</option>
          </select>
        </label>
        <label className={labelCls} style={{ minWidth: 190 }}>
          Solicitation
          <select value={filters.solicitation} onChange={(e) => onChange("solicitation", e.target.value)}>
            <option value="">All solicitations</option>
            {solicitations.map((s) => (
              <option key={s.cycleName} value={s.cycleName}>
                {s.title || s.cycleName}
              </option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          Release
          <select
            value={filters.release}
            onChange={(e) => onChange("release", e.target.value)}
            disabled={!filters.solicitation || releasesLoading}
          >
            <option value="">{releasesLoading ? "Loading…" : "All releases"}</option>
            {releases.map((r) => (
              <option key={String(r.release)} value={String(r.release)}>
                Release {r.release}
                {r.statuses.length ? ` · ${r.statuses.join("/")}` : ""} ({r.count})
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={btn({ variant: "ghost", size: "sm" })}
          onClick={() => setShowMore((v) => !v)}
        >
          {showMore ? "Fewer" : moreActive ? "More ●" : "More"}
        </button>
        {filterActive(filters) && (
          <button type="button" className={btn({ variant: "ghost", size: "sm" })} onClick={onClear}>
            Clear
          </button>
        )}
      </div>

      {showMore && (
        <div className={row} style={{ flexWrap: "wrap", alignItems: "end", marginTop: 10 }}>
          <label className={labelCls}>
            Program
            <select value={filters.program} onChange={(e) => onChange("program", e.target.value)}>
              <option value="">SBIR + STTR</option>
              <option value="SBIR">SBIR</option>
              <option value="STTR">STTR</option>
            </select>
          </label>
          <label className={labelCls}>
            Opens after
            <input type="date" value={filters.openedAfter} onChange={(e) => onChange("openedAfter", e.target.value)} />
          </label>
          <label className={labelCls}>
            Opens before
            <input type="date" value={filters.openedBefore} onChange={(e) => onChange("openedBefore", e.target.value)} />
          </label>
          <label className={labelCls}>
            Due after
            <input type="date" value={filters.dueAfter} onChange={(e) => onChange("dueAfter", e.target.value)} />
          </label>
          <label className={labelCls}>
            Due before
            <input type="date" value={filters.dueBefore} onChange={(e) => onChange("dueBefore", e.target.value)} />
          </label>
        </div>
      )}

      {summary && (
        <div className={cx(row, spread)} style={{ marginTop: 12 }}>
          {summary}
        </div>
      )}
    </div>
  );
}
