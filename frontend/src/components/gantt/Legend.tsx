import { row } from "../../ui";
import { PERSONA_COLORS } from "./helpers";

export default function Legend() {
  return (
    <div className={row} style={{ gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 11 }}>
      <LegendSwatch color="rgba(138, 123, 255, 0.5)" label="pre-release" dashed />
      <LegendSwatch color="rgba(255, 122, 26, 0.6)" label="open window" />
      <LegendSwatch color="var(--red)" label="close" bar />
      <LegendDot color={PERSONA_COLORS.technical} label="technical" />
      <LegendDot color={PERSONA_COLORS.military} label="military" />
      <LegendDot color={PERSONA_COLORS.researcher} label="researcher" />
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
        <span
          style={{
            width: 0,
            height: 0,
            borderLeft: "5px solid transparent",
            borderRight: "5px solid transparent",
            borderTop: "7px solid var(--ember)",
          }}
        />
        council
      </span>
    </div>
  );
}

function LegendSwatch({
  color,
  label,
  dashed,
  bar,
}: {
  color: string;
  label: string;
  dashed?: boolean;
  bar?: boolean;
}) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <span
        style={{
          width: bar ? 2 : 16,
          height: bar ? 12 : 10,
          background: color,
          borderRadius: bar ? 1 : 3,
          border: dashed ? "1px dashed rgba(255,255,255,0.35)" : undefined,
        }}
      />
      {label}
    </span>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: "50%",
          background: color,
        }}
      />
      {label}
    </span>
  );
}
