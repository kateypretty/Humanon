export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function showAlert(el, message, type = "error") {
  if (!el) return;
  const styles = {
    error: "border-rose-400/50 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    success: "border-emerald-400/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    info: "border-slate-400/50 bg-slate-500/10 text-slate-800 dark:text-slate-200",
  };
  el.className = `mb-4 rounded-2xl border px-4 py-3 text-sm font-medium ${styles[type] || styles.info}`;
  el.textContent = message;
  el.classList.remove("hidden");
}

export function showToast(message, type = "success") {
  let root = document.getElementById("humanon-toast-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "humanon-toast-root";
    root.className = "fixed bottom-5 right-5 z-[70] flex flex-col gap-2";
    document.body.appendChild(root);
  }
  const colorMap = {
    success: "border-emerald-400/50 text-emerald-700 dark:text-emerald-300",
    error: "border-rose-400/50 text-rose-700 dark:text-rose-300",
    info: "border-slate-400/50 text-slate-800 dark:text-slate-200",
  };
  const toast = document.createElement("div");
  toast.className = `neu-card-sm px-4 py-2.5 text-xs font-semibold border ${colorMap[type] || colorMap.info}`;
  toast.textContent = message;
  root.appendChild(toast);
  setTimeout(() => toast.remove(), 2800);
}

export function formatDueDate(isoDate) {
  if (!isoDate) return "No due date";
  return new Date(isoDate).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function toDateTimeLocalValue(isoDate) {
  if (!isoDate) return "";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function isTaskOverdue(task) {
  if (!task || task.status === "COMPLETED" || !task.dueDate) return false;
  return new Date(task.dueDate) < new Date();
}

export function formatTimeUntil(isoDate) {
  if (!isoDate) return "";
  const diffMs = new Date(isoDate).getTime() - Date.now();
  const absHours = Math.round(Math.abs(diffMs) / (1000 * 60 * 60));
  if (diffMs < 0) {
    return absHours < 24 ? `Overdue by ${Math.max(1, absHours)}h` : `Overdue by ${Math.round(absHours / 24)}d`;
  }
  if (absHours < 1) return "Due within 1h";
  if (absHours < 24) return `Due in ${absHours}h`;
  return `Due in ${Math.round(absHours / 24)}d`;
}

export function applyDataColors(root = document) {
  root.querySelectorAll("[data-color]").forEach((el) => {
    el.style.backgroundColor = el.dataset.color;
  });
}

const PRIORITY_META = {
  1: {
    label: "Low Priority",
    shortLabel: "Low",
    dotClass: "bg-amber-400",
    badgeClass: "border-amber-400/40 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  2: {
    label: "Medium Priority",
    shortLabel: "Medium",
    dotClass: "bg-emerald-500",
    badgeClass: "border-emerald-400/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  },
  3: {
    label: "High Priority",
    shortLabel: "High",
    dotClass: "bg-rose-500",
    badgeClass: "border-rose-400/40 bg-rose-500/15 text-rose-800 dark:text-rose-300",
  },
};

export function getPriorityMeta(priority) {
  return PRIORITY_META[Number(priority)] || PRIORITY_META[2];
}

export function renderPriorityBadge(priority, { compact = false } = {}) {
  const meta = getPriorityMeta(priority);
  const text = compact ? meta.shortLabel : meta.label;
  return `
    <span class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}">
      <span class="h-2 w-2 rounded-full ${meta.dotClass}"></span>
      <span>${escapeHtml(text)}</span>
    </span>`;
}