import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cx } from "../ui";

// Anthracite-themed prose. react-markdown v9 does not render raw HTML, so this
// is safe for model-generated proposal text.
const prose = cx(
  "text-[13.5px] leading-relaxed text-ink break-words",
  "[&>:first-child]:mt-0 [&>:last-child]:mb-0",
  "[&_h1]:mb-2 [&_h1]:mt-4 [&_h1]:text-[20px] [&_h1]:font-extrabold [&_h1]:tracking-tight",
  "[&_h2]:mb-1.5 [&_h2]:mt-4 [&_h2]:text-[16px] [&_h2]:font-bold",
  "[&_h3]:mb-1 [&_h3]:mt-3 [&_h3]:text-[14px] [&_h3]:font-bold",
  "[&_h4]:mb-1 [&_h4]:mt-2.5 [&_h4]:text-[12px] [&_h4]:font-bold [&_h4]:uppercase [&_h4]:tracking-wide [&_h4]:text-faint",
  "[&_p]:my-2",
  "[&_a]:text-gold hover:[&_a]:text-ember",
  "[&_strong]:font-bold [&_strong]:text-ink",
  "[&_em]:italic",
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_li]:marker:text-faint",
  "[&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-ember/50 [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-muted",
  "[&_code]:rounded [&_code]:bg-surface2 [&_code]:px-1 [&_code]:py-px [&_code]:font-mono [&_code]:text-[12px] [&_code]:text-gold",
  "[&_pre]:my-2 [&_pre]:overflow-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-hair [&_pre]:bg-surface2 [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-ink",
  "[&_hr]:my-4 [&_hr]:border-hair",
  "[&_table]:my-2 [&_table]:w-full [&_table]:border-collapse",
  "[&_th]:border [&_th]:border-hair [&_th]:bg-surface2 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:text-[11.5px] [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-faint",
  "[&_td]:border [&_td]:border-hair [&_td]:px-2 [&_td]:py-1 [&_td]:align-top",
);

export default function Markdown({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <div className={cx(prose, className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children || ""}</ReactMarkdown>
    </div>
  );
}
