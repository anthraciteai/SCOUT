export type SourceTab = "text" | "pdf" | "qa";

export function stripHtml(s?: string) {
  if (!s) return "";
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
