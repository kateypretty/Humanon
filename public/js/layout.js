import { apiRequest, getToken, getUser, logout } from "./api.js";
import { escapeHtml } from "./dom.js";
import { initTaskModal } from "./taskModal.js";
import { applyTheme, getSavedTheme, toggleTheme } from "./theme.js";

const SIDEBAR_KEY = "humanon_sidebar_collapsed";
const DISMISSED_NOTIF_KEY = "humanon_dismissed_alerts";

const NAV_MAIN = [
  { href: "/index.html", label: "Dashboard", icon: "layout-dashboard" },
  { href: "/tasks.html", label: "My Tasks", icon: "check-square" },
  { href: "/subjects.html", label: "Subjects", icon: "book-open" },
  { href: "/calendar.html", label: "Calendar", icon: "calendar" },
  { href: "/notifications.html", label: "Notifications", icon: "bell", hasBadge: true },
];

export function getDismissedAlerts() {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_NOTIF_KEY) || "[]");
  } catch {
    return [];
  }
}

export async function refreshNotificationBadge() {
  try {
    const res = await apiRequest("/notifications");
    const dismissed = new Set(getDismissedAlerts());
    const unread = (res?.data || []).filter((n) => !dismissed.has(`${n.id}:${n.dueDate}`)).length;

    const navBadge = document.getElementById("nav-notif-badge");
    const headerDot = document.getElementById("header-notif-dot");
    if (navBadge) {
      navBadge.textContent = unread > 9 ? "9+" : String(unread);
      navBadge.classList.toggle("hidden", unread === 0);
    }
    if (headerDot) headerDot.classList.toggle("hidden", unread === 0);
  } catch {}
}

export async function initLayout({ title, subtitle = "", onTaskCreated, onTaskSaved } = {}) {
  if (!getToken()) {
    window.location.href = "/login.html";
    return;
  }

  const user = getUser();
  const activeTheme = applyTheme(localStorage.getItem("humanon_theme") || user.theme || getSavedTheme());
  const isDark = activeTheme === "dark";
  const isCollapsed = localStorage.getItem(SIDEBAR_KEY) === "true";

  document.body.classList.add("neu-body");
  if (!document.querySelector('link[rel="icon"]')) {
    const iconLink = document.createElement("link");
    iconLink.rel = "icon";
    iconLink.type = "image/png";
    iconLink.href = "/images/humanon_logo.png";
    document.head.appendChild(iconLink);
  }
  document.body.classList.toggle("sidebar-collapsed", isCollapsed);

  const currentPath = window.location.pathname === "/" ? "/index.html" : window.location.pathname;
  const todayText = new Date().toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

  const renderNavLinks = (items) =>
    items
      .map((item) => {
        const active = currentPath === item.href;
        return `
          <a href="${item.href}" title="${item.label}"
            class="neu-nav-link flex items-center justify-between gap-3 px-3.5 py-3 text-sm ${active ? "active" : ""}">
            <span class="flex items-center gap-3 min-w-0">
              <i data-lucide="${item.icon}" class="h-[18px] w-[18px] shrink-0"></i>
              <span class="sidebar-label truncate">${item.label}</span>
            </span>
            ${
              item.hasBadge
                ? `<span id="nav-notif-badge" class="sidebar-label hidden rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">0</span>`
                : ""
            }
          </a>`;
      })
      .join("");

  const appShell = document.getElementById("app-shell");
  const pageContent = appShell.innerHTML;

  appShell.innerHTML = `
    <div class="flex min-h-screen">
      <div id="sidebar-backdrop" class="fixed inset-0 z-20 hidden bg-black/45 backdrop-blur-xs lg:hidden"></div>

      <aside id="sidebar" class="neu-sidebar fixed inset-y-0 left-0 z-30 flex -translate-x-full flex-col lg:static lg:translate-x-0">
        <div class="sidebar-brand-row flex h-[72px] items-center justify-between gap-2 px-5">
          <div class="flex items-center gap-3 min-w-0">
            <img src="/images/humanon_logo.png" alt="Humanon Logo" class="h-10 w-10 shrink-0 object-contain drop-shadow-sm" />
            <div class="brand-text truncate">
              <p class="text-base font-extrabold tracking-tight">Humanon</p>
              <p class="text-[11px] font-medium text-slate-500">Student Task Hub</p>
            </div>
          </div>
          <button id="sidebar-collapse-btn" type="button" title="Collapse or expand sidebar" aria-label="Collapse or expand sidebar"
            class="neu-btn hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl lg:inline-flex">
            <i id="sidebar-collapse-icon" data-lucide="panel-left-close" class="h-4 w-4 transition-transform"></i>
          </button>
        </div>

        <nav class="flex-1 space-y-5 overflow-y-auto px-4 py-5">
          <div>
            <p class="menu-heading mb-2.5 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">Main Menu</p>
            <div class="space-y-2.5">${renderNavLinks(NAV_MAIN)}</div>
          </div>
        </nav>

        <div class="p-4">
          <div class="sidebar-theme-box neu-inset flex items-center justify-between px-3.5 py-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <i id="sidebar-theme-icon" data-lucide="${isDark ? "sun" : "moon"}" class="h-[18px] w-[18px] shrink-0"></i>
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
            <form id="header-search-form" class="relative hidden md:block">
              <i data-lucide="search" class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"></i>
              <input id="header-search-input" type="search" placeholder="Search tasks..."
                class="neu-input w-48 py-2 pr-3.5 pl-9 text-xs font-medium lg:w-60" />
            </form>

            <a href="/notifications.html" title="Notifications" class="neu-btn relative flex h-10 w-10 items-center justify-center rounded-2xl">
              <i data-lucide="bell" class="h-[18px] w-[18px]"></i>
              <span id="header-notif-dot" class="hidden absolute top-2 right-2 h-2 w-2 rounded-full bg-rose-500"></span>
            </a>

            <button id="open-new-task-modal" type="button" class="neu-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold">
              <i data-lucide="plus" class="h-4 w-4"></i>
              <span class="hidden sm:inline">New Task</span>
            </button>

            <div class="relative">
              <button id="user-menu-btn" type="button" aria-expanded="false" aria-haspopup="true"
                class="neu-btn flex items-center gap-2 py-1.5 pr-3 pl-1.5 text-left">
                <span class="neu-btn-primary flex h-7 w-7 items-center justify-center rounded-xl text-xs font-extrabold">
                  ${escapeHtml((user.username || "U")[0].toUpperCase())}
                </span>
                <span class="hidden text-xs font-bold sm:inline">${escapeHtml(user.username || "Student")}</span>
                <i data-lucide="chevron-down" class="h-3.5 w-3.5 text-slate-400"></i>
              </button>

              <div id="user-dropdown"
                class="neu-card-sm invisible absolute right-0 mt-2.5 w-52 origin-top-right scale-95 py-2 opacity-0 transition-all duration-150">
                <div class="border-b border-slate-300/30 px-4 py-2.5">
                  <p class="text-xs font-bold">${escapeHtml(user.username || "Student")}</p>
                  <p class="truncate text-[11px] text-slate-500">${escapeHtml(user.email || "Signed in")}</p>
                </div>
                <a href="/profile.html" class="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold hover:opacity-75">
                  <i data-lucide="user" class="h-4 w-4"></i>
                  <span>My Profile</span>
                </a>
                <a href="/settings.html" class="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold hover:opacity-75">
                  <i data-lucide="settings" class="h-4 w-4"></i>
                  <span>Settings</span>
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

        <main class="flex-1 p-4 lg:p-8">${pageContent}</main>
      </div>
    </div>
  `;

  initTaskModal({
    onSaved: () => {
      refreshNotificationBadge();
      if (typeof onTaskSaved === "function") onTaskSaved();
      else if (typeof onTaskCreated === "function") onTaskCreated();
    },
  });

  if (window.lucide) window.lucide.createIcons();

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

  const switchBtn = document.getElementById("dark-mode-switch");
  const thumbEl = document.getElementById("dark-mode-thumb");
  const labelEl = document.getElementById("sidebar-theme-label");
  switchBtn?.addEventListener("click", () => {
    const nextDark = toggleTheme() === "dark";
    switchBtn.setAttribute("aria-checked", String(nextDark));
    if (labelEl) labelEl.textContent = nextDark ? "ON" : "OFF";
    switchBtn.classList.toggle("bg-white", nextDark);
    switchBtn.classList.toggle("bg-slate-900", !nextDark);
    if (thumbEl) {
      thumbEl.classList.toggle("translate-x-5", nextDark);
      thumbEl.classList.toggle("translate-x-0", !nextDark);
      thumbEl.classList.toggle("bg-slate-900", nextDark);
      thumbEl.classList.toggle("bg-white", !nextDark);
    }
  });

  document.getElementById("header-search-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = document.getElementById("header-search-input")?.value.trim() || "";
    window.location.href = q ? `/tasks.html?q=${encodeURIComponent(q)}` : "/tasks.html";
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
}