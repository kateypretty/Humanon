import { apiRequest } from "./api.js";
import { escapeHtml, formatDueDate, applyDataColors, renderPriorityBadge } from "./dom.js";

const STATUS_OPTIONS = [
  { value: "PENDING", label: "Pending" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "COMPLETED", label: "Completed" },
];

export function initTasksPage({ listEl, filterForm }) {
  if (!listEl) return { reload: async () => {} };

  async function loadTasks() {
    listEl.innerHTML = `
      <div class="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Loading tasks...
      </div>`;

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
      const tasks = Array.isArray(res) ? res : res?.data || [];

      listEl.innerHTML = tasks.length
        ? tasks
            .map((t) => {
              const done = t.status === "COMPLETED";
              const selectOptions = STATUS_OPTIONS.map(
                (opt) =>
                  `<option value="${opt.value}" ${t.status === opt.value ? "selected" : ""}>${opt.label}</option>`
              ).join("");

              return `
                <div class="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                  <div>
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-semibold ${done ? "line-through text-slate-400" : ""}">${escapeHtml(t.title)}</span>
                      ${
                        t.Subject
                          ? `<span class="rounded-full px-2.5 py-0.5 text-xs font-medium text-white" data-color="${escapeHtml(t.Subject.color)}">${escapeHtml(t.Subject.name)}</span>`
                          : ""
                      }
                      <span class="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium dark:bg-slate-800">${escapeHtml(t.status)}</span>
                      ${renderPriorityBadge(t.priority)}
                    </div>
                    <p class="mt-1 text-xs text-slate-500">${escapeHtml(t.taskType)} • Due ${formatDueDate(t.dueDate)} • Est. ${t.estimatedMinutes} mins</p>
                  </div>
                  <div class="flex items-center gap-2">
                    <select data-status-select="${t.id}" aria-label="Change task status"
                      class="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      ${selectOptions}
                    </select>
                    <button type="button" data-delete="${t.id}" class="rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400">
                      Delete
                    </button>
                  </div>
                </div>`;
            })
            .join("")
        : `<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
            No tasks found. Click "+ New Task" above to add one.
          </div>`;

      applyDataColors(listEl);
    } catch (err) {
      listEl.innerHTML = `
        <div class="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-300">
          Failed to load tasks: ${escapeHtml(err.message)}
        </div>`;
    }
  }

  filterForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    loadTasks();
  });

  filterForm?.addEventListener("change", () => {
    loadTasks();
  });

  listEl.addEventListener("change", async (e) => {
    const selectEl = e.target.closest("[data-status-select]");
    if (!selectEl) return;

    const taskId = selectEl.dataset.statusSelect;
    const nextStatus = selectEl.value;
    selectEl.disabled = true;

    try {
      await apiRequest(`/tasks/${taskId}`, {
        method: "PUT",
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadTasks();
    } catch (err) {
      alert(`Could not update status: ${err.message}`);
      selectEl.disabled = false;
    }
  });

  listEl.addEventListener("click", async (e) => {
    const deleteBtn = e.target.closest("[data-delete]");
    const deleteId = deleteBtn?.dataset.delete;
    if (deleteId && confirm("Delete this task?")) {
      await apiRequest(`/tasks/${deleteId}`, { method: "DELETE" });
      loadTasks();
    }
  });

  loadTasks();
  return { reload: loadTasks };
}