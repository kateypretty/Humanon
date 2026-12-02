import { apiRequest, getUser } from "./api.js";
import { applyDataColors, escapeHtml, formatDueDate, formatTimeUntil, showToast } from "./dom.js";
import { getDismissedAlerts, refreshNotificationBadge } from "./layout.js";

const DISMISSED_KEY = "humanon_dismissed_alerts";

export async function loadNotifications(containerEl, metaEl) {
  containerEl.innerHTML = '<div class="neu-card p-6 text-sm text-slate-500">Loading alerts...</div>';

  try {
    const res = await apiRequest("/notifications");
    const alerts = res?.data || [];
    const dismissed = new Set(getDismissedAlerts());

    if (metaEl) {
      metaEl.textContent = res?.remindersDisabled
        ? "Deadline reminders are turned OFF in Settings."
        : `Showing active overdue tasks and deadlines within the next ${res?.reminderHours || 48} hours.`;
    }

    const visible = alerts.filter((a) => !dismissed.has(`${a.id}:${a.dueDate}`));

    if (getUser().browserNotifications && "Notification" in window && Notification.permission === "granted" && visible.length) {
      const first = visible[0];
      const sentKey = `humanon_notified_${first.id}_${first.dueDate}`;
      if (!sessionStorage.getItem(sentKey)) {
        new Notification(first.title, { body: `Due ${formatDueDate(first.dueDate)}` });
        sessionStorage.setItem(sentKey, "1");
      }
    }

    containerEl.innerHTML = visible.length
      ? visible
          .map((a) => {
            const isOverdue = a.type === "OVERDUE";
            return `
              <div class="neu-card flex flex-wrap items-center justify-between gap-4 p-4">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <p class="text-sm font-bold">${escapeHtml(a.title)}</p>
                    ${a.subject ? `<span class="rounded-full px-2 py-0.5 text-[11px] font-medium text-white" data-color="${escapeHtml(a.subject.color)}">${escapeHtml(a.subject.name)}</span>` : ""}
                    <span class="rounded-full px-2.5 py-0.5 text-[11px] font-bold ${isOverdue ? "bg-rose-500/15 text-rose-600 dark:text-rose-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"}">${isOverdue ? "OVERDUE" : "DUE SOON"}</span>
                  </div>
                  <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    ${escapeHtml(a.taskType || "TASK")} • ${formatDueDate(a.dueDate)} (${escapeHtml(formatTimeUntil(a.dueDate))})
                  </p>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" data-mark-done="${a.id}" class="neu-btn px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">Mark Done</button>
                  <button type="button" data-dismiss="${escapeHtml(`${a.id}:${a.dueDate}`)}" class="neu-btn px-3 py-1.5 text-xs font-medium">Dismiss</button>
                </div>
              </div>`;
          })
          .join("")
      : '<div class="neu-card p-8 text-center text-sm text-slate-500 dark:text-slate-400">No urgent reminders right now.</div>';

    applyDataColors(containerEl);

    if (containerEl.dataset.bound !== "true") {
      containerEl.dataset.bound = "true";
      containerEl.addEventListener("click", async (e) => {
        const dismissBtn = e.target.closest("[data-dismiss]");
        if (dismissBtn) {
          const list = getDismissedAlerts();
          list.push(dismissBtn.dataset.dismiss);
          localStorage.setItem(DISMISSED_KEY, JSON.stringify([...new Set(list)]));
          showToast("Reminder dismissed", "info");
          await loadNotifications(containerEl, metaEl);
          refreshNotificationBadge();
          return;
        }
        const doneBtn = e.target.closest("[data-mark-done]");
        if (doneBtn) {
          await apiRequest(`/tasks/${doneBtn.dataset.markDone}/toggle`, { method: "PATCH" });
          showToast("Task marked as completed!");
          await loadNotifications(containerEl, metaEl);
          refreshNotificationBadge();
        }
      });
    }
  } catch (err) {
    containerEl.innerHTML = `<div class="neu-card p-4 text-sm text-rose-500">Failed to load notifications: ${escapeHtml(err.message)}</div>`;
  }
}