import { apiRequest, getUser } from "./api.js";
import { confirmDialog, escapeHtml, formatDueDate, showToast } from "./dom.js";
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
              <span class="neu-pill shrink-0 px-2.5 py-0.5 text-[10px] font-bold">${a.isActive ? escapeHtml(a.level) : "ARCHIVED"}</span>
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

export async function initAdminUsersPage({ rootEl }) {
  const currentUser = guardAdmin(rootEl);
  if (!currentUser) return;

  const listEl = document.getElementById("admin-users-list");
  const searchEl = document.getElementById("admin-user-search");
  const filterWrap = document.getElementById("admin-user-filters");
  let allUsers = [];
  let activeFilter = "ALL";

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
    const roleBtn = e.target.closest("[data-role-user]");
    if (roleBtn) {
      const nextRole = roleBtn.dataset.nextRole;
      const ok = await confirmDialog({
        title: "Change Account Role",
        message: `Change this user's role to ${nextRole}?`,
        confirmText: `Set ${nextRole}`,
        danger: false,
      });
      if (ok) {
        await apiRequest(`/admin/users/${roleBtn.dataset.roleUser}/role`, {
          method: "PATCH",
          body: JSON.stringify({ role: nextRole }),
        });
        showToast(`Role updated to ${nextRole}`);
        loadUsers();
      }
      return;
    }

    const statusBtn = e.target.closest("[data-status-user]");
    if (statusBtn) {
      const nextActive = statusBtn.dataset.nextActive === "true";
      const ok = await confirmDialog({
        title: nextActive ? "Activate Account" : "Deactivate Account",
        message: nextActive
          ? "Allow this user to sign in again?"
          : "Pause this account? They will not be able to sign in until reactivated.",
        confirmText: nextActive ? "Activate" : "Deactivate",
        danger: !nextActive,
      });
      if (ok) {
        await apiRequest(`/admin/users/${statusBtn.dataset.statusUser}/status`, {
          method: "PATCH",
          body: JSON.stringify({ isActive: nextActive }),
        });
        showToast(nextActive ? "Account activated" : "Account deactivated");
        loadUsers();
      }
    }
  });

  await loadUsers();
}

export async function initAdminAnnouncementsPage({ rootEl }) {
  if (!guardAdmin(rootEl)) return;

  const annForm = document.getElementById("announcement-form");
  const annListEl = document.getElementById("announcement-list");
  const submitBtn = document.getElementById("ann-submit-btn");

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
                    <span class="neu-pill px-2 py-0.5 text-[10px] font-bold">${a.isActive ? "ACTIVE" : "ARCHIVED"}</span>
                  </div>
                  <p class="text-xs text-slate-500">${escapeHtml(a.body)}</p>
                  <p class="text-[11px] text-slate-400">
                    Posted ${formatDueDate(a.createdAt)}${a.expiresAt ? ` • Expires ${formatDueDate(a.expiresAt)}` : ""}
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

  annForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i data-lucide="loader-2" class="h-4 w-4 animate-spin"></i><span>Publishing...</span>';
      if (window.lucide) window.lucide.createIcons();
    }

    const fd = new FormData(annForm);
    try {
      await apiRequest("/admin/announcements", {
        method: "POST",
        body: JSON.stringify({
          title: fd.get("title"),
          level: fd.get("level"),
          expiresAt: fd.get("expiresAt") || null,
          body: fd.get("body"),
        }),
      });
      annForm.reset();
      showToast("Announcement published!");
      await loadAnnouncements();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = "<span>Publish Announcement</span>";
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

  await loadAnnouncements();
}