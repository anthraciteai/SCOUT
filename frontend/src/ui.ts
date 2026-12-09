/** Shared Tailwind class strings — no component CSS file. */

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export const layout = "flex min-h-screen";
export const shellCol = "flex min-w-0 flex-1 flex-col";
export const sidebar =
  "sticky top-0 h-screen w-[232px] shrink-0 overflow-y-auto border-r border-hair bg-sidebar-grad px-3.5 py-5 backdrop-blur-[14px] backdrop-saturate-150 transition-[width,padding] duration-200 max-[800px]:w-[200px]";
export const sidebarCollapsed =
  "sticky top-0 h-screen w-[64px] shrink-0 overflow-y-auto border-r border-hair bg-sidebar-grad px-2 py-5 backdrop-blur-[14px] backdrop-saturate-150 transition-[width,padding] duration-200";
export const appHeader =
  "sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-hair bg-[rgba(12,14,16,0.88)] px-5 backdrop-blur-md max-[800px]:px-3";
export const brand =
  "mb-1 bg-ember-grad bg-clip-text text-[20px] font-extrabold tracking-[0.02em] text-transparent";
export const tagline = "mb-[22px] text-xs leading-tight text-faint";
export const content =
  "w-full flex-1 px-8 py-7 max-[800px]:px-[18px] max-[800px]:py-[18px]";
export const contentWide = "max-w-none";
export const contentCapped = "max-w-[1680px]";
export const subtitle = "mb-[22px] mt-0 text-[14.5px] text-muted";

export const card =
  "relative mb-3.5 rounded-card border border-hair bg-card-grad p-[18px] transition-colors hover:border-hairstrong";
/** Prefer `ui.row` / import rename — short name collides with locals often. */
export const row = "flex flex-wrap items-center gap-2.5";
export const spread = "justify-between";
export const grow = "flex-1";

export const nav = "flex flex-col gap-0.5";
export const navSection =
  "mx-3 mb-1 mt-3.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-faint first:mt-1.5";
export const navLink =
  "flex items-center justify-between rounded-[10px] px-3 py-2.5 text-sm font-medium text-muted transition-colors hover:bg-white/[0.04] hover:text-ink hover:no-underline";
export const navLinkActive =
  "bg-ember/10 text-ink shadow-[inset_3px_0_0_var(--color-ember)]";
export const badge =
  "rounded-full bg-ember-grad px-2 py-px text-[11px] font-extrabold text-[#1a0f02]";

const btnBase =
  "cursor-pointer border font-[inherit] font-bold transition-all disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-50 disabled:shadow-none disabled:grayscale-[0.3]";

const btnPrimary =
  "border-transparent bg-ember-grad text-[#1a0f02] shadow-btn hover:-translate-y-px hover:shadow-btn-hover active:translate-y-0";
const btnGhost =
  "border-hairstrong bg-white/[0.04] text-ink shadow-none hover:border-muted hover:bg-white/[0.08] hover:shadow-none";
const btnDanger =
  "border-red/40 bg-red/15 text-red shadow-none hover:bg-red/25";

const btnMd = "rounded-[10px] px-4 py-2.5 text-sm";
const btnSm = "rounded-lg px-2.5 py-[5px] text-xs";

export function btn(
  opts: { variant?: "primary" | "ghost" | "danger"; size?: "md" | "sm" } = {},
): string {
  const v = opts.variant ?? "primary";
  const s = opts.size ?? "md";
  return cx(
    btnBase,
    v === "ghost" ? btnGhost : v === "danger" ? btnDanger : btnPrimary,
    s === "sm" ? btnSm : btnMd,
  );
}

const pillBase =
  "inline-flex items-center rounded-full border border-hairstrong px-2.5 py-[3px] text-xs font-bold tracking-[0.01em] text-muted";

const pillTone: Record<string, string> = {
  green: "border-green/40 bg-green/10 text-green",
  yellow: "border-amber/40 bg-amber/10 text-amber",
  amber: "border-amber/40 bg-amber/10 text-amber",
  red: "border-red/40 bg-red/10 text-red",
  muted: "text-muted",
  vein: "border-[rgba(255,122,26,0.4)] bg-[rgba(255,122,26,0.1)] text-[#ff7a1a]",
  davy: "border-davy/40 bg-davy/15 text-davy",
  canari: "border-canari/40 bg-canari/10 text-canari",
};

export function pill(tone?: string): string {
  return cx(pillBase, tone ? pillTone[tone] : undefined);
}

export const tagCls =
  "inline-block rounded-full border border-hairstrong bg-white/[0.02] px-2.5 py-[3px] text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted";
export const topicTitleCls = "text-[15px] font-bold text-ink hover:text-ember";
export const textMeta = "text-[12.5px] text-muted";
export const kv = "text-[11.5px] font-bold uppercase tracking-[0.06em] text-muted";

export function scoreCls(tone?: "green" | "yellow" | "amber" | "muted"): string {
  return cx(
    "text-[30px] font-extrabold tracking-[-0.02em]",
    tone === "green" && "text-green",
    (tone === "yellow" || tone === "amber") && "text-amber",
    tone === "muted" && "text-muted",
  );
}

export const matchBar =
  "mt-1.5 h-1.5 overflow-hidden rounded-full border border-hair bg-surface2";
export const matchBarFill = "block h-full rounded-full bg-ember-grad";
export const agentGrid = "grid grid-cols-1 gap-3 md:grid-cols-2";

/** Compact bulleted list (replaces the old `.tight` CSS class). */
export const tightList =
  "m-0 flex list-disc flex-col gap-1 pl-5 text-[13px] leading-snug marker:text-faint";

/** Requirement rows (replaces the old `.req-*` CSS classes). */
export const reqList = "mt-2.5 flex flex-col gap-2";
export const reqRow = "flex items-start gap-2.5 rounded-xl border border-hair bg-surface2/50 p-3";
export const reqNeed = "text-[13.5px] font-semibold text-ink";
export const reqEvi = "mt-1 text-[12.5px] leading-relaxed text-muted";
export const reqMatch = "mt-1 text-[12.5px] font-medium leading-relaxed text-green";
export function reqBadge(status?: string): string {
  const tone =
    status === "meets"
      ? "border-green/40 bg-green/10 text-green"
      : status === "partial"
        ? "border-amber/40 bg-amber/10 text-amber"
        : status === "gap"
          ? "border-red/40 bg-red/10 text-red"
          : "border-hairstrong text-muted";
  return cx(
    "inline-flex flex-none items-center justify-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide",
    tone,
  );
}
export function scoreBig(tone?: string): string {
  return cx(
    "text-[34px] font-extrabold leading-none tracking-tight",
    tone === "green" && "text-green",
    (tone === "yellow" || tone === "amber") && "text-amber",
    tone === "red" && "text-red",
    tone === "muted" && "text-muted",
  );
}

export const stream =
  "max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-[10px] border border-hair bg-surface2 p-3.5 font-mono text-[13px] leading-normal";

export const agentChat =
  "rounded-2xl border border-hair bg-[rgba(10,11,13,0.5)] p-3.5";
export const agentChatFill =
  "flex h-full flex-col rounded-none border-0 bg-transparent p-0";
export const agentChatLog = "flex flex-col gap-3 overflow-y-auto pr-1";
export const agentChatLogFill = "min-h-0 flex-1";

export const tabs = "mb-4 mt-1 flex flex-wrap gap-1 border-b border-hair";
export function tab(active?: boolean): string {
  return cx(
    "rounded-none border-0 border-b-2 border-transparent bg-transparent px-3.5 py-2.5 text-sm font-semibold text-muted shadow-none hover:bg-white/[0.03] hover:text-ink hover:shadow-none hover:translate-y-0",
    active && "border-b-ember text-ink",
  );
}

/** Segmented control (sleek pill group) — used for the workspace tab bar. */
export const segBar =
  "mb-4 inline-flex flex-wrap gap-1 rounded-2xl border border-hair bg-surface2/60 p-1";
export function segTab(active?: boolean): string {
  return cx(
    "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-all hover:translate-y-0",
    active
      ? "border border-hairstrong bg-card-grad text-ink shadow-[0_6px_18px_-12px_rgba(0,0,0,0.9)]"
      : "border border-transparent bg-transparent text-muted shadow-none hover:bg-white/[0.05] hover:text-ink",
  );
}
/** Small cache dot shown on a tab when stored content is ready (no re-gen). */
export const cacheDot = "h-1.5 w-1.5 rounded-full bg-ember shadow-[0_0_6px_var(--color-ember)]";

export const chatScrim = "fixed inset-0 z-[60] animate-fade-in bg-black/40";
export const chatDrawer =
  "fixed top-0 right-0 z-[61] flex h-screen w-[min(460px,94vw)] flex-col animate-drawer-in border-l-[3px] border-l-ember bg-surface shadow-drawer";
export const chatDrawerHead =
  "flex flex-none items-center justify-between border-b border-hair px-4 py-3.5";
export const chatDrawerBody = "flex min-h-0 flex-1 px-4 py-3.5";
export const chatRow = "flex max-w-[92%] flex-col";
export const chatRowMine = "items-end self-end";
export const chatRowTheirs = "items-start self-start";
export const chatMeta = "mb-1 flex items-center gap-1.5";
export const chatAvatar =
  "inline-flex h-6 w-6 flex-none items-center justify-center rounded-full text-[11px] font-extrabold text-[#0a0b0d] shadow-[0_0_0_2px_var(--color-bg)]";
export const chatWho = "text-[11px] font-bold uppercase tracking-[0.04em] text-faint";
export const chatTyping = "italic text-muted";
export const chatBubble =
  "rounded-2xl border border-hair bg-surface2 px-3.5 py-2.5 text-[13px] leading-normal whitespace-pre-wrap shadow-[0_8px_24px_-18px_rgba(0,0,0,0.9)]";
export const chatBubbleMine =
  "rounded-tr-md border-ember/35 bg-ember/10";
export const chatBubbleTheirs = "rounded-tl-md";

export const collabPanel = "mt-3.5 rounded-xl border border-hair bg-surface2 p-3.5";
export const collabOverlap =
  "mt-2.5 rounded-[10px] border border-amber/35 bg-amber/[0.06] px-3 py-2.5";

export const rich =
  "[&_a]:text-gold [&_li]:my-1 [&_ol]:my-1.5 [&_ol]:pl-[22px] [&_p]:my-1.5 [&_ul]:my-1.5 [&_ul]:pl-[22px]";

export const empty = "p-10 text-center text-muted";
export const spinner = "text-[13px] text-ember";
export const selbar =
  "sticky bottom-0 mt-4 flex items-center justify-between rounded-xl border border-hairstrong bg-card-grad px-4 py-3 shadow-card";

export const toastWrap = "fixed bottom-5 right-5 z-[1000] flex flex-col gap-2.5";
export function toast(kind?: "success" | "error" | "info"): string {
  const edge =
    kind === "success"
      ? "border-l-green"
      : kind === "error"
        ? "border-l-red"
        : kind === "info"
          ? "border-l-davy"
          : "border-l-ember";
  return cx(
    "min-w-[240px] max-w-[380px] cursor-pointer rounded-xl border border-hairstrong border-l-4 bg-card-grad px-4 py-3 text-sm text-ink shadow-card animate-toast-in",
    edge,
  );
}

export const whoami = "mt-6 border-t border-hair pt-4 text-[13px] text-muted";
export const alignBanner =
  "mt-2.5 flex flex-wrap items-center gap-2.5 rounded-[10px] border border-hair bg-surface2 px-3 py-2";
