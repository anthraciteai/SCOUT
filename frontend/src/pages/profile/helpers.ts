export const SLOT_LABELS: Record<string, string> = {
  tools: "Tools / stack",
  outcome: "Outcome / metric",
  why: "Why it matters",
};

export type PendingConfirm =
  | { kind: "restore"; sha: string }
  | { kind: "delete"; id: number }
  | null;

export interface ConfirmCopy {
  title: string;
  body?: string;
  confirmLabel?: string;
  danger?: boolean;
}

export function confirmCopyFor(pending: PendingConfirm): ConfirmCopy | null {
  if (pending?.kind === "restore") {
    return {
      title: "Use this ME version?",
      body: `Make ${pending.sha} the live ME (matcher / Flint read this).`,
      confirmLabel: "Use selected",
    };
  }
  if (pending?.kind === "delete") {
    return {
      title: "Delete this profile?",
      body: "Removes the SQLite resume row. Vault ME versions stay.",
      confirmLabel: "Delete",
      danger: true,
    };
  }
  return null;
}
