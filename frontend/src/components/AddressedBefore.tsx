import { useState } from "react";
import { btn, cx, pill, spinner, textMeta } from "../ui";
import Markdown from "./Markdown";
import { PastProposalsApi, type PastMatch } from "../api";
import { useToast } from "../toast";

// Token-cheap "have we said this before?" lookup. Embeds the query and does an
// in-process cosine scan of the company's indexed proposals — never a chat call.
// `onInsert` turns the Copy button into "Insert into answer" for draft contexts.
export default function AddressedBefore({
  query,
  topicId,
  onInsert,
  label = "Addressed before?",
}: {
  query: string;
  topicId?: string;
  onInsert?: (text: string) => void;
  label?: string;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<PastMatch[] | null>(null);
  const [indexed, setIndexed] = useState<number | null>(null);

  async function run() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (res) return; // cached from last lookup
    setBusy(true);
    try {
      const r = await PastProposalsApi.match(query, topicId, 3);
      setRes(r.results);
      setIndexed(r.indexed);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e?.message || "Lookup failed", "error");
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  function citation(m: PastMatch): string {
    const src =
      `"${m.title}"` +
      (m.topic_code ? ` (${m.topic_code})` : "") +
      (m.heading ? `, \u00a7${m.heading}` : "");
    return `> From ${src}:\n> ${m.excerpt.replace(/\n+/g, "\n> ")}\n`;
  }

  return (
    <div className="mt-1.5">
      <button type="button" className={btn({ variant: "ghost", size: "sm" })} onClick={run}>
        {open ? "Hide" : label}
      </button>
      {open && (
        <div className="mt-2 rounded-xl border border-hair bg-surface2/50 p-3">
          {busy && <div className={spinner}>Searching past proposals…</div>}
          {!busy && res && res.length === 0 && (
            <div className={textMeta}>
              {indexed
                ? "No matching passage found in your past proposals."
                : "No past proposals indexed yet — add some in Proposals → Reference library."}
            </div>
          )}
          {!busy &&
            res &&
            res.map((m, i) => (
              <div
                key={i}
                className={cx("rounded-lg border border-hair bg-bg/40 p-2.5", i > 0 && "mt-2")}
              >
                <div className="flex items-center gap-2">
                  <span className="text-[12.5px] font-bold text-ink">{m.title}</span>
                  {m.topic_code && <span className={pill("davy")}>{m.topic_code}</span>}
                  {m.heading && (
                    <span className={cx(textMeta, "truncate")}>{"\u00a7 " + m.heading}</span>
                  )}
                  <span className={cx(textMeta, "ml-auto whitespace-nowrap")}>
                    {Math.round(m.score * 100)}% match
                  </span>
                </div>
                <div className="mt-1.5 border-l-2 border-ember/40 pl-2.5">
                  <Markdown>{m.excerpt}</Markdown>
                </div>
                <div className="mt-2 flex gap-2">
                  {onInsert ? (
                    <button
                      type="button"
                      className={btn({ variant: "primary", size: "sm" })}
                      onClick={() => {
                        onInsert(citation(m));
                        toast("Inserted reference");
                      }}
                    >
                      Insert into answer
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={btn({ variant: "ghost", size: "sm" })}
                      onClick={() => {
                        void navigator.clipboard?.writeText(citation(m));
                        toast("Copied reference");
                      }}
                    >
                      Copy
                    </button>
                  )}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
