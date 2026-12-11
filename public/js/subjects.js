import { apiRequest } from "./api.js";
import { applyDataColors, confirmDialog, escapeHtml, showAlert, showToast } from "./dom.js";
import { finishPageLoad } from "./layout.js";

const SWATCHES = [
  "#4f46e5", "#2563eb", "#0ea5e9", "#06b6d4",
  "#10b981", "#84cc16", "#f59e0b", "#f97316",
  "#ef4444", "#ec4899", "#8b5cf6", "#334155",
];

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toMins24(h12, min, ampm) {
  let h = Number(h12) % 12;
  if (ampm === "PM") h += 12;
  return h * 60 + Number(min);
}

function parseTime12Str(str) {
  const m = String(str || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  return toMins24(m[1], m[2], m[3].toUpperCase());
}

function formatSlot(slot) {
  return `${slot.day} ${slot.startTime} - ${slot.endTime}`;
}

function parseScheduleString(str) {
  if (!str) return [];
  return String(str)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+(.+?)\s*-\s*(.+)$/i);
      if (m) return { day: m[1], startTime: m[2].trim(), endTime: m[3].trim() };
      return { raw: part };
    });
}

function slotsOverlap(slotA, slotB) {
  if (!slotA?.day || !slotB?.day) return false;
  if (slotA.day.toLowerCase() !== slotB.day.toLowerCase()) return false;
  const aStart = parseTime12Str(slotA.startTime);
  const aEnd = parseTime12Str(slotA.endTime);
  const bStart = parseTime12Str(slotB.startTime);
  const bEnd = parseTime12Str(slotB.endTime);
  if (aStart === null || aEnd === null || bStart === null || bEnd === null) return false;
  return aStart < bEnd && bStart < aEnd;
}

function exportSubjectsToCsv(subjects) {
  if (!subjects.length) {
    showToast("No subjects to export right now.", "info");
    return;
  }
  const header = [
    "Subject Name",
    "Subject Code",
    "Instructor",
    "Semester",
    "Class Schedule",
    "Tag Color",
    "Pending Tasks",
    "Overdue Tasks",
    "Completed Tasks",
    "Total Tasks",
  ];
  const rows = subjects.map((s) => [
    s.name || "",
    s.code || "",
    s.instructor || "",
    s.semester || "",
    s.schedule || "",
    s.color || "#4f46e5",
    Number(s.pendingTasks) || 0,
    Number(s.overdueTasks) || 0,
    Number(s.completedTasks) || 0,
    Number(s.totalTasks) || 0,
  ]);
  const csv = [header, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "humanon-subjects.csv";
  a.click();
  URL.revokeObjectURL(url);
  showToast("Subjects exported to CSV");
}

export function initSubjectsPage({ listEl, formEl, alertEl }) {
  let editingId = null;
  let subjectMap = new Map();
  let scheduleSlots = [];

  const modal = document.getElementById("subject-modal");
  const modalHeading = document.getElementById("subject-modal-heading");
  const modalError = document.getElementById("subject-modal-error");
  const submitBtn = document.getElementById("subject-submit-btn");
  const colorInput = document.getElementById("subj-color");
  const colorHexLabel = document.getElementById("subj-color-hex");
  const swatchesEl = document.getElementById("subject-color-swatches");
  const summaryTextEl = document.getElementById("subject-summary-text");

  const schedToggleBtn = document.getElementById("sched-toggle-btn");
  const schedToggleChevron = document.getElementById("sched-toggle-chevron");
  const schedBody = document.getElementById("sched-collapsible-body");
  const schedDayEl = document.getElementById("sched-day");
  const schedStartHr = document.getElementById("sched-start-hr");
  const schedStartMin = document.getElementById("sched-start-min");
  const schedStartAmPm = document.getElementById("sched-start-ampm");
  const schedEndHr = document.getElementById("sched-end-hr");
  const schedEndMin = document.getElementById("sched-end-min");
  const schedEndAmPm = document.getElementById("sched-end-ampm");
  const schedListEl = document.getElementById("schedule-slots-list");
  const addSchedBtn = document.getElementById("add-schedule-slot-btn");

  function setScheduleExpanded(expanded) {
    schedBody?.classList.toggle("hidden", !expanded);
    schedToggleBtn?.setAttribute("aria-expanded", String(Boolean(expanded)));
    schedToggleChevron?.classList.toggle("rotate-180", Boolean(expanded));
  }

  schedToggleBtn?.addEventListener("click", () => {
    const isHidden = schedBody?.classList.contains("hidden");
    setScheduleExpanded(Boolean(isHidden));
  });

  const hrOpts = [0, ...Array.from({ length: 12 }, (_, i) => i + 1)]
    .map((h) => `<option value="${h}">${pad2(h)}</option>`)
    .join("");
  const minOpts = Array.from({ length: 60 }, (_, i) => i)
    .map((m) => `<option value="${pad2(m)}">${pad2(m)}</option>`)
    .join("");

  if (schedStartHr) schedStartHr.innerHTML = hrOpts;
  if (schedEndHr) schedEndHr.innerHTML = hrOpts;
  if (schedStartMin) schedStartMin.innerHTML = minOpts;
  if (schedEndMin) schedEndMin.innerHTML = minOpts;

  function normalizeSemester(sem) {
    const s = String(sem || "").trim().toLowerCase();
    return s.includes("2") ? "2nd Semester" : "1st Semester";
  }

  function findConflictForSlot(candidate) {
    const selectedSem = normalizeSemester(formEl.semester?.value);
    for (const existing of scheduleSlots) {
      if (slotsOverlap(candidate, existing)) {
        return `This overlaps with your ${existing.day} ${existing.startTime} - ${existing.endTime} schedule in this subject.`;
      }
    }
    for (const subj of subjectMap.values()) {
      if (editingId !== null && String(subj.id) === String(editingId)) continue;
      if (normalizeSemester(subj.semester) !== selectedSem) continue;
      const otherSlots = parseScheduleString(subj.schedule || "");
      for (const other of otherSlots) {
        if (slotsOverlap(candidate, other)) {
          return `Schedule conflict in ${selectedSem} with "${subj.name}" on ${other.day} (${other.startTime} - ${other.endTime}).`;
        }
      }
    }
    return null;
  }

  function resetScheduleInputs() {
    if (schedDayEl) schedDayEl.value = "Monday";
    if (schedStartHr) schedStartHr.value = "0";
    if (schedStartMin) schedStartMin.value = "00";
    if (schedStartAmPm) schedStartAmPm.value = "AM";
    if (schedEndHr) schedEndHr.value = "0";
    if (schedEndMin) schedEndMin.value = "00";
    if (schedEndAmPm) schedEndAmPm.value = "AM";
  }

  function renderScheduleSlots() {
    if (!schedListEl) return;
    if (!scheduleSlots.length) {
      schedListEl.innerHTML = '<p class="text-[11px] text-slate-400">No class schedule added yet.</p>';
      return;
    }
    schedListEl.innerHTML = scheduleSlots
      .map((slot, idx) => {
        const label = slot.raw ? slot.raw : formatSlot(slot);
        return `
          <div class="neu-card-sm flex items-center justify-between gap-2 px-3 py-2 text-xs">
            <span class="font-bold">${escapeHtml(label)}</span>
            <button type="button" data-remove-slot="${idx}" class="text-rose-500 hover:underline font-bold text-[11px]">Remove</button>
          </div>`;
      })
      .join("");
  }

  addSchedBtn?.addEventListener("click", () => {
    showModalError("");
    const day = schedDayEl?.value || "Monday";
    const sHr = schedStartHr?.value ?? "0";
    const sMin = schedStartMin?.value ?? "00";
    const sAmPm = schedStartAmPm?.value || "AM";
    const eHr = schedEndHr?.value ?? "0";
    const eMin = schedEndMin?.value ?? "00";
    const eAmPm = schedEndAmPm?.value || "AM";

    if (Number(sHr) === 0 || Number(eHr) === 0) {
      showModalError("Please select a valid Class Start and Class End hour (01 - 12).");
      return;
    }

    if (toMins24(eHr, eMin, eAmPm) <= toMins24(sHr, sMin, sAmPm)) {
      showModalError("Class End time must be later than Class Start time.");
      return;
    }

    const slot = {
      day,
      startTime: `${Number(sHr)}:${sMin} ${sAmPm}`,
      endTime: `${Number(eHr)}:${eMin} ${eAmPm}`,
    };

    const conflictMsg = findConflictForSlot(slot);
    if (conflictMsg) {
      showModalError(conflictMsg);
      return;
    }

    scheduleSlots.push(slot);
    renderScheduleSlots();
  });

  schedListEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-slot]");
    if (!btn) return;
    scheduleSlots.splice(Number(btn.dataset.removeSlot), 1);
    renderScheduleSlots();
  });

  function syncColorPreview(hex) {
    const clean = (hex || "#4f46e5").toUpperCase();
    if (colorHexLabel) colorHexLabel.textContent = clean;
    swatchesEl?.querySelectorAll("[data-swatch]").forEach((btn) => {
      const match = btn.dataset.swatch.toUpperCase() === clean;
      btn.classList.toggle("ring-slate-900", match);
      btn.classList.toggle("dark:ring-white", match);
      btn.classList.toggle("scale-110", match);
    });
  }

  if (swatchesEl) {
    swatchesEl.innerHTML = SWATCHES.map(
      (hex) => `<button type="button" data-swatch="${hex}" class="h-7 w-7 rounded-full ring-2 ring-transparent transition hover:scale-105" style="background:${hex}" aria-label="Color ${hex}"></button>`
    ).join("");
    swatchesEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-swatch]");
      if (!btn || !colorInput) return;
      colorInput.value = btn.dataset.swatch;
      syncColorPreview(colorInput.value);
    });
  }

  colorInput?.addEventListener("input", () => syncColorPreview(colorInput.value));

  const showModalError = (msg) => {
    if (!modalError) return;
    if (!msg) {
      modalError.classList.add("hidden");
      modalError.textContent = "";
    } else {
      modalError.textContent = msg;
      modalError.classList.remove("hidden");
    }
  };

  function openSubjectModal(subj = null) {
    showModalError("");
    editingId = subj ? subj.id : null;
    if (modalHeading) modalHeading.textContent = subj ? "Edit Subject" : "Add Subject";
    if (submitBtn) submitBtn.textContent = subj ? "Update Subject" : "Save Subject";

    formEl.name.value = subj?.name || "";
    formEl.code.value = subj?.code || "";
    formEl.instructor.value = subj?.instructor || "";
    formEl.semester.value = subj?.semester ? normalizeSemester(subj.semester) : "1st Semester";
    formEl.color.value = subj?.color || "#4f46e5";
    syncColorPreview(formEl.color.value);

    resetScheduleInputs();
    scheduleSlots = parseScheduleString(subj?.schedule || "");
    renderScheduleSlots();
    setScheduleExpanded(scheduleSlots.length > 0);

    modal.classList.remove("hidden");
    modal.classList.add("flex");
    if (window.lucide) window.lucide.createIcons();
  }

  function closeSubjectModal() {
    editingId = null;
    formEl.reset();
    scheduleSlots = [];
    renderScheduleSlots();
    showModalError("");
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }

  async function loadSubjects() {
    try {
      const { data = [] } = await apiRequest("/subjects");
      subjectMap = new Map(data.map((s) => [String(s.id), s]));
      if (summaryTextEl) {
        const totalPending = data.reduce((sum, s) => sum + (Number(s.pendingTasks) || 0), 0);
        summaryTextEl.textContent = data.length
          ? `${data.length} subject${data.length === 1 ? "" : "s"} • ${totalPending} active task${totalPending === 1 ? "" : "s"}`
          : "Keep your classes, teachers, and schedules organized";
      }

      listEl.innerHTML = data.length
        ? data
            .map((s) => {
              const total = Number(s.totalTasks) || 0;
              const pending = Number(s.pendingTasks) || 0;
              const overdue = Number(s.overdueTasks) || 0;
              const done = Number(s.completedTasks) || 0;
              const pct = total ? Math.round((done / total) * 100) : 0;
              const accent = s.color || "#4f46e5";
              const schedItems = String(s.schedule || "")
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean);

              return `
                <div class="neu-card relative overflow-hidden p-5 pt-6 flex flex-col justify-between gap-4">
                  <div class="absolute inset-x-0 top-0 h-1.5 opacity-90" style="background:${escapeHtml(accent)}"></div>

                  <div class="space-y-3">
                    <div class="flex items-start justify-between gap-3">
                      <div class="flex items-start gap-3 min-w-0">
                        <div class="neu-icon-well flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                          <span class="h-3.5 w-3.5 rounded-full shadow-xs" data-color="${escapeHtml(accent)}"></span>
                        </div>
                        <div class="min-w-0">
                          <div class="flex flex-wrap items-center gap-2">
                            <h3 class="text-base font-extrabold tracking-tight">${escapeHtml(s.name)}</h3>
                            ${s.code ? `<span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white" data-color="${escapeHtml(accent)}">${escapeHtml(s.code)}</span>` : ""}
                          </div>
                          ${s.instructor ? `<p class="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500"><i data-lucide="user" class="h-3 w-3"></i>${escapeHtml(s.instructor)}</p>` : `<p class="mt-0.5 text-xs text-slate-400">No instructor set</p>`}
                        </div>
                      </div>

                      <div class="flex shrink-0 items-center gap-1.5">
                        <button type="button" data-edit="${s.id}" title="Edit subject" aria-label="Edit subject"
                          class="neu-btn flex h-8 w-8 items-center justify-center rounded-xl">
                          <i data-lucide="pencil" class="h-3.5 w-3.5"></i>
                        </button>
                        <button type="button" data-delete="${s.id}" title="Delete subject" aria-label="Delete subject"
                          class="neu-btn flex h-8 w-8 items-center justify-center rounded-xl text-rose-600 dark:text-rose-400">
                          <i data-lucide="trash-2" class="h-3.5 w-3.5"></i>
                        </button>
                      </div>
                    </div>

                    ${
                      s.semester || schedItems.length
                        ? `<div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                             ${s.semester ? `<span class="neu-inset inline-flex items-center gap-1.5 px-2.5 py-1 font-semibold"><i data-lucide="bookmark" class="h-3 w-3"></i>${escapeHtml(s.semester)}</span>` : ""}
                             ${schedItems.map((sc) => `<span class="neu-inset inline-flex items-center gap-1.5 px-2.5 py-1 font-semibold"><i data-lucide="clock" class="h-3 w-3"></i>${escapeHtml(sc)}</span>`).join("")}
                           </div>`
                        : ""
                    }

                    <div class="neu-inset space-y-2.5 p-3">
                      <div class="grid grid-cols-3 gap-2 text-center">
                        <div>
                          <p class="text-sm font-extrabold">${pending}</p>
                          <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Pending</p>
                        </div>
                        <div>
                          <p class="text-sm font-extrabold ${overdue > 0 ? "text-rose-500" : ""}">${overdue}</p>
                          <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Overdue</p>
                        </div>
                        <div>
                          <p class="text-sm font-extrabold text-emerald-500">${done}</p>
                          <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Done</p>
                        </div>
                      </div>
                      <div class="flex items-center gap-2.5">
                        <div class="neu-inset h-2 flex-1 overflow-hidden">
                          <div class="neu-progress-fill h-full rounded-full transition-all" style="width: ${pct}%"></div>
                        </div>
                        <span class="text-[11px] font-extrabold">${pct}%</span>
                      </div>
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <a href="/tasks.html?subjectId=${s.id}" class="neu-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold">
                      <span>View Tasks</span>
                      <i data-lucide="arrow-right" class="h-3.5 w-3.5"></i>
                    </a>
                  </div>
                </div>`;
            })
            .join("")
        : `<div class="neu-card space-y-3 p-10 text-center sm:col-span-2">
             <p class="text-sm font-bold">No subjects added yet</p>
             <p class="text-xs text-slate-500">Click "+ Add Subject" above to add your classes and weekly schedules.</p>
           </div>`;
      applyDataColors(listEl);
      if (window.lucide) window.lucide.createIcons();
    } catch (err) {
      showAlert(alertEl, err.message, "error");
    } finally {
      finishPageLoad();
    }
  }

  document.getElementById("export-subjects-csv-btn")?.addEventListener("click", () => {
    exportSubjectsToCsv(Array.from(subjectMap.values()));
  });
  document.getElementById("open-add-subject-btn")?.addEventListener("click", () => openSubjectModal(null));
  document.getElementById("close-subject-modal")?.addEventListener("click", closeSubjectModal);
  document.getElementById("cancel-subject-modal")?.addEventListener("click", closeSubjectModal);
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) closeSubjectModal();
  });

  listEl?.addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-edit]");
    if (editBtn) {
      const subj = subjectMap.get(String(editBtn.dataset.edit));
      if (subj) openSubjectModal(subj);
      return;
    }

    const delBtn = e.target.closest("[data-delete]");
    if (delBtn) {
      const ok = await confirmDialog({
        title: "Delete Subject?",
        message: "Tasks in this subject will stay in My Tasks without a subject tag.",
        confirmText: "Delete",
        danger: true,
      });
      if (!ok) return;
      try {
        await apiRequest(`/subjects/${delBtn.dataset.delete}`, { method: "DELETE" });
        showToast("Subject removed");
        await loadSubjects();
      } catch (err) {
        showAlert(alertEl, err.message, "error");
      }
    }
  });

  formEl?.addEventListener("submit", async (e) => {
    e.preventDefault();
    showModalError("");

    const selectedSem = normalizeSemester(formEl.semester?.value);
    for (const slot of scheduleSlots) {
      for (const subj of subjectMap.values()) {
        if (editingId !== null && String(subj.id) === String(editingId)) continue;
        if (normalizeSemester(subj.semester) !== selectedSem) continue;
        const otherSlots = parseScheduleString(subj.schedule || "");
        for (const other of otherSlots) {
          if (slotsOverlap(slot, other)) {
            showModalError(`Schedule conflict in ${selectedSem} with "${subj.name}" on ${other.day} (${other.startTime} - ${other.endTime}).`);
            return;
          }
        }
      }
    }

    const scheduleStr = scheduleSlots.map((s) => (s.raw ? s.raw : formatSlot(s))).join(", ");
    const payload = {
      name: formEl.name.value.trim(),
      code: formEl.code.value.trim(),
      instructor: formEl.instructor.value.trim(),
      semester: formEl.semester.value.trim(),
      schedule: scheduleStr,
      notesUrl: "",
      color: formEl.color.value || "#4f46e5",
    };

    if (payload.name.length < 2) {
      showModalError("Subject name must be at least 2 characters.");
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    try {
      await apiRequest(editingId ? `/subjects/${editingId}` : "/subjects", {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      showToast(editingId ? "Subject updated!" : "Subject added!");
      closeSubjectModal();
      await loadSubjects();
    } catch (err) {
      showModalError(err.message);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  loadSubjects();
}