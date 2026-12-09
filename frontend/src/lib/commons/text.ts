/** Strip HTML tags and collapse whitespace. Portable (no SCOUT domain). */
export function stripHtml(s?: string): string {
  if (!s) return "";
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
