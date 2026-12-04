import { btn, chatDrawer, chatDrawerBody, chatDrawerHead, chatScrim } from "../ui";
import { useEffect } from "react";
import AgentChat from "./AgentChat";
import { COLORS, ROLES, type AgentName } from "./agentWorkspace";
import type { TopicMeta } from "../api";

/** Right-side, ChatGPT-style chat panel for one agent. History is loaded and
 *  persisted per (topic, agent) by AgentChat via the vault. */
export default function ChatDrawer({
  open,
  topicId,
  agent,
  topicsMeta,
  onClose,
}: {
  open: boolean;
  topicId: string;
  agent: string;
  topicsMeta?: Record<string, TopicMeta>;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const color = COLORS[agent as AgentName] || "var(--accent)";
  const role = ROLES[agent as AgentName] || "";

  return (
    <>
      <div className={chatScrim} onClick={onClose} />
      <aside
        className={chatDrawer}
        style={{ borderColor: color }}
        role="dialog"
        aria-label={`Chat with ${agent}`}
      >
        <div className={chatDrawerHead}>
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full shadow-[0_0_8px_currentColor]"
              style={{ background: color, color }}
            />
            <strong className="text-ink">{agent}</strong>
            {role && <span className="text-[12.5px] text-muted">· {role}</span>}
          </div>
          <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={onClose} aria-label="Close chat">
            ✕
          </button>
        </div>
        <div className={chatDrawerBody}>
          {/* key forces a fresh load when switching agents */}
          <AgentChat
            key={`${topicId}:${agent}`}
            topicId={topicId}
            agent={agent}
            topicsMeta={topicsMeta}
            fill
          />
        </div>
      </aside>
    </>
  );
}
