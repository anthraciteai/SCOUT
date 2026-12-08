import { textMeta } from "../../ui";

export default function ModeCard({
  on,
  title,
  subtitle,
  accent,
  disabled,
  onClick,
}: {
  on: boolean;
  title: string;
  subtitle: string;
  accent: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        textAlign: "left",
        border: `1px solid ${on ? accent : "var(--border)"}`,
        background: on ? `${accent}18` : "transparent",
        padding: "10px 12px",
        borderRadius: 8,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: 999,
            background: on ? accent : "transparent",
            border: `2px solid ${accent}`,
            flexShrink: 0,
          }}
        />
        <strong style={{ fontSize: 14 }}>{title}</strong>
      </div>
      <div className={textMeta} style={{ fontSize: 12, marginTop: 4, paddingLeft: 18 }}>
        {subtitle}
      </div>
    </button>
  );
}
