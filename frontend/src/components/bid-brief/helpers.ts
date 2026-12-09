export function recColor(rec?: string) {
  const v = (rec || "").toUpperCase();
  if (v === "GO") return "#35d07f";
  if (v === "LEAN GO") return "#8fd14f";
  if (v === "LEAN NO-GO") return "#ffc24b";
  if (v === "NO-GO") return "#ff5d5d";
  return "#a3a9b4";
}
