import { apiRequest, getUser } from "./api.js";
import { confirmDialog, escapeHtml, formatDueDate, formatDuration, showToast } from "./dom.js";
import { finishPageLoad } from "./layout.js";

function guardAdmin(rootEl) {
  const user = getUser();
  if (user.role === "ADMIN") return user;
  rootEl.innerHTML = `
    <div class="neu-card mx-auto max-w-lg space-y-3 p-8 text-center">
      <h2 class="text-lg font-extrabold">Admin Access Required</h2>
      <p class="text-xs text-slate-500">Only administrator accounts can open this page.</p>
      <a href="/index.html" class="neu-btn-primary inline-block px-5 py-2 text-xs font-bold">Return to Student Dashboard</a>
    </div>`;
  finishPageLoad();
  return null;
}

const announcementDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function announcementStatus(announcement, now = Date.now()) {
  if (!announcement.isActive) return "Archived";
  if (announcement.publishAt && new Date(announcement.publishAt).getTime() > now) return "Scheduled";
  if (announcement.expiresAt && new Date(announcement.expiresAt).getTime() <= now) return "Expired";
  return "Published";
}

function announcementAudience({ targetCourse, targetYearLevel }) {
  return [targetCourse, targetYearLevel].filter(Boolean).join(" · ") || "All students";
}

let adminActivityChart = null;
let adminTaskChart = null;

function renderAdminCharts(data) {
  if (typeof window.Chart === "undefined") return;
  const isDark = document.documentElement.classList.contains("dark");
  const textColor = isDark ? "#cbd5e1" : "#475569";
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)";
  const accentColor = isDark ? "#f8fafc" : "#161826";

  const weekly = Array.isArray(data.weeklyActivity) ? data.weeklyActivity : [];
  const actCanvas = document.getElementById("adm-activity-chart");
  if (actCanvas) {
    if (adminActivityChart) adminActivityChart.destroy();
    adminActivityChart = new window.Chart(actCanvas, {
      type: "bar",
      data: {
        labels: weekly.map((d) => d.label),
        datasets: [
          {
            label: "Study Minutes",
            data: weekly.map((d) => d.focusMinutes),
            backgroundColor: accentColor,
            borderRadius: 8,
            maxBarThickness: 28,
          },
          {
            label: "Tasks Created",
            data: weekly.map((d) => d.tasksCreated),
            backgroundColor: isDark ? "rgba(148, 163, 184, 0.45)" : "rgba(100, 116, 139, 0.35)",
            borderRadius: 8,
            maxBarThickness: 28,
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

  const taskCanvas = document.getElementById("adm-tasks-chart");
  if (taskCanvas) {
    if (adminTaskChart) adminTaskChart.destroy();
    const todo = Number(data.pendingTasks || 0);
    const inProg = Number(data.inProgressTasks || 0);
    const done = Number(data.completedTasks || 0);
    const hasAny = todo + inProg + done > 0;
    adminTaskChart = new window.Chart(taskCanvas, {
      type: "doughnut",
      data: {
        labels: hasAny ? ["To Do", "In Progress", "Done"] : ["No Tasks Yet"],
        datasets: [
          {
            data: hasAny ? [todo, inProg, done] : [1],
            backgroundColor: hasAny ? ["#64748b", "#f59e0b", "#10b981"] : [gridColor],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "68%",
        plugins: {
          legend: { position: "bottom", labels: { color: textColor, padding: 14, font: { size: 11, weight: "bold" } } },
        },
      },
    });
  }
}

export async function initAdminOverviewPage({ rootEl }) {
  if (!guardAdmin(rootEl)) return;

  const recentUsersEl = document.getElementById("adm-recent-users");
  const recentAnnsEl = document.getElementById("adm-recent-announcements");
  let latestOverview = null;

  try {
    const [ovRes, usersRes, annsRes] = await Promise.all([
      apiRequest("/admin/overview"),
      apiRequest("/admin/users"),
      apiRequest("/admin/announcements"),
    ]);

    const data = ovRes.data || {};
    latestOverview = data;

    document.getElementById("adm-total-users").textContent = data.totalUsers ?? 0;
    document.getElementById("adm-active-users").textContent = `${data.activeUsers ?? 0} active • ${data.studentCount ?? 0} student(s) • ${data.adminCount ?? 0} admin(s)`;
    document.getElementById("adm-total-tasks").textContent = data.totalTasks ?? 0;
    document.getElementById("adm-task-meta").textContent = `${data.completedTasks ?? 0} done • ${data.overdueTasks ?? 0} overdue`;
    document.getElementById("adm-focus-mins").textContent = formatDuration(data.totalFocusMinutes ?? 0);
    document.getElementById("adm-subjects-count").textContent = `${data.totalSubjects ?? 0} subjects saved`;
    const supportTotalEl = document.getElementById("adm-support-total");
    if (supportTotalEl) {
      supportTotalEl.textContent = String(data.totalSupportTickets ?? ((data.openSupportTickets || 0) + (data.resolvedSupportTickets || 0)));
    }
    const supportMetaEl = document.getElementById("adm-support-meta");
    if (supportMetaEl) {
      const openTickets = Number(data.openSupportTickets || 0);
      const resolvedTickets = Number(data.resolvedSupportTickets || 0);
      supportMetaEl.textContent = `${openTickets} open \u2022 ${resolvedTickets} resolved`;
    }

    renderAdminCharts(data);
    window.addEventListener("humanon:theme-changed", () => {
      if (latestOverview) renderAdminCharts(latestOverview);
    });

    const users = (usersRes.data || []).slice(0, 5);
    recentUsersEl.innerHTML = users.length
      ? users
          .map(
            (u) => `
            <div class="neu-card-sm flex items-center justify-between gap-3 p-3.5">
              <div class="min-w-0">
                <p class="truncate text-sm font-bold">${escapeHtml(u.name || u.username)} <span class="text-xs font-normal text-slate-500">@${escapeHtml(u.username)}</span></p>
                <p class="truncate text-[11px] text-slate-500">${escapeHtml(u.email)} • ${u.taskCount} tasks</p>
              </div>
              <span class="neu-pill shrink-0 px-2.5 py-0.5 text-[10px] font-bold">${escapeHtml(u.role)}</span>
            </div>`
          )
          .join("")
      : '<div class="neu-inset p-5 text-center text-xs text-slate-500">No users registered yet.</div>';

    const anns = (annsRes.data || []).slice(0, 5);
    recentAnnsEl.innerHTML = anns.length
      ? anns
          .map(
            (a) => `
            <div class="neu-card-sm flex items-center justify-between gap-3 p-3.5">
              <div class="min-w-0">
                <p class="truncate text-sm font-bold">${escapeHtml(a.title)}</p>
                <p class="truncate text-[11px] text-slate-500">${escapeHtml(a.body)}</p>
              </div>
              <span class="neu-pill shrink-0 px-2.5 py-0.5 text-[10px] font-bold">${announcementStatus(a) === "Published" ? escapeHtml(a.level) : announcementStatus(a)}</span>
            </div>`
          )
          .join("")
      : '<div class="neu-inset p-5 text-center text-xs text-slate-500">No announcements published yet.</div>';
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    finishPageLoad();
  }
}

export async function initAdminActivityPage({ rootEl }) {
  if (!guardAdmin(rootEl)) return;

  const searchForm = document.getElementById("activity-search");
  const queryInput = document.getElementById("activity-query");
  const sortSelect = document.getElementById("activity-sort");
  const clearBtn = document.getElementById("activity-clear-btn");
  const catPills = document.getElementById("activity-category-pills");
  const exportBtn = document.getElementById("activity-export-btn");
  const tableWrap = document.getElementById("activity-table-wrap");
  const rowsEl = document.getElementById("activity-rows");
  const statusEl = document.getElementById("activity-status");
  const pageEl = document.getElementById("activity-page");
  const previousBtn = document.getElementById("activity-previous");
  const nextBtn = document.getElementById("activity-next");

  const ACTION_META = {
    ACCOUNT_ACTIVATED: { label: "Account Activated", tone: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
    ACCOUNT_DEACTIVATED: { label: "Account Deactivated", tone: "bg-rose-500/15 text-rose-600 dark:text-rose-400" },
    ROLE_CHANGED: { label: "Role Changed", tone: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400" },
    SUPPORT_REPLIED: { label: "Support Replied", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
    SUPPORT_RESOLVED: { label: "Support Resolved", tone: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
    ANNOUNCEMENT_CREATED: { label: "Announcement Posted", tone: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400" },
    ANNOUNCEMENT_UPDATED: { label: "Announcement Updated", tone: "bg-slate-500/15 text-slate-600 dark:text-slate-300" },
    ANNOUNCEMENT_DELETED: { label: "Announcement Deleted", tone: "bg-rose-500/15 text-rose-600 dark:text-rose-400" },
  };

  let page = 1;
  let query = "";
  let category = "ALL";
  let sort = "newest";
  let loadedRows = [];
  let loading = false;
  let searchTimer = null;

  function miniAvatar(avatar, username) {
    const ch = escapeHtml((username || "U")[0].toUpperCase());
    if (avatar) {
      return `<img src="${escapeHtml(avatar)}" alt="${escapeHtml(username)}" class="h-6 w-6 shrink-0 rounded-lg object-cover" />`;
    }
    return `<span class="neu-btn-primary inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[10px] font-extrabold">${ch}</span>`;
  }

  function valuePill(val) {
    const upper = String(val || "").toUpperCase();
    let cls = "bg-slate-500/15 text-slate-600 dark:text-slate-300";
    if (upper === "ACTIVE" || upper === "RESOLVED") cls = "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400";
    else if (upper === "DEACTIVATED" || upper === "DELETED" || upper === "URGENT") cls = "bg-rose-500/15 text-rose-600 dark:text-rose-400";
    else if (upper === "OPEN" || upper === "REPLIED" || upper === "WARNING") cls = "bg-amber-500/15 text-amber-700 dark:text-amber-300";
    return `<span class="rounded-full px-2 py-0.5 text-[10px] font-bold ${cls}">${escapeHtml(val || "\u2014")}</span>`;
  }

  async function loadPage(nextPage = page, nextQuery = query, nextCat = category, nextSort = sort) {
    if (loading) return;
    loading = true;
    previousBtn.disabled = true;
    nextBtn.disabled = true;
    page = nextPage;
    query = nextQuery;
    category = nextCat;
    sort = nextSort;

    try {
      const params = new URLSearchParams({ page, q: query, category, sort });
      const res = await apiRequest(`/admin/activity?${params}`);
      const data = res?.data || [];
      loadedRows = data;

      if (res?.summary) {
        const s = res.summary;
        document.getElementById("act-total-count").textContent = String(s.total ?? 0);
        document.getElementById("act-account-count").textContent = String(s.accountCount ?? 0);
        document.getElementById("act-support-count").textContent = String(s.supportCount ?? 0);
        document.getElementById("act-announcement-count").textContent = String(s.announcementCount ?? 0);
        const catCounts = {
          ALL: `All (${s.total ?? 0})`,
          ACCOUNT: `Accounts (${s.accountCount ?? 0})`,
          SUPPORT: `Support (${s.supportCount ?? 0})`,
          ANNOUNCEMENT: `Announcements (${s.announcementCount ?? 0})`,
        };
        catPills?.querySelectorAll("[data-category]").forEach((btn) => {
          if (catCounts[btn.dataset.category]) btn.textContent = catCounts[btn.dataset.category];
        });
      }

      const totalPages = Number(res?.totalPages || 1);
      pageEl.textContent = `Page ${page} of ${totalPages}`;

      rowsEl.innerHTML = data.map((entry) => {
        const meta = ACTION_META[entry.action] || { label: entry.action, tone: "bg-slate-500/15 text-slate-600 dark:text-slate-300" };
        const isAnn = String(entry.action || "").startsWith("ANNOUNCEMENT");
        const actorName = entry.actorDisplayName || (String(entry.actorUsername || "").toLowerCase() === "administrator" ? "Administrator" : entry.actorUsername);
        const targetName = entry.targetDisplayName || (entry.targetUsername === "all_students" ? "All Students" : entry.targetUsername);
        const targetText = isAnn
          ? `<span class="neu-pill inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold"><i data-lucide="users" class="h-3 w-3"></i>${escapeHtml(targetName)}</span>`
          : `<span class="inline-flex items-center gap-2 font-semibold">${miniAvatar(entry.targetAvatar, targetName)}<span>${escapeHtml(targetName)}</span></span>`;
        return `
          <tr class="align-middle transition hover:bg-slate-500/5">
            <td class="whitespace-nowrap p-3 text-slate-500">${escapeHtml(formatDueDate(entry.createdAt))}</td>
            <td class="p-3">
              <span class="inline-flex items-center gap-2 font-bold">${miniAvatar(entry.actorAvatar, actorName)}<span>${escapeHtml(actorName)}</span></span>
            </td>
            <td class="p-3">${targetText}</td>
            <td class="whitespace-nowrap p-3"><span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${meta.tone}">${escapeHtml(meta.label)}</span></td>
            <td class="whitespace-nowrap p-3">
              <span class="inline-flex items-center gap-1.5">${valuePill(entry.previousValue)} <span class="text-slate-400">\u2192</span> ${valuePill(entry.newValue)}</span>
            </td>
            <td class="max-w-xs whitespace-pre-wrap break-words p-3 text-slate-600 dark:text-slate-300">${escapeHtml(entry.reason || "\u2014")}</td>
          </tr>`;
      }).join("");

      statusEl.textContent = data.length
        ? ""
        : (query ? "No activity matches your filter." : "No administrator activity recorded yet.");
      statusEl.hidden = data.length > 0;
      tableWrap.hidden = data.length === 0;
      nextBtn.disabled = !res?.hasMore;
      if (window.lucide) window.lucide.createIcons();
    } catch (err) {
      statusEl.textContent = err.message;
      statusEl.hidden = false;
      tableWrap.hidden = true;
    } finally {
      previousBtn.disabled = page <= 1;
      loading = false;
      finishPageLoad();
    }
  }

  catPills?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-category]");
    if (!btn || btn.dataset.category === category) return;
    catPills.querySelectorAll("[data-category]").forEach((el) => el.classList.toggle("active", el === btn));
    loadPage(1, query, btn.dataset.category, sort);
  });

  queryInput?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadPage(1, queryInput.value.trim(), category, sort), 250);
  });

  sortSelect?.addEventListener("change", () => {
    loadPage(1, query, category, sortSelect.value || "newest");
  });

  clearBtn?.addEventListener("click", () => {
    if (queryInput) queryInput.value = "";
    if (sortSelect) sortSelect.value = "newest";
    catPills?.querySelectorAll("[data-category]").forEach((el) => {
      el.classList.toggle("active", el.dataset.category === "ALL");
    });
    loadPage(1, "", "ALL", "newest");
  });

  searchForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    loadPage(1, queryInput?.value.trim() || "", category, sort);
  });

  exportBtn?.addEventListener("click", () => {
    if (!loadedRows.length) {
      showToast("No activity events to export right now.", "info");
      return;
    }
    const header = ["Date", "Admin", "Target", "Action", "Previous", "New", "Reason"];
    const rows = loadedRows.map((entry) => [
      formatDueDate(entry.createdAt),
      entry.actorDisplayName || (String(entry.actorUsername || "").toLowerCase() === "administrator" ? "Administrator" : entry.actorUsername),
      entry.targetDisplayName || (entry.targetUsername === "all_students" ? "All Students" : entry.targetUsername),
      ACTION_META[entry.action]?.label || entry.action,
      entry.previousValue,
      entry.newValue,
      entry.reason || "",
    ]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
    const csvFilenameByCategory = {
      ALL: "humanon-activity-log.csv",
      ACCOUNT: "humanon-accounts-activity-log.csv",
      SUPPORT: "humanon-support-activity-log.csv",
      ANNOUNCEMENT: "humanon-announcements-activity-log.csv",
    };
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = csvFilenameByCategory[category] || "humanon-activity-log.csv";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Exported activity log to CSV");
  });

  previousBtn.addEventListener("click", () => loadPage(page - 1, query, category, sort));
  nextBtn.addEventListener("click", () => loadPage(page + 1, query, category, sort));

  await loadPage(1);
}

function exportStudentsToCsv(students) {
  if (!students.length) {
    showToast("No students to export right now.", "info");
    return;
  }
  const header = ["First Name", "Middle Name", "Last Name", "Username", "Email", "Date of Birth", "Status", "Tasks", "Completed", "Subjects", "Study Time"];
  const rows = students.map((u) => [
    u.firstName || "",
    u.middleName || "",
    u.lastName || "",
    u.username || "",
    u.email || "",
    u.dateOfBirth || "",
    u.isActive ? "ACTIVE" : "DEACTIVATED",
    Number(u.taskCount) || 0,
    Number(u.completedCount) || 0,
    Number(u.subjectCount) || 0,
    formatDuration(u.focusMinutes || 0),
  ]);
  const csv = [header, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "humanon-students.csv";
  a.click();
  URL.revokeObjectURL(url);
  showToast("Students exported to CSV");
}

export async function initAdminUsersPage({ rootEl }) {
  const currentUser = guardAdmin(rootEl);
  if (!currentUser) return;

  const listEl = document.getElementById("admin-users-list");
  const filterForm = document.getElementById("admin-user-filter-form");
  const searchEl = document.getElementById("admin-user-search");
  const sortEl = document.getElementById("admin-user-sort");
  const clearBtn = document.getElementById("admin-user-clear-btn");
  const exportBtn = document.getElementById("export-students-csv-btn");
  const filterWrap = document.getElementById("admin-user-filters");
  const deactivationDialog = document.getElementById("deactivation-dialog");
  const deactivationForm = deactivationDialog.querySelector("form");
  const deactivationAccount = document.getElementById("deactivation-account");
  const deactivationReason = deactivationForm.elements.reason;

  const viewModal = document.getElementById("view-student-modal");
  const viewBody = document.getElementById("view-student-body");

  let allStudents = [];
  let currentFiltered = [];
  let activeFilter = "ALL";
  let updatingUser = false;

  deactivationReason.addEventListener("input", () => {
    deactivationReason.setCustomValidity(
      deactivationReason.value.trim() ? "" : "Enter a reason for deactivation."
    );
  });

  function askForDeactivationReason(userId) {
    const account = allStudents.find((user) => String(user.id) === userId);
    deactivationAccount.textContent = `@${account?.username || "student"} will be unable to sign in until reactivated.`;
    deactivationForm.reset();
    deactivationReason.setCustomValidity("");
    deactivationDialog.returnValue = "";
    return new Promise((resolve) => {
      deactivationDialog.addEventListener("close", () => {
        resolve(deactivationDialog.returnValue === "deactivate" ? deactivationReason.value.trim() : null);
      }, { once: true });
      deactivationDialog.showModal();
    });
  }

  function renderAvatar(u, sizeClass = "h-11 w-11 text-sm") {
    const label = (u.firstName || u.name || u.username || "S")[0].toUpperCase();
    if (u.profilePicture) {
      return `<img src="${escapeHtml(u.profilePicture)}" alt="${escapeHtml(u.username)}" class="${sizeClass} shrink-0 rounded-xl object-cover shadow-xs" />`;
    }
    return `<div class="neu-btn-primary flex ${sizeClass} shrink-0 items-center justify-center rounded-xl font-extrabold">${escapeHtml(label)}</div>`;
  }

  function openViewStudentModal(u) {
    if (!viewModal || !viewBody || !u) return;
    const fullName = [u.firstName, u.middleName, u.lastName].filter(Boolean).join(" ") || u.name || u.username;
    const joined = u.createdAt ? formatDueDate(u.createdAt) : "—";
    const dob = u.dateOfBirth || "Not set";

    viewBody.innerHTML = `
      <div class="neu-inset flex items-center gap-4 p-4">
        ${renderAvatar(u, "h-16 w-16 text-xl")}
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="truncate text-base font-extrabold tracking-tight">${escapeHtml(fullName)}</h3>
            <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              u.isActive ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
            }">${u.isActive ? "ACTIVE" : "DEACTIVATED"}</span>
          </div>
          <p class="mt-0.5 truncate text-xs text-slate-500">@${escapeHtml(u.username)} • ${escapeHtml(u.email)}</p>
        </div>
      </div>

      <div class="neu-inset space-y-3 p-4">
        <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Personal Information</p>
        <div class="grid gap-3 text-xs sm:grid-cols-2">
          <div class="neu-card-sm p-3">
            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">First Name</p>
            <p class="mt-0.5 font-extrabold">${escapeHtml(u.firstName || "—")}</p>
          </div>
          <div class="neu-card-sm p-3">
            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Middle Name</p>
            <p class="mt-0.5 font-extrabold">${escapeHtml(u.middleName || "—")}</p>
          </div>
          <div class="neu-card-sm p-3">
            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Last Name</p>
            <p class="mt-0.5 font-extrabold">${escapeHtml(u.lastName || "—")}</p>
          </div>
          <div class="neu-card-sm p-3">
            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Date of Birth</p>
            <p class="mt-0.5 font-extrabold">${escapeHtml(dob)}</p>
          </div>
        </div>
      </div>

      <div class="neu-inset space-y-3 p-4">
        <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Account Details</p>
        <div class="grid gap-3 text-xs sm:grid-cols-2">
          <div class="neu-card-sm p-3">
            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Username</p>
            <p class="mt-0.5 font-extrabold">@${escapeHtml(u.username)}</p>
          </div>
          <div class="neu-card-sm p-3">
            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Email Address</p>
            <p class="mt-0.5 break-all font-extrabold">${escapeHtml(u.email)}</p>
          </div>
          <div class="neu-card-sm p-3">
            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Account Role</p>
            <p class="mt-0.5 font-extrabold">${escapeHtml(u.role)}</p>
          </div>
          <div class="neu-card-sm p-3">
            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Joined</p>
            <p class="mt-0.5 font-extrabold">${escapeHtml(joined)}</p>
          </div>
        </div>
      </div>

      <div class="neu-inset grid grid-cols-3 gap-2 p-3.5 text-center">
        <div>
          <p class="text-sm font-extrabold">${u.taskCount || 0} <span class="text-[11px] font-normal text-slate-500">(${u.completedCount || 0} done)</span></p>
          <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Tasks</p>
        </div>
        <div>
          <p class="text-sm font-extrabold">${u.subjectCount || 0}</p>
          <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Subjects</p>
        </div>
        <div>
          <p class="text-sm font-extrabold">${formatDuration(u.focusMinutes || 0)}</p>
          <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Study Time</p>
        </div>
      </div>
    `;

    viewModal.classList.remove("hidden");
    viewModal.classList.add("flex");
    if (window.lucide) window.lucide.createIcons();
  }

  function closeViewStudentModal() {
    viewModal?.classList.add("hidden");
    viewModal?.classList.remove("flex");
  }

  document.getElementById("close-view-student-modal")?.addEventListener("click", closeViewStudentModal);
  viewModal?.addEventListener("click", (e) => {
    if (e.target === viewModal) closeViewStudentModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && viewModal && !viewModal.classList.contains("hidden")) closeViewStudentModal();
  });

  function renderUsers() {
    const q = (searchEl?.value || "").trim().toLowerCase();
    const sortBy = sortEl?.value || "newest";
    let rows = [...allStudents];

    if (activeFilter === "ACTIVE") rows = rows.filter((u) => u.isActive);
    else if (activeFilter === "DEACTIVATED") rows = rows.filter((u) => !u.isActive);

    if (q) {
      rows = rows.filter((u) =>
        [u.username, u.name, u.firstName, u.lastName, u.email].some((v) => String(v || "").toLowerCase().includes(q))
      );
    }

    if (sortBy === "name") {
      rows.sort((a, b) => (a.name || a.username).localeCompare(b.name || b.username));
    } else if (sortBy === "tasks") {
      rows.sort((a, b) => (Number(b.taskCount) || 0) - (Number(a.taskCount) || 0));
    } else if (sortBy === "focus") {
      rows.sort((a, b) => (Number(b.focusMinutes) || 0) - (Number(a.focusMinutes) || 0));
    } else {
      rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    currentFiltered = rows;

    const activeTotal = allStudents.filter((u) => u.isActive).length;
    const deactivatedTotal = allStudents.length - activeTotal;
    const usrPillLabels = {
      ALL: `All (${allStudents.length})`,
      ACTIVE: `Active (${activeTotal})`,
      DEACTIVATED: `Deactivated (${deactivatedTotal})`,
    };
    filterWrap?.querySelectorAll("[data-user-filter]").forEach((btn) => {
      if (usrPillLabels[btn.dataset.userFilter]) btn.textContent = usrPillLabels[btn.dataset.userFilter];
    });

    listEl.innerHTML = rows.length
      ? rows
          .map((u) => {
            const displayName = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.name || u.username;
            const accent = u.isActive ? "#10b981" : "#f43f5e";
            return `
              <div class="neu-card relative overflow-hidden p-5 pl-6 transition">
                <div class="absolute inset-y-3 left-2 w-1 rounded-full opacity-90" style="background:${accent}"></div>
                <div class="flex flex-wrap items-center justify-between gap-4">
                  <div class="flex items-start gap-3.5 min-w-0 flex-1">
                    ${renderAvatar(u, "h-11 w-11 text-sm")}
                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <button type="button" data-view-user="${u.id}" class="text-left text-base font-extrabold tracking-tight hover:underline">${escapeHtml(displayName)}</button>
                        <span class="neu-pill px-2.5 py-0.5 text-[10px] font-bold">@${escapeHtml(u.username)}</span>
                        <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          u.isActive ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                        }">${u.isActive ? "ACTIVE" : "DEACTIVATED"}</span>
                      </div>

                      <div class="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span class="neu-inset inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold">
                          <i data-lucide="mail" class="h-3 w-3"></i>${escapeHtml(u.email)}
                        </span>
                        <span class="neu-inset inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold">
                          <i data-lucide="check-square" class="h-3 w-3"></i>${u.taskCount || 0} tasks (${u.completedCount || 0} done)
                        </span>
                        <span class="neu-inset inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold">
                          <i data-lucide="book-open" class="h-3 w-3"></i>${u.subjectCount || 0} subjects
                        </span>
                        <span class="neu-inset inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold">
                          <i data-lucide="clock" class="h-3 w-3"></i>${formatDuration(u.focusMinutes || 0)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div class="flex shrink-0 flex-wrap items-center gap-2">
                    <button type="button" data-view-user="${u.id}" class="neu-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold">
                      <i data-lucide="eye" class="h-3.5 w-3.5"></i>
                      <span>View</span>
                    </button>
                    <button type="button" data-status-user="${u.id}" data-next-active="${!u.isActive}" class="neu-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold ${
                      u.isActive ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                    }">
                      <i data-lucide="${u.isActive ? "user-x" : "user-check"}" class="h-3.5 w-3.5"></i>
                      <span>${u.isActive ? "Deactivate" : "Activate"}</span>
                    </button>
                  </div>
                </div>
              </div>`;
          })
          .join("")
      : `<div class="neu-card p-10 text-center">
           <p class="text-sm font-bold">No matching student accounts found.</p>
           <p class="mt-1 text-xs text-slate-500">Try clearing your search or switching filter pills above.</p>
         </div>`;

    if (window.lucide) window.lucide.createIcons();
  }

  async function loadUsers() {
    try {
      const { data = [] } = await apiRequest("/admin/users");
      allStudents = data.filter((u) => u.role !== "ADMIN");
      renderUsers();
    } catch (err) {
      listEl.innerHTML = `<div class="neu-card p-4 text-xs text-rose-500">${escapeHtml(err.message)}</div>`;
    } finally {
      finishPageLoad();
    }
  }

  filterWrap?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-user-filter]");
    if (!btn) return;
    activeFilter = btn.dataset.userFilter;
    filterWrap.querySelectorAll("[data-user-filter]").forEach((el) => el.classList.toggle("active", el === btn));
    renderUsers();
  });

  searchEl?.addEventListener("input", renderUsers);
  sortEl?.addEventListener("change", renderUsers);
  filterForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    renderUsers();
  });
  clearBtn?.addEventListener("click", () => {
    if (searchEl) searchEl.value = "";
    if (sortEl) sortEl.value = "newest";
    activeFilter = "ALL";
    filterWrap?.querySelectorAll("[data-user-filter]").forEach((el) => {
      el.classList.toggle("active", el.dataset.userFilter === "ALL");
    });
    renderUsers();
  });

  exportBtn?.addEventListener("click", () => exportStudentsToCsv(currentFiltered));

  listEl.addEventListener("click", async (e) => {
    const viewBtn = e.target.closest("[data-view-user]");
    if (viewBtn) {
      const student = allStudents.find((u) => String(u.id) === String(viewBtn.dataset.viewUser));
      if (student) openViewStudentModal(student);
      return;
    }

    const button = e.target.closest("[data-status-user]");
    if (!button || updatingUser) return;
    updatingUser = true;

    try {
      const nextActive = button.dataset.nextActive === "true";
      let reason;
      if (nextActive) {
        const ok = await confirmDialog({
          title: "Activate Account",
          message: "Allow this student to sign in again?",
          confirmText: "Activate",
          danger: false,
        });
        if (!ok) return;
      } else {
        reason = await askForDeactivationReason(button.dataset.statusUser);
        if (!reason) return;
      }

      await apiRequest(`/admin/users/${button.dataset.statusUser}/status`, {
        method: "PATCH",
        body: JSON.stringify(nextActive ? { isActive: true } : { isActive: false, reason }),
      });
      showToast(nextActive ? "Account activated" : "Account deactivated");
      await loadUsers();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      updatingUser = false;
    }
  });

  await loadUsers();
}
export async function initAdminAnnouncementsPage({ rootEl }) {
  if (!guardAdmin(rootEl)) return;

  const annForm = document.getElementById("announcement-form");
  const annListEl = document.getElementById("announcement-list");
  const annErrorEl = document.getElementById("ann-form-error");
  const submitBtn = document.getElementById("ann-submit-btn");
  const levelInput = document.getElementById("ann-level-input");
  const levelPills = document.getElementById("ann-level-pills");
  const charCountEl = document.getElementById("ann-char-count");
  const searchEl = document.getElementById("ann-search");
  const filterPills = document.getElementById("ann-filter-pills");

  const pubDate = document.getElementById("ann-publish-date");
  const pubHr = document.getElementById("ann-publish-hr");
  const pubMin = document.getElementById("ann-publish-min");
  const pubAmPm = document.getElementById("ann-publish-ampm");
  const expDate = document.getElementById("ann-expire-date");
  const expHr = document.getElementById("ann-expire-hr");
  const expMin = document.getElementById("ann-expire-min");
  const expAmPm = document.getElementById("ann-expire-ampm");
  const clearSchedBtn = document.getElementById("ann-clear-schedule-btn");

  const pad2 = (n) => String(n).padStart(2, "0");
  const hrOpts = `<option value="">Hr</option>` + Array.from({ length: 12 }, (_, i) => i + 1).map((h) => `<option value="${h}">${pad2(h)}</option>`).join("");
  const minOpts = Array.from({ length: 60 }, (_, i) => i).map((m) => `<option value="${pad2(m)}">${pad2(m)}</option>`).join("");
  if (pubHr) pubHr.innerHTML = hrOpts;
  if (expHr) expHr.innerHTML = hrOpts;
  if (pubMin) pubMin.innerHTML = minOpts;
  if (expMin) expMin.innerHTML = minOpts;

  const todayLocal = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  })();
  if (pubDate) pubDate.min = todayLocal;
  if (expDate) expDate.min = todayLocal;

  let allAnnouncements = [];
  let activeAnnFilter = "ALL";
  const fields = annForm.elements;

  function showFormError(msg) {
    if (!annErrorEl) return;
    if (!msg) {
      annErrorEl.classList.add("hidden");
      annErrorEl.textContent = "";
    } else {
      annErrorEl.textContent = msg;
      annErrorEl.classList.remove("hidden");
    }
  }

  function buildIsoFrom12h(dateEl, hrEl, minEl, ampmEl) {
    const dVal = dateEl?.value || "";
    if (!dVal) return { iso: null };
    if (!hrEl?.value) return { error: "Please select an hour (1–12) for the chosen date." };
    let h24 = Number(hrEl.value) % 12;
    if (ampmEl?.value === "PM") h24 += 12;
    const parsed = new Date(`${dVal}T${pad2(h24)}:${pad2(Number(minEl?.value || 0))}`);
    if (Number.isNaN(parsed.getTime())) return { error: "Please choose a valid date and time." };
    return { iso: parsed.toISOString(), date: parsed };
  }

  function syncLevelPills() {
    const cur = levelInput?.value || "INFO";
    levelPills?.querySelectorAll("[data-ann-level]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.annLevel === cur);
    });
  }

  levelPills?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ann-level]");
    if (!btn || !levelInput) return;
    levelInput.value = btn.dataset.annLevel;
    syncLevelPills();
    updatePreview();
  });

  clearSchedBtn?.addEventListener("click", () => {
    if (pubDate) pubDate.value = "";
    if (pubHr) pubHr.value = "";
    if (pubMin) pubMin.value = "00";
    if (pubAmPm) pubAmPm.value = "PM";
    if (expDate) expDate.value = "";
    if (expHr) expHr.value = "";
    if (expMin) expMin.value = "00";
    if (expAmPm) expAmPm.value = "PM";
    updatePreview();
  });

  function updatePreview() {
    const lvl = levelInput?.value || "INFO";
    document.getElementById("announcement-preview-audience").textContent = `${lvl} • All Students`;
    document.getElementById("announcement-preview-title").textContent = fields.title.value.trim() || "Announcement title";
    const bodyText = fields.body.value.trim();
    document.getElementById("announcement-preview-body").textContent = bodyText || "Announcement message";
    if (charCountEl) charCountEl.textContent = `${fields.body.value.length} chars`;
    if (submitBtn && !submitBtn.disabled) {
      submitBtn.innerHTML = pubDate?.value
        ? '<i data-lucide="calendar-clock" class="h-4 w-4"></i><span>Schedule Announcement</span>'
        : '<i data-lucide="send" class="h-4 w-4"></i><span>Publish Announcement</span>';
      if (window.lucide) window.lucide.createIcons();
    }
  }

  function renderAnnouncements() {
    const annCounts = { ALL: allAnnouncements.length, Published: 0, Scheduled: 0, Expired: 0, Archived: 0 };
    allAnnouncements.forEach((a) => {
      const st = announcementStatus(a);
      if (annCounts[st] !== undefined) annCounts[st] += 1;
    });
    filterPills?.querySelectorAll("[data-ann-filter]").forEach((btn) => {
      const key = btn.dataset.annFilter;
      if (annCounts[key] !== undefined) btn.textContent = `${key === "ALL" ? "All" : key} (${annCounts[key]})`;
    });

    const q = (searchEl?.value || "").trim().toLowerCase();
    let rows = [...allAnnouncements];
    if (activeAnnFilter !== "ALL") {
      rows = rows.filter((a) => announcementStatus(a) === activeAnnFilter);
    }
    if (q) {
      rows = rows.filter((a) => [a.title, a.body, a.level].some((v) => String(v || "").toLowerCase().includes(q)));
    }

    const levelAccent = { URGENT: "#f43f5e", WARNING: "#f59e0b", INFO: "#0ea5e9" };
    const levelBadgeClass = {
      URGENT: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
      WARNING: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
      INFO: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
    };

    annListEl.innerHTML = rows.length
      ? rows
          .map((a) => {
            const st = announcementStatus(a);
            const accent = levelAccent[a.level] || "#0ea5e9";
            const badgeCls = levelBadgeClass[a.level] || levelBadgeClass.INFO;
            return `
              <div class="neu-card-sm relative overflow-hidden p-4 pl-5 ${a.isActive ? "" : "opacity-65"}">
                <div class="absolute inset-y-2.5 left-1.5 w-1 rounded-full opacity-90" style="background:${accent}"></div>
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="min-w-0 flex-1 space-y-1.5">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-sm font-extrabold">${escapeHtml(a.title)}</span>
                      <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badgeCls}">${escapeHtml(a.level)}</span>
                      <span class="neu-pill px-2.5 py-0.5 text-[10px] font-bold">${escapeHtml(st)}</span>
                    </div>
                    <p class="text-xs leading-relaxed text-slate-500">${escapeHtml(a.body)}</p>
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      <span class="inline-flex items-center gap-1"><i data-lucide="calendar" class="h-3 w-3"></i>Published ${formatDueDate(a.publishAt || a.createdAt)}</span>
                      ${a.expiresAt ? `<span class="inline-flex items-center gap-1"><i data-lucide="clock" class="h-3 w-3"></i>Expires ${formatDueDate(a.expiresAt)}</span>` : ""}
                      <span class="inline-flex items-center gap-1"><i data-lucide="users" class="h-3 w-3"></i>All Students</span>
                    </div>
                  </div>
                  <div class="flex shrink-0 items-center gap-1.5">
                    <button type="button" data-toggle-ann="${a.id}" class="neu-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold">
                      <i data-lucide="${a.isActive ? "archive" : "rotate-ccw"}" class="h-3.5 w-3.5"></i>
                      <span>${a.isActive ? "Archive" : "Activate"}</span>
                    </button>
                    <button type="button" data-del-ann="${a.id}" class="neu-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                      <i data-lucide="trash-2" class="h-3.5 w-3.5"></i>
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>`;
          })
          .join("")
      : '<div class="neu-inset p-6 text-center text-xs text-slate-500">No announcements match this filter.</div>';

    if (window.lucide) window.lucide.createIcons();
  }

  async function loadAnnouncements() {
    try {
      const { data = [] } = await apiRequest("/admin/announcements");
      allAnnouncements = data;
      renderAnnouncements();
    } catch (err) {
      annListEl.innerHTML = `<div class="text-xs text-rose-500">${escapeHtml(err.message)}</div>`;
    } finally {
      finishPageLoad();
    }
  }

  annForm.addEventListener("input", updatePreview);
  annForm.addEventListener("change", updatePreview);
  searchEl?.addEventListener("input", renderAnnouncements);
  filterPills?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ann-filter]");
    if (!btn) return;
    activeAnnFilter = btn.dataset.annFilter;
    filterPills.querySelectorAll("[data-ann-filter]").forEach((el) => el.classList.toggle("active", el === btn));
    renderAnnouncements();
  });

  syncLevelPills();
  updatePreview();

  annForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showFormError("");

    const title = fields.title.value.trim();
    const body = fields.body.value.trim();
    if (!title || !body) {
      showFormError("Please enter both a title and a message.");
      return;
    }

    const pub = buildIsoFrom12h(pubDate, pubHr, pubMin, pubAmPm);
    if (pub.error) {
      showFormError(pub.error);
      return;
    }
    const exp = buildIsoFrom12h(expDate, expHr, expMin, expAmPm);
    if (exp.error) {
      showFormError(exp.error);
      return;
    }
    if (exp.date && exp.date.getTime() <= Math.max(Date.now(), pub.date ? pub.date.getTime() : 0)) {
      showFormError("Expiration time must be in the future and after the publish time.");
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i data-lucide="loader-2" class="h-4 w-4 animate-spin"></i><span>Saving...</span>';
      if (window.lucide) window.lucide.createIcons();
    }

    try {
      const response = await apiRequest("/admin/announcements", {
        method: "POST",
        body: JSON.stringify({
          title,
          level: levelInput?.value || "INFO",
          publishAt: pub.iso,
          expiresAt: exp.iso,
          targetCourse: null,
          targetYearLevel: null,
          body,
        }),
      });
      annForm.reset();
      if (levelInput) levelInput.value = "INFO";
      syncLevelPills();
      clearSchedBtn?.click();
      showToast(response?.message || "Announcement saved.");
      await loadAnnouncements();
    } catch (err) {
      showFormError(err.message);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        updatePreview();
      }
    }
  });

  annListEl?.addEventListener("click", async (e) => {
    const toggleBtn = e.target.closest("[data-toggle-ann]");
    if (toggleBtn) {
      try {
        await apiRequest(`/admin/announcements/${toggleBtn.dataset.toggleAnn}`, { method: "PATCH" });
        showToast("Announcement status updated");
        await loadAnnouncements();
      } catch (err) {
        showToast(err.message, "error");
      }
      return;
    }

    const delBtn = e.target.closest("[data-del-ann]");
    if (delBtn) {
      const ok = await confirmDialog({
        title: "Delete Announcement",
        message: "Remove this announcement permanently?",
        confirmText: "Delete",
      });
      if (ok) {
        try {
          await apiRequest(`/admin/announcements/${delBtn.dataset.delAnn}`, { method: "DELETE" });
          showToast("Announcement deleted");
          await loadAnnouncements();
        } catch (err) {
          showToast(err.message, "error");
        }
      }
    }
  });

  await loadAnnouncements();
}