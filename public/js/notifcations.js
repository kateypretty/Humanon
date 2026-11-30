import { apiRequest } from "./api.js";
import { escapeHtml, formatDueDate } from "./dom.js";

export async function loadNotifications(containerEl) {
  const { data: tasks = [] } = await apiRequest("/tasks");
  const now = new Date();
  const soon = new Date(now.getTime() + 48 * 60 * 60 * 1000);

  const alerts = tasks
    .filter((t) => t.status !== "COMPLETED" && new Date(t.dueDate) <= soon)
    .map((t) => {
      const isOverdue = new Date(t.dueDate) < now;
      return {
        title: isOverdue ? `Overdue: ${t.title}` : `Upcoming Deadline: ${t.title}`,
        meta: `${t.taskType} • Due ${formatDueDate(t.dueDate)}`,
        badge: isOverdue ? "OVERDUE" : "DUE SOON",
        badgeClass: isOverdue
          ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
          : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
      };
    });

  containerEl.innerHTML = alerts.length
    ? alerts
        .map(
          (a) => `
          <div class="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <p class="font-semibold text-sm">${escapeHtml(a.title)}</p>
              <p class="mt-0.5 text-xs text-slate-500">${escapeHtml(a.meta)}</p>
            </div>
            <span class="rounded-lg px-2.5 py-1 text-xs font-semibold ${a.badgeClass}">${a.badge}</span>
          </div>`
        )
        .join("")
    : `<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
        No urgent reminders right now.
      </div>`;
}