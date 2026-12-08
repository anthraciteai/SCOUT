// A heavy local-LLM job (topic fit/summary, inbox scan) tracked server-side so
// its progress survives you leaving the page and never double-runs on retrigger.
export interface JobStatus<T = unknown> {
  state: "idle" | "running" | "done" | "error";
  stage: string;
  pct: number;
  error?: string;
  elapsed?: number;
  result?: T | null;
}
