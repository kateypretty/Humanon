import { apiRequest } from "./api.js";
import { applyDataColors, escapeHtml, formatDueDate, formatTimeUntil, showToast } from "./dom.js";
import { finishPageLoad, refreshNotificationBadge } from "./layout.js";

function renderBadge(n) {
  if (n.type === "SUPPORT_RESOLVED" || n.type === "SUPPORT_REPLY") {
    return `<span class="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">SUPPORT REPLY</span>`;
  }
  if (n.type === "ANNOUNCEMENT") {
    const lvl = n.level || "INFO";
    const cls =
      lvl === "URGENT"
        ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
        : lvl === "WARNING"
        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
        : "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300";
    return `<span class="rounded-full px-2.5 py-0.5 text-[11px] font-bold ${cls}">UPDATE • ${escapeHtml(lvl)}</span>`;
  }
  const isOverdue = n.type === "OVERDUE";
  return `<span class="rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
    isOverdue ? "bg-rose-500/15 text-rose-600 dark:text-rose-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
  }">${isOverdue ? "OVERDUE" : "DUE SOON"}</span>`;
}

export function initNotificationsPage({ containerEl, metaEl, tabsEl, markAllBtn, restoreBtn }) {
  if (!containerEl) return null;
  let activeTab = "ALL";
  let loadVersion = 0;

  function renderNotifications(res) {
    const rawItems = res?.data || [];
    const activeItems = rawItems.filter((n) => !n.isDismissed);
    const unreadItems = activeItems.filter((n) => !n.isRead);
    const annItems = activeItems.filter((n) => n.type === "ANNOUNCEMENT");
    const dismissedItems = rawItems.filter((n) => n.isDismissed);

    const notifTabLabels = {
      ALL: `Active (${activeItems.length})`,
      UNREAD: `Unread (${unreadItems.length})`,
      ANNOUNCEMENTS: `Announcements (${annItems.length})`,
      DISMISSED: `Dismissed (${dismissedItems.length})`,
    };
    tabsEl?.querySelectorAll("[data-notif-tab]").forEach((btn) => {
      if (notifTabLabels[btn.dataset.notifTab]) btn.textContent = notifTabLabels[btn.dataset.notifTab];
    });

    if (metaEl) {
      const unread = Number(res?.unreadCount || 0);
      metaEl.textContent = `${unread} unread alert${unread === 1 ? "" : "s"}`;
    }

    let items = activeItems;
    if (activeTab === "UNREAD") items = unreadItems;
    else if (activeTab === "ANNOUNCEMENTS") items = annItems;
    else if (activeTab === "DISMISSED") items = dismissedItems;

    containerEl.innerHTML = items.length
      ? items
          .map((n) => {
            const subtitle =
              n.type === "ANNOUNCEMENT" || n.type === "SUPPORT_RESOLVED" || n.type === "SUPPORT_REPLY"
                ? n.message
                : `${n.taskType || "TASK"} • ${n.dueDate ? `${formatDueDate(n.dueDate)} (${formatTimeUntil(n.dueDate)})` : ""}`;

            return `
              <div class="neu-card flex flex-wrap items-center justify-between gap-4 p-4 ${n.isRead ? "opacity-75" : ""}">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    ${!n.isRead && !n.isDismissed ? '<span class="h-2 w-2 shrink-0 rounded-full bg-rose-500" title="Unread"></span>' : ""}
                    <p class="text-sm font-bold">${escapeHtml(n.title)}</p>
                    ${n.subject ? `<span class="rounded-full px-2 py-0.5 text-[11px] font-medium text-white" data-color="${escapeHtml(n.subject.color)}">${escapeHtml(n.subject.name)}</span>` : ""}
                    ${renderBadge(n)}
                  </div>
                  <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">${escapeHtml(subtitle)}</p>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  ${
                    n.taskId && !n.isDismissed
                      ? `<button type="button" data-mark-done="${n.taskId}" class="neu-btn px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">Mark Task Done</button>`
                      : ""
                  }
                  ${
                    !n.isDismissed
                      ? `<button type="button" data-toggle-read="${n.id}" data-next-read="${!n.isRead}" class="neu-btn px-3 py-1.5 text-xs font-semibold">${n.isRead ? "Mark Unread" : "Mark Read"}</button>
                         <button type="button" data-dismiss="${n.id}" class="neu-btn px-3 py-1.5 text-xs font-medium">Dismiss</button>`
                      : '<span class="neu-pill px-2.5 py-0.5 text-[10px] font-bold">DISMISSED</span>'
                  }
                </div>
              </div>`;
          })
          .join("")
      : '<div class="neu-card p-8 text-center space-y-1"><p class="text-sm font-bold">No reminders or updates right now</p><p class="text-xs text-slate-500 dark:text-slate-400">Task reminders appear here automatically within 48 hours of a deadline, along with admin announcements.</p></div>';

    applyDataColors(containerEl);
  }

  async function loadNotifications() {
    const version = ++loadVersion;
    try {
      const res = await apiRequest("/notifications?includeDismissed=true");
      if (version === loadVersion) renderNotifications(res);
    } catch (err) {
      if (version === loadVersion) {
        containerEl.innerHTML = `<div class="neu-card p-4 text-sm text-rose-500">Failed to load notifications: ${escapeHtml(err.message)}</div>`;
      }
    } finally {
      finishPageLoad();
    }
  }

  tabsEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-notif-tab]");
    if (!btn) return;
    activeTab = btn.dataset.notifTab;
    tabsEl.querySelectorAll("[data-notif-tab]").forEach((el) => el.classList.toggle("active", el === btn));
    loadNotifications();
  });

  markAllBtn?.addEventListener("click", async () => {
    await apiRequest("/notifications/read-all", { method: "PATCH" });
    showToast("All notifications marked as read");
    await loadNotifications();
    refreshNotificationBadge();
  });

  restoreBtn?.addEventListener("click", async () => {
    await apiRequest("/notifications/restore-dismissed", { method: "POST" });
    showToast("Dismissed notifications restored");
    if (activeTab === "DISMISSED") {
      activeTab = "ALL";
      tabsEl?.querySelectorAll("[data-notif-tab]").forEach((el) => el.classList.toggle("active", el.dataset.notifTab === "ALL"));
    }
    await loadNotifications();
    refreshNotificationBadge();
  });

  containerEl.addEventListener("click", async (e) => {
    const readBtn = e.target.closest("[data-toggle-read]");
    if (readBtn) {
      await apiRequest(`/notifications/${readBtn.dataset.toggleRead}/read`, {
        method: "PATCH",
        body: JSON.stringify({ isRead: readBtn.dataset.nextRead === "true" }),
      });
      await loadNotifications();
      refreshNotificationBadge();
      return;
    }

    const dismissBtn = e.target.closest("[data-dismiss]");
    if (dismissBtn) {
      await apiRequest(`/notifications/${dismissBtn.dataset.dismiss}/dismiss`, { method: "PATCH" });
      showToast("Notification dismissed", "info");
      await loadNotifications();
      refreshNotificationBadge();
      return;
    }

    const doneBtn = e.target.closest("[data-mark-done]");
    if (doneBtn) {
      await apiRequest(`/tasks/${doneBtn.dataset.markDone}/toggle`, { method: "PATCH" });
      showToast("Task marked as completed!");
      await loadNotifications();
      refreshNotificationBadge();
    }
  });

  loadNotifications();
  return {
    reload: loadNotifications,
    refreshActive(data) {
      if (activeTab !== "DISMISSED") renderNotifications(data);
    },
  };
}