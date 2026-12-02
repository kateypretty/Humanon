import { apiRequest, getUser } from "./api.js";
import { escapeHtml, showToast, toDateTimeLocalValue } from "./dom.js";

export function initTaskModal({ onSaved } = {}) {
  const host = document.createElement("div");
  host.innerHTML = `
    <div id="task-modal" class="fixed inset-0 z-50 hidden items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
      <div class="neu-modal-panel max-h-[90vh] w-full max-w-xl overflow-y-auto p-6">
        <div class="mb-4 flex items-center justify-between">
          <h2 id="task-modal-heading" class="text-lg font-bold">Create New Task</h2>
          <button id="close-task-modal" type="button" class="neu-btn rounded-lg p-1.5" aria-label="Close modal">
            <i data-lucide="x" class="h-4 w-4"></i>
          </button>
        </div>

        <form id="modal-task-form" class="space-y-4">
          <input type="hidden" name="taskId" id="modal-task-id" />

          <div>
            <label class="mb-1 block text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Task Title</label>
            <input type="text" name="title" id="modal-task-title" required placeholder="e.g., AP 6 REST API Documentation"
              class="neu-input w-full px-3.5 py-2 text-sm" />
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Subject</label>
              <select name="subjectId" id="modal-subject-select" class="neu-input w-full px-3 py-2 text-sm">
                <option value="">No Subject</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Task Type</label>
              <select name="taskType" id="modal-task-type" class="neu-input w-full px-3 py-2 text-sm">
                <option value="ASSIGNMENT">Assignment</option>
                <option value="QUIZ">Quiz</option>
                <option value="EXAM">Exam</option>
                <option value="PROJECT">Project</option>
              </select>
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-3">
            <div>
              <label class="mb-1 block text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Priority</label>
              <select name="priority" id="modal-task-priority" class="neu-input w-full px-3 py-2 text-sm">
                <option value="1">Low Priority</option>
                <option value="2" selected>Medium Priority</option>
                <option value="3">High Priority</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Status</label>
              <select name="status" id="modal-task-status" class="neu-input w-full px-3 py-2 text-sm">
                <option value="PENDING">Pending</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Est. Mins</label>
              <input type="number" name="estimatedMinutes" id="modal-task-mins" value="60" min="5"
                class="neu-input w-full px-3 py-2 text-sm" />
            </div>
          </div>

          <div>
            <label class="mb-1 block text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Due Date & Time</label>
            <input type="datetime-local" name="dueDate" id="modal-task-due" required class="neu-input w-full px-3 py-2 text-sm" />
          </div>

          <div>
            <label class="mb-1 block text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Description / Notes</label>
            <textarea name="description" id="modal-task-desc" rows="2" placeholder="Optional notes or instructions..."
              class="neu-input w-full px-3.5 py-2 text-sm"></textarea>
          </div>

          <div>
            <label class="mb-1 block text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Subtasks / Checklist</label>
            <div class="flex gap-2">
              <input type="text" id="modal-subtask-input" placeholder="Add a step (e.g., Draft outline)"
                class="neu-input flex-1 px-3 py-1.5 text-sm" />
              <button type="button" id="modal-add-subtask-btn" class="neu-btn px-3 py-1.5 text-xs font-semibold">Add Step</button>
            </div>
            <div id="modal-subtask-list" class="mt-2 space-y-1.5"></div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button type="button" id="cancel-task-modal" class="neu-btn px-4 py-2 text-sm font-medium">Cancel</button>
            <button type="submit" id="modal-save-btn" class="neu-btn-primary px-4 py-2 text-sm font-semibold">Save Task</button>
          </div>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(host.firstElementChild);

  const modal = document.getElementById("task-modal");
  const subtaskListEl = document.getElementById("modal-subtask-list");
  const subtaskInputEl = document.getElementById("modal-subtask-input");
  let modalSubtasks = [];

  const renderSubtasks = () => {
    subtaskListEl.innerHTML = modalSubtasks
      .map(
        (s, idx) => `
        <div class="neu-inset flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
          <label class="flex flex-1 cursor-pointer items-center gap-2">
            <input type="checkbox" data-sub-toggle="${idx}" ${s.done ? "checked" : ""} class="rounded" />
            <span class="${s.done ? "line-through text-slate-400" : ""}">${escapeHtml(s.title)}</span>
          </label>
          <button type="button" data-sub-remove="${idx}" class="text-rose-500 hover:underline">Remove</button>
        </div>`
      )
      .join("");
  };

  const addSubtask = () => {
    const title = subtaskInputEl.value.trim();
    if (!title) return;
    modalSubtasks.push({ id: `${Date.now()}-${modalSubtasks.length}`, title, done: false });
    subtaskInputEl.value = "";
    renderSubtasks();
  };

  document.getElementById("modal-add-subtask-btn")?.addEventListener("click", addSubtask);
  subtaskInputEl?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addSubtask();
    }
  });
  subtaskListEl?.addEventListener("click", (e) => {
    const idx = e.target.dataset.subRemove;
    if (idx !== undefined) {
      modalSubtasks.splice(Number(idx), 1);
      renderSubtasks();
    }
  });
  subtaskListEl?.addEventListener("change", (e) => {
    const idx = e.target.dataset.subToggle;
    if (idx !== undefined) {
      modalSubtasks[Number(idx)].done = e.target.checked;
      renderSubtasks();
    }
  });

  const openTaskModal = async (task = null) => {
    modal.classList.remove("hidden");
    modal.classList.add("flex");

    const select = document.getElementById("modal-subject-select");
    try {
      const { data = [] } = await apiRequest("/subjects");
      select.innerHTML =
        `<option value="">No Subject</option>` +
        data.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
    } catch {
      select.innerHTML = `<option value="">No Subject</option>`;
    }

    const isEdit = Boolean(task?.id);
    document.getElementById("task-modal-heading").textContent = isEdit ? "Edit Task" : "Create New Task";
    document.getElementById("modal-save-btn").textContent = isEdit ? "Update Task" : "Save Task";
    document.getElementById("modal-task-id").value = isEdit ? task.id : "";
    document.getElementById("modal-task-title").value = task?.title || "";
    select.value = task?.subjectId || "";
    document.getElementById("modal-task-type").value = task?.taskType || "ASSIGNMENT";
    document.getElementById("modal-task-priority").value = String(task?.priority || 2);
    document.getElementById("modal-task-status").value = task?.status || "PENDING";
    document.getElementById("modal-task-mins").value = task?.estimatedMinutes || Number(getUser().defaultEstimatedMinutes) || 60;
    document.getElementById("modal-task-due").value = toDateTimeLocalValue(task?.dueDate);
    document.getElementById("modal-task-desc").value = task?.description || "";
    modalSubtasks = Array.isArray(task?.subtasks) ? task.subtasks.map((s) => ({ ...s })) : [];
    renderSubtasks();
  };

  window.openTaskModal = openTaskModal;

  const closeModal = () => {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  };

  document.getElementById("open-new-task-modal")?.addEventListener("click", () => openTaskModal(null));
  document.getElementById("close-task-modal")?.addEventListener("click", closeModal);
  document.getElementById("cancel-task-modal")?.addEventListener("click", closeModal);

  document.getElementById("modal-task-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const taskId = fd.get("taskId");
    const payload = {
      title: fd.get("title"),
      subjectId: fd.get("subjectId") || null,
      taskType: fd.get("taskType"),
      priority: Number(fd.get("priority")),
      status: fd.get("status"),
      estimatedMinutes: Number(fd.get("estimatedMinutes")),
      dueDate: fd.get("dueDate"),
      description: fd.get("description"),
      subtasks: modalSubtasks,
    };

    try {
      await apiRequest(taskId ? `/tasks/${taskId}` : "/tasks", {
        method: taskId ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      e.target.reset();
      modalSubtasks = [];
      closeModal();
      showToast(taskId ? "Task updated!" : "Task created!");
      if (typeof onSaved === "function") onSaved();
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}
