import { apiRequest, getToken, getUser, logout } from "./api.js";
import { escapeHtml } from "./dom.js";
import { applyTheme, getSavedTheme, toggleTheme } from "./theme.js";

const NAV_MAIN = [
  { href: "/index.html", label: "Dashboard", icon: "layout-dashboard" },
  { href: "/tasks.html", label: "My Tasks", icon: "check-square" },
  { href: "/subjects.html", label: "Subjects", icon: "book-open" },
  { href: "/calendar.html", label: "Calendar", icon: "calendar" },
  { href: "/notifications.html", label: "Notifications", icon: "bell" },
];

export async function initLayout({ title, onTaskCreated } = {}) {
  if (!getToken()) {
    window.location.href = "/login.html";
    return;
  }

  const user = getUser();
  const activeTheme = applyTheme(localStorage.getItem("humanon_theme") || user.theme || getSavedTheme());
  const isInitiallyDark = activeTheme === "dark";

  const currentPath = window.location.pathname === "/" ? "/index.html" : window.location.pathname;
  const renderNavLinks = (items) =>
    items
      .map((item) => {
        const active = currentPath === item.href;
        return `
          <a href="${item.href}"
            class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
              active
                ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-white"
            }">
            <i data-lucide="${item.icon}" class="h-4 w-4"></i>
            <span>${item.label}</span>
          </a>`;
      })
      .join("");

  const appShell = document.getElementById("app-shell");
  const pageContent = appShell.innerHTML;

  appShell.innerHTML = `
    <div class="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <!-- Sidebar -->
      <aside id="sidebar" class="fixed inset-y-0 left-0 z-30 flex w-64 -translate-x-full flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 dark:border-slate-800 dark:bg-slate-900">
        <div class="flex h-16 items-center gap-3 border-b border-slate-200 px-6 dark:border-slate-800">
          <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white shadow-sm">H</div>
          <div>
            <p class="text-base font-bold tracking-tight">Humanon</p>
            <p class="text-[11px] text-slate-400">Student Task Hub</p>
          </div>
        </div>

        <nav class="flex-1 space-y-6 overflow-y-auto px-4 py-6">
          <div>
            <p class="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Main Menu</p>
            <div class="space-y-1">${renderNavLinks(NAV_MAIN)}</div>
          </div>
        </nav>

        <!-- Bottom Sidebar: Dark Mode ON/OFF Toggle -->
        <div class="border-t border-slate-200 p-4 dark:border-slate-800">
          <div class="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div class="flex items-center gap-2.5">
              <i id="sidebar-theme-icon" data-lucide="${isInitiallyDark ? "sun" : "moon"}" class="h-4 w-4 text-indigo-600 dark:text-indigo-400"></i>
              <div>
                <p class="text-xs font-semibold">Dark Mode</p>
                <p id="sidebar-theme-label" class="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  ${isInitiallyDark ? "ON" : "OFF"}
                </p>
              </div>
            </div>

            <button id="dark-mode-switch" type="button" role="switch" aria-checked="${isInitiallyDark}" aria-label="Toggle Dark Mode"
              class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                isInitiallyDark ? "bg-indigo-600" : "bg-slate-300 dark:bg-slate-700"
              }">
              <span id="dark-mode-thumb"
                class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
                  isInitiallyDark ? "translate-x-5" : "translate-x-0"
                }"></span>
            </button>
          </div>
        </div>
      </aside>

      <!-- Main Column -->
      <div class="flex flex-1 flex-col min-w-0">
        <!-- Top Navbar -->
        <header class="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:px-8 dark:border-slate-800 dark:bg-slate-900/90">
          <div class="flex items-center gap-3">
            <button id="mobile-menu-btn" type="button" class="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800">
              <i data-lucide="menu" class="h-5 w-5"></i>
            </button>
            <h1 class="text-lg font-bold tracking-tight">${escapeHtml(title || "Humanon")}</h1>
          </div>

          <div class="flex items-center gap-3">
            <button id="open-new-task-modal" type="button" class="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700">
              <i data-lucide="plus" class="h-4 w-4"></i>
              <span>New Task</span>
            </button>

            <!-- User Initial Avatar + Dropdown (My Profile, Settings, Log Out) -->
            <div class="relative">
              <button id="user-menu-btn" type="button" aria-expanded="false" aria-haspopup="true"
                class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pr-2.5 pl-1 text-left transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-slate-800">
                <span class="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
                  ${escapeHtml((user.username || "U")[0].toUpperCase())}
                </span>
                <span class="hidden text-xs font-semibold sm:inline">${escapeHtml(user.username || "Student")}</span>
                <i data-lucide="chevron-down" class="h-3.5 w-3.5 text-slate-400"></i>
              </button>

              <div id="user-dropdown"
                class="invisible absolute right-0 mt-2 w-52 origin-top-right scale-95 rounded-2xl border border-slate-200 bg-white py-1.5 opacity-0 shadow-lg transition-all duration-150 dark:border-slate-800 dark:bg-slate-900">
                <div class="border-b border-slate-100 px-3.5 py-2 dark:border-slate-800">
                  <p class="text-xs font-semibold text-slate-900 dark:text-white">${escapeHtml(user.username || "Student")}</p>
                  <p class="truncate text-[11px] text-slate-500">${escapeHtml(user.email || "Signed in")}</p>
                </div>

                <a href="/profile.html"
                  class="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800">
                  <i data-lucide="user" class="h-4 w-4 text-slate-400"></i>
                  <span>My Profile</span>
                </a>

                <a href="/settings.html"
                  class="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800">
                  <i data-lucide="settings" class="h-4 w-4 text-slate-400"></i>
                  <span>Settings</span>
                </a>

                <div class="my-1 border-t border-slate-100 dark:border-slate-800"></div>

                <button id="dropdown-logout-btn" type="button"
                  class="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40">
                  <i data-lucide="log-out" class="h-4 w-4"></i>
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          </div>
        </header>

        <!-- Page Body -->
        <main class="flex-1 p-4 lg:p-8">${pageContent}</main>
      </div>
    </div>

    <!-- Reusable Quick New Task Modal -->
    <div id="new-task-modal" class="fixed inset-0 z-50 hidden items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
      <div class="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-lg font-bold">Create New Task</h2>
          <button id="close-new-task-modal" type="button" class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <i data-lucide="x" class="h-5 w-5"></i>
          </button>
        </div>
        <form id="modal-task-form" class="space-y-4">
          <div>
            <label class="mb-1 block text-xs font-semibold uppercase text-slate-500">Task Title</label>
            <input type="text" name="title" required placeholder="e.g., AP 6 REST API Documentation"
              class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="mb-1 block text-xs font-semibold uppercase text-slate-500">Subject</label>
              <select name="subjectId" id="modal-subject-select"
                class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                <option value="">No Subject</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold uppercase text-slate-500">Task Type</label>
              <select name="taskType"
                class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                <option value="ASSIGNMENT">Assignment</option>
                <option value="QUIZ">Quiz</option>
                <option value="EXAM">Exam</option>
                <option value="PROJECT">Project</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="mb-1 block text-xs font-semibold uppercase text-slate-500">Priority</label>
              <select name="priority"
                class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                <option value="1">🟢 Low Priority</option>
                <option value="2" selected>🟡 Medium Priority</option>
                <option value="3">🔴 High Priority</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold uppercase text-slate-500">Est. Mins</label>
              <input type="number" name="estimatedMinutes" value="60" min="5"
                class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold uppercase text-slate-500">Due Date</label>
              <input type="datetime-local" name="dueDate" required
                class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold uppercase text-slate-500">Description</label>
            <textarea name="description" rows="2" placeholder="Optional notes..."
              class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" id="cancel-new-task-modal" class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium dark:border-slate-700">Cancel</button>
            <button type="submit" class="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Save Task</button>
          </div>
        </form>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  // Mobile Sidebar Toggle
  const sidebar = document.getElementById("sidebar");
  document.getElementById("mobile-menu-btn")?.addEventListener("click", () => {
    sidebar.classList.toggle("-translate-x-full");
  });

  // Sidebar Dark Mode ON/OFF Switch
  const switchBtn = document.getElementById("dark-mode-switch");
  const thumbEl = document.getElementById("dark-mode-thumb");
  const labelEl = document.getElementById("sidebar-theme-label");

  const syncSwitchVisual = (theme) => {
    const isDark = theme === "dark";
    switchBtn?.setAttribute("aria-checked", String(isDark));
    labelEl && (labelEl.textContent = isDark ? "ON" : "OFF");

    if (switchBtn) {
      switchBtn.classList.toggle("bg-indigo-600", isDark);
      switchBtn.classList.toggle("bg-slate-300", !isDark);
      switchBtn.classList.toggle("dark:bg-slate-700", !isDark);
    }
    if (thumbEl) {
      thumbEl.classList.toggle("translate-x-5", isDark);
      thumbEl.classList.toggle("translate-x-0", !isDark);
    }
  };

  switchBtn?.addEventListener("click", () => {
    const nextTheme = toggleTheme();
    syncSwitchVisual(nextTheme);
  });

  // User Avatar Dropdown Toggle (My Profile, Settings, Log Out)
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
    if (isOpen) {
      closeDropdown();
    } else {
      userDropdown?.classList.remove("invisible", "opacity-0", "scale-95");
      userDropdown?.classList.add("visible", "opacity-100", "scale-100");
      userMenuBtn?.setAttribute("aria-expanded", "true");
    }
  });

  document.addEventListener("click", (e) => {
    if (!userDropdown?.contains(e.target) && !userMenuBtn?.contains(e.target)) {
      closeDropdown();
    }
  });

  document.getElementById("dropdown-logout-btn")?.addEventListener("click", logout);

  // Quick New Task Modal
  const modal = document.getElementById("new-task-modal");
  const openModal = async () => {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    try {
      const { data } = await apiRequest("/subjects");
      const select = document.getElementById("modal-subject-select");
      select.innerHTML =
        `<option value="">No Subject</option>` +
        (data || []).map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
    } catch {
      // Ignore if subjects list is empty
    }
  };

  const closeModal = () => {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  };

  document.getElementById("open-new-task-modal")?.addEventListener("click", openModal);
  document.getElementById("close-new-task-modal")?.addEventListener("click", closeModal);
  document.getElementById("cancel-new-task-modal")?.addEventListener("click", closeModal);

  document.getElementById("modal-task-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await apiRequest("/tasks", {
      method: "POST",
      body: JSON.stringify({
        title: fd.get("title"),
        subjectId: fd.get("subjectId") || null,
        taskType: fd.get("taskType"),
        priority: Number(fd.get("priority")),
        estimatedMinutes: Number(fd.get("estimatedMinutes")),
        dueDate: fd.get("dueDate"),
        description: fd.get("description"),
      }),
    });
    e.target.reset();
    closeModal();
    if (typeof onTaskCreated === "function") onTaskCreated();
  });
}