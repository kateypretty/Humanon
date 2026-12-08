import { apiRequest, getUser } from "./api.js";
import { confirmDialog, escapeHtml, showToast } from "./dom.js";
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

export async function initAdminOverviewPage({ rootEl }) {
  if (!guardAdmin(rootEl)) return;

  const recentUsersEl = document.getElementById("adm-recent-users");
  const recentAnnsEl = document.getElementById("adm-recent-announcements");

  try {
    const [ovRes, usersRes, annsRes] = await Promise.all([
      apiRequest("/admin/overview"),
      apiRequest("/admin/users"),
      apiRequest("/admin/announcements"),
    ]);

    const data = ovRes.data || {};
    document.getElementById("adm-total-users").textContent = data.totalUsers ?? 0;
    document.getElementById("adm-active-users").textContent = `${data.activeUsers ?? 0} active • ${data.adminCount ?? 0} admin(s)`;
    document.getElementById("adm-total-tasks").textContent = data.totalTasks ?? 0;
    document.getElementById("adm-task-meta").textContent = `${data.completedTasks ?? 0} completed • ${data.overdueTasks ?? 0} overdue`;
    document.getElementById("adm-focus-mins").textContent = `${data.totalFocusMinutes ?? 0}m`;
    document.getElementById("adm-subjects-count").textContent = `${data.totalSubjects ?? 0} subjects saved`;
    document.getElementById("adm-ann-count").textContent = data.activeAnnouncements ?? 0;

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
  const searchBtn = searchForm.querySelector("button");
  const tableWrap = document.getElementById("activity-table-wrap");
  const rowsEl = document.getElementById("activity-rows");
  const statusEl = document.getElementById("activity-status");
  const pageEl = document.getElementById("activity-page");
  const previousBtn = document.getElementById("activity-previous");
  const nextBtn = document.getElementById("activity-next");
  const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  const actionLabels = {
    ROLE_CHANGED: "Role changed",
    ACCOUNT_ACTIVATED: "Account activated",
    ACCOUNT_DEACTIVATED: "Account deactivated",
  };

  let page = 1;
  let query = "";
  let loading = false;

  async function loadPage(nextPage, nextQuery = query) {
    if (loading) return;
    loading = true;
    searchBtn.disabled = true;
    previousBtn.disabled = true;
    nextBtn.disabled = true;
    page = nextPage;
    query = nextQuery;
    pageEl.textContent = `Page ${page}`;
    tableWrap.hidden = true;
    rowsEl.replaceChildren();
    statusEl.hidden = false;
    statusEl.textContent = "Loading activity...";

    try {
      const params = new URLSearchParams({ page, q: query });
      const { data = [], hasMore } = (await apiRequest(`/admin/activity?${params}`)) || {};
      rowsEl.innerHTML = data.map((entry) => `
        <tr class="border-b border-slate-400/20 align-top">
          <td class="whitespace-nowrap p-3"><time datetime="${escapeHtml(entry.createdAt)}">${escapeHtml(timeFormat.format(new Date(entry.createdAt)))}</time></td>
          <td class="break-all p-3">@${escapeHtml(entry.actorUsername)}</td>
          <td class="break-all p-3">@${escapeHtml(entry.targetUsername)}</td>
          <td class="p-3">${escapeHtml(actionLabels[entry.action] || entry.action)}</td>
          <td class="whitespace-nowrap p-3">${escapeHtml(entry.previousValue)} → ${escapeHtml(entry.newValue)}</td>
          <td class="max-w-xs whitespace-pre-wrap break-words p-3">${escapeHtml(entry.reason || "—")}</td>
        </tr>`).join("");
      statusEl.textContent = data.length
        ? ""
        : (query ? "No activity matches that username." : "No account changes have been recorded yet.");
      statusEl.hidden = data.length > 0;
      tableWrap.hidden = data.length === 0;
      nextBtn.disabled = !hasMore;
    } catch (err) {
      statusEl.textContent = err.message;
    } finally {
      searchBtn.disabled = false;
      previousBtn.disabled = page === 1;
      loading = false;
      finishPageLoad();
    }
  }

  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    loadPage(1, searchForm.elements.q.value.trim());
  });
  previousBtn.addEventListener("click", () => loadPage(page - 1));
  nextBtn.addEventListener("click", () => loadPage(page + 1));

  await loadPage(1);
}

export async function initAdminUsersPage({ rootEl }) {
  const currentUser = guardAdmin(rootEl);
  if (!currentUser) return;

  const listEl = document.getElementById("admin-users-list");
  const searchEl = document.getElementById("admin-user-search");
  const filterWrap = document.getElementById("admin-user-filters");
  const deactivationDialog = document.getElementById("deactivation-dialog");
  const deactivationForm = deactivationDialog.querySelector("form");
  const deactivationAccount = document.getElementById("deactivation-account");
  const deactivationReason = deactivationForm.elements.reason;
  let allUsers = [];
  let activeFilter = "ALL";
  let updatingUser = false;

  deactivationReason.addEventListener("input", () => {
    deactivationReason.setCustomValidity(
      deactivationReason.value.trim() ? "" : "Enter a reason for deactivation."
    );
  });

  function askForDeactivationReason(userId) {
    const account = allUsers.find((user) => String(user.id) === userId);
    deactivationAccount.textContent = `@${account.username} will be unable to sign in until reactivated.`;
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

  function renderUsers() {
    const q = (searchEl?.value || "").trim().toLowerCase();
    let rows = allUsers;
    if (activeFilter === "STUDENT") rows = rows.filter((u) => u.role === "STUDENT");
    else if (activeFilter === "ADMIN") rows = rows.filter((u) => u.role === "ADMIN");
    else if (activeFilter === "ACTIVE") rows = rows.filter((u) => u.isActive);
    else if (activeFilter === "DEACTIVATED") rows = rows.filter((u) => !u.isActive);

    if (q) {
      rows = rows.filter((u) =>
        [u.username, u.name, u.email, u.role].some((v) => String(v || "").toLowerCase().includes(q))
      );
    }

    listEl.innerHTML = rows.length
      ? rows
          .map((u) => {
            const isSelf = Number(u.id) === Number(currentUser.id);
            const nextRole = u.role === "ADMIN" ? "STUDENT" : "ADMIN";
            return `
              <div class="neu-card flex flex-wrap items-center justify-between gap-4 p-5">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-sm font-extrabold">${escapeHtml(u.name || u.username)}</span>
                    <span class="text-xs text-slate-500">@${escapeHtml(u.username)}</span>
                    <span class="neu-pill px-2.5 py-0.5 text-[10px] font-bold">${escapeHtml(u.role)}</span>
                    <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      u.isActive ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                    }">${u.isActive ? "ACTIVE" : "DEACTIVATED"}</span>
                  </div>
                  <p class="mt-1 text-xs text-slate-500">${escapeHtml(u.email)}</p>
                  <p class="mt-0.5 text-[11px] text-slate-400">
                    ${u.role === "ADMIN" ? "Administrator account" : `${u.taskCount} tasks (${u.completedCount} done) • ${u.subjectCount} subjects • ${u.focusMinutes}m focus`}
                  </p>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  ${
                    isSelf
                      ? '<span class="neu-pill px-3 py-1 text-[11px] font-bold">You (Current Admin)</span>'
                      : `<button type="button" data-role-user="${u.id}" data-next-role="${nextRole}" class="neu-btn px-3.5 py-2 text-xs font-bold">Make ${nextRole === "ADMIN" ? "Admin" : "Student"}</button>
                         <button type="button" data-status-user="${u.id}" data-next-active="${!u.isActive}" class="neu-btn px-3.5 py-2 text-xs font-bold ${
                           u.isActive ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                         }">${u.isActive ? "Deactivate" : "Activate"}</button>`
                  }
                </div>
              </div>`;
          })
          .join("")
      : '<div class="neu-card p-8 text-center text-xs text-slate-500">No matching accounts found.</div>';
  }

  async function loadUsers() {
    try {
      const { data = [] } = await apiRequest("/admin/users");
      allUsers = data;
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

  listEl.addEventListener("click", async (e) => {
    const button = e.target.closest("[data-role-user], [data-status-user]");
    if (!button || updatingUser) return;
    updatingUser = true;

    try {
      if (button.dataset.roleUser) {
        const nextRole = button.dataset.nextRole;
        const ok = await confirmDialog({
          title: "Change Account Role",
          message: `Change this user's role to ${nextRole}?`,
          confirmText: `Set ${nextRole}`,
          danger: false,
        });
        if (!ok) return;

        await apiRequest(`/admin/users/${button.dataset.roleUser}/role`, {
          method: "PATCH",
          body: JSON.stringify({ role: nextRole }),
        });
        showToast(`Role updated to ${nextRole}`);
      } else {
        const nextActive = button.dataset.nextActive === "true";
        let reason;
        if (nextActive) {
          const ok = await confirmDialog({
            title: "Activate Account",
            message: "Allow this user to sign in again?",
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
          body: JSON.stringify({ isActive: nextActive, reason }),
        });
        showToast(nextActive ? "Account activated" : "Account deactivated");
      }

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
  const submitBtn = document.getElementById("ann-submit-btn");
  const fields = annForm.elements;

  function updatePreview() {
    const audience = announcementAudience({
      targetCourse: fields.targetCourse.value,
      targetYearLevel: fields.targetYearLevel.value,
    });
    document.getElementById("announcement-preview-audience").textContent = `${fields.level.value} · ${audience}`;
    document.getElementById("announcement-preview-title").textContent = fields.title.value.trim() || "Announcement title";
    document.getElementById("announcement-preview-body").textContent = fields.body.value.trim() || "Announcement message";
    if (!submitBtn.disabled) {
      submitBtn.textContent = fields.publishAt.value ? "Schedule Announcement" : "Publish Announcement";
    }
  }

  async function loadAudiences() {
    const hint = document.getElementById("announcement-audience-hint");
    try {
      const { data } = (await apiRequest("/admin/announcement-audiences")) || {};
      if (!data) return;
      data.courses.forEach((course) => fields.targetCourse.add(new Option(course, course)));
      data.yearLevels.forEach((year) => fields.targetYearLevel.add(new Option(year, year)));
      hint.textContent = data.courses.length || data.yearLevels.length
        ? "Choosing both fields limits delivery to students who match both."
        : "Courses and year levels appear as students add them to their profiles.";
    } catch (err) {
      hint.textContent = err.message;
    }
  }

  async function loadAnnouncements() {
    try {
      const { data = [] } = await apiRequest("/admin/announcements");
      annListEl.innerHTML = data.length
        ? data
            .map(
              (a) => `
              <div class="neu-card-sm flex flex-wrap items-start justify-between gap-3 p-4 ${a.isActive ? "" : "opacity-60"}">
                <div class="min-w-0 flex-1 space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-sm font-bold">${escapeHtml(a.title)}</span>
                    <span class="neu-pill px-2 py-0.5 text-[10px] font-bold">${escapeHtml(a.level)}</span>
                    <span class="neu-pill px-2 py-0.5 text-[10px] font-bold">${announcementStatus(a)}</span>
                  </div>
                  <p class="text-xs text-slate-500">${escapeHtml(a.body)}</p>
                  <p class="text-xs text-slate-500">${escapeHtml(announcementAudience(a))}</p>
                  <p class="text-xs text-slate-500">
                    Publish time ${announcementDateFormat.format(new Date(a.publishAt || a.createdAt))}
                    ${a.expiresAt ? ` &middot; Expires ${announcementDateFormat.format(new Date(a.expiresAt))}` : ""}
                  </p>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" data-toggle-ann="${a.id}" class="neu-btn px-3 py-1.5 text-xs font-bold">${a.isActive ? "Archive" : "Activate"}</button>
                  <button type="button" data-del-ann="${a.id}" class="neu-btn px-3 py-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">Delete</button>
                </div>
              </div>`
            )
            .join("")
        : '<div class="neu-inset p-6 text-center text-xs text-slate-500">No announcements published yet.</div>';
    } catch (err) {
      annListEl.innerHTML = `<div class="text-xs text-rose-500">${escapeHtml(err.message)}</div>`;
    } finally {
      finishPageLoad();
    }
  }

  annForm.addEventListener("input", updatePreview);
  updatePreview();

  annForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i data-lucide="loader-2" class="h-4 w-4 animate-spin"></i><span>Saving...</span>';
      if (window.lucide) window.lucide.createIcons();
    }

    const fd = new FormData(annForm);
    try {
      const response = await apiRequest("/admin/announcements", {
        method: "POST",
        body: JSON.stringify({
          title: fd.get("title"),
          level: fd.get("level"),
          publishAt: fd.get("publishAt") ? new Date(fd.get("publishAt")).toISOString() : null,
          expiresAt: fd.get("expiresAt") ? new Date(fd.get("expiresAt")).toISOString() : null,
          targetCourse: fd.get("targetCourse") || null,
          targetYearLevel: fd.get("targetYearLevel") || null,
          body: fd.get("body"),
        }),
      });
      annForm.reset();
      showToast(response?.message || "Announcement saved.");
      await loadAnnouncements();
    } catch (err) {
      showToast(err.message, "error");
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
      await apiRequest(`/admin/announcements/${toggleBtn.dataset.toggleAnn}`, { method: "PATCH" });
      await loadAnnouncements();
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
        await apiRequest(`/admin/announcements/${delBtn.dataset.delAnn}`, { method: "DELETE" });
        showToast("Announcement deleted");
        await loadAnnouncements();
      }
    }
  });

  await Promise.all([loadAnnouncements(), loadAudiences()]);
}