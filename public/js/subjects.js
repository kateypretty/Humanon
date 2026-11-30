import { apiRequest } from "./api.js";
import { escapeHtml, showAlert, applyDataColors } from "./dom.js";

export function initSubjectsPage({ listEl, formEl, alertEl }) {
  async function loadSubjects() {
    const { data = [] } = await apiRequest("/subjects");
    listEl.innerHTML = data.length
      ? data
          .map(
            (s) => `
            <div class="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div class="flex items-center gap-3">
                <span class="h-4 w-4 rounded-full" data-color="${escapeHtml(s.color)}"></span>
                <div>
                  <p class="font-semibold">${escapeHtml(s.name)}</p>
                  <p class="text-xs text-slate-500">${escapeHtml(s.code || "No subject code")}</p>
                </div>
              </div>
              <button data-delete="${s.id}" class="rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400">
                Delete
              </button>
            </div>`
          )
          .join("")
      : `<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
          No subjects added yet. Create one above to tag your tasks.
        </div>`;

    applyDataColors(listEl);
  }

  formEl?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(formEl);
    try {
      await apiRequest("/subjects", {
        method: "POST",
        body: JSON.stringify({
          name: fd.get("name"),
          code: fd.get("code"),
          color: fd.get("color"),
        }),
      });
      formEl.reset();
      showAlert(alertEl, "Subject added.", "success");
      loadSubjects();
    } catch (err) {
      showAlert(alertEl, err.message, "error");
    }
  });

  listEl.addEventListener("click", async (e) => {
    const id = e.target.dataset.delete;
    if (id && confirm("Delete this subject?")) {
      await apiRequest(`/subjects/${id}`, { method: "DELETE" });
      showAlert(alertEl, "Subject deleted.", "success");
      loadSubjects();
    }
  });

  loadSubjects();
}