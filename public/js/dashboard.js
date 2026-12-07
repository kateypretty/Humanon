import { apiRequest } from "./api.js";
import { applyDataColors, escapeHtml, formatDueDate, formatDuration, formatTimeUntil, isTaskOverdue, renderPriorityBadge, showToast } from "./dom.js";
import { finishPageLoad, refreshNotificationBadge } from "./layout.js";

function getAccentColor(task, overdue) {
  if (task.Subject?.color) return task.Subject.color;
  if (overdue) return "#ef4444";
  if (task.priority === 3) return "#f43f5e";
  if (task.priority === 2) return "#f59e0b";
  return "#64748b";
}

function formatTaskType(type) {
  const map = { ASSIGNMENT: "Assignment", QUIZ: "Quiz", EXAM: "Exam", PROJECT: "Project" };
  return map[type] || type || "Task";
}

export async function loadDashboard() {
  const upcomingEl = document.getElementById("upcoming-list");
  const suggestionsEl = document.getElementById("smart-suggestions");
  const subjectsEl = document.getElementById("dashboard-subjects");

  try {
    const [{ data: tasks = [] }, { data: subjects = [] }] = await Promise.all([
      apiRequest("/tasks"),
      apiRequest("/subjects"),
    ]);

    window.__dashboardTaskMap = new Map(tasks.map((t) => [String(t.id), t]));
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === "COMPLETED").length;
    const overdue = tasks.filter((t) => isTaskOverdue(t)).length;
    const active = tasks.filter((t) => t.status !== "COMPLETED");
    const pending = active.length;
    const pct = total ? Math.round((completed / total) * 100) : 0;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    const endOfWeek = new Date(startOfToday.getTime() + 7 * 24 * 60 * 60 * 1000);
    const dueToday = active.filter((t) => new Date(t.dueDate) >= startOfToday && new Date(t.dueDate) <= endOfToday).length;
    const dueWeek = active.filter((t) => new Date(t.dueDate) >= startOfToday && new Date(t.dueDate) <= endOfWeek).length;
    const totalStudyMins = active.reduce((sum, t) => sum + (Number(t.estimatedMinutes) || 0), 0);

    document.getElementById("stat-total").textContent = String(total);
    document.getElementById("stat-pending").textContent = String(pending);
    document.getElementById("stat-overdue").textContent = String(overdue);
    document.getElementById("stat-completed").textContent = String(completed);

    document.getElementById("workload-today").textContent = `${dueToday} due today`;
    document.getElementById("workload-week").textContent = `${dueWeek} this week`;
    const estEl = document.getElementById("workload-est");
    if (estEl) estEl.textContent = `${formatDuration(totalStudyMins)} study load`;
    document.getElementById("completion-pct").textContent = `${pct}%`;
    document.getElementById("completion-bar").style.width = `${pct}%`;

    // Render quick classes strip
    if (subjectsEl) {
      subjectsEl.innerHTML = subjects.length
        ? subjects
            .slice(0, 6)
            .map((s) => `
              <a href="/subjects.html" class="neu-card-sm flex items-center justify-between gap-3 p-3.5 transition hover:translate-y-[-1px]">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="h-3 w-3 shrink-0 rounded-full" data-color="${escapeHtml(s.color)}"></span>
                  <div class="min-w-0">
                    <p class="truncate text-xs font-extrabold">${escapeHtml(s.name)}${s.code ? ` (${escapeHtml(s.code)})` : ""}</p>
                    <p class="truncate text-[11px] text-slate-500">${escapeHtml(s.schedule || s.instructor || "View tasks")}</p>
                  </div>
                </div>
                <span class="neu-pill shrink-0 px-2 py-0.5 text-[10px] font-bold">${Number(s.pendingTasks) || 0} active</span>
              </a>`)
            .join("")
        : '<p class="text-xs text-slate-500 sm:col-span-3">No subjects added yet. Add your classes in <a href="/subjects.html" class="font-bold underline">Subjects</a>.</p>';
      applyDataColors(subjectsEl);
    }

    const suggested = [...active]
      .sort((a, b) => {
        const urgencyA = new Date(a.dueDate).getTime() - a.priority * 12 * 3600 * 1000;
        const urgencyB = new Date(b.dueDate).getTime() - b.priority * 12 * 3600 * 1000;
        return urgencyA - urgencyB;
      })
      .slice(0, 4);

    if (suggestionsEl) {
      suggestionsEl.innerHTML = suggested.length
        ? suggested
            .map((t) => {
              const over = isTaskOverdue(t);
              const accent = getAccentColor(t, over);
              return `
                <div class="neu-card-sm relative overflow-hidden p-3.5 pl-4.5 transition hover:translate-y-[-1px]">
                  <div class="absolute inset-y-2.5 left-1.5 w-1 rounded-full opacity-90" style="background:${escapeHtml(accent)}"></div>
                  <div class="flex items-start justify-between gap-2">
                    <button type="button" data-open-task="${t.id}" class="text-left text-sm font-extrabold hover:underline">
                      ${escapeHtml(t.title)}
                    </button>
                    ${renderPriorityBadge(t.priority, { compact: true })}
                  </div>
                  <div class="mt-2 flex items-center justify-between gap-2">
                    <p class="text-[11px] ${over ? "font-semibold text-rose-500" : "text-slate-500"}">
                      ${escapeHtml(formatTimeUntil(t.dueDate))} • ${formatDuration(t.estimatedMinutes)}
                    </p>
                    <a href="/focus.html?taskId=${t.id}" class="neu-pill inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold hover:opacity-80">
                      <i data-lucide="timer" class="h-3 w-3"></i>
                      <span>Focus</span>
                    </a>
                  </div>
                </div>`;
            })
            .join("")
        : '<p class="text-xs text-slate-500">No active tasks right now. Click "+ New Task" to add one.</p>';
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
              const accent = getAccentColor(t, over);
              return `
                <div class="neu-card-sm relative overflow-hidden flex flex-wrap items-center justify-between gap-3 p-4 pl-5">
                  <div class="absolute inset-y-2.5 left-1.5 w-1 rounded-full opacity-90" style="background:${escapeHtml(accent)}"></div>
                  <div class="flex items-start gap-3 min-w-0 flex-1">
                    <button type="button" data-quick-toggle="${t.id}" title="Mark completed" aria-label="Mark completed"
                      class="neu-inset mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition hover:opacity-80">
                    </button>
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <button type="button" data-open-task="${t.id}" class="text-left text-sm font-extrabold hover:underline">
                          ${escapeHtml(t.title)}
                        </button>
                        ${t.Subject ? `<span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white" data-color="${escapeHtml(t.Subject.color)}">${escapeHtml(t.Subject.name)}</span>` : ""}
                        ${over ? '<span class="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">OVERDUE</span>' : ""}
                      </div>
                      <p class="mt-1 text-xs text-slate-500">
                        ${escapeHtml(formatTaskType(t.taskType))} • Due ${formatDueDate(t.dueDate)} • ${formatDuration(t.estimatedMinutes)}${subs.length ? ` • ${subsDone}/${subs.length} steps` : ""}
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

    if (window.lucide) window.lucide.createIcons();

    const bindRoot = (rootEl) => {
      if (!rootEl || rootEl.dataset.bound === "true") return;
      rootEl.dataset.bound = "true";
      rootEl.addEventListener("click", async (e) => {
        const toggleBtn = e.target.closest("[data-quick-toggle]");
        if (toggleBtn) {
          toggleBtn.disabled = true;
          try {
            await apiRequest(`/tasks/${toggleBtn.dataset.quickToggle}/toggle`, { method: "PATCH" });
            showToast("Task marked as completed!");
            refreshNotificationBadge();
            await loadDashboard();
          } catch (err) {
            showToast(err.message, "error");
            toggleBtn.disabled = false;
          }
          return;
        }
        const btn = e.target.closest("[data-open-task]");
        if (btn && window.openTaskModal) {
          const task = window.__dashboardTaskMap?.get(btn.dataset.openTask);
          if (task) window.openTaskModal(task);
        }
      });
    };

    bindRoot(suggestionsEl);
    bindRoot(upcomingEl);
  } catch (err) {
    if (upcomingEl) upcomingEl.innerHTML = `<p class="text-sm text-rose-500">Failed to load dashboard: ${escapeHtml(err.message)}</p>`;
  } finally {
    finishPageLoad();
  }
}