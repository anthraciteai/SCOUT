import type { ProductProfile } from "../../api";

export interface EmployeeDraft {
  display_name: string;
  skills: string; // comma-separated for the input
}

/** Editable form of a product; keywords are a comma string while typing. */
export interface ProductDraft {
  id?: string;
  name: string;
  summary: string;
  prompt: string;
  keywords: string;
  enabled: boolean;
}

export interface ResumeMeta {
  filename?: string | null;
  chars: number;
  resume_sha?: string;
  updated_at?: string;
}

export function toDraft(p: ProductProfile): ProductDraft {
  return {
    id: p.id,
    name: p.name || "",
    summary: p.summary || "",
    prompt: p.prompt || "",
    keywords: (p.keywords || []).join(", "),
    enabled: p.enabled !== false,
  };
}
