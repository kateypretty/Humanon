import { apiRequest } from "./api.js";
import { applyDataColors, escapeHtml } from "./dom.js";
import { finishPageLoad } from "./layout.js";

let weeklyChart = null;
let subjectChart = null;
let cachedSummary = null;

function renderCharts(data) {
  const isDark = document.documentElement.classList.contains("dark");
  const textColor = isDark ? "#cbd5e1" : "#4b5262";
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(15,17,21,0.08)";
  const accentColor = isDark ? "#f8fafc" : "#111318";

  const weeklyCtx = document.getElementById("weekly-chart");
  if (weeklyCtx && window.Chart) {
    if (weeklyChart) weeklyChart.destroy();
    weeklyChart = new window.Chart(weeklyCtx, {
      type: "bar",
      data: {
        labels: data.weeklyTrend.map((d) => d.label),
        datasets: [
          {
            label: "Tasks Done",
            data: data.weeklyTrend.map((d) => d.completed),
            backgroundColor: accentColor,
            borderRadius: 8,
            yAxisID: "y",
          },
          {
            label: "Study Minutes",
            data: data.weeklyTrend.map((d) => d.focusMinutes),
            backgroundColor: isDark ? "rgba(16,185,129,0.75)" : "rgba(16,185,129,0.8)",
            borderRadius: 8,
            yAxisID: "y1",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: textColor } } },
        scales: {
          x: { ticks: { color: textColor }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { stepSize: 1, color: textColor }, grid: { color: gridColor } },
          y1: { beginAtZero: true, position: "right", ticks: { color: textColor }, grid: { display: false } },
        },
      },
    });
  }

  const subjCtx = document.getElementById("subject-chart");
  if (subjCtx && window.Chart) {
    if (subjectChart) subjectChart.destroy();
    const rows = data.bySubject.length ? data.bySubject : [{ name: "No Tasks Yet", total: 1, color: "#94a3b8" }];
    subjectChart = new window.Chart(subjCtx, {
      type: "doughnut",
      data: {
        labels: rows.map((r) => r.name),
        datasets: [
          {
            data: rows.map((r) => r.total || 1),
            backgroundColor: rows.map((r) => r.color),
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "65%",
        plugins: { legend: { position: "bottom", labels: { color: textColor, boxWidth: 12 } } },
      },
    });
  }
}

export async function initAnalyticsPage() {
  const breakdownEl = document.getElementById("subject-breakdown");
  try {
    const { data } = await apiRequest("/analytics/summary");
    cachedSummary = data;

    const t = data.totals;
    document.getElementById("an-ontime").textContent = t.onTimeRate === null ? "—" : `${t.onTimeRate}%`;
    document.getElementById("an-ontime-sub").textContent = t.completedTasks ? `${t.onTimeCount} of ${t.completedTasks} on time` : "No finished tasks yet";
    document.getElementById("an-completion").textContent = `${t.completionRate}%`;
    document.getElementById("an-completion-sub").textContent = `${t.completedTasks} of ${t.totalTasks} tasks`;
    document.getElementById("an-focus").textContent = `${(t.totalFocusMinutes / 60).toFixed(1)}h`;
    document.getElementById("an-focus-sub").textContent = `${t.totalFocusMinutes} mins saved`;
    document.getElementById("an-streak").textContent = `${t.streakDays} days`;

    finishPageLoad();
    renderCharts(data);

    breakdownEl.innerHTML = data.bySubject.length
      ? data.bySubject
          .map((row) => {
            const pct = row.total ? Math.round((row.completed / row.total) * 100) : 0;
            return `
              <div class="neu-card-sm space-y-2 p-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2.5">
                    <span class="h-3.5 w-3.5 rounded-full ring-1 ring-black/15 dark:ring-white/25" data-color="${escapeHtml(row.color)}"></span>
                    <span class="text-sm font-bold">${escapeHtml(row.name)}</span>
                  </div>
                  <span class="text-xs font-semibold text-slate-500">
                    ${row.completed}/${row.total} done (${pct}%) • Planned ${row.estimatedMinutes}m vs. Studied ${row.actualMinutes}m
                  </span>
                </div>
                <div class="neu-inset h-2 w-full overflow-hidden">
                  <div class="neu-progress-fill h-full rounded-full" style="width: ${pct}%"></div>
                </div>
              </div>`;
          })
          .join("")
      : '<div class="neu-inset p-6 text-center text-xs text-slate-500">Add tasks and finish Focus Timer sessions to see your subject summary.</div>';

    applyDataColors(breakdownEl);

    window.addEventListener("humanon:theme-changed", () => {
      if (cachedSummary) renderCharts(cachedSummary);
    });
  } catch (err) {
    finishPageLoad();
    if (breakdownEl) breakdownEl.innerHTML = `<p class="text-xs text-rose-500">${escapeHtml(err.message)}</p>`;
  }
}