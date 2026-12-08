import { apiRequest, getToken, getUser } from "./api.js";
import { finishPageLoad, initLayout } from "./layout.js";

export async function initEngagementPage() {
  await initLayout({ title: "Student Engagement", waitForData: true });
  if (!getToken() || getUser().role !== "ADMIN") return;

  const range = document.getElementById("engagement-days");
  const status = document.getElementById("engagement-status");
  const results = document.getElementById("engagement-results");
  const dailyRows = document.getElementById("engagement-daily");
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });

  async function loadEngagement() {
    range.disabled = true;
    status.textContent = "Loading student engagement...";
    results.hidden = true;

    try {
      const { data } = (await apiRequest(`/admin/engagement?days=${range.value}`)) || {};
      if (!data) return;
      document.getElementById("engagement-either").textContent = data.engagedStudents;
      document.getElementById("engagement-tasks").textContent = data.taskStudents;
      document.getElementById("engagement-focus").textContent = data.focusStudents;
      dailyRows.innerHTML = data.daily.slice().reverse().map(({ day, taskStudents, focusStudents }) => `
        <tr class="border-b border-slate-400/20">
          <th scope="row" class="whitespace-nowrap p-2.5 font-medium">${dateFormat.format(new Date(day))}</th>
          <td class="p-2.5 tabular-nums">${Number(taskStudents)}</td>
          <td class="p-2.5 tabular-nums">${Number(focusStudents)}</td>
        </tr>
      `).join("");
      results.hidden = false;
      status.textContent = data.engagedStudents ? "" : "No student activity in this date range.";
    } catch (err) {
      status.textContent = err.message;
    } finally {
      range.disabled = false;
      finishPageLoad();
    }
  }

  range.addEventListener("change", loadEngagement);
  await loadEngagement();
}
