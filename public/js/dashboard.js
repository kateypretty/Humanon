import { apiRequest } from "./api.js";
import { escapeHtml, formatDueDate, applyDataColors, renderPriorityBadge } from "./dom.js";

export async function loadDashboard() {
  const res = await apiRequest("/tasks");
  const tasks = Array.isArray(res) ? res : res?.data || [];
  const now = new Date();

  const completed = tasks.filter((t) => t.status === "COMPLETED");
  const active = tasks.filter((t) => t.status !== "COMPLETED");
  const overdue = active.filter((t) => t.dueDate && new Date(t.dueDate) < now);

  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };

  setText("stat-total", tasks.length);
  setText("stat-pending", active.length);
  setText("stat-overdue", overdue.length);
  setText("stat-completed", completed.length);

  const suggested = [...active]
    .sort((a, b) => Number(b.priority || 2) - Number(a.priority || 2) || new Date(a.dueDate) - new Date(b.dueDate))
    .slice(0, 3);

  const suggestionsEl = document.getElementById("smart-suggestions");
  if (suggestionsEl) {
    suggestionsEl.innerHTML = suggested.length
      ? suggested
          .map(
            (t) => `
            <div class="rounded-xl bg-white p-3 shadow-2xs dark:bg-slate-900">
              <div class="flex items-center justify-between gap-2">
                <p class="font-semibold text-slate-900 dark:text-white">${escapeHtml(t.title)}</p>
                ${renderPriorityBadge(t.priority, { compact: true })}
              </div>
              <p class="mt-1 text-xs text-slate-500">${t.estimatedMinutes} mins • Due ${formatDueDate(t.dueDate)}</p>
            </div>`
          )
          .join("")
      : `<p class="text-xs text-slate-500">All caught up! Add a task using "+ New Task".</p>`;
  }

  const upcomingEl = document.getElementById("upcoming-tasks");
  if (upcomingEl) {
    upcomingEl.innerHTML = active.length
      ? active
          .slice(0, 6)
          .map(
            (t) => `
            <div class="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-semibold text-sm">${escapeHtml(t.title)}</span>
                  ${
                    t.Subject
                      ? `<span class="rounded-full px-2 py-0.5 text-[11px] font-medium text-white" data-color="${escapeHtml(t.Subject.color)}">${escapeHtml(t.Subject.name)}</span>`
                      : ""
                  }
                </div>
                <p class="mt-0.5 text-xs text-slate-500">${escapeHtml(t.taskType)} • Due ${formatDueDate(t.dueDate)}</p>
              </div>
              ${renderPriorityBadge(t.priority, { compact: true })}
            </div>`
          )
          .join("")
      : `<p class="text-sm text-slate-500">No upcoming deadlines.</p>`;

    applyDataColors(upcomingEl);
  }
}