import { apiRequest } from "./api.js";
import {
  applyDataColors,
  confirmDialog,
  escapeHtml,
  formatDueDate,
  formatDuration,
  formatTimeUntil,
  isTaskOverdue,
  renderPriorityBadge,
  showToast,
} from "./dom.js";
import { finishPageLoad, refreshNotificationBadge } from "./layout.js";

const STATUS_OPTIONS = [
  { value: "PENDING", label: "To Do", dotClass: "bg-slate-400" },
  { value: "IN_PROGRESS", label: "In Progress", dotClass: "bg-amber-500" },
  { value: "COMPLETED", label: "Done", dotClass: "bg-emerald-500" },
];

function getStatusLabel(status) {
  return STATUS_OPTIONS.find((s) => s.value === status)?.label || "To Do";
}

function formatTaskType(type) {
  const map = { ASSIGNMENT: "Assignment", QUIZ: "Quiz", EXAM: "Exam", PROJECT: "Project", OTHERS: "Others" };
  return map[type] || type || "Task";
}

function getAccentColor(task, overdue) {
  if (task.Subject?.color) return task.Subject.color;
  if (overdue) return "#ef4444";
  if (task.status === "COMPLETED") return "#10b981";
  if (task.priority === 3) return "#f43f5e";
  if (task.priority === 2) return "#f59e0b";
  return "#64748b";
}

function exportTasksToCsv(tasks) {
  if (!tasks.length) {
    showToast("No tasks to export right now.", "info");
    return;
  }
  const header = ["Title", "Subject", "Type", "Priority", "Status", "Repeat", "Due Date", "Est Time", "Notes"];
  const rows = tasks.map((t) => [
    t.title,
    t.Subject?.name || "",
    formatTaskType(t.taskType),
    t.priority,
    getStatusLabel(t.status),
    t.recurrence || "NONE",
    formatDueDate(t.dueDate),
    Number(t.estimatedMinutes) > 0 ? formatDuration(t.estimatedMinutes) : "Optional",
    (t.description || "").replaceAll("\n", " "),
  ]);
  const csv = [header, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "humanon-tasks.csv";
  a.click();
  URL.revokeObjectURL(url);
  showToast("Tasks exported to CSV");
}

export function initTasksPage({
  listEl,
  countEl,
  filterForm,
  clearFiltersBtn,
  subjectSelectEl,
  quickPillsEl,
  viewSwitchEl,
  exportCsvBtn,
}) {
  if (!listEl) return { reload: async () => {} };

  let currentTasks = [];
  let activeQuickFilter = "ALL";
  let viewMode = localStorage.getItem("humanon_tasks_view") || "LIST";

  const syncViewPills = () => {
    viewSwitchEl?.querySelectorAll("[data-view]").forEach((el) => {
      el.classList.toggle("active", el.dataset.view === viewMode);
    });
  };
  syncViewPills();

  const urlParams = new URLSearchParams(window.location.search);
  if (filterForm && urlParams.get("q") && filterForm.q) filterForm.q.value = urlParams.get("q");

  async function populateSubjects() {
    if (!subjectSelectEl) return;
    try {
      const { data = [] } = await apiRequest("/subjects");
      subjectSelectEl.innerHTML =
        '<option value="">All Subjects</option>' +
        data.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
      if (urlParams.get("subjectId")) subjectSelectEl.value = urlParams.get("subjectId");
    } catch {}
  }

  function filterByQuick(tasks, filterKey) {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    const endOfWeek = new Date(startOfToday.getTime() + 7 * 24 * 60 * 60 * 1000);
    if (filterKey === "TODAY") {
      return tasks.filter((t) => t.status !== "COMPLETED" && new Date(t.dueDate) >= startOfToday && new Date(t.dueDate) <= endOfToday);
    }
    if (filterKey === "WEEK") {
      return tasks.filter((t) => t.status !== "COMPLETED" && new Date(t.dueDate) >= startOfToday && new Date(t.dueDate) <= endOfWeek);
    }
    if (filterKey === "OVERDUE") return tasks.filter((t) => isTaskOverdue(t));
    if (filterKey === "COMPLETED") return tasks.filter((t) => t.status === "COMPLETED");
    return tasks;
  }

  function applyQuickRange(tasks) {
    return filterByQuick(tasks, activeQuickFilter);
  }

  function renderTrashList(tasks) {
    listEl.className = "space-y-3";
    listEl.innerHTML = tasks.length
      ? tasks
          .map(
            (t) => `
            <div class="neu-card flex flex-wrap items-center justify-between gap-4 p-5">
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-bold opacity-80">${escapeHtml(t.title)}</span>
                  ${t.Subject ? `<span class="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" data-color="${escapeHtml(t.Subject.color)}">${escapeHtml(t.Subject.name)}</span>` : ""}
                  <span class="neu-pill px-2.5 py-0.5 text-[10px] font-bold">TRASH</span>
                </div>
                <p class="mt-1 text-xs text-slate-500">Was due ${formatDueDate(t.dueDate)}</p>
              </div>
              <div class="flex items-center gap-2">
                <button type="button" data-restore="${t.id}" class="neu-btn px-3.5 py-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">Restore</button>
                <button type="button" data-force-delete="${t.id}" class="neu-btn px-3.5 py-2 text-xs font-bold text-rose-600 dark:text-rose-400">Delete Forever</button>
              </div>
            </div>`
          )
          .join("")
      : '<div class="neu-card p-10 text-center text-sm text-slate-500">Trash is empty.</div>';
    applyDataColors(listEl);
  }

  function renderKanbanBoard(tasks) {
    listEl.className = "grid gap-5 lg:grid-cols-3";
    listEl.innerHTML = STATUS_OPTIONS.map((col) => {
      const colTasks = tasks.filter((t) => t.status === col.value);
      return `
        <div class="neu-card flex flex-col gap-3.5 p-4 transition" data-kanban-col="${col.value}">
          <div class="flex items-center justify-between border-b border-slate-300/20 px-1 pb-3">
            <div class="flex items-center gap-2.5">
              <span class="h-2.5 w-2.5 rounded-full ${col.dotClass}"></span>
              <h3 class="text-sm font-extrabold tracking-tight">${col.label}</h3>
            </div>
            <span class="neu-inset px-2.5 py-0.5 text-[11px] font-extrabold">${colTasks.length}</span>
          </div>
          <div class="space-y-3 min-h-[170px]">
            ${
              colTasks.length
                ? colTasks
                    .map((t) => {
                      const overdue = isTaskOverdue(t);
                      const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
                      const subsDone = subs.filter((s) => s.done).length;
                      const subPct = subs.length ? Math.round((subsDone / subs.length) * 100) : 0;
                      const accent = getAccentColor(t, overdue);
                      return `
                        <div draggable="true" data-drag-task="${t.id}" class="neu-card-sm relative overflow-hidden cursor-grab p-4 pt-4.5 transition active:cursor-grabbing">
                          <div class="absolute inset-x-0 top-0 h-1 opacity-85" style="background:${escapeHtml(accent)}"></div>
                          <div class="flex items-start justify-between gap-2">
                            <div class="flex items-start gap-2 min-w-0">
                              <i data-lucide="grip-vertical" class="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400"></i>
                              <button type="button" data-edit="${t.id}" class="text-left text-sm font-extrabold leading-snug hover:underline">${escapeHtml(t.title)}</button>
                            </div>
                            ${renderPriorityBadge(t.priority, { compact: true })}
                          </div>

                          <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
                            ${t.Subject ? `<span class="rounded-full px-2.5 py-0.5 text-[10px] font-semibold text-white" data-color="${escapeHtml(t.Subject.color)}">${escapeHtml(t.Subject.name)}</span>` : ""}
                            <span class="neu-pill px-2 py-0.5 text-[10px] font-bold">${escapeHtml(formatTaskType(t.taskType))}</span>
                            ${overdue ? '<span class="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">OVERDUE</span>' : ""}
                            ${t.recurrence && t.recurrence !== "NONE" ? `<span class="neu-pill px-2 py-0.5 text-[10px] font-bold">${escapeHtml(t.recurrence)}</span>` : ""}
                          </div>

                          <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] ${overdue ? "font-semibold text-rose-500" : "text-slate-500"}">
                            <span class="inline-flex items-center gap-1"><i data-lucide="calendar" class="h-3 w-3"></i>${formatDueDate(t.dueDate)}</span>
                            ${Number(t.estimatedMinutes) > 0 ? `<span class="inline-flex items-center gap-1"><i data-lucide="clock" class="h-3 w-3"></i>${formatDuration(t.estimatedMinutes)}</span>` : ""}
                          </div>

                          ${
                            subs.length
                              ? `<div class="mt-3 space-y-1">
                                   <div class="flex items-center justify-between text-[10px] font-bold text-slate-500">
                                     <span>Steps</span>
                                     <span>${subsDone}/${subs.length}</span>
                                   </div>
                                   <div class="neu-inset h-1.5 w-full overflow-hidden">
                                     <div class="neu-progress-fill h-full rounded-full" style="width: ${subPct}%"></div>
                                   </div>
                                 </div>`
                              : ""
                          }

                          <div class="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-300/20 pt-2.5">
                            <select data-status-select="${t.id}" aria-label="Move column" class="neu-input px-2.5 py-1 text-[11px] font-semibold">
                              ${STATUS_OPTIONS.map((o) => `<option value="${o.value}" ${t.status === o.value ? "selected" : ""}>${o.label}</option>`).join("")}
                            </select>
                            <div class="flex items-center gap-1.5">
                              <button type="button" data-edit="${t.id}" title="Edit task" aria-label="Edit task" class="neu-btn flex h-7 w-7 items-center justify-center rounded-lg">
                                <i data-lucide="pencil" class="h-3.5 w-3.5"></i>
                              </button>
                              <button type="button" data-delete="${t.id}" title="Delete task" aria-label="Delete task" class="neu-btn flex h-7 w-7 items-center justify-center rounded-lg text-rose-600 dark:text-rose-400">
                                <i data-lucide="trash-2" class="h-3.5 w-3.5"></i>
                              </button>
                            </div>
                          </div>
                        </div>`;
                    })
                    .join("")
                : `<div class="neu-inset flex min-h-[150px] flex-col items-center justify-center gap-1.5 border border-dashed border-slate-400/25 p-6 text-center text-xs text-slate-400">
                     <i data-lucide="inbox" class="h-4 w-4 opacity-70"></i>
                     <span>Drop a task here</span>
                   </div>`
            }
          </div>
        </div>`;
    }).join("");
    applyDataColors(listEl);
    if (window.lucide) window.lucide.createIcons();
  }

  function renderStandardList(tasks) {
    listEl.className = "space-y-3.5";
    listEl.innerHTML = tasks.length
      ? tasks
          .map((t) => {
            const done = t.status === "COMPLETED";
            const overdue = isTaskOverdue(t);
            const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
            const subsDone = subs.filter((s) => s.done).length;
            const subPct = subs.length ? Math.round((subsDone / subs.length) * 100) : 0;
            const accent = getAccentColor(t, overdue);
            const selectOptions = STATUS_OPTIONS.map(
              (opt) => `<option value="${opt.value}" ${t.status === opt.value ? "selected" : ""}>${opt.label}</option>`
            ).join("");

            return `
              <div class="neu-card relative overflow-hidden p-5 pl-6 transition">
                <div class="absolute inset-y-3 left-2 w-1 rounded-full opacity-90" style="background:${escapeHtml(accent)}"></div>
                <div class="flex flex-wrap items-start justify-between gap-4">
                  <div class="flex items-start gap-3.5 min-w-0 flex-1">
                    <button type="button" data-check-toggle="${t.id}" data-checked="${done ? "1" : "0"}"
                      title="${done ? "Mark as To Do" : "Mark task done"}" aria-label="${done ? "Mark as To Do" : "Mark task done"}"
                      class="${done ? "neu-btn-primary" : "neu-inset"} mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition">
                      ${done ? '<i data-lucide="check" class="h-3.5 w-3.5"></i>' : ""}
                    </button>

                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <button type="button" data-edit="${t.id}" class="text-left text-base font-extrabold tracking-tight hover:underline ${done ? "line-through opacity-50" : ""}">${escapeHtml(t.title)}</button>
                        ${t.Subject ? `<span class="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs" data-color="${escapeHtml(t.Subject.color)}">${escapeHtml(t.Subject.name)}</span>` : ""}
                        ${
                          overdue
                            ? '<span class="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">Overdue</span>'
                            : `<span class="neu-pill px-2.5 py-0.5 text-[11px] font-bold">${escapeHtml(getStatusLabel(t.status))}</span>`
                        }
                        ${renderPriorityBadge(t.priority)}
                        ${t.recurrence && t.recurrence !== "NONE" ? `<span class="neu-pill px-2.5 py-0.5 text-[10px] font-bold">Repeats ${escapeHtml(t.recurrence.toLowerCase())}</span>` : ""}
                      </div>

                      <div class="mt-2.5 flex flex-wrap items-center gap-2 text-xs ${overdue ? "font-semibold text-rose-500" : "text-slate-500"}">
                        <span class="neu-inset inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold">
                          <i data-lucide="tag" class="h-3 w-3"></i>${escapeHtml(formatTaskType(t.taskType))}
                        </span>
                        <span class="neu-inset inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold">
                          <i data-lucide="calendar" class="h-3 w-3"></i>Due ${formatDueDate(t.dueDate)} (${escapeHtml(formatTimeUntil(t.dueDate))})
                        </span>
                        ${
                          Number(t.estimatedMinutes) > 0
                            ? `<span class="neu-inset inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold">
                                 <i data-lucide="clock" class="h-3 w-3"></i>Est. ${formatDuration(t.estimatedMinutes)}
                               </span>`
                            : ""
                        }
                      </div>

                      ${t.description ? `<p class="mt-2.5 text-xs leading-relaxed text-slate-500">${escapeHtml(t.description)}</p>` : ""}

                      ${
                        subs.length
                          ? `<div class="neu-inset mt-3.5 space-y-2.5 p-3">
                               <div class="flex items-center justify-between gap-2">
                                 <span class="text-[11px] font-bold text-slate-500">Steps (${subsDone}/${subs.length})</span>
                                 <span class="text-[11px] font-bold text-slate-500">${subPct}%</span>
                               </div>
                               <div class="neu-inset h-1.5 w-full overflow-hidden">
                                 <div class="neu-progress-fill h-full rounded-full transition-all" style="width: ${subPct}%"></div>
                               </div>
                               <div class="grid gap-2 pt-0.5 sm:grid-cols-2">
                                 ${subs
                                   .map(
                                     (s, idx) => `
                                     <label class="neu-card-sm flex cursor-pointer items-center gap-2 px-3 py-2 text-xs">
                                       <input type="checkbox" data-card-sub="${t.id}" data-sub-idx="${idx}" ${s.done ? "checked" : ""} class="rounded" />
                                       <span class="${s.done ? "line-through opacity-50" : ""}">${escapeHtml(s.title)}</span>
                                     </label>`
                                   )
                                   .join("")}
                               </div>
                             </div>`
                          : ""
                      }
                    </div>
                  </div>

                  <div class="flex shrink-0 flex-wrap items-center gap-2">
                    <select data-status-select="${t.id}" aria-label="Change task status" class="neu-input px-3 py-2 text-xs font-semibold">${selectOptions}</select>
                    <button type="button" data-edit="${t.id}" class="neu-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold">
                      <i data-lucide="pencil" class="h-3.5 w-3.5"></i>
                      <span>Edit</span>
                    </button>
                    <button type="button" data-delete="${t.id}" class="neu-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-rose-600 dark:text-rose-400">
                      <i data-lucide="trash-2" class="h-3.5 w-3.5"></i>
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>`;
          })
          .join("")
      : `<div class="neu-card p-10 text-center">
           <p class="text-sm font-bold">No tasks match your filters.</p>
           <p class="mt-1 text-xs text-slate-500">Create a new task or adjust your filter pills above.</p>
         </div>`;
    applyDataColors(listEl);
    if (window.lucide) window.lucide.createIcons();
  }

  async function loadTasks() {
    try {
      const activeParams = new URLSearchParams();
      if (filterForm) {
        const fd = new FormData(filterForm);
        for (const [k, v] of fd.entries()) if (v) activeParams.set(k, v);
      }
      const trashParams = new URLSearchParams(activeParams);
      trashParams.set("trashed", "true");

      const [activeRes, trashRes] = await Promise.all([
        apiRequest(`/tasks?${activeParams.toString()}`),
        apiRequest(`/tasks?${trashParams.toString()}`),
      ]);
      const activeData = activeRes?.data || [];
      const trashData = trashRes?.data || [];

      const quickLabels = {
        ALL: `All (${activeData.length})`,
        TODAY: `Due Today (${filterByQuick(activeData, "TODAY").length})`,
        WEEK: `This Week (${filterByQuick(activeData, "WEEK").length})`,
        OVERDUE: `Overdue (${filterByQuick(activeData, "OVERDUE").length})`,
        COMPLETED: `Completed (${filterByQuick(activeData, "COMPLETED").length})`,
        TRASH: `Trash (${trashData.length})`,
      };
      quickPillsEl?.querySelectorAll("[data-quick]").forEach((btn) => {
        if (quickLabels[btn.dataset.quick]) btn.textContent = quickLabels[btn.dataset.quick];
      });

      currentTasks = activeQuickFilter === "TRASH" ? trashData : applyQuickRange(activeData);

      if (activeQuickFilter === "TRASH") renderTrashList(currentTasks);
      else if (viewMode === "KANBAN") renderKanbanBoard(currentTasks);
      else renderStandardList(currentTasks);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      finishPageLoad();
    }
  }

  // Drag & Drop handlers for Kanban Board
  let draggedTaskId = null;
  listEl.addEventListener("dragstart", (e) => {
    const card = e.target.closest("[data-drag-task]");
    if (!card) return;
    draggedTaskId = card.dataset.dragTask;
    e.dataTransfer.effectAllowed = "move";
    card.classList.add("opacity-60");
  });
  listEl.addEventListener("dragend", (e) => {
    const card = e.target.closest("[data-drag-task]");
    if (card) card.classList.remove("opacity-60");
    listEl.querySelectorAll("[data-kanban-col]").forEach((c) => c.classList.remove("ring-2", "ring-slate-400/50"));
  });
  listEl.addEventListener("dragover", (e) => {
    const col = e.target.closest("[data-kanban-col]");
    if (col) {
      e.preventDefault();
      col.classList.add("ring-2", "ring-slate-400/50");
    }
  });
  listEl.addEventListener("dragleave", (e) => {
    const col = e.target.closest("[data-kanban-col]");
    if (col && !col.contains(e.relatedTarget)) {
      col.classList.remove("ring-2", "ring-slate-400/50");
    }
  });
  listEl.addEventListener("drop", async (e) => {
    const col = e.target.closest("[data-kanban-col]");
    if (!col || !draggedTaskId) return;
    e.preventDefault();
    col.classList.remove("ring-2", "ring-slate-400/50");
    const newStatus = col.dataset.kanbanCol;
    const taskId = draggedTaskId;
    draggedTaskId = null;
    try {
      const res = await apiRequest(`/tasks/${taskId}`, { method: "PUT", body: JSON.stringify({ status: newStatus }) });
      showToast(res?.spawnedNext ? "Completed! Next recurring task created." : `Moved to ${getStatusLabel(newStatus)}`);
      await loadTasks();
      refreshNotificationBadge();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Card action handlers
  listEl.addEventListener("click", async (e) => {
    const checkBtn = e.target.closest("[data-check-toggle]");
    if (checkBtn) {
      const taskId = checkBtn.dataset.checkToggle;
      const isDone = checkBtn.dataset.checked === "1";
      const nextStatus = isDone ? "PENDING" : "COMPLETED";
      try {
        const res = await apiRequest(`/tasks/${taskId}`, { method: "PUT", body: JSON.stringify({ status: nextStatus }) });
        showToast(res?.spawnedNext ? "Task done! Next recurring task created." : isDone ? "Reopened task" : "Task marked done!");
        await loadTasks();
        refreshNotificationBadge();
      } catch (err) {
        showToast(err.message, "error");
      }
      return;
    }

    const editBtn = e.target.closest("[data-edit]");
    if (editBtn) {
      const task = currentTasks.find((t) => String(t.id) === String(editBtn.dataset.edit));
      if (task && window.openTaskModal) window.openTaskModal(task);
      return;
    }

    const deleteBtn = e.target.closest("[data-delete]");
    if (deleteBtn) {
      const ok = await confirmDialog({
        title: "Move to Trash?",
        message: "You can restore this task later from the Trash tab.",
        confirmText: "Move to Trash",
        danger: true,
      });
      if (!ok) return;
      try {
        await apiRequest(`/tasks/${deleteBtn.dataset.delete}`, { method: "DELETE" });
        showToast("Moved to Trash");
        await loadTasks();
        refreshNotificationBadge();
      } catch (err) {
        showToast(err.message, "error");
      }
      return;
    }

    const restoreBtn = e.target.closest("[data-restore]");
    if (restoreBtn) {
      try {
        await apiRequest(`/tasks/${restoreBtn.dataset.restore}/restore`, { method: "POST" });
        showToast("Task restored!");
        await loadTasks();
        refreshNotificationBadge();
      } catch (err) {
        showToast(err.message, "error");
      }
      return;
    }

    const forceDeleteBtn = e.target.closest("[data-force-delete]");
    if (forceDeleteBtn) {
      const ok = await confirmDialog({
        title: "Delete Forever?",
        message: "This permanently removes the task and cannot be undone.",
        confirmText: "Delete Forever",
        danger: true,
      });
      if (!ok) return;
      try {
        await apiRequest(`/tasks/${forceDeleteBtn.dataset.forceDelete}?force=true`, { method: "DELETE" });
        showToast("Task permanently deleted");
        await loadTasks();
      } catch (err) {
        showToast(err.message, "error");
      }
    }
  });

  listEl.addEventListener("change", async (e) => {
    const statusSel = e.target.closest("[data-status-select]");
    if (statusSel) {
      try {
        const res = await apiRequest(`/tasks/${statusSel.dataset.statusSelect}`, {
          method: "PUT",
          body: JSON.stringify({ status: statusSel.value }),
        });
        showToast(res?.spawnedNext ? "Task done! Next recurring task created." : "Status updated");
        await loadTasks();
        refreshNotificationBadge();
      } catch (err) {
        showToast(err.message, "error");
      }
      return;
    }

    const subCheck = e.target.closest("[data-card-sub]");
    if (subCheck) {
      const task = currentTasks.find((t) => String(t.id) === String(subCheck.dataset.cardSub));
      if (!task) return;
      const subs = (task.subtasks || []).map((s, idx) =>
        idx === Number(subCheck.dataset.subIdx) ? { ...s, done: subCheck.checked } : s
      );
      const anyChecked = subs.some((s) => Boolean(s.done));
      const allChecked = subs.length > 0 && subs.every((s) => Boolean(s.done));
      const nextStatus = allChecked ? "COMPLETED" : anyChecked ? "IN_PROGRESS" : "PENDING";
      const payload = { subtasks: subs };
      if (subs.length > 0 && nextStatus !== task.status) {
        payload.status = nextStatus;
      }
      try {
        const res = await apiRequest(`/tasks/${task.id}`, { method: "PUT", body: JSON.stringify(payload) });
        if (payload.status) {
          showToast(
            res?.spawnedNext
              ? "Task done! Next recurring task created."
              : `Status updated to ${getStatusLabel(payload.status)}`
          );
        }
        await loadTasks();
        refreshNotificationBadge();
      } catch (err) {
        showToast(err.message, "error");
      }
    }
  });

  quickPillsEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quick]");
    if (!btn) return;
    activeQuickFilter = btn.dataset.quick;
    quickPillsEl.querySelectorAll("[data-quick]").forEach((el) => el.classList.toggle("active", el === btn));
    loadTasks();
  });

  viewSwitchEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    viewMode = btn.dataset.view;
    localStorage.setItem("humanon_tasks_view", viewMode);
    syncViewPills();
    if (activeQuickFilter === "TRASH") renderTrashList(currentTasks);
    else if (viewMode === "KANBAN") renderKanbanBoard(currentTasks);
    else renderStandardList(currentTasks);
  });

  clearFiltersBtn?.addEventListener("click", () => {
    if (!filterForm) return;
    filterForm.reset();
    activeQuickFilter = "ALL";
    quickPillsEl?.querySelectorAll("[data-quick]").forEach((el) => {
      el.classList.toggle("active", el.dataset.quick === "ALL");
    });
    loadTasks();
  });

  exportCsvBtn?.addEventListener("click", () => exportTasksToCsv(currentTasks));

  let searchTimer;
  filterForm?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadTasks, 220);
  });
  filterForm?.addEventListener("change", loadTasks);
  filterForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    loadTasks();
  });

  populateSubjects().then(loadTasks);
  return { reload: loadTasks };
}