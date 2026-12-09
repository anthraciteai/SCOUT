export interface ResumeExtract {
  summary?: string;
  skills?: string[];
  domains?: string[];
  search_queries?: string[];
  keywords?: string[];
  _source?: string;
}

export interface MeVersionMeta {
  sha: string;
  source?: string;
  filename?: string | null;
  parent_sha?: string | null;
  note?: string;
  chars?: number;
  created_at?: string;
  is_current?: boolean;
  has_export?: boolean;
  has_source?: boolean;
}

export interface ResumeInfo {
  id: number;
  name: string;
  filename?: string;
  is_active: boolean;
  kind?: "me" | "company";
  content_sha?: string | null;
  deduped?: boolean;
  versions?: MeVersionMeta[];
  chars: number;
  text?: string;
  extract?: ResumeExtract | null;
  extracted_at?: string | null;
  created_at: string;
  updated_at: string;
}
