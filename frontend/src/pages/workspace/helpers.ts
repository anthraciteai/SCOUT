export type WorkspaceTab = "pdf" | "summary" | "reader" | "fit" | "write" | "source";

export { recClass } from "../../lib/commons/verdict";

export function fitClass(n: number) {
  if (n >= 70) return "green";
  if (n >= 45) return "yellow";
  return "muted";
}
