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
    error:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-300",
    success:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-300",
    info:
      "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900/50 dark:bg-indigo-950/50 dark:text-indigo-300",
  };
  el.className = `mb-4 rounded-xl border px-4 py-3 text-sm font-medium ${styles[type] || styles.info}`;
  el.textContent = message;
  el.classList.remove("hidden");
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

export function applyDataColors(root = document) {
  root.querySelectorAll("[data-color]").forEach((el) => {
    el.style.backgroundColor = el.dataset.color;
  });
}

const PRIORITY_META = {
  1: {
    label: "Low Priority",
    shortLabel: "Low",
    dotClass: "bg-amber-400/90",
    badgeClass:
      "border-amber-300/70 bg-amber-500/15 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300",
  },
  2: {
    label: "Medium Priority",
    shortLabel: "Medium",
    dotClass: "bg-emerald-500/80",
    badgeClass:
      "border-emerald-300/70 bg-emerald-500/15 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300",
  },
  3: {
    label: "High Priority",
    shortLabel: "High",
    dotClass: "bg-red-500/80",
    badgeClass:
      "border-red-300/70 bg-red-500/15 text-red-700 dark:border-red-500/30 dark:bg-red-500/20 dark:text-red-300",
  },
};

export function getPriorityMeta(priority) {
  const num = Number(priority);
  return PRIORITY_META[num] || PRIORITY_META[2];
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