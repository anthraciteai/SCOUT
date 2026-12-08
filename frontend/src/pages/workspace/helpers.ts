export type WorkspaceTab = "pdf" | "summary" | "reader" | "fit" | "write" | "source";

export function recClass(rec?: string) {
  const v = (rec || "").toUpperCase();
  if (v === "GO" || v === "LEAN GO") return "green";
  if (v === "LEAN NO-GO") return "yellow";
  if (v === "NO-GO") return "red";
  return "muted";
}

export function fitClass(n: number) {
  if (n >= 70) return "green";
  if (n >= 45) return "yellow";
  return "muted";
}
