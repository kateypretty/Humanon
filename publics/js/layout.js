import { getToken, logout } from "./api.js";

export function initLayout(pageTitle) {
  if (!getToken()) {
    window.location.href = "/login.html";
    return;
  }

  const user = JSON.parse(localStorage.getItem("humanon_user") || "{}");
  if (user.theme === "dark") document.documentElement.classList.add("dark");

  document.getElementById("page-title").textContent = pageTitle;
  document.getElementById("user-initial").textContent = (user.username || "U")[0].toUpperCase();
  document.getElementById("logout-btn")?.addEventListener("click", logout);
}