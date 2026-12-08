import type { AdminMetrics, ProductProfile } from "../../api";
import type { BarDatum } from "../../components/KpiBars";

export const ACCENT = "#2fcf7a";
export const ACCENT_LIGHT = "#7be3a6";
export const GOLD = "#ffc24b";
export const RED = "#ff6b6b";

export const PREFIX_LABELS: Record<string, string> = {
  "companies/": "Company",
  "users/": "Users",
  "sbir/": "SBIR work",
  "sbirs/": "Solicitations",
  "groups/": "Groups",
  "blobs/": "Run blobs",
  "admin/": "Admin config",
};

export const STAGE_LABELS: Record<string, string> = {
  watching: "Watching",
  analyzing: "Analyzing",
  decided_bid: "Decided to bid",
  writing: "Writing",
  submitted: "Submitted",
  awarded: "Awarded",
  not_selected: "Not selected",
};

export function fmtBytes(n: number): string {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
}

export function timeAgo(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return "—";
  const s = Math.max(0, Math.floor((Date.now() - d) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export interface ProductDraft {
  id?: string;
  name: string;
  summary: string;
  prompt: string;
  keywords: string;
}

export const toDraft = (p: ProductProfile): ProductDraft => ({
  id: p.id,
  name: p.name || "",
  summary: p.summary || "",
  prompt: p.prompt || "",
  keywords: (p.keywords || []).join(", "),
});

export function actByUserMap(metrics: AdminMetrics | null) {
  const out: Record<string, AdminMetrics["activity"]["users"][number]> = {};
  for (const a of metrics?.activity.users || []) out[a.user_id] = a;
  return out;
}

export function buildFunnelData(metrics: AdminMetrics | null): BarDatum[] {
  return (metrics?.funnel || [])
    .filter((f) => f.count > 0 || STAGE_LABELS[f.stage])
    .map((f) => ({
      label: STAGE_LABELS[f.stage] || f.stage,
      value: f.count,
      color: f.stage === "awarded" ? ACCENT : f.stage === "not_selected" ? RED : ACCENT_LIGHT,
    }));
}

export function buildPhaseData(metrics: AdminMetrics | null): BarDatum[] {
  return metrics
    ? [
        { label: "Phase I", value: metrics.phases.phase1, color: ACCENT_LIGHT },
        { label: "Phase II", value: metrics.phases.phase2, color: ACCENT },
        { label: "Direct to Phase II", value: metrics.phases.direct_to_phase2, color: GOLD },
      ]
    : [];
}

export function buildCouncilData(metrics: AdminMetrics | null): BarDatum[] {
  return metrics
    ? [
        { label: "GO", value: metrics.council.go, color: ACCENT },
        { label: "LEAN", value: metrics.council.lean, color: GOLD },
        { label: "NO-GO", value: metrics.council.nogo, color: RED },
      ].concat(metrics.council.unknown ? [{ label: "other", value: metrics.council.unknown, color: ACCENT_LIGHT }] : [])
    : [];
}

export function buildActivityData(metrics: AdminMetrics | null): BarDatum[] {
  return (metrics?.activity.by_day || []).map((d) => ({
    label: d.day.slice(5), // MM-DD
    value: d.count,
    color: ACCENT,
  }));
}
