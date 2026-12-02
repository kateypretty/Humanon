import { apiRequest } from "./api.js";
import { applyDataColors, escapeHtml, showAlert, showToast } from "./dom.js";

export function initSubjectsPage({ listEl, formEl, alertEl }) {
  let editingId = null;
  let subjectMap = new Map();
  const submitBtn = formEl?.querySelector('button[type="submit"]');
  const cancelBtn = document.getElementById("subject-cancel-btn");

  function resetFormMode() {
    editingId = null;
    formEl?.reset();
    if (submitBtn) submitBtn.textContent = "Add Subject";
    cancelBtn?.classList.add("hidden");
  }

  async function loadSubjects() {
    listEl.innerHTML = '<div class="neu-card p-6 text-sm text-slate-500 sm:col-span-2">Loading subjects...</div>';
    try {
      const { data = [] } = await apiRequest("/subjects");
      subjectMap = new Map(data.map((s) => [String(s.id), s]));

      listEl.innerHTML = data.length
        ? data
            .map((s) => {
              const total = Number(s.totalTasks) || 0;
              const done = Number(s.completedTasks) || 0;
              const pct = total ? Math.round((done / total) * 100) : 0;
              return `
                <div class="neu-card space-y-3 p-5">
                  <div class="flex items-start justify-between gap-3">
                    <div class="flex items-center gap-3 min-w-0">
                      <span class="h-4 w-4 shrink-0 rounded-full shadow-sm" data-color="${escapeHtml(s.color)}"></span>
                      <div class="min-w-0">
                        <p class="truncate font-extrabold">${escapeHtml(s.name)}</p>
                        <p class="text-xs text-slate-500">${escapeHtml(s.code || "No subject code")}</p>
                      </div>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <button type="button" data-edit="${s.id}" class="neu-btn px-3 py-1.5 text-xs font-bold">Edit</button>
                      <button type="button" data-delete="${s.id}" class="neu-btn px-3 py-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">Delete</button>
                    </div>
                  </div>
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>${s.pendingTasks || 0} pending • ${s.overdueTasks || 0} overdue • ${done} done</span>
                    <span class="font-bold">${pct}%</span>
                  </div>
                  <div class="neu-inset h-2.5 w-full overflow-hidden p-0.5">
                    <div class="neu-progress-fill h-full rounded-full transition-all" style="width: ${pct}%"></div>
                  </div>
                  <div class="pt-1">
                    <a href="/tasks.html?subjectId=${s.id}" class="text-xs font-bold hover:underline">View subject tasks →</a>
                  </div>
                </div>`;
            })
            .join("")
        : '<div class="neu-card p-8 text-center text-sm text-slate-500 sm:col-span-2">No subjects added yet. Create one above to tag your tasks.</div>';

      applyDataColors(listEl);
    } catch (err) {
      showAlert(alertEl, err.message, "error");
    }
  }

  cancelBtn?.addEventListener("click", resetFormMode);

  formEl?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(formEl);
    try {
      await apiRequest(editingId ? `/subjects/${editingId}` : "/subjects", {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify({ name: fd.get("name"), code: fd.get("code"), color: fd.get("color") }),
      });
      showAlert(alertEl, editingId ? "Subject updated." : "Subject added.", "success");
      showToast(editingId ? "Subject updated" : "Subject added");
      resetFormMode();
      loadSubjects();
    } catch (err) {
      showAlert(alertEl, err.message, "error");
    }
  });

  listEl.addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-edit]");
    if (editBtn) {
      const subj = subjectMap.get(editBtn.dataset.edit);
      if (!subj) return;
      editingId = subj.id;
      formEl.name.value = subj.name || "";
      formEl.code.value = subj.code || "";
      formEl.color.value = subj.color || "#4f46e5";
      if (submitBtn) submitBtn.textContent = "Update";
      cancelBtn?.classList.remove("hidden");
      formEl.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const deleteBtn = e.target.closest("[data-delete]");
    if (deleteBtn && confirm("Delete this subject?")) {
      await apiRequest(`/subjects/${deleteBtn.dataset.delete}`, { method: "DELETE" });
      showAlert(alertEl, "Subject deleted.", "success");
      showToast("Subject deleted");
      loadSubjects();
    }
  });

  loadSubjects();
}