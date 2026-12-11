/** Product voices come from the company's own products (Company page): each one maps
 *  that product to this SBIR. Team voices (Collier, Hewer, Flint) are the same for everyone. */

import { useEffect, useState } from "react";
import { AnalysisApi } from "../api";
import type { AgentMeta } from "../types";

/** Any council voice: a company product name or one of TEAM_VOICES. */
export type AgentName = string;

export const TEAM_VOICES: AgentName[] = ["Collier", "Hewer", "Flint"];

export const ROLES: Record<string, string> = {
  Collier: "Who to add (teaming)",
  Hewer: "Heavy lift + adaptation",
  Flint: "Creative — your tools, unexpected uses",
};

/** Fixed colors for the team voices, plus Anthracite's products so they match anthracite-web. */
export const COLORS: Record<string, string> = {
  Collier: "#c98b3a",
  Hewer: "#e0704f",
  Flint: "#ffc24b",
  Canari: "#35d07f",
  Vein: "#ff7a1a",
  Vien: "#ff7a1a",
  Davy: "#8a7bff",
};

const PALETTE = ["#35d07f", "#ff7a1a", "#8a7bff", "#4fb3ff", "#ff5fa2", "#2fd3c6", "#b48cff", "#9bd14a"];

export function colorFor(name: string): string {
  if (COLORS[name]) return COLORS[name];
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

let voicesCache: Promise<AgentMeta[]> | null = null;
const productRoles: Record<string, string> = {};

/** The company's product voices (enabled ones), loaded once per page load. */
export function useProductVoices(): AgentMeta[] {
  const [voices, setVoices] = useState<AgentMeta[]>([]);
  useEffect(() => {
    voicesCache ??= AnalysisApi.agentNames().catch(() => [] as AgentMeta[]);
    let live = true;
    voicesCache.then((all) => {
      const products = all.filter((a) => a.kind === "product" && a.enabled !== false);
      for (const p of products) productRoles[p.name] = p.role;
      if (live) setVoices(products);
    });
    return () => {
      live = false;
    };
  }, []);
  return voices;
}

/** Forget cached voices (after the company edits its products). */
export function resetProductVoices() {
  voicesCache = null;
}

export function roleFor(name: string): string {
  return ROLES[name] || productRoles[name] || `${name} the product`;
}

export type SliceId =
  | "component"
  | "objective"
  | "description"
  | "keywords"
  | "scout_tags"
  | "company_mission"
  | "products"
  | "me";

export type ContributeId =
  | "technical_approach"
  | "work_plan"
  | "win_themes"
  | "teaming"
  | "risks"
  | "transition";

export const SLICES: Record<SliceId, { label: string; source: string }> = {
  component: { label: "Sponsoring branch", source: "DSIP component / command" },
  objective: { label: "Topic objective", source: "DSIP topic" },
  description: { label: "Topic description", source: "DSIP topic" },
  keywords: { label: "DSIP keywords", source: "topic listing" },
  scout_tags: { label: "Scout phrases", source: "cached extract — open vocab" },
  company_mission: { label: "Company mission", source: "companies/…/mission.txt" },
  products: { label: "Products we already ship", source: "companies/…/products.md" },
  me: { label: "ME toolbox", source: "users/…/me.md" },
};

export const CONTRIBUTES: Record<ContributeId, { label: string; hint: string }> = {
  technical_approach: { label: "Technical Approach", hint: "How this product would actually do the work" },
  work_plan: { label: "Work plan / adaptation", hint: "Timeline, lift, what already exists" },
  win_themes: { label: "Win themes", hint: "What a TPOC can brief" },
  teaming: { label: "Teaming", hint: "Who else has to be in the room" },
  risks: { label: "Risks / eligibility", hint: "What would kill the bid" },
  transition: { label: "Transition path", hint: "Phase I → II → III / the customer" },
};

const PRODUCT_READS: SliceId[] = ["products", "objective", "description", "keywords", "scout_tags"];

export type AgentSpec = { reads: SliceId[]; contributes: ContributeId[]; because: string };

export const AGENTS: Record<string, AgentSpec> = {
  Collier: {
    reads: ["description", "products", "me"],
    contributes: ["teaming"],
    because: "Gaps in the topic vs. the people we already have.",
  },
  Hewer: {
    reads: ["products", "me", "objective"],
    contributes: ["work_plan"],
    because: "What we already ship, and how heavy a lift to make it do this job.",
  },
  Flint: {
    reads: ["me", "objective", "products"],
    contributes: ["technical_approach"],
    because: "Only tools on the ME resume — unexpected pairings that still deliver.",
  },
};

/** Spec for any voice; product voices share one shape built from the product's name. */
export function specFor(name: string): AgentSpec {
  return (
    AGENTS[name] || {
      reads: PRODUCT_READS,
      contributes: ["technical_approach"],
      because: `Does this SBIR map to what ${name} actually does? Judged from the product description your company wrote.`,
    }
  );
}

/** Old council blobs stored Vien. Show them on Vein. */
export function normalizeAgentResults<T extends Record<string, unknown>>(
  seed?: T | null,
): T {
  if (!seed) return {} as T;
  const next = { ...seed };
  const vien = (next as Record<string, unknown>).Vien;
  if (vien && !(next as Record<string, unknown>).Vein) {
    (next as Record<string, unknown>).Vein = vien;
  }
  return next;
}

export function productHeadings(md: string): string[] {
  return (md || "")
    .split("\n")
    .map((ln) => ln.match(/^#{1,3}\s+(.+)$/)?.[1]?.trim())
    .filter((x): x is string => Boolean(x))
    .slice(0, 8);
}

export { stripHtml } from "../lib/commons/text";

/**
 * Coerce ANY value a local model might emit into a safe React child string.
 * The LLM frequently returns an object where a string is expected (e.g.
 * {tool, role_in_this_bid} or {area, effort}); rendering that raw throws
 * React error #31 and white-screens the page. This picks the most meaningful
 * field, pairs it with a detail when present, and never returns an object.
 */
export function asText(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(", ");
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    const headKeys = ["tool", "name", "title", "text", "area", "role", "type", "need", "point", "label"];
    const detailKeys = ["role_in_this_bid", "why", "effort", "evidence", "detail", "note", "description"];
    const head = headKeys.map((k) => o[k]).find((x) => typeof x === "string" && x.trim());
    if (typeof head === "string") {
      const detail = detailKeys.map((k) => o[k]).find((x) => typeof x === "string" && x.trim() && x !== head);
      return typeof detail === "string" ? `${head.trim()} — ${detail.trim()}` : head.trim();
    }
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  }
  return String(v);
}

/** Normalize any value into a clean list of display strings. */
export function asList(v: unknown): string[] {
  if (v == null || v === "") return [];
  const arr = Array.isArray(v) ? v : [v];
  return arr.map(asText).filter((s) => s && s !== "null" && s !== "undefined");
}
