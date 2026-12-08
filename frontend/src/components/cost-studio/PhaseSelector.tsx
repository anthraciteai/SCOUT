import type { CostPhase } from "../../api";

export default function PhaseSelector({
  value,
  onChange,
}: {
  value: CostPhase;
  onChange: (v: CostPhase) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as CostPhase)}
      style={{ fontWeight: 700 }}
    >
      <option value="phase1">Phase I</option>
      <option value="phase2">Phase II</option>
      <option value="direct_to_phase2">Direct to Phase II</option>
    </select>
  );
}
