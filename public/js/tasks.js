import { apiRequest } from "./api.js";
import { applyDataColors, escapeHtml, formatDueDate, formatTimeUntil, isTaskOverdue, renderPriorityBadge, showToast } from "./dom.js";
import { refreshNotificationBadge } from "./layout.js";

const STATUS_OPTIONS = [
  { value: "PENDING", label: "Pending" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "COMPLETED", label: "Completed" },
];

function exportTasksToCsv(tasks) {
  const header = ["Title", "Subject", "Type", "Priority", "Status", "Due Date", "Est Minutes", "Description"];
  const rows = tasks.map((t) => [
    t.title,
    t.Subject?.name || "",
    t.taskType,
    t.priority,
    t.status,
    new Date(t.dueDate).toISOString(),
    t.estimatedMinutes,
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
  showToast("Exported tasks to CSV");
}

export function initTasksPage({ listEl, filterForm, subjectSelectEl, quickPillsEl, exportCsvBtn }) {
  if (!listEl) return { reload: async () => {} };

  let currentTasks = [];
  let activeQuickFilter = "ALL";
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

  function applyQuickRange(tasks) {
    const now = new Date();
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    const endOfWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    if (activeQuickFilter === "TODAY") return tasks.filter((t) => t.status !== "COMPLETED" && new Date(t.dueDate) <= endOfToday);
    if (activeQuickFilter === "WEEK") return tasks.filter((t) => t.status !== "COMPLETED" && new Date(t.dueDate) <= endOfWeek);
    if (activeQuickFilter === "OVERDUE") return tasks.filter((t) => isTaskOverdue(t));
    if (activeQuickFilter === "COMPLETED") return tasks.filter((t) => t.status === "COMPLETED");
    return tasks;
  }

  async function loadTasks() {
    listEl.innerHTML = '<div class="neu-card p-6 text-sm text-slate-500">Loading tasks...</div>';
    try {
      const params = new URLSearchParams();
      if (filterForm) {
        for (const [key, val] of new FormData(filterForm).entries()) {
          const trimmed = String(val ?? "").trim();
          if (trimmed) params.set(key, trimmed);
        }
      }
      const query = params.toString();
      const res = await apiRequest(query ? `/tasks?${query}` : "/tasks");
      const rawTasks = Array.isArray(res) ? res : res?.data || [];
      currentTasks = applyQuickRange(rawTasks);

      listEl.innerHTML = currentTasks.length
        ? currentTasks
            .map((t) => {
              const done = t.status === "COMPLETED";
              const overdue = isTaskOverdue(t);
              const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
              const subsDone = subs.filter((s) => s.done).length;
              const selectOptions = STATUS_OPTIONS.map(
                (opt) => `<option value="${opt.value}" ${t.status === opt.value ? "selected" : ""}>${opt.label}</option>`
              ).join("");

              return `
                <div class="neu-card p-5">
                  <div class="flex flex-wrap items-start justify-between gap-4">
                    <div class="flex items-start gap-3 min-w-0 flex-1">
                      <input type="checkbox" data-check-toggle="${t.id}" ${done ? "checked" : ""} title="Toggle completed" class="mt-1 h-4 w-4 cursor-pointer rounded" />
                      <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="text-base font-bold ${done ? "line-through opacity-50" : ""}">${escapeHtml(t.title)}</span>
                          ${t.Subject ? `<span class="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" data-color="${escapeHtml(t.Subject.color)}">${escapeHtml(t.Subject.name)}</span>` : ""}
                          ${overdue ? '<span class="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-bold text-rose-600 dark:text-rose-400">OVERDUE</span>' : `<span class="neu-pill px-2.5 py-0.5 text-[11px] font-bold">${escapeHtml(t.status)}</span>`}
                          ${renderPriorityBadge(t.priority)}
                        </div>
                        <p class="mt-1.5 text-xs ${overdue ? "font-semibold text-rose-500" : "text-slate-500"}">
                          ${escapeHtml(t.taskType)} • Due ${formatDueDate(t.dueDate)} (${escapeHtml(formatTimeUntil(t.dueDate))}) • Est. ${t.estimatedMinutes} mins
                        </p>
                        ${t.description ? `<p class="mt-2 text-xs text-slate-600">${escapeHtml(t.description)}</p>` : ""}
                        ${
                          subs.length
                            ? `<div class="mt-3 space-y-1.5">
                                <p class="text-[11px] font-bold text-slate-500">Checklist (${subsDone}/${subs.length})</p>
                                <div class="grid gap-2 sm:grid-cols-2">
                                  ${subs
                                    .map(
                                      (s, idx) => `
                                      <label class="neu-inset flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs">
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

                    <div class="flex flex-wrap items-center gap-2">
                      <select data-status-select="${t.id}" aria-label="Change task status" class="neu-input px-3 py-2 text-xs font-semibold">${selectOptions}</select>
                      <button type="button" data-edit="${t.id}" class="neu-btn px-3.5 py-2 text-xs font-bold">Edit</button>
                      <button type="button" data-delete="${t.id}" class="neu-btn px-3.5 py-2 text-xs font-bold text-rose-600 dark:text-rose-400">Delete</button>
                    </div>
                  </div>
                </div>`;
            })
            .join("")
        : '<div class="neu-card p-10 text-center text-sm text-slate-500">No tasks match your filters. Click "+ New Task" above to add one.</div>';

      applyDataColors(listEl);
    } catch (err) {
      listEl.innerHTML = `<div class="neu-card p-4 text-sm text-rose-600 dark:text-rose-400">Failed to load tasks: ${escapeHtml(err.message)}</div>`;
    }
  }

  quickPillsEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quick]");
    if (!btn) return;
    activeQuickFilter = btn.dataset.quick;
    quickPillsEl.querySelectorAll("[data-quick]").forEach((el) => el.classList.toggle("active", el === btn));
    loadTasks();
  });

  filterForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    loadTasks();
  });
  filterForm?.addEventListener("change", loadTasks);

  listEl.addEventListener("change", async (e) => {
    const statusSel = e.target.closest("[data-status-select]");
    if (statusSel) {
      statusSel.disabled = true;
      try {
        await apiRequest(`/tasks/${statusSel.dataset.statusSelect}`, {
          method: "PUT",
          body: JSON.stringify({ status: statusSel.value }),
        });
        showToast("Status updated");
        refreshNotificationBadge();
        await loadTasks();
      } catch (err) {
        showToast(err.message, "error");
        statusSel.disabled = false;
      }
      return;
    }

    const checkToggle = e.target.closest("[data-check-toggle]");
    if (checkToggle) {
      await apiRequest(`/tasks/${checkToggle.dataset.checkToggle}/toggle`, { method: "PATCH" });
      showToast("Task status updated");
      refreshNotificationBadge();
      await loadTasks();
      return;
    }

    const subCb = e.target.closest("[data-card-sub]");
    if (subCb) {
      const task = currentTasks.find((t) => String(t.id) === subCb.dataset.cardSub);
      if (!task) return;
      const nextSubs = (task.subtasks || []).map((s, idx) =>
        idx === Number(subCb.dataset.subIdx) ? { ...s, done: subCb.checked } : s
      );
      await apiRequest(`/tasks/${task.id}`, {
        method: "PUT",
        body: JSON.stringify({ subtasks: nextSubs }),
      });
      await loadTasks();
    }
  });

  listEl.addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-edit]");
    if (editBtn) {
      const task = currentTasks.find((t) => String(t.id) === editBtn.dataset.edit);
      if (task && window.openTaskModal) window.openTaskModal(task);
      return;
    }

    const deleteBtn = e.target.closest("[data-delete]");
    if (deleteBtn && confirm("Delete this task?")) {
      await apiRequest(`/tasks/${deleteBtn.dataset.delete}`, { method: "DELETE" });
      showToast("Task deleted");
      refreshNotificationBadge();
      loadTasks();
    }
  });

  exportCsvBtn?.addEventListener("click", () => exportTasksToCsv(currentTasks));

  populateSubjects().then(loadTasks);
  return { reload: loadTasks };
}