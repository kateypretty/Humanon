import { apiRequest, getToken, getUser } from "./api.js";
import { escapeHtml, formatDueDate, formatDuration, showToast } from "./dom.js";
import { finishPageLoad, initLayout } from "./layout.js";

let engagementChart = null;

function renderEngagementChart(daily) {
  if (typeof window.Chart === "undefined") return;
  const canvas = document.getElementById("engagement-chart");
  if (!canvas) return;

  const isDark = document.documentElement.classList.contains("dark");
  const textColor = isDark ? "#cbd5e1" : "#475569";
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)";
  const accentColor = isDark ? "#f8fafc" : "#161826";

  const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

  if (engagementChart) engagementChart.destroy();
  engagementChart = new window.Chart(canvas, {
    type: "bar",
    data: {
      labels: daily.map((d) => fmt.format(new Date(d.day))),
      datasets: [
        {
          label: "Study Minutes",
          data: daily.map((d) => Number(d.focusMinutes || 0)),
          backgroundColor: accentColor,
          borderRadius: 6,
          maxBarThickness: 26,
        },
        {
          label: "Tasks Completed",
          data: daily.map((d) => Number(d.completedTasksCount || 0)),
          backgroundColor: "#10b981",
          borderRadius: 6,
          maxBarThickness: 26,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: textColor, font: { size: 11, weight: "bold" } } } },
      scales: {
        x: { ticks: { color: textColor, font: { size: 11 } }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { color: textColor, precision: 0 }, grid: { color: gridColor } },
      },
    },
  });
}

function exportEngagementCsv(daily, days) {
  if (!daily.length) {
    showToast("No engagement data to export right now.", "info");
    return;
  }
  const header = ["Date (UTC)", "Tasks Completed", "Study Time", "Task Students", "Focus Students"];
  const rows = daily.map((d) => [
    d.day,
    Number(d.completedTasksCount || 0),
    formatDuration(d.focusMinutes || 0),
    Number(d.taskStudents || 0),
    Number(d.focusStudents || 0),
  ]);
  const csv = [header, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `humanon-engagement-${days}d.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Engagement report exported to CSV");
}

export async function initEngagementPage() {
  await initLayout({
    title: "Student Engagement",
    subtitle: "Track daily student study time, task completions, and active learners",
    waitForData: true,
    loadingText: "Loading student engagement...",
  });
  if (!getToken() || getUser().role !== "ADMIN") {
    finishPageLoad();
    return;
  }

  const pillsEl = document.getElementById("engagement-range-pills");
  const exportBtn = document.getElementById("export-engagement-csv-btn");
  const status = document.getElementById("engagement-status");
  const results = document.getElementById("engagement-results");
  const dailyRows = document.getElementById("engagement-daily");
  const topStudentsEl = document.getElementById("engagement-top-students");
  const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

  let selectedDays = "7";
  let latestData = null;

  async function loadEngagement(soft = false) {
    if (!soft && !latestData) {
      status.textContent = "Loading student engagement...";
    } else if (results) {
      results.classList.add("opacity-55");
    }
    try {
      const { data } = (await apiRequest(`/admin/engagement?days=${selectedDays}`)) || {};
      if (!data) return;
      latestData = data;

      const totalStudents = Number(data.totalStudents || 0);
      const engaged = Number(data.engagedStudents || 0);
      const pct = totalStudents > 0 ? Math.round((engaged / totalStudents) * 100) : 0;

      document.getElementById("engagement-either").textContent = String(engaged);
      document.getElementById("engagement-either-sub").textContent = `${pct}% of ${totalStudents} student${totalStudents === 1 ? "" : "s"}`;

      document.getElementById("engagement-tasks").textContent = String(data.totalCompletedTasks ?? 0);
      document.getElementById("engagement-tasks-sub").textContent = `By ${data.taskStudents ?? 0} student(s)`;

      const totalMins = Number(data.totalFocusMinutes || 0);
      document.getElementById("engagement-focus").textContent = formatDuration(totalMins);
      document.getElementById("engagement-focus-sub").textContent = `By ${data.focusStudents ?? 0} student(s)`;

      const activeDaysCount = (data.daily || []).filter((d) => d.focusMinutes > 0 || d.completedTasksCount > 0).length;
      const avgMins = activeDaysCount > 0 ? Math.round(totalMins / activeDaysCount) : 0;
      document.getElementById("engagement-avg").textContent = formatDuration(avgMins);
      document.getElementById("engagement-avg-sub").textContent = activeDaysCount
        ? `Across ${activeDaysCount} active day${activeDaysCount === 1 ? "" : "s"}`
        : "No active days yet";

      renderEngagementChart(data.daily || []);

      const top = Array.isArray(data.topStudents) ? data.topStudents : [];
      if (topStudentsEl) {
        topStudentsEl.innerHTML = top.length
          ? top
              .map((st) => {
                const avatar = st.profilePicture
                  ? `<img src="${escapeHtml(st.profilePicture)}" alt="${escapeHtml(st.username)}" class="h-10 w-10 shrink-0 rounded-xl object-cover" />`
                  : `<div class="neu-btn-primary flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold">${escapeHtml((st.name || st.username || "S")[0].toUpperCase())}</div>`;
                return `
                  <div class="neu-card-sm flex items-center justify-between gap-3 p-3.5">
                    <div class="flex items-center gap-3 min-w-0">
                      ${avatar}
                      <div class="min-w-0">
                        <p class="truncate text-xs font-extrabold">${escapeHtml(st.name)}</p>
                        <p class="truncate text-[11px] text-slate-500">@${escapeHtml(st.username)}${st.lastActiveAt ? ` • ${formatDueDate(st.lastActiveAt)}` : ""}</p>
                      </div>
                    </div>
                    <div class="text-right shrink-0">
                      <p class="text-xs font-extrabold">${formatDuration(st.focusMinutes)}</p>
                      <p class="text-[10px] text-slate-500">${st.completedTasks} task${st.completedTasks === 1 ? "" : "s"}</p>
                    </div>
                  </div>`;
              })
              .join("")
          : '<div class="neu-inset p-6 text-center text-xs text-slate-500">No student activity recorded in this period.</div>';
      }

      dailyRows.innerHTML = (data.daily || [])
        .slice()
        .reverse()
        .map((d) => {
          const activeCount = Math.max(Number(d.taskStudents || 0), Number(d.focusStudents || 0));
          return `
            <tr class="transition hover:bg-slate-400/5">
              <th scope="row" class="whitespace-nowrap p-2.5 font-bold">${dateFormat.format(new Date(d.day))}</th>
              <td class="p-2.5 tabular-nums">${Number(d.completedTasksCount || 0)}</td>
              <td class="p-2.5 tabular-nums font-semibold">${formatDuration(d.focusMinutes || 0)}</td>
              <td class="p-2.5 tabular-nums">${activeCount}</td>
            </tr>`;
        })
        .join("");

      results.hidden = false;
      status.textContent = engaged ? "" : "No student activity recorded in this date range.";
      if (window.lucide) window.lucide.createIcons();
    } catch (err) {
      status.textContent = err.message;
    } finally {
      results?.classList.remove("opacity-55");
      finishPageLoad();
    }
  }

  pillsEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-days]");
    if (!btn || btn.dataset.days === selectedDays) return;
    selectedDays = btn.dataset.days;
    pillsEl.querySelectorAll("[data-days]").forEach((el) => el.classList.toggle("active", el === btn));
    loadEngagement(true);
  });

  exportBtn?.addEventListener("click", () => exportEngagementCsv(latestData?.daily || [], selectedDays));
  window.addEventListener("humanon:theme-changed", () => {
    if (latestData?.daily) renderEngagementChart(latestData.daily);
  });

  await loadEngagement();
}