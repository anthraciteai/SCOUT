import type { CurationKind, CurationKindState, CurationTopicState, TopicText } from "../../api";

/** Session caches — Master flips topics a lot; avoid rehitting OCR/Q&A/curation. */
export type DocCache = {
  ocr: Map<string, TopicText>;
  qa: Map<string, any[]>;
  curation: Map<string, CurationTopicState>;
};

export type SrcTab = "pdf" | "ocr" | "qa";

export const KINDS: { id: CurationKind; label: string }[] = [
  { id: "objectives", label: "Objectives" },
  { id: "program_office", label: "Program office" },
  { id: "tags", label: "Tags" },
  { id: "summary", label: "Summary" },
  { id: "ocr", label: "OCR text" },
];

export const arr = (x: any): string[] => (Array.isArray(x) ? x.map(String) : []);

export function shortModel(m?: string | null) {
  if (!m) return "—";
  if (m === "manual") return "Manual";
  const s = m.replace(/^amazon\./, "");
  return s.length > 22 ? s.slice(0, 20) + "…" : s;
}

export function colKey(m: CurationKindState) {
  return m.model || m.slug || "default";
}

export function isAvailable(m?: CurationKindState | null) {
  return !!m && m.available !== false;
}

export function workingPayload(m: CurationKindState): Record<string, any> {
  return structuredClone(m.draft || m.published || {});
}

export function payloadsEqual(a: any, b: any) {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

export const OBJ_FIELDS = [
  { key: "title", label: "Title" },
  { key: "detail", label: "Detail", rows: 2 },
  { key: "evidence", label: "Evidence", rows: 2 },
];

export const EVAL_FIELDS = [
  { key: "criterion", label: "Criterion" },
  { key: "weight", label: "Weight" },
  { key: "what_they_look_for", label: "What they look for", rows: 2 },
];
