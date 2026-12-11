import { apiRequest, getToken, getUser } from "./api.js";
import { escapeHtml, formatDueDate, formatDuration, showToast } from "./dom.js";
import { finishPageLoad, initLayout } from "./layout.js";

const AUDIT_LABELS = {
  ACCOUNT_ACTIVATED: { label: "Account Activated", tone: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
  ACCOUNT_DEACTIVATED: { label: "Account Deactivated", tone: "bg-rose-500/15 text-rose-600 dark:text-rose-400" },
  ROLE_CHANGED: { label: "Role Changed", tone: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400" },
  SUPPORT_REPLIED: { label: "Support Replied", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  SUPPORT_RESOLVED: { label: "Support Resolved", tone: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
  ANNOUNCEMENT_CREATED: { label: "Announcement Posted", tone: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400" },
  ANNOUNCEMENT_UPDATED: { label: "Announcement Updated", tone: "bg-slate-500/15 text-slate-600 dark:text-slate-300" },
  ANNOUNCEMENT_DELETED: { label: "Announcement Deleted", tone: "bg-rose-500/15 text-rose-600 dark:text-rose-400" },
};

function renderAvatar(pic, name) {
  const ch = escapeHtml((name || "U")[0].toUpperCase());
  if (pic) {
    return `<img src="${escapeHtml(pic)}" alt="${escapeHtml(name)}" class="h-7 w-7 shrink-0 rounded-xl object-cover" />`;
  }
  return `<span class="neu-btn-primary inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-[10px] font-extrabold">${ch}</span>`;
}

function downloadCsv(filename, header, rows) {
  const csv = [header, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Exported ${filename}`);
}

export async function initAdminReportsPage() {
  await initLayout({
    title: "Reports",
    subtitle: "Generate and export student progress, task, support, and audit reports",
    waitForData: true,
    loadingText: "Generating reports...",
  });
  if (!getToken() || getUser().role !== "ADMIN") {
    finishPageLoad();
    return;
  }

  const tabsEl = document.getElementById("report-tabs");
  const filterForm = document.getElementById("report-filter-form");
  const rangeEl = document.getElementById("report-range");
  const searchEl = document.getElementById("report-search");
  const clearBtn = document.getElementById("report-clear-btn");
  const exportBtn = document.getElementById("report-export-btn");
  const headingEl = document.getElementById("report-heading");
  const generatedEl = document.getElementById("report-generated-at");
  const hostEl = document.getElementById("report-table-host");

  let reportData = null;
  let activeTab = "students";
  let activeRange = "all";

  const titles = {
    students: "Student Progress Report",
    categories: "Task Breakdown Report",
    support: "Support Requests Report",
    activity: "Admin Audit Log Report",
  };

  function updateTabCounts() {
    if (!reportData) return;
    const map = {
      students: { label: "Student Progress", count: (reportData.studentProgress || []).length },
      categories: { label: "Task Breakdown", count: (reportData.taskByCategory || []).length },
      support: { label: "Support Requests", count: (reportData.supportTickets || []).length },
      activity: { label: "Admin Audit Log", count: (reportData.activityLogs || []).length },
    };
    tabsEl?.querySelectorAll("[data-report]").forEach((btn) => {
      const item = map[btn.dataset.report];
      if (item) btn.textContent = `${item.label} (${item.count})`;
    });
  }

  function getFilteredRows() {
    if (!reportData) return [];
    const q = (searchEl?.value || "").trim().toLowerCase();
    if (activeTab === "students") {
      return (reportData.studentProgress || []).filter((r) =>
        !q || [r.name, r.username, r.email].some((v) => String(v || "").toLowerCase().includes(q))
      );
    }
    if (activeTab === "categories") {
      return (reportData.taskByCategory || []).filter((r) =>
        !q || String(r.category || "").toLowerCase().includes(q)
      );
    }
    if (activeTab === "support") {
      return (reportData.supportTickets || []).filter((r) =>
        !q || [r.subject, r.description, r.resolution, r.status, r.student?.username, r.student?.name].some((v) => String(v || "").toLowerCase().includes(q))
      );
    }
    return (reportData.activityLogs || []).filter((r) =>
      !q || [r.actorUsername, r.targetUsername, r.action, r.reason, AUDIT_LABELS[r.action]?.label].some((v) => String(v || "").toLowerCase().includes(q))
    );
  }

  function renderActiveReport() {
    if (!reportData) return;
    headingEl.textContent = titles[activeTab];
    const rows = getFilteredRows();

    if (!rows.length) {
      hostEl.innerHTML = '<div class="neu-inset p-8 text-center text-xs text-slate-500">No records match your filter.</div>';
      return;
    }

    if (activeTab === "students") {
      hostEl.innerHTML = `
        <table class="w-full min-w-[760px] text-left text-xs">
          <thead>
            <tr class="border-b border-slate-300/20 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <th class="p-3">Student</th>
              <th class="p-3">Email</th>
              <th class="p-3">Tasks Progress</th>
              <th class="p-3">Overdue</th>
              <th class="p-3">On-Time %</th>
              <th class="p-3">Subjects</th>
              <th class="p-3">Study Time</th>
              <th class="p-3">Status</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-300/15">
            ${rows
              .map(
                (r) => `
              <tr class="transition hover:bg-slate-500/5">
                <td class="p-3">
                  <div class="flex items-center gap-2.5">
                    ${renderAvatar(r.profilePicture, r.name || r.username)}
                    <div>
                      <p class="font-extrabold">${escapeHtml(r.name)}</p>
                      <p class="text-[11px] text-slate-500">@${escapeHtml(r.username)}</p>
                    </div>
                  </div>
                </td>
                <td class="p-3 text-slate-500">${escapeHtml(r.email)}</td>
                <td class="p-3">
                  <div class="w-32 space-y-1">
                    <div class="flex items-center justify-between text-[11px] font-bold">
                      <span>${r.completedTasks} / ${r.totalTasks}</span>
                      <span class="text-slate-500">${r.completionRate}%</span>
                    </div>
                    <div class="neu-inset h-1.5 overflow-hidden rounded-full">
                      <div class="h-full rounded-full bg-emerald-500" style="width:${r.completionRate}%"></div>
                    </div>
                  </div>
                </td>
                <td class="p-3 ${r.overdueTasks > 0 ? "font-bold text-rose-500" : "text-slate-500"}">${r.overdueTasks}</td>
                <td class="p-3 font-bold">${r.onTimeRate !== null ? `${r.onTimeRate}%` : "\u2014"}</td>
                <td class="p-3 font-semibold">${r.subjectCount}</td>
                <td class="p-3">
                  <p class="font-bold">${formatDuration(r.focusMinutes)}</p>
                  <p class="text-[10px] text-slate-500">${r.focusSessions} session${r.focusSessions === 1 ? "" : "s"}</p>
                </td>
                <td class="p-3"><span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  r.isActive ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                }">${r.isActive ? "ACTIVE" : "DEACTIVATED"}</span></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } else if (activeTab === "categories") {
      hostEl.innerHTML = `
        <table class="w-full min-w-[620px] text-left text-xs">
          <thead>
            <tr class="border-b border-slate-300/20 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <th class="p-3">Category</th>
              <th class="p-3">Total Tasks</th>
              <th class="p-3">Pending</th>
              <th class="p-3">In Progress</th>
              <th class="p-3">Completed</th>
              <th class="p-3">Overdue</th>
              <th class="p-3">Completion</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-300/15">
            ${rows
              .map(
                (r) => `
              <tr class="transition hover:bg-slate-500/5">
                <td class="p-3 font-extrabold">${escapeHtml(r.category)}</td>
                <td class="p-3 font-bold">${r.total}</td>
                <td class="p-3">${r.pending}</td>
                <td class="p-3 font-semibold text-amber-500">${r.inProgress}</td>
                <td class="p-3 font-bold text-emerald-500">${r.completed}</td>
                <td class="p-3 ${r.overdue > 0 ? "font-bold text-rose-500" : "text-slate-500"}">${r.overdue}</td>
                <td class="p-3">
                  <div class="flex items-center gap-2">
                    <div class="neu-inset h-1.5 w-24 overflow-hidden rounded-full">
                      <div class="h-full rounded-full bg-emerald-500" style="width:${r.completionRate}%"></div>
                    </div>
                    <span class="font-bold">${r.completionRate}%</span>
                  </div>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } else if (activeTab === "support") {
      hostEl.innerHTML = `
        <table class="w-full min-w-[740px] text-left text-xs">
          <thead>
            <tr class="border-b border-slate-300/20 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <th class="p-3">ID</th>
              <th class="p-3">Student</th>
              <th class="p-3">Subject</th>
              <th class="p-3">Replies</th>
              <th class="p-3">Status</th>
              <th class="p-3">Submitted</th>
              <th class="p-3">Resolution</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-300/15">
            ${rows
              .map(
                (t) => `
              <tr class="transition hover:bg-slate-500/5">
                <td class="p-3 font-bold">#${t.id}</td>
                <td class="p-3">
                  <div class="flex items-center gap-2">
                    ${t.student ? renderAvatar(t.student.profilePicture, t.student.name || t.student.username) : ""}
                    <span class="font-semibold">${escapeHtml([t.student?.firstName, t.student?.lastName].filter(Boolean).join(" ") || t.student?.name || t.student?.username || "Unknown")}</span>
                  </div>
                </td>
                <td class="p-3 font-bold">${escapeHtml(t.subject)}</td>
                <td class="p-3"><span class="neu-pill px-2 py-0.5 text-[10px] font-bold">${Number(t.replyCount || 0)}</span></td>
                <td class="p-3"><span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  t.status === "RESOLVED" ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                }">${escapeHtml(t.status)}</span></td>
                <td class="p-3 text-slate-500">${formatDueDate(t.createdAt)}</td>
                <td class="max-w-xs break-words p-3 text-slate-500">${escapeHtml(t.resolution || "\u2014")}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } else {
      hostEl.innerHTML = `
        <table class="w-full min-w-[700px] text-left text-xs">
          <thead>
            <tr class="border-b border-slate-300/20 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <th class="p-3">Date &amp; Time</th>
              <th class="p-3">Admin</th>
              <th class="p-3">Target</th>
              <th class="p-3">Action</th>
              <th class="p-3">Change</th>
              <th class="p-3">Reason</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-300/15">
            ${rows
              .map((l) => {
                const meta = AUDIT_LABELS[l.action] || { label: l.action, tone: "bg-slate-500/15 text-slate-600 dark:text-slate-300" };
                const actorDisplay = l.actorDisplayName || (String(l.actorUsername || "").toLowerCase() === "administrator" ? "Administrator" : l.actorUsername);
                const targetDisplay = l.targetDisplayName || (l.targetUsername === "all_students" ? "All Students" : l.targetUsername);
                return `
                  <tr class="transition hover:bg-slate-500/5">
                    <td class="whitespace-nowrap p-3 text-slate-500">${formatDueDate(l.createdAt)}</td>
                    <td class="p-3 font-bold">${escapeHtml(actorDisplay)}</td>
                    <td class="p-3">${escapeHtml(targetDisplay)}</td>
                    <td class="whitespace-nowrap p-3"><span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${meta.tone}">${escapeHtml(meta.label)}</span></td>
                    <td class="whitespace-nowrap p-3">${escapeHtml(l.previousValue)} \u2192 ${escapeHtml(l.newValue)}</td>
                    <td class="max-w-xs break-words p-3 text-slate-500">${escapeHtml(l.reason || "\u2014")}</td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>`;
    }
  }

  async function fetchReport(showFeedback = false) {
    try {
      const { data } = await apiRequest(`/admin/reports?range=${encodeURIComponent(activeRange)}`);
      reportData = data;
      const s = data.summary || {};
      document.getElementById("rep-students").textContent = String(s.totalStudents || 0);
      document.getElementById("rep-students-sub").textContent = `${s.activeStudents || 0} active`;
      document.getElementById("rep-tasks").textContent = `${s.completedTasks || 0} / ${s.totalTasks || 0}`;
      document.getElementById("rep-tasks-sub").textContent = `${s.completionRate || 0}% \u2022 ${s.overdueTasks || 0} overdue`;
      document.getElementById("rep-focus").textContent = formatDuration(s.totalFocusMinutes || 0);
      document.getElementById("rep-focus-sub").textContent = `${s.totalFocusSessions || 0} focus session${s.totalFocusSessions === 1 ? "" : "s"}`;
      document.getElementById("rep-support").textContent = String((s.openTickets || 0) + (s.resolvedTickets || 0));
      document.getElementById("rep-support-sub").textContent = `${s.openTickets || 0} open \u2022 ${s.resolvedTickets || 0} resolved`;
      generatedEl.textContent = `Generated ${formatDueDate(data.generatedAt)}`;
      updateTabCounts();
      renderActiveReport();
      if (showFeedback) showToast("Reports refreshed");
    } catch (err) {
      hostEl.innerHTML = `<div class="p-4 text-xs text-rose-500">${escapeHtml(err.message)}</div>`;
    } finally {
      finishPageLoad();
    }
  }

  tabsEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-report]");
    if (!btn) return;
    activeTab = btn.dataset.report;
    tabsEl.querySelectorAll("[data-report]").forEach((el) => el.classList.toggle("active", el === btn));
    renderActiveReport();
  });

  rangeEl?.addEventListener("change", () => {
    activeRange = rangeEl.value || "all";
    fetchReport();
  });

  searchEl?.addEventListener("input", renderActiveReport);
  filterForm?.addEventListener("submit", (e) => e.preventDefault());
  clearBtn?.addEventListener("click", () => {
    if (searchEl) searchEl.value = "";
    const rangeChanged = activeRange !== "all";
    activeRange = "all";
    if (rangeEl) rangeEl.value = "all";
    if (rangeChanged) fetchReport();
    else renderActiveReport();
  });

  exportBtn?.addEventListener("click", () => {
    const rows = getFilteredRows();
    if (!rows.length) {
      showToast("No rows to export.", "info");
      return;
    }
    if (activeTab === "students") {
      downloadCsv(
        "humanon-student-progress-report.csv",
        ["Student", "Username", "Email", "Completed Tasks", "Total Tasks", "Completion %", "Overdue", "On-Time Rate", "Subjects", "Study Time", "Focus Sessions", "Status"],
        rows.map((r) => [r.name, `@${r.username}`, r.email, r.completedTasks, r.totalTasks, `${r.completionRate}%`, r.overdueTasks, r.onTimeRate !== null ? `${r.onTimeRate}%` : "N/A", r.subjectCount, formatDuration(r.focusMinutes), r.focusSessions, r.isActive ? "ACTIVE" : "DEACTIVATED"])
      );
    } else if (activeTab === "categories") {
      downloadCsv(
        "humanon-task-breakdown-report.csv",
        ["Category", "Total", "Pending", "In Progress", "Completed", "Overdue", "Completion %"],
        rows.map((r) => [r.category, r.total, r.pending, r.inProgress, r.completed, r.overdue, `${r.completionRate}%`])
      );
    } else if (activeTab === "support") {
      downloadCsv(
        "humanon-support-report.csv",
        ["ID", "Student", "Subject", "Replies", "Status", "Submitted", "Resolved At", "Resolution"],
        rows.map((t) => [t.id, `@${t.student?.username || ""}`, t.subject, Number(t.replyCount || 0), t.status, formatDueDate(t.createdAt), t.resolvedAt ? formatDueDate(t.resolvedAt) : "", t.resolution || ""])
      );
    } else {
      downloadCsv(
        "humanon-audit-log-report.csv",
        ["Date", "Admin", "Target", "Action", "Previous", "New", "Reason"],
        rows.map((l) => [formatDueDate(l.createdAt), l.actorDisplayName || l.actorUsername, l.targetDisplayName || (l.targetUsername === "all_students" ? "All Students" : l.targetUsername), AUDIT_LABELS[l.action]?.label || l.action, l.previousValue, l.newValue, l.reason || ""])
      );
    }
  });

  await fetchReport();
}