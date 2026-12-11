import { apiRequest } from "./api.js";
import { escapeHtml, formatDuration, showToast } from "./dom.js";

const PRIORITIES = [
  { value: 1, label: "Low", dot: "bg-emerald-500" },
  { value: 2, label: "Medium", dot: "bg-amber-500" },
  { value: 3, label: "High", dot: "bg-rose-500" },
];

const STATUSES = [
  { value: "PENDING", label: "To Do" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "COMPLETED", label: "Done" },
];

const QUICK_DURATIONS = [
  { mins: 15, label: "15m" },
  { mins: 30, label: "30m" },
  { mins: 60, label: "1h" },
  { mins: 120, label: "2h" },
  { mins: 180, label: "3h" },
];

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toLocalDateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function initTaskModal({ onSaved } = {}) {
  const hourOptions =
    `<option value="">0</option>` +
    Array.from({ length: 12 }, (_, i) => i + 1)
      .map((h) => `<option value="${h}">${pad2(h)}</option>`)
      .join("");
  const minuteOptions = Array.from({ length: 60 }, (_, i) => i)
    .map((m) => `<option value="${pad2(m)}">${pad2(m)}</option>`)
    .join("");

  const host = document.createElement("div");
  host.innerHTML = `
    <div id="task-modal" class="fixed inset-0 z-50 hidden items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs">
      <div class="neu-modal-panel max-h-[90vh] w-full max-w-xl overflow-y-auto p-6 sm:p-7">
        <div class="mb-5 flex items-center justify-between border-b border-slate-300/20 pb-4">
          <div>
            <h2 id="task-modal-heading" class="text-lg font-extrabold tracking-tight">Add New Task</h2>
            <p class="mt-0.5 text-xs text-slate-500">Enter what you need to finish and how long it will take</p>
          </div>
          <button id="close-task-modal" type="button" class="neu-btn flex h-9 w-9 items-center justify-center rounded-xl" aria-label="Close modal">
            <i data-lucide="x" class="h-4 w-4"></i>
          </button>
        </div>

        <div id="modal-task-error" class="mb-4 hidden rounded-xl bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400"></div>

        <form id="modal-task-form" class="space-y-4" novalidate>
          <input type="hidden" name="taskId" id="modal-task-id" />
          <input type="hidden" name="priority" id="modal-task-priority" value="2" />
          <input type="hidden" name="status" id="modal-task-status" value="PENDING" />
          <input type="hidden" id="modal-task-ampm" value="PM" />

          <div>
            <label for="modal-task-title" class="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">Task Title</label>
            <input type="text" name="title" id="modal-task-title" required minlength="2" maxlength="200"
              placeholder="e.g., Chapter 4 Reflection Paper" class="neu-input w-full px-4 py-2.5 text-sm" />
          </div>

          <div class="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label for="modal-subject-select" class="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">Subject</label>
              <select name="subjectId" id="modal-subject-select" class="neu-input w-full px-3.5 py-2.5 text-sm">
                <option value="">No Subject</option>
              </select>
            </div>
            <div>
              <label for="modal-task-type" class="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">Category</label>
              <select name="taskType" id="modal-task-type" class="neu-input w-full px-3.5 py-2.5 text-sm">
                <option value="ASSIGNMENT">Assignment</option>
                <option value="QUIZ">Quiz</option>
                <option value="EXAM">Exam</option>
                <option value="PROJECT">Project</option>
                <option value="OTHERS">Others</option>
              </select>
            </div>
          </div>

          <div class="neu-inset space-y-3 p-3.5">
            <div>
              <label class="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Priority</label>
              <div id="modal-priority-pills" class="grid grid-cols-3 gap-2">
                ${PRIORITIES.map(
                  (p) => `
                  <button type="button" data-prio-val="${p.value}" class="neu-pill flex items-center justify-center gap-1.5 py-2 text-xs font-bold">
                    <span class="h-2 w-2 rounded-full ${p.dot}"></span>
                    <span>${p.label}</span>
                  </button>`
                ).join("")}
              </div>
            </div>

            <div>
              <label class="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Status</label>
              <div id="modal-status-pills" class="grid grid-cols-3 gap-2">
                ${STATUSES.map(
                  (s) => `<button type="button" data-status-val="${s.value}" class="neu-pill py-2 text-xs font-bold">${s.label}</button>`
                ).join("")}
              </div>
            </div>
          </div>

          <!-- 12-Hour Due Date & Time -->
          <div class="neu-inset space-y-3 p-3.5">
            <div>
              <label for="modal-task-due-date" class="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Due Date</label>
              <input type="date" id="modal-task-due-date" required class="neu-input w-full px-3.5 py-2 text-sm font-semibold" />
            </div>

            <div>
              <label class="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Due Time (12-Hour)</label>
              <div class="grid grid-cols-4 gap-2">
                <div>
                  <label for="modal-task-due-hour" class="mb-1 block text-[10px] font-semibold text-slate-500">Hour</label>
                  <select id="modal-task-due-hour" aria-label="Due hour" class="neu-input w-full px-3 py-2 text-sm font-bold">
                    ${hourOptions}
                  </select>
                </div>
                <div>
                  <label for="modal-task-due-min" class="mb-1 block text-[10px] font-semibold text-slate-500">Minute</label>
                  <select id="modal-task-due-min" aria-label="Due minute" class="neu-input w-full px-3 py-2 text-sm font-bold">
                    ${minuteOptions}
                  </select>
                </div>
                <div class="col-span-2">
                  <span class="mb-1 block text-[10px] font-semibold text-slate-500">Period</span>
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" data-ampm="AM" class="neu-pill py-2 text-xs font-bold">AM</button>
                    <button type="button" data-ampm="PM" class="neu-pill active py-2 text-xs font-bold">PM</button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Estimated Study Time (Optional & Collapsible) -->
          <div class="neu-inset overflow-hidden">
            <button type="button" id="toggle-est-time-btn" aria-expanded="false"
              class="flex w-full items-center justify-between gap-3 p-3.5 text-left transition hover:bg-slate-500/5">
              <div>
                <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Estimated Study Time (Optional)</p>
                <p id="modal-est-time-subtitle" class="mt-0.5 text-[11px] text-slate-400">Click to set how long this task may take</p>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <span id="modal-duration-preview" class="neu-pill px-2.5 py-0.5 text-[11px] font-extrabold">Optional</span>
                <i id="modal-est-chevron" data-lucide="chevron-down" class="h-4 w-4 text-slate-500 transition-transform duration-200"></i>
              </div>
            </button>

            <div id="modal-est-time-body" hidden class="space-y-2.5 border-t border-slate-300/15 px-3.5 pb-3.5 pt-3">
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label for="modal-task-hours" class="mb-1 block text-[11px] font-semibold text-slate-500">Hours (0-24)</label>
                  <input type="number" id="modal-task-hours" min="0" max="24" value="0" class="neu-input w-full px-3.5 py-2 text-sm font-bold" />
                </div>
                <div>
                  <label for="modal-task-minutes" class="mb-1 block text-[11px] font-semibold text-slate-500">Minutes (0-59)</label>
                  <input type="number" id="modal-task-minutes" min="0" max="59" value="0" class="neu-input w-full px-3.5 py-2 text-sm font-bold" />
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span class="mr-1 text-[11px] font-semibold text-slate-500">Quick pick:</span>
                ${QUICK_DURATIONS.map(
                  (q) => `<button type="button" data-quick-mins="${q.mins}" class="neu-pill px-2.5 py-1 text-[11px] font-bold">${q.label}</button>`
                ).join("")}
                <button type="button" data-quick-mins="0" class="neu-pill px-2.5 py-1 text-[11px] font-bold text-slate-500">Clear</button>
              </div>
            </div>
          </div>

          <div>
            <label for="modal-task-desc" class="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">Notes <span class="font-normal opacity-70">(Optional)</span></label>
            <textarea name="description" id="modal-task-desc" rows="2" placeholder="Add helpful reminders or instructions..."
              class="neu-input w-full px-3.5 py-2 text-sm"></textarea>
          </div>

          <div>
            <label class="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">Steps / Checklist <span class="font-normal opacity-70">(Optional)</span></label>
            <div class="flex gap-2">
              <input type="text" id="modal-subtask-input" placeholder="e.g., Read Chapter 3 first"
                class="neu-input flex-1 px-3.5 py-2 text-sm" />
              <button type="button" id="modal-add-subtask-btn" class="neu-btn px-3.5 py-2 text-xs font-bold">Add Step</button>
            </div>
            <div id="modal-subtask-list" class="mt-2 space-y-1.5"></div>
          </div>

          <div class="flex justify-end gap-2.5 pt-2">
            <button type="button" id="cancel-task-modal" class="neu-btn px-4 py-2.5 text-sm font-medium">Cancel</button>
            <button type="submit" id="modal-save-btn" class="neu-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold">Save Task</button>
          </div>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(host.firstElementChild);

  const modal = document.getElementById("task-modal");
  const errorEl = document.getElementById("modal-task-error");
  const saveBtn = document.getElementById("modal-save-btn");
  const prioInput = document.getElementById("modal-task-priority");
  const statusInput = document.getElementById("modal-task-status");
  const dueDateInput = document.getElementById("modal-task-due-date");
  const dueHourSelect = document.getElementById("modal-task-due-hour");
  const dueMinSelect = document.getElementById("modal-task-due-min");
  const ampmInput = document.getElementById("modal-task-ampm");
  const toggleEstTimeBtn = document.getElementById("toggle-est-time-btn");
  const estTimeBody = document.getElementById("modal-est-time-body");
  const estTimeSubtitle = document.getElementById("modal-est-time-subtitle");
  const estChevron = document.getElementById("modal-est-chevron");
  const hoursInput = document.getElementById("modal-task-hours");
  const minutesInput = document.getElementById("modal-task-minutes");
  const durationPreview = document.getElementById("modal-duration-preview");
  const subtaskListEl = document.getElementById("modal-subtask-list");

  const setEstTimeExpanded = (open) => {
    if (estTimeBody) estTimeBody.hidden = !open;
    if (toggleEstTimeBtn) toggleEstTimeBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (estChevron) estChevron.style.transform = open ? "rotate(180deg)" : "";
  };

  toggleEstTimeBtn?.addEventListener("click", () => {
    setEstTimeExpanded(Boolean(estTimeBody?.hidden));
  });
  const subtaskInputEl = document.getElementById("modal-subtask-input");
  let modalSubtasks = [];
  let isSubmitting = false;

  const showModalError = (msg) => {
    if (!errorEl) return;
    if (!msg) {
      errorEl.classList.add("hidden");
      errorEl.textContent = "";
    } else {
      errorEl.textContent = msg;
      errorEl.classList.remove("hidden");
    }
  };

  const syncAmPmPills = () => {
    const val = ampmInput?.value || "PM";
    document.querySelectorAll("[data-ampm]").forEach((b) => {
      b.classList.toggle("active", b.dataset.ampm === val);
    });
  };

  document.querySelectorAll("[data-ampm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (ampmInput) ampmInput.value = btn.dataset.ampm;
      syncAmPmPills();
    });
  });

  const setDueInputs = (isoOrDate) => {
    if (!isoOrDate) {
      if (dueDateInput) dueDateInput.value = toLocalDateStr(new Date());
      if (dueHourSelect) dueHourSelect.value = "";
      if (dueMinSelect) dueMinSelect.value = "00";
      if (ampmInput) ampmInput.value = "PM";
      syncAmPmPills();
      return;
    }
    const d = new Date(isoOrDate);
    const valid = !Number.isNaN(d.getTime()) ? d : new Date();
    if (dueDateInput) dueDateInput.value = toLocalDateStr(valid);
    const h24 = valid.getHours();
    const ampm = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    if (dueHourSelect) dueHourSelect.value = String(h12);
    if (dueMinSelect) dueMinSelect.value = pad2(valid.getMinutes());
    if (ampmInput) ampmInput.value = ampm;
    syncAmPmPills();
  };

  const getDueDateLocalString = () => {
    const datePart = dueDateInput?.value || "";
    const hourRaw = dueHourSelect?.value || "";
    if (!datePart || !hourRaw) return "";
    const h12 = Number(hourRaw);
    const min = Number(dueMinSelect?.value || 0);
    const ampm = ampmInput?.value || "PM";
    let h24 = h12 % 12;
    if (ampm === "PM") h24 += 12;
    return `${datePart}T${pad2(h24)}:${pad2(min)}`;
  };

  const getTotalMinutes = () => {
    const h = Math.max(0, Number(hoursInput?.value || 0));
    const m = Math.max(0, Number(minutesInput?.value || 0));
    return Math.round(h * 60 + m);
  };

  const setDurationFromMinutes = (totalMins) => {
    const parsed = totalMins === null || totalMins === undefined || totalMins === "" ? 0 : Number(totalMins);
    const safe = Math.min(1440, Math.max(0, Math.round(Number.isNaN(parsed) ? 0 : parsed)));
    if (hoursInput) hoursInput.value = String(Math.floor(safe / 60));
    if (minutesInput) minutesInput.value = String(safe % 60);
    updateDurationPreview();
  };

  const updateDurationPreview = () => {
    const total = getTotalMinutes();
    if (durationPreview) {
      durationPreview.textContent = total > 0 ? `Total: ${formatDuration(total)}` : "Optional";
    }
    if (estTimeSubtitle) {
      estTimeSubtitle.textContent = total > 0
        ? `Estimated time: ${formatDuration(total)}`
        : "Click to set how long this task may take";
    }
    document.querySelectorAll("[data-quick-mins]").forEach((btn) => {
      const qv = Number(btn.dataset.quickMins);
      btn.classList.toggle("active", qv > 0 && qv === total);
    });
  };

  hoursInput?.addEventListener("input", updateDurationPreview);
  minutesInput?.addEventListener("input", updateDurationPreview);

  const syncPills = () => {
    const pVal = String(prioInput.value || "2");
    document.querySelectorAll("[data-prio-val]").forEach((b) => b.classList.toggle("active", b.dataset.prioVal === pVal));
    const sVal = String(statusInput.value || "PENDING");
    document.querySelectorAll("[data-status-val]").forEach((b) => b.classList.toggle("active", b.dataset.statusVal === sVal));
    if (dueDateInput) {
      const hasTaskId = Boolean(document.getElementById("modal-task-id")?.value);
      if (!hasTaskId && sVal === "PENDING") dueDateInput.min = toLocalDateStr(new Date());
      else dueDateInput.removeAttribute("min");
    }
  };

  document.getElementById("modal-priority-pills")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-prio-val]");
    if (!btn) return;
    prioInput.value = btn.dataset.prioVal;
    syncPills();
  });

  document.getElementById("modal-status-pills")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-status-val]");
    if (!btn) return;
    statusInput.value = btn.dataset.statusVal;
    syncPills();
  });

  document.querySelectorAll("[data-quick-mins]").forEach((btn) => {
    btn.addEventListener("click", () => setDurationFromMinutes(Number(btn.dataset.quickMins)));
  });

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
      if (modalSubtasks.length > 0) {
        const anyDone = modalSubtasks.some((s) => Boolean(s.done));
        const allDone = modalSubtasks.every((s) => Boolean(s.done));
        statusInput.value = allDone ? "COMPLETED" : anyDone ? "IN_PROGRESS" : "PENDING";
        syncPills();
      }
      renderSubtasks();
    }
  });

  const closeModal = () => {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
    showModalError("");
  };

  const openTaskModal = async (task = null, defaultDate = null) => {
    showModalError("");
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
    document.getElementById("task-modal-heading").textContent = isEdit ? "Edit Task" : "Add New Task";
    saveBtn.textContent = isEdit ? "Update Task" : "Save Task";
    saveBtn.disabled = false;
    document.getElementById("modal-task-id").value = isEdit ? task.id : "";
    document.getElementById("modal-task-title").value = task?.title || "";
    select.value = task?.subjectId || "";
    document.getElementById("modal-task-type").value = task?.taskType || "ASSIGNMENT";
    prioInput.value = String(task?.priority || 2);
    statusInput.value = task?.status || "PENDING";
    syncPills();
    setDurationFromMinutes(isEdit ? (task?.estimatedMinutes ?? 0) : 0);
    setEstTimeExpanded(false);
    setDueInputs(task?.dueDate || defaultDate);

    document.getElementById("modal-task-desc").value = task?.description || "";
    modalSubtasks = Array.isArray(task?.subtasks) ? task.subtasks.map((s) => ({ ...s })) : [];
    renderSubtasks();
    if (window.lucide) window.lucide.createIcons();
  };

  window.openTaskModal = openTaskModal;

  document.getElementById("close-task-modal")?.addEventListener("click", closeModal);
  document.getElementById("cancel-task-modal")?.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.classList.contains("hidden")) closeModal();
  });

  document.getElementById("modal-task-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    showModalError("");

    const fd = new FormData(e.target);
    const taskId = fd.get("taskId");
    const cleanTitle = String(fd.get("title") || "").trim();
    const dueVal = getDueDateLocalString();
    const statusVal = String(fd.get("status") || "PENDING");
    const minsVal = getTotalMinutes();

    if (cleanTitle.length < 2) {
      showModalError("Please enter a task title (at least 2 characters).");
      return;
    }
    if (!dueHourSelect?.value) {
      showModalError("Please select a due hour (1–12).");
      return;
    }
    const dueParsed = new Date(dueVal);
    if (!dueVal || Number.isNaN(dueParsed.getTime())) {
      showModalError("Please choose a valid due date and time.");
      return;
    }
    if (!taskId && statusVal === "PENDING" && Math.floor(dueParsed.getTime() / 60000) < Math.floor(Date.now() / 60000)) {
      showModalError("Due date and time cannot be earlier than the current date and time for a To Do task.");
      return;
    }
    if (Number.isNaN(minsVal) || minsVal < 0 || minsVal > 1440) {
      showModalError("Estimated study time must be between 0 and 24 hours.");
      return;
    }

    isSubmitting = true;
    const prevLabel = saveBtn.textContent;
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";

    const payload = {
      title: cleanTitle,
      subjectId: fd.get("subjectId") || null,
      taskType: fd.get("taskType"),
      priority: Number(fd.get("priority")),
      status: statusVal,
      estimatedMinutes: minsVal,
      dueDate: dueParsed.toISOString(),
      recurrence: "NONE",
      description: String(fd.get("description") || "").trim(),
      subtasks: modalSubtasks,
    };

    try {
      const res = await apiRequest(taskId ? `/tasks/${taskId}` : "/tasks", {
        method: taskId ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      e.target.reset();
      modalSubtasks = [];
      closeModal();
      showToast(taskId ? "Task updated!" : "Task saved!");
      if (typeof onSaved === "function") onSaved();
    } catch (err) {
      showModalError(err.message);
    } finally {
      isSubmitting = false;
      saveBtn.disabled = false;
      saveBtn.textContent = prevLabel;
    }
  });
}