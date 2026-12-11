import { apiRequest, getToken, getUser, logout, setAuth } from "./api.js";
import { escapeHtml, formatDueDate } from "./dom.js";
import { initFocusBackgroundWatcher } from "./focusWatcher.js";
import { initTaskModal } from "./taskModal.js";
import { applyTheme, getSavedTheme, toggleTheme } from "./theme.js";

const SIDEBAR_KEY = "humanon_sidebar_collapsed";

const STUDENT_NAV = [
  { href: "/index.html", label: "Dashboard", icon: "layout-dashboard" },
  { href: "/tasks.html", label: "My Tasks", icon: "check-square" },
  { href: "/subjects.html", label: "Subjects", icon: "book-open" },
  { href: "/focus.html", label: "Focus Timer", icon: "timer" },
  { href: "/analytics.html", label: "Analytics", icon: "bar-chart-3" },
  { href: "/calendar.html", label: "Calendar", icon: "calendar" },
  { href: "/support.html", label: "Student Support", icon: "circle-help", hasStudentSupportBadge: true },
];

const ADMIN_NAV = [
  { href: "/admin.html", label: "Dashboard", icon: "layout-dashboard" },
  { href: "/admin-users.html", label: "User Management", icon: "users" },
  { href: "/admin-engagement.html", label: "Student Engagement", icon: "bar-chart-3" },
  { href: "/admin-announcements.html", label: "Announcements", icon: "megaphone" },
  { href: "/admin-support.html", label: "Support Inbox", icon: "inbox", hasSupportBadge: true },
  { href: "/admin-activity.html", label: "Activity Log", icon: "history" },
  { href: "/admin-reports.html", label: "Reports", icon: "file-bar-chart-2" },
];

const STUDENT_ONLY_PATHS = new Set([...STUDENT_NAV.map((n) => n.href), "/notifications.html"]);
const ADMIN_ONLY_PATHS = new Set([
  ...ADMIN_NAV.map((item) => item.href),
  "/admin-notifications.html",
]);

// Sync theme immediately so light/dark variables apply on frame 0
applyTheme(getSavedTheme());

function mountPreBootOverlay() {
  if (document.getElementById("pre-layout-loader")) return;
  const overlay = document.createElement("div");
  overlay.id = "pre-layout-loader";
  overlay.className = "neu-boot-overlay";
  overlay.innerHTML = `
    <div class="neu-boot-box">
      <div class="neu-boot-spinner"></div>
      <p class="neu-boot-text">Loading...</p>
    </div>`;
  document.body.appendChild(overlay);
}

export function showCenterLoadingModal() {
  const modal = document.getElementById("center-loading-modal");
  if (modal) modal.classList.remove("neu-hidden", "hidden");
}

export function finishPageLoad() {
  const host = document.getElementById("page-content-host");
  if (host) host.classList.remove("neu-hidden", "hidden");

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.getElementById("pre-layout-loader")?.remove();
      document.getElementById("center-loading-modal")?.classList.add("neu-hidden");
    });
  });
}

export function syncSidebarThemeUI(theme) {
  const isDark = theme === "dark";
  const switchBtn = document.getElementById("dark-mode-switch");
  const thumbEl = document.getElementById("dark-mode-thumb");
  const labelEl = document.getElementById("sidebar-theme-label");
  const iconWrap = document.getElementById("sidebar-theme-icon-wrap");

  switchBtn?.setAttribute("aria-checked", String(isDark));
  if (labelEl) labelEl.textContent = isDark ? "ON" : "OFF";
  if (switchBtn) {
    switchBtn.classList.toggle("bg-white", isDark);
    switchBtn.classList.toggle("bg-slate-900", !isDark);
  }
  if (thumbEl) {
    thumbEl.classList.toggle("translate-x-5", isDark);
    thumbEl.classList.toggle("translate-x-0", !isDark);
    thumbEl.classList.toggle("bg-slate-900", isDark);
    thumbEl.classList.toggle("bg-white", !isDark);
  }
  if (iconWrap) {
    iconWrap.innerHTML = `<i data-lucide="${isDark ? "sun" : "moon"}" class="h-[18px] w-[18px] shrink-0"></i>`;
    if (window.lucide) window.lucide.createIcons();
  }
}

function renderAnnouncementBanner(ann) {
  const host = document.getElementById("announcement-banner-host");
  if (!host) return;
  if (!ann) {
    host.innerHTML = "";
    return;
  }

  const badgeClass =
    ann.level === "URGENT"
      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
      : ann.level === "WARNING"
      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
      : "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300";

  host.innerHTML = `
    <div class="neu-card-sm mb-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div class="flex items-center gap-3 min-w-0 flex-1">
        <span class="rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${badgeClass}">${escapeHtml(ann.level || "INFO")}</span>
        <p class="text-xs font-semibold">
          <span class="font-extrabold">${escapeHtml(ann.title)}:</span> ${escapeHtml(ann.message)}
        </p>
      </div>
      <button type="button" id="dismiss-top-announcement" data-ann-notif="${ann.id}" class="neu-btn px-3 py-1 text-[11px] font-bold">Dismiss</button>
    </div>`;

  document.getElementById("dismiss-top-announcement")?.addEventListener("click", async (e) => {
    const id = e.currentTarget.dataset.annNotif;
    try {
      await apiRequest(`/notifications/${id}/dismiss`, { method: "PATCH" });
      host.innerHTML = "";
      refreshNotificationBadge();
    } catch {}
  });
}

export async function refreshNotificationBadge() {
  const user = getUser();
  if (user.role === "ADMIN") {
    try {
      const res = await apiRequest("/admin/notifications");
      const openSupport = Number(res?.openSupportCount || 0);
      const unread = Number(res?.unreadCount || 0);

      const supportBadge = document.getElementById("nav-support-badge");
      const supportDotCollapsed = document.getElementById("nav-support-dot-collapsed");
      const headerDot = document.getElementById("header-notif-dot");

      if (supportBadge) {
        supportBadge.textContent = openSupport > 99 ? "99+" : String(openSupport);
        supportBadge.classList.toggle("hidden", openSupport === 0);
      }
      if (supportDotCollapsed) supportDotCollapsed.classList.toggle("hidden", openSupport === 0);
      if (headerDot) headerDot.classList.toggle("hidden", unread === 0);
      return res;
    } catch {
      return null;
    }
  }

  try {
    const res = await apiRequest("/notifications");
    const items = res?.data || [];
    const unread = Number(res?.unreadCount ?? items.filter((n) => !n.isRead && !n.isDismissed).length);

    const unreadSupport = Number(res?.unreadSupportCount || 0);
    const supportBadge = document.getElementById("nav-student-support-badge");
    const supportDotCollapsed = document.getElementById("nav-student-support-dot-collapsed");
    const headerDot = document.getElementById("header-notif-dot");

    if (supportBadge) {
      supportBadge.textContent = unreadSupport > 9 ? "9+" : String(unreadSupport);
      supportBadge.classList.toggle("hidden", unreadSupport === 0);
    }
    if (supportDotCollapsed) supportDotCollapsed.classList.toggle("hidden", unreadSupport === 0);
    if (headerDot) headerDot.classList.toggle("hidden", unread === 0);

    const latestAnn = items.find((n) => n.type === "ANNOUNCEMENT" && !n.isDismissed && !n.isRead);
    renderAnnouncementBanner(latestAnn || null);

    const unreadItems = items.filter((n) => !n.isRead && !n.isDismissed);
    if (user.browserNotifications && "Notification" in window && Notification.permission === "granted" && unreadItems.length) {
      const first = unreadItems[0];
      const sentKey = `humanon_notified_db_${first.id}`;
      if (!sessionStorage.getItem(sentKey)) {
        new Notification(first.title, {
          body: first.dueDate ? `Due ${formatDueDate(first.dueDate)}` : first.message || "New alert in Humanon",
        });
        sessionStorage.setItem(sentKey, "1");
      }
    }
    return res;
  } catch {}
}

export async function initLayout({
  title,
  subtitle = "",
  waitForData = false,
  onTaskCreated,
  onTaskSaved,
  onNotificationsRefreshed,
} = {}) {
  if (!getToken()) {
    window.location.href = "/login.html";
    return;
  }

  document.body.classList.add("neu-body");
  mountPreBootOverlay();

  let user = getUser();
  const profileSyncPromise = apiRequest("/auth/profile")
    .then((profileRes) => {
      if (profileRes?.data) {
        setAuth(getToken(), profileRes.data);
        return profileRes.data;
      }
      return null;
    })
    .catch((err) => {
      if (String(err?.message || "").toLowerCase().includes("deactivated")) {
        logout();
      }
      return null;
    });

  // Only block rendering the shell if cached role is missing; otherwise verify in background so the blurred shell shows immediately
  if (!user.role) {
    const fresh = await profileSyncPromise;
    if (fresh) user = fresh;
  }

  const isAdmin = user.role === "ADMIN";
  const currentPath = window.location.pathname === "/" ? "/index.html" : window.location.pathname;

  if (currentPath === "/settings.html") {
    window.location.replace(isAdmin ? "/admin.html" : "/index.html");
    return;
  }
  if (isAdmin && STUDENT_ONLY_PATHS.has(currentPath)) {
    window.location.replace("/admin.html");
    return;
  }
  if (!isAdmin && ADMIN_ONLY_PATHS.has(currentPath)) {
    window.location.replace("/index.html");
    return;
  }

  const activeTheme = applyTheme(localStorage.getItem("humanon_theme") || user.theme || getSavedTheme());
  const isDark = activeTheme === "dark";
  const isCollapsed = localStorage.getItem(SIDEBAR_KEY) === "true";
  const navItems = isAdmin ? ADMIN_NAV : STUDENT_NAV;

  if (!document.querySelector('link[rel="icon"]')) {
    const iconLink = document.createElement("link");
    iconLink.rel = "icon";
    iconLink.type = "image/png";
    iconLink.href = "/images/humanon_logo.png";
    document.head.appendChild(iconLink);
  }
  document.body.classList.toggle("sidebar-collapsed", isCollapsed);

  const todayText = new Date().toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  const initialAvatar = escapeHtml((user.firstName || user.name || user.username || "U")[0].toUpperCase());
  const avatarMarkup = user.profilePicture
    ? `<img src="${escapeHtml(user.profilePicture)}" alt="Avatar" class="h-7 w-7 rounded-xl object-cover" />`
    : `<span class="neu-btn-primary flex h-7 w-7 items-center justify-center rounded-xl text-xs font-extrabold">${initialAvatar}</span>`;

  const renderNavLinks = (items) =>
    items
      .map((item) => {
        const active = currentPath === item.href;
        return `
          <a href="${item.href}" title="${item.label}"
            class="neu-nav-link relative flex items-center justify-between gap-3 px-3.5 py-3 text-sm ${active ? "active" : ""}">
            <span class="flex items-center gap-3 min-w-0">
              <i data-lucide="${item.icon}" class="h-[18px] w-[18px] shrink-0"></i>
              <span class="sidebar-label truncate">${item.label}</span>
            </span>
            ${
              item.hasStudentSupportBadge
                ? `<span id="nav-student-support-badge" class="sidebar-label hidden rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">0</span>
                   <span id="nav-student-support-dot-collapsed" class="collapsed-only-dot hidden absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-rose-500"></span>`
                : item.hasSupportBadge
                ? `<span id="nav-support-badge" class="sidebar-label hidden rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">0</span>
                   <span id="nav-support-dot-collapsed" class="collapsed-only-dot hidden absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-rose-500"></span>`
                : ""
            }
          </a>`;
      })
      .join("");

  const notifHref = isAdmin ? "/admin-notifications.html" : "/notifications.html";
  const headerRightControls = `
    <a href="${notifHref}" title="Notifications" aria-label="Notifications" class="neu-nav-trigger neu-btn relative flex h-10 w-10 items-center justify-center rounded-2xl">
      <i data-lucide="bell" class="h-[18px] w-[18px]"></i>
      <span id="header-notif-dot" class="hidden absolute top-2 right-2 h-2 w-2 rounded-full bg-rose-500"></span>
    </a>`;

  const appShell = document.getElementById("app-shell");
  const pageContent = appShell.innerHTML;

  appShell.innerHTML = `
    <div id="center-loading-modal" class="neu-boot-overlay">
      <div class="neu-boot-box">
        <div class="neu-boot-spinner"></div>
        <p class="neu-boot-text">Loading...</p>
      </div>
    </div>

    <div class="flex min-h-screen">
      <div id="sidebar-backdrop" class="fixed inset-0 z-20 hidden bg-black/45 backdrop-blur-xs lg:hidden"></div>

      <aside id="sidebar" class="neu-sidebar fixed inset-y-0 left-0 z-30 flex h-screen -translate-x-full flex-col lg:sticky lg:top-0 lg:h-screen lg:translate-x-0">
        <div class="sidebar-brand-row flex h-[72px] items-center justify-between gap-2 px-5">
          <a href="${isAdmin ? "/admin.html" : "/index.html"}" class="flex items-center gap-3 min-w-0">
            <img src="/images/humanon_logo.png" alt="Humanon Logo" class="h-10 w-10 shrink-0 object-contain drop-shadow-sm" />
            <div class="brand-text truncate">
              <p class="text-base font-extrabold tracking-tight">Humanon</p>
              <p class="text-[11px] font-medium text-slate-500">${isAdmin ? "Admin Console" : "Study & Task Hub"}</p>
            </div>
          </a>
          <button id="sidebar-collapse-btn" type="button" title="Collapse or expand sidebar" aria-label="Collapse or expand sidebar"
            class="neu-btn hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl lg:inline-flex">
            <i id="sidebar-collapse-icon" data-lucide="panel-left-close" class="h-4 w-4 transition-transform"></i>
          </button>
        </div>

        <nav class="flex-1 space-y-5 overflow-y-auto px-4 py-5">
          <div>
            <p class="menu-heading mb-2.5 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">${isAdmin ? "Admin Menu" : "Main Menu"}</p>
            <div class="space-y-2.5">${renderNavLinks(navItems)}</div>
          </div>
        </nav>

        <div class="p-4">
          <div class="sidebar-theme-box neu-inset flex items-center justify-between px-3.5 py-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <span id="sidebar-theme-icon-wrap" class="inline-flex shrink-0">
                <i data-lucide="${isDark ? "sun" : "moon"}" class="h-[18px] w-[18px] shrink-0"></i>
              </span>
              <div class="sidebar-label truncate">
                <p class="text-xs font-bold">Dark Mode</p>
                <p id="sidebar-theme-label" class="text-[11px] text-slate-500">${isDark ? "ON" : "OFF"}</p>
              </div>
            </div>
            <button id="dark-mode-switch" type="button" role="switch" aria-checked="${isDark}" aria-label="Toggle Dark Mode"
              class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                isDark ? "bg-white" : "bg-slate-900"
              }">
              <span id="dark-mode-thumb"
                class="pointer-events-none inline-block h-5 w-5 transform rounded-full shadow-sm transition duration-200 ${
                  isDark ? "translate-x-5 bg-slate-900" : "translate-x-0 bg-white"
                }"></span>
            </button>
          </div>
        </div>
      </aside>

      <div class="flex min-w-0 flex-1 flex-col">
        <header class="neu-header sticky top-0 z-20 flex h-[72px] items-center justify-between gap-3 px-4 lg:px-8">
          <div class="flex items-center gap-3 min-w-0">
            <button id="mobile-menu-btn" type="button" class="neu-btn rounded-xl p-2.5 lg:hidden" aria-label="Open menu">
              <i data-lucide="menu" class="h-4 w-4"></i>
            </button>
            <div class="min-w-0">
              <div class="flex items-center gap-2.5">
                <h1 class="truncate text-xl font-extrabold tracking-tight">${escapeHtml(title || "Humanon")}</h1>
                <span class="neu-pill hidden px-3 py-0.5 text-[11px] font-semibold sm:inline-block">${todayText}</span>
              </div>
              ${subtitle ? `<p class="hidden truncate text-xs text-slate-500 sm:block">${escapeHtml(subtitle)}</p>` : ""}
            </div>
          </div>

          <div class="flex items-center gap-2.5 sm:gap-3">
            ${headerRightControls}

            <div class="relative">
              <button id="user-menu-btn" type="button" aria-expanded="false" aria-haspopup="true"
                class="neu-btn flex items-center gap-2 py-1.5 pr-3 pl-1.5 text-left">
                <span id="header-user-avatar">${avatarMarkup}</span>
                <span id="header-user-name" class="hidden text-xs font-bold sm:inline">${escapeHtml(user.username || (isAdmin ? "Admin" : "Student"))}</span>
                <i data-lucide="chevron-down" class="h-3.5 w-3.5 text-slate-400"></i>
              </button>

              <div id="user-dropdown"
                class="neu-card-sm invisible absolute right-0 mt-2.5 w-56 origin-top-right scale-95 py-2 opacity-0 transition-all duration-150">
                <div class="border-b border-slate-300/30 px-4 py-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <p class="truncate text-xs font-bold">${escapeHtml(user.username || "Account")}</p>
                    <span class="neu-pill px-2 py-0.5 text-[9px] font-extrabold">${escapeHtml(user.role || "STUDENT")}</span>
                  </div>
                  <p class="truncate text-[11px] text-slate-500">${escapeHtml(user.email || "Signed in")}</p>
                </div>
                <a href="/profile.html" class="neu-nav-trigger flex items-center gap-2.5 px-4 py-2 text-xs font-semibold hover:opacity-75">
                  <i data-lucide="user" class="h-4 w-4"></i>
                  <span>My Profile</span>
                </a>
                <div class="my-1 border-t border-slate-300/30"></div>
                <button id="dropdown-logout-btn" type="button"
                  class="flex w-full items-center gap-2.5 px-4 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
                  <i data-lucide="log-out" class="h-4 w-4"></i>
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          </div>
        </header>

        <main class="flex-1 p-4 lg:p-8">
          <div id="page-content-host" class="${waitForData ? "neu-hidden" : ""}">
            ${isAdmin ? "" : '<div id="announcement-banner-host"></div>'}
            ${pageContent}
          </div>
        </main>
      </div>
    </div>
  `;

  if (!isAdmin) {
    initTaskModal({
      onSaved: () => {
        refreshNotificationBadge();
        if (typeof onTaskSaved === "function") onTaskSaved();
        else if (typeof onTaskCreated === "function") onTaskCreated();
      },
    });
    if (currentPath !== "/focus.html") {
      initFocusBackgroundWatcher();
    }
  }

  if (window.lucide) window.lucide.createIcons();

  // Wait 2 animation frames so Tailwind compiles the sidebar/header before revealing the blurred shell
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  document.body.classList.add("app-ready");
  document.getElementById("pre-layout-loader")?.remove();
  if (!waitForData) finishPageLoad();

  // If background profile sync noticed a role mismatch, redirect cleanly
  profileSyncPromise.then((fresh) => {
    if (!fresh) return;
    const freshAdmin = fresh.role === "ADMIN";
    if (freshAdmin !== isAdmin) {
      window.location.replace(freshAdmin ? "/admin.html" : "/index.html");
    }
  });

  document.querySelectorAll(".neu-nav-link, .neu-nav-trigger").forEach((link) => {
    link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const href = link.getAttribute("href");
      if (!href || href === currentPath) return;
      e.preventDefault();
      showCenterLoadingModal();
      window.location.href = href;
    });
  });

  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  const toggleMobile = (open) => {
    sidebar.classList.toggle("-translate-x-full", !open);
    backdrop.classList.toggle("hidden", !open);
  };
  document.getElementById("mobile-menu-btn")?.addEventListener("click", () => toggleMobile(true));
  backdrop?.addEventListener("click", () => toggleMobile(false));

  document.getElementById("sidebar-collapse-btn")?.addEventListener("click", () => {
    const collapsed = document.body.classList.toggle("sidebar-collapsed");
    localStorage.setItem(SIDEBAR_KEY, String(collapsed));
  });

  document.getElementById("dark-mode-switch")?.addEventListener("click", async () => {
    const nextTheme = toggleTheme();
    syncSidebarThemeUI(nextTheme);
    window.dispatchEvent(new CustomEvent("humanon:theme-changed", { detail: nextTheme }));
    try {
      const res = await apiRequest("/auth/settings", {
        method: "PUT",
        body: JSON.stringify({ theme: nextTheme }),
      });
      if (res?.data) setAuth(getToken(), res.data);
    } catch {}
  });

  const userMenuBtn = document.getElementById("user-menu-btn");
  const userDropdown = document.getElementById("user-dropdown");
  const closeDropdown = () => {
    userDropdown?.classList.add("invisible", "opacity-0", "scale-95");
    userDropdown?.classList.remove("visible", "opacity-100", "scale-100");
    userMenuBtn?.setAttribute("aria-expanded", "false");
  };
  userMenuBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = userDropdown?.classList.contains("visible");
    if (isOpen) closeDropdown();
    else {
      userDropdown?.classList.remove("invisible", "opacity-0", "scale-95");
      userDropdown?.classList.add("visible", "opacity-100", "scale-100");
      userMenuBtn?.setAttribute("aria-expanded", "true");
    }
  });
  document.addEventListener("click", (e) => {
    if (!userDropdown?.contains(e.target) && !userMenuBtn?.contains(e.target)) closeDropdown();
  });
  document.getElementById("dropdown-logout-btn")?.addEventListener("click", logout);

  refreshNotificationBadge();
  setInterval(async () => {
    if (document.visibilityState !== "visible") return;
    const notifications = await refreshNotificationBadge();
    if (notifications) onNotificationsRefreshed?.(notifications);
  }, 30_000);
}
export function syncHeaderUserUi() {
  const user = getUser();
  const isAdmin = user.role === "ADMIN";
  const initialAvatar = escapeHtml((user.firstName || user.name || user.username || "U")[0].toUpperCase());
  const avatarMarkup = user.profilePicture
    ? `<img src="${escapeHtml(user.profilePicture)}" alt="Avatar" class="h-7 w-7 rounded-xl object-cover" />`
    : `<span class="neu-btn-primary flex h-7 w-7 items-center justify-center rounded-xl text-xs font-extrabold">${initialAvatar}</span>`;
  const avatarWrap = document.getElementById("header-user-avatar");
  const nameWrap = document.getElementById("header-user-name");
  if (avatarWrap) avatarWrap.innerHTML = avatarMarkup;
  if (nameWrap) nameWrap.textContent = user.username || (isAdmin ? "Admin" : "Student");
}