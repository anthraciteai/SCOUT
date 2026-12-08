import { useMemo } from "react";
import { textMeta } from "../../ui";

export default function ChatBubble({
  role,
  content,
}: {
  role: "user" | "assistant";
  content: string;
}) {
  // Hide the trailing JSON fence from the user — it's for the backend, not
  // them. Everything before the last ```json block is human-facing.
  const display = useMemo(() => {
    if (role !== "assistant") return content;
    const idx = content.lastIndexOf("```json");
    if (idx > 0) return content.slice(0, idx).trimEnd();
    const fallback = content.lastIndexOf("```");
    if (fallback > 0) return content.slice(0, fallback).trimEnd();
    return content;
  }, [role, content]);
  const isMe = role === "user";
  return (
    <div
      style={{
        margin: "6px 0",
        display: "flex",
        justifyContent: isMe ? "flex-end" : "flex-start",
      }}
    >
      <div
        style={{
          maxWidth: "85%",
          padding: "8px 10px",
          borderRadius: 8,
          background: isMe ? "rgba(138,123,255,0.18)" : "rgba(255,122,26,0.12)",
          border: `1px solid ${isMe ? "rgba(138,123,255,0.4)" : "rgba(255,122,26,0.4)"}`,
          whiteSpace: "pre-wrap",
          fontSize: 13,
        }}
      >
        <div
          className={textMeta}
          style={{ fontSize: 10.5, marginBottom: 2, textTransform: "uppercase" }}
        >
          {isMe ? "You" : "Dynomite"}
        </div>
        {display || "…"}
      </div>
    </div>
  );
}
