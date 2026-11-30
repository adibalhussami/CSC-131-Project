import { db } from "@/lib/db";
import { assigneeName, dueLabel, isOverdue, shortDay, startOfToday, taskInclude } from "@/lib/tasks";
import "./tasks.css";

// Dashboard card: open/overdue counts and the next few tasks due.
export default async function TaskSummary() {
  const today = startOfToday();
  const [open, overdue, next] = await Promise.all([
    db.task.count({ where: { done: false } }),
    db.task.count({ where: { done: false, dueDate: { lt: today } } }),
    db.task.findMany({
      where: { done: false, dueDate: { not: null } },
      include: taskInclude,
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      take: 3,
    }),
  ]);

  return (
    <div className="task-summary">
      <p className="task-summary-counts">
        <a href="/tasks"><b>{open}</b> open task{open === 1 ? "" : "s"}</a>
        {overdue > 0 && <>, <span className="task-summary-overdue">{overdue} overdue</span></>}
      </p>
      {next.length > 0 ? (
        <ul className="task-summary-list">
          {next.map(t => (
            <li key={t.id} className={isOverdue(t, today) ? "task-overdue" : undefined}>
              <span className="task-summary-due" title={shortDay(t.dueDate!)}>{dueLabel(t.dueDate!, today).replace(/^Due /, "")}</span>
              <span className="task-summary-title">{t.title}</span>
              {(t.building || t.assignee) && (
                <small>{[t.building, t.assignee && assigneeName(t.assignee)].filter(Boolean).join(" · ")}</small>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="task-summary-empty">Nothing with a due date.</p>}
    </div>
  );
}
