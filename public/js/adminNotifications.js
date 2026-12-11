import { apiRequest, getToken, getUser } from "./api.js";
import { escapeHtml, formatDueDate, showToast } from "./dom.js";
import { finishPageLoad, initLayout, refreshNotificationBadge } from "./layout.js";

function renderAdminNotifBadge(type) {
  if (type === "SUPPORT") {
    return '<span class="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">SUPPORT REQUEST</span>';
  }
  if (type === "NEW_STUDENT") {
    return '<span class="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">NEW STUDENT</span>';
  }
  return '<span class="neu-pill px-2.5 py-0.5 text-[10px] font-bold">SYSTEM</span>';
}

export async function initAdminNotificationsPage() {
  await initLayout({
    title: "Notifications",
    subtitle: "New student support requests and account activity alerts",
    waitForData: true,
    loadingText: "Loading notifications...",
  });
  if (!getToken() || getUser().role !== "ADMIN") {
    finishPageLoad();
    return;
  }

  const listEl = document.getElementById("adm-notifications-list");
  const metaEl = document.getElementById("adm-notif-meta");
  const tabsEl = document.getElementById("adm-notif-tabs");
  const markAllBtn = document.getElementById("adm-mark-all-btn");
  const restoreBtn = document.getElementById("adm-restore-btn");
  let activeTab = "ALL";

  async function loadAdminNotifications() {
    try {
      const res = await apiRequest("/admin/notifications?includeDismissed=true");
      const rawItems = res?.data || [];
      const activeItems = rawItems.filter((n) => !n.isDismissed);
      const unreadItems = activeItems.filter((n) => !n.isRead);
      const supportItems = activeItems.filter((n) => n.type === "SUPPORT");
      const studentItems = activeItems.filter((n) => n.type === "NEW_STUDENT");
      const dismissedItems = rawItems.filter((n) => n.isDismissed);

      const admTabLabels = {
        ALL: `Active (${activeItems.length})`,
        UNREAD: `Unread (${unreadItems.length})`,
        SUPPORT: `Support Requests (${supportItems.length})`,
        NEW_STUDENT: `New Students (${studentItems.length})`,
        DISMISSED: `Dismissed (${dismissedItems.length})`,
      };
      tabsEl?.querySelectorAll("[data-adm-notif-tab]").forEach((btn) => {
        if (admTabLabels[btn.dataset.admNotifTab]) btn.textContent = admTabLabels[btn.dataset.admNotifTab];
      });

      if (metaEl) {
        const unread = Number(res?.unreadCount || 0);
        const openSup = Number(res?.openSupportCount || 0);
        metaEl.textContent = `${unread} unread alert${unread === 1 ? "" : "s"} \u2022 ${openSup} open support request${openSup === 1 ? "" : "s"}`;
      }

      let items = activeItems;
      if (activeTab === "UNREAD") items = unreadItems;
      else if (activeTab === "SUPPORT") items = supportItems;
      else if (activeTab === "NEW_STUDENT") items = studentItems;
      else if (activeTab === "DISMISSED") items = dismissedItems;

      listEl.innerHTML = items.length
        ? items
            .map((n) => {
              const targetHref = n.type === "SUPPORT" ? "/admin-support.html" : n.type === "NEW_STUDENT" ? "/admin-users.html" : null;
              const targetLabel = n.type === "SUPPORT" ? "Open Support Inbox" : n.type === "NEW_STUDENT" ? "View Students" : "";
              return `
                <div class="neu-card flex flex-wrap items-center justify-between gap-4 p-4 ${n.isRead ? "opacity-75" : ""}">
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      ${!n.isRead && !n.isDismissed ? '<span class="h-2 w-2 shrink-0 rounded-full bg-rose-500" title="Unread"></span>' : ""}
                      <p class="text-sm font-extrabold">${escapeHtml(n.title)}</p>
                      ${renderAdminNotifBadge(n.type)}
                    </div>
                    <p class="mt-1 text-xs text-slate-500">${escapeHtml(n.message)}</p>
                    <p class="mt-1 text-[11px] text-slate-400">${formatDueDate(n.createdAt)}</p>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    ${targetHref ? `<a href="${targetHref}" class="neu-btn-primary px-3 py-1.5 text-xs font-bold">${targetLabel}</a>` : ""}
                    ${
                      !n.isDismissed
                        ? `<button type="button" data-adm-read="${n.id}" data-next-read="${!n.isRead}" class="neu-btn px-3 py-1.5 text-xs font-semibold">${n.isRead ? "Mark Unread" : "Mark Read"}</button>
                           <button type="button" data-adm-dismiss="${n.id}" class="neu-btn px-3 py-1.5 text-xs font-semibold">Dismiss</button>`
                        : '<span class="neu-pill px-2.5 py-0.5 text-[10px] font-bold">DISMISSED</span>'
                    }
                  </div>
                </div>`;
            })
            .join("")
        : '<div class="neu-card p-8 text-center space-y-1"><p class="text-sm font-bold">No alerts in this view</p><p class="text-xs text-slate-500">New student support requests and account registrations appear here automatically.</p></div>';

      if (window.lucide) window.lucide.createIcons();
    } catch (err) {
      listEl.innerHTML = `<div class="neu-card p-4 text-xs text-rose-500">${escapeHtml(err.message)}</div>`;
    } finally {
      finishPageLoad();
    }
  }

  tabsEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-adm-notif-tab]");
    if (!btn) return;
    activeTab = btn.dataset.admNotifTab;
    tabsEl.querySelectorAll("[data-adm-notif-tab]").forEach((el) => el.classList.toggle("active", el === btn));
    loadAdminNotifications();
  });

  markAllBtn?.addEventListener("click", async () => {
    await apiRequest("/admin/notifications/read-all", { method: "PATCH" });
    showToast("All notifications marked as read");
    await loadAdminNotifications();
    refreshNotificationBadge();
  });

  restoreBtn?.addEventListener("click", async () => {
    await apiRequest("/admin/notifications/restore-dismissed", { method: "POST" });
    showToast("Dismissed notifications restored");
    if (activeTab === "DISMISSED") {
      activeTab = "ALL";
      tabsEl?.querySelectorAll("[data-adm-notif-tab]").forEach((el) => el.classList.toggle("active", el.dataset.admNotifTab === "ALL"));
    }
    await loadAdminNotifications();
    refreshNotificationBadge();
  });

  listEl?.addEventListener("click", async (e) => {
    const readBtn = e.target.closest("[data-adm-read]");
    if (readBtn) {
      await apiRequest(`/admin/notifications/${readBtn.dataset.admRead}/read`, {
        method: "PATCH",
        body: JSON.stringify({ isRead: readBtn.dataset.nextRead === "true" }),
      });
      await loadAdminNotifications();
      refreshNotificationBadge();
      return;
    }

    const dismissBtn = e.target.closest("[data-adm-dismiss]");
    if (dismissBtn) {
      await apiRequest(`/admin/notifications/${dismissBtn.dataset.admDismiss}/dismiss`, { method: "PATCH" });
      showToast("Notification dismissed");
      await loadAdminNotifications();
      refreshNotificationBadge();
    }
  });

  await loadAdminNotifications();
}