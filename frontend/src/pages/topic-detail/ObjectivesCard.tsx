import { card, kv, tagCls } from "../../ui";
import type { TopicDetailState } from "./useTopicDetail";

export default function ObjectivesCard({ d }: { d: TopicDetailState }) {
  const obj = d.agents?.objectives;
  if (!obj) return null;
  const objectives = obj.objectives || [];
  return (
    <div className={card} style={{ margin: 0 }}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="m-0 text-[15px] font-bold text-ink">Objectives</h3>
          {objectives.length > 0 && (
            <span className="rounded-full border border-hairstrong px-2 py-px text-[11px] font-bold text-muted">
              {objectives.length}
            </span>
          )}
        </div>
        <span className={tagCls}>Scout · shared</span>
      </div>

      {obj.summary && (
        <p className="mb-3.5 mt-0 text-[13.5px] leading-relaxed text-muted">{obj.summary}</p>
      )}

      {/* Each objective is its own scannable card */}
      <div className="grid gap-3 md:grid-cols-2">
        {objectives.map((o, i) => (
          <div
            key={i}
            className="flex flex-col rounded-xl border border-hair bg-surface2/50 p-3.5 transition-colors hover:border-hairstrong"
          >
            <div className="flex items-start gap-2.5">
              <span className="mt-px inline-flex h-6 w-6 flex-none items-center justify-center rounded-full bg-ember/15 text-[12px] font-bold text-ember">
                {i + 1}
              </span>
              <strong className="text-[13.5px] font-semibold leading-snug text-ink">
                {o.title}
              </strong>
            </div>
            {o.detail && (
              <p className="mb-0 mt-2 text-[13px] leading-relaxed text-muted">{o.detail}</p>
            )}
            {o.evidence && (
              <div className="mt-auto pt-2.5">
                <div className="border-l-2 border-hairstrong pl-2.5 text-[12px] italic leading-relaxed text-faint">
                  {o.evidence}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {!!(obj.deliverables || []).length && (
        <div className="mt-4">
          <div className={kv}>Deliverables</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {(obj.deliverables || []).map((x, i) => (
              <span key={i} className={tagCls}>
                {x}
              </span>
            ))}
          </div>
        </div>
      )}

      {!!(obj.constraints || []).length && (
        <div className="mt-4">
          <div className={kv}>Constraints</div>
          <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-[18px]">
            {(obj.constraints || []).map((c, i) => (
              <li key={i} className="text-[13px] leading-relaxed text-ink">
                {c}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
