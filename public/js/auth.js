import { apiRequest, setAuth } from "./api.js";
import { showAlert } from "./dom.js";

const alertBox = document.getElementById("alert-box");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");

loginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(loginForm);
  try {
    const res = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: fd.get("username"),
        password: fd.get("password"),
      }),
    });
    setAuth(res.token, res.user);
    window.location.href = "/index.html";
  } catch (err) {
    showAlert(alertBox, err.message, "error");
  }
});

registerForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(registerForm);
  try {
    const res = await apiRequest("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        username: fd.get("username"),
        email: fd.get("email"),
        course: fd.get("course"),
        yearLevel: fd.get("yearLevel"),
        password: fd.get("password"),
      }),
    });
    setAuth(res.token, res.user);
    window.location.href = "/index.html";
  } catch (err) {
    showAlert(alertBox, err.message, "error");
  }
});