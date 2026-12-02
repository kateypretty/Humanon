import { apiRequest } from "./api.js";
import { applyDataColors, escapeHtml, formatDueDate, formatTimeUntil, isTaskOverdue, renderPriorityBadge, showToast } from "./dom.js";
import { refreshNotificationBadge } from "./layout.js";

function calculateStudyScore(task) {
  const hoursLeft = (new Date(task.dueDate).getTime() - Date.now()) / (1000 * 60 * 60);
  let urgencyScore = 0;
  if (hoursLeft < 0) urgencyScore = 100;
  else if (hoursLeft <= 24) urgencyScore = 75;
  else if (hoursLeft <= 48) urgencyScore = 50;
  else if (hoursLeft <= 168) urgencyScore = 25;

  const priorityScore = (Number(task.priority) || 2) * 20;
  const durationBonus = Number(task.estimatedMinutes) <= 45 ? 10 : 0;
  return urgencyScore + priorityScore + durationBonus;
}

export async function loadDashboard() {
  const suggestionsEl = document.getElementById("smart-suggestions");
  const upcomingEl = document.getElementById("upcoming-tasks");
  if (upcomingEl) upcomingEl.innerHTML = '<div class="neu-inset p-4 text-xs text-slate-500">Loading tasks...</div>';

  try {
    const res = await apiRequest("/tasks");
    const tasks = Array.isArray(res) ? res : res?.data || [];
    const now = new Date();
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    const endOfWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const completed = tasks.filter((t) => t.status === "COMPLETED");
    const active = tasks.filter((t) => t.status !== "COMPLETED");
    const overdue = active.filter((t) => isTaskOverdue(t));
    const dueToday = active.filter((t) => new Date(t.dueDate) <= endOfToday);
    const dueWeek = active.filter((t) => new Date(t.dueDate) <= endOfWeek);
    const completionPct = tasks.length ? Math.round((completed.length / tasks.length) * 100) : 0;

    const setText = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };

    setText("stat-total", tasks.length);
    setText("stat-pending", active.length);
    setText("stat-overdue", overdue.length);
    setText("stat-completed", completed.length);
    setText("workload-today", `${dueToday.length} due today`);
    setText("workload-week", `${dueWeek.length} this week`);
    setText("completion-pct", `${completionPct}%`);

    const barEl = document.getElementById("completion-bar");
    if (barEl) barEl.style.width = `${completionPct}%`;

    const suggested = [...active]
      .sort((a, b) => calculateStudyScore(b) - calculateStudyScore(a) || new Date(a.dueDate) - new Date(b.dueDate))
      .slice(0, 3);

    window.__dashboardTaskMap = new Map(tasks.map((t) => [String(t.id), t]));

    if (suggestionsEl) {
      suggestionsEl.innerHTML = suggested.length
        ? suggested
            .map((t) => {
              const over = isTaskOverdue(t);
              return `
                <div class="neu-card-sm p-4 transition hover:translate-y-[-1px]">
                  <div class="flex items-start justify-between gap-2">
                    <button type="button" data-open-task="${t.id}" class="text-left text-sm font-bold hover:underline">
                      ${escapeHtml(t.title)}
                    </button>
                    ${renderPriorityBadge(t.priority, { compact: true })}
                  </div>
                  <p class="mt-1.5 text-xs ${over ? "font-semibold text-rose-500" : "text-slate-500"}">
                    ${escapeHtml(formatTimeUntil(t.dueDate))} • ${t.estimatedMinutes} mins
                  </p>
                </div>`;
            })
            .join("")
        : '<p class="text-xs text-slate-500">All caught up! Add a task using "+ New Task".</p>';
    }

    const sortedActive = [...active].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    if (upcomingEl) {
      upcomingEl.innerHTML = sortedActive.length
        ? sortedActive
            .slice(0, 6)
            .map((t) => {
              const over = isTaskOverdue(t);
              const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
              const subsDone = subs.filter((s) => s.done).length;
              return `
                <div class="neu-card-sm flex flex-wrap items-center justify-between gap-3 p-4">
                  <div class="flex items-start gap-3 min-w-0">
                    <input type="checkbox" data-quick-toggle="${t.id}" title="Mark completed" class="mt-1 h-4 w-4 cursor-pointer rounded" />
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <button type="button" data-open-task="${t.id}" class="text-left text-sm font-bold hover:underline">
                          ${escapeHtml(t.title)}
                        </button>
                        ${t.Subject ? `<span class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white" data-color="${escapeHtml(t.Subject.color)}">${escapeHtml(t.Subject.name)}</span>` : ""}
                        ${over ? '<span class="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">OVERDUE</span>' : ""}
                      </div>
                      <p class="mt-1 text-xs text-slate-500">
                        ${escapeHtml(t.taskType)} • Due ${formatDueDate(t.dueDate)}${subs.length ? ` • ${subsDone}/${subs.length} steps` : ""}
                      </p>
                    </div>
                  </div>
                  ${renderPriorityBadge(t.priority, { compact: true })}
                </div>`;
            })
            .join("")
        : '<p class="text-sm text-slate-500">No upcoming deadlines.</p>';
      applyDataColors(upcomingEl);
    }

    const bindRoot = (rootEl) => {
      if (!rootEl || rootEl.dataset.bound === "true") return;
      rootEl.dataset.bound = "true";
      rootEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-open-task]");
        if (btn && window.openTaskModal) {
          const task = window.__dashboardTaskMap?.get(btn.dataset.openTask);
          if (task) window.openTaskModal(task);
        }
      });
      rootEl.addEventListener("change", async (e) => {
        const cb = e.target.closest("[data-quick-toggle]");
        if (!cb) return;
        cb.disabled = true;
        try {
          await apiRequest(`/tasks/${cb.dataset.quickToggle}/toggle`, { method: "PATCH" });
          showToast("Task marked as completed!");
          refreshNotificationBadge();
          await loadDashboard();
        } catch (err) {
          showToast(err.message, "error");
          cb.disabled = false;
        }
      });
    };

    bindRoot(suggestionsEl);
    bindRoot(upcomingEl);
  } catch (err) {
    if (upcomingEl) upcomingEl.innerHTML = `<p class="text-sm text-rose-500">Failed to load dashboard: ${escapeHtml(err.message)}</p>`;
  }
}