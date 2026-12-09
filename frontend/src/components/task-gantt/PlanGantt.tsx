import { cx, row, spread, textMeta } from "../../ui";
import type { TaskPlan, TaskPlanTask } from "../../api";
import { ownerColor } from "./helpers";

export default function PlanGantt({ plan }: { plan: TaskPlan }) {
  const phases = plan.phases?.length
    ? plan.phases
    : [{ key: "phase1", label: "Phase I", duration_weeks: 26 }];
  return (
    <div style={{ marginTop: 12 }}>
      {phases.map((ph) => {
        const tasks = (plan.tasks || []).filter((t) => t.phase === ph.key);
        if (!tasks.length) return null;
        const maxEnd = tasks.reduce(
          (m, t) => Math.max(m, (t.start_week || 0) + (t.duration_weeks || 0)),
          ph.duration_weeks || 0
        );
        const weekTicks = Array.from({ length: Math.ceil(maxEnd / 4) + 1 }, (_, i) => i * 4);
        return (
          <div key={ph.key} style={{ marginBottom: 18 }}>
            <div className={cx(row, spread)} style={{ marginBottom: 6 }}>
              <strong style={{ fontSize: 14 }}>{ph.label}</strong>
              <span className={textMeta} style={{ fontSize: 12 }}>
                {tasks.length} task{tasks.length === 1 ? "" : "s"} · ~{maxEnd} weeks
              </span>
            </div>
            {/* week axis */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "200px 1fr",
                gap: 8,
                marginBottom: 4,
              }}
            >
              <div />
              <div style={{ position: "relative", height: 16 }}>
                {weekTicks.map((w) => (
                  <div
                    key={w}
                    className={textMeta}
                    style={{
                      position: "absolute",
                      left: `${(w / maxEnd) * 100}%`,
                      transform: "translateX(-50%)",
                      fontSize: 10,
                    }}
                  >
                    w{w}
                  </div>
                ))}
              </div>
            </div>
            {tasks.map((t) => (
              <GanttRow key={t.id} task={t} maxEnd={maxEnd} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function GanttRow({ task, maxEnd }: { task: TaskPlanTask; maxEnd: number }) {
  const leftPct = ((task.start_week || 0) / maxEnd) * 100;
  const widthPct = ((task.duration_weeks || 1) / maxEnd) * 100;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "200px 1fr",
        gap: 8,
        alignItems: "center",
        padding: "4px 0",
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: 12.5,
            fontWeight: 600,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
          title={task.title}
        >
          <span className={textMeta} style={{ marginRight: 4 }}>{task.id}</span>
          {task.title}
        </div>
        <div className={textMeta} style={{ fontSize: 11 }}>
          {task.owner_role || "—"}
          {task.requirements && task.requirements.length > 0 && (
            <> · {task.requirements.join(", ")}</>
          )}
        </div>
      </div>
      <div
        style={{
          position: "relative",
          height: 22,
          background: "var(--panel-2)",
          borderRadius: 4,
        }}
      >
        <div
          title={`${task.title}\n${task.deliverable || ""}\nwk ${task.start_week} → ${
            task.start_week + task.duration_weeks
          }${task.depends_on?.length ? "\ndeps: " + task.depends_on.join(", ") : ""}`}
          style={{
            position: "absolute",
            top: 3,
            bottom: 3,
            left: `${leftPct}%`,
            width: `${Math.max(widthPct, 1.5)}%`,
            background: ownerColor(task.owner_role),
            borderRadius: 3,
            display: "flex",
            alignItems: "center",
            paddingLeft: 6,
            color: "#0e0a06",
            fontSize: 11,
            fontWeight: 700,
            overflow: "hidden",
          }}
        >
          {task.duration_weeks}w
        </div>
        {(task.depends_on || []).length > 0 && (
          <div
            className={textMeta}
            style={{
              position: "absolute",
              left: `${leftPct}%`,
              top: -2,
              transform: "translateX(-100%)",
              fontSize: 10,
            }}
          >
            ↖
          </div>
        )}
      </div>
    </div>
  );
}
