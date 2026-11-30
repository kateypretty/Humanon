const THEME_KEY = "humanon_theme";

export function getSavedTheme() {
  return localStorage.getItem(THEME_KEY) || "light";
}

export function applyTheme(theme = getSavedTheme()) {
  const isDark = theme === "dark";
  document.documentElement.classList.toggle("dark", isDark);
  localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
  return isDark ? "dark" : "light";
}

export function toggleTheme() {
  const nextTheme = document.documentElement.classList.contains("dark") ? "light" : "dark";
  return applyTheme(nextTheme);
}