import { streamPost } from "./client";

// ---- Cost studio types ----
export type CostPhase = "phase1" | "phase2" | "direct_to_phase2";
export type BomCategory =
  | "labor"
  | "materials"
  | "equipment"
  | "travel"
  | "subcontract"
  | "odc";

export interface BomLine {
  id?: string;
  category: BomCategory;
  name: string;
  qty: number;
  unit: string;
  unit_cost: number;
  notes?: string;
}

export interface CostRates {
  fringe_pct: number;
  overhead_pct: number;
  ga_pct: number;
  fee_pct: number;
}

export interface CostChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface CostRollup {
  phase: CostPhase;
  phase_label: string;
  phase_cap: number | null;
  lines: (BomLine & { subtotal: number })[];
  by_category: Record<BomCategory, number>;
  labor: number;
  fringe: number;
  overhead: number;
  direct_non_labor: number;
  g_and_a: number;
  fee: number;
  total: number;
  headroom: number | null;
  warnings: string[];
  narrative?: string;
}

export interface CostState {
  proposal_id: number;
  phase: CostPhase;
  phase_label: string;
  phase_cap: number | null;
  bom: BomLine[];
  rates: CostRates;
  chat: CostChatTurn[];
  rollup: CostRollup | null;
  updated_at: string;
}

export async function streamDynomite(
  proposalId: number,
  message: string,
  onChunk: (text: string) => void,
  signal?: AbortSignal
): Promise<void> {
  await streamPost(`/proposals/${proposalId}/cost/chat`, { message }, onChunk, signal);
}
