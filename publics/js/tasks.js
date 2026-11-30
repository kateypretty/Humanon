import { apiRequest } from "./api.js";
import { initLayout } from "./layout.js";

initLayout("My Tasks");

const listEl = document.getElementById("task-list");
const filterForm = document.getElementById("filter-form");

async function loadTasks() {
  const params = new URLSearchParams(new FormData(filterForm));
  const { data } = await apiRequest(`/tasks?${params.toString()}`);

  listEl.innerHTML = data.length
    ? data.map((t) => `
      <div class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div class="flex items-center gap-2">
            <span class="font-semibold ${t.status === "COMPLETED" ? "line-through text-slate-400" : "text-slate-900 dark:text-white"}">${t.title}</span>
            ${t.Subject ? `<span class="subject-badge rounded-full px-2.5 py-0.5 text-xs text-white" data-color="${t.Subject.color}">${t.Subject.name}</span>` : ""}
            <span class="rounded bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">Priority ${t.priority}</span>
          </div>
          <p class="mt-1 text-xs text-slate-500">${t.taskType} • Due ${new Date(t.dueDate).toLocaleString()} • Est. ${t.estimatedMinutes} mins</p>
        </div>
        <div class="flex items-center gap-2">
          <button data-toggle="${t.id}" class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-100 dark:border-slate-700">
            ${t.status === "COMPLETED" ? "Reopen" : "Done"}
          </button>
          <button data-delete="${t.id}" class="rounded-lg border border-rose-200 px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50">Delete</button>
        </div>
      </div>`).join("")
    : `<p class="text-sm text-slate-500">No tasks found. Click "+ New Task" to add one.</p>`;

  document.querySelectorAll(".subject-badge").forEach((el) => {
    el.style.backgroundColor = el.dataset.color;
  });
}

filterForm.addEventListener("submit", (e) => {
  e.preventDefault();
  loadTasks();
});

listEl.addEventListener("click", async (e) => {
  const toggleId = e.target.dataset.toggle;
  const deleteId = e.target.dataset.delete;
  if (toggleId) {
    await apiRequest(`/tasks/${toggleId}/toggle`, { method: "PATCH" });
    loadTasks();
  }
  if (deleteId && confirm("Delete this task?")) {
    await apiRequest(`/tasks/${deleteId}`, { method: "DELETE" });
    loadTasks();
  }
});

loadTasks();