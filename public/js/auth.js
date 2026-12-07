import { apiRequest, setAuth } from "./api.js";
import { showAlert } from "./dom.js";
import { applyTheme, toggleTheme } from "./theme.js";

const NAME_RE = /^[a-zA-ZÀ-ÿ\s'.-]{2,60}$/;
const USERNAME_RE = /^[a-zA-Z0-9._]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const alertBox = document.getElementById("alert-box");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const themeBtn = document.getElementById("auth-theme-btn");

function syncAuthThemeIcon(theme) {
  if (!themeBtn) return;
  themeBtn.innerHTML = `<i data-lucide="${theme === "dark" ? "sun" : "moon"}" class="h-4 w-4"></i>`;
  if (window.lucide) window.lucide.createIcons();
}

function setSubmitLoading(btn, isLoading, loadingText, defaultText) {
  if (!btn) return;
  btn.disabled = isLoading;
  btn.innerHTML = isLoading
    ? `<i data-lucide="loader-2" class="h-4 w-4 animate-spin"></i><span>${loadingText}</span>`
    : `<span>${defaultText}</span>`;
  if (window.lucide) window.lucide.createIcons();
}

function destinationForRole(user) {
  return user?.role === "ADMIN" ? "/admin.html" : "/index.html";
}

function getMaxDobFor13Plus() {
  const d = new Date();
  const y = d.getFullYear() - 13;
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function validateBirthDateClient(dobStr) {
  if (!dobStr) return "Please enter your date of birth.";
  const parsed = new Date(`${dobStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return "Please enter a valid date of birth.";

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (parsed > today) return "Date of birth cannot be in the future.";

  let age = today.getFullYear() - parsed.getFullYear();
  const mDiff = today.getMonth() - parsed.getMonth();
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < parsed.getDate())) age -= 1;

  if (age < 13) return "You must be at least 13 years old to create an account.";
  if (age > 120) return "Please enter a valid date of birth.";
  return null;
}

syncAuthThemeIcon(applyTheme());
themeBtn?.addEventListener("click", () => {
  syncAuthThemeIcon(toggleTheme());
});

document.querySelectorAll("[data-toggle-pass]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = document.getElementById(btn.dataset.togglePass);
    if (!input) return;
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    btn.innerHTML = `<i data-lucide="${isHidden ? "eye-off" : "eye"}" class="h-4 w-4"></i>`;
    if (window.lucide) window.lucide.createIcons();
  });
});

if (window.lucide) window.lucide.createIcons();

// Login Handler
loginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  alertBox?.classList.add("hidden");
  const fd = new FormData(loginForm);
  const identifier = String(fd.get("identifier") || "").trim();
  const password = String(fd.get("password") || "");

  if (!identifier) {
    showAlert(alertBox, "Please enter your username or email.", "error");
    return;
  }
  if (!password || password.length < 6) {
    showAlert(alertBox, "Please enter your password (at least 6 characters).", "error");
    return;
  }

  const submitBtn = document.getElementById("login-submit-btn");
  setSubmitLoading(submitBtn, true, "Signing in...", "Sign In");

  try {
    const res = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
    setAuth(res.token, res.user);
    window.location.href = destinationForRole(res.user);
  } catch (err) {
    showAlert(alertBox, err.message, "error");
    setSubmitLoading(submitBtn, false, "Signing in...", "Sign In");
  }
});

// Register 2-Step Wizard
if (registerForm) {
  const step1El = document.getElementById("reg-step-1");
  const step2El = document.getElementById("reg-step-2");
  const stepLabelEl = document.getElementById("reg-step-label");
  const bar2El = document.getElementById("step-bar-2");
  const dobInput = document.getElementById("reg-dob");
  const passInput = document.getElementById("reg-password");
  const confirmInput = document.getElementById("reg-confirm-password");
  const matchLabel = document.getElementById("password-match-label");

  if (dobInput) {
    dobInput.max = getMaxDobFor13Plus();
    dobInput.value = "";
  }

  function showStep(step) {
    alertBox?.classList.add("hidden");
    const isStep1 = step === 1;
    step1El?.classList.toggle("hidden", !isStep1);
    step2El?.classList.toggle("hidden", isStep1);
    if (stepLabelEl) {
      stepLabelEl.textContent = isStep1
        ? "Step 1 of 2 • Personal Information"
        : "Step 2 of 2 • Account Login Details";
    }
    if (bar2El) {
      bar2El.classList.toggle("neu-progress-fill", !isStep1);
      bar2El.classList.toggle("neu-inset", isStep1);
    }
  }

  function updatePasswordMatchUI() {
    const p1 = passInput?.value || "";
    const p2 = confirmInput?.value || "";
    if (!matchLabel) return;
    if (!p1 && !p2) {
      matchLabel.classList.add("hidden");
      return;
    }
    matchLabel.classList.remove("hidden");
    if (!p2) {
      matchLabel.textContent = "Re-enter your password to confirm";
      matchLabel.className = "text-xs font-semibold text-slate-500";
    } else if (p1 === p2) {
      matchLabel.textContent = "Passwords match";
      matchLabel.className = "text-xs font-bold text-emerald-600 dark:text-emerald-400";
    } else {
      matchLabel.textContent = "Passwords do not match";
      matchLabel.className = "text-xs font-bold text-rose-600 dark:text-rose-400";
    }
  }

  passInput?.addEventListener("input", updatePasswordMatchUI);
  confirmInput?.addEventListener("input", updatePasswordMatchUI);

  document.getElementById("reg-next-btn")?.addEventListener("click", () => {
    const firstName = document.getElementById("reg-first-name")?.value.trim() || "";
    const middleName = document.getElementById("reg-middle-name")?.value.trim() || "";
    const lastName = document.getElementById("reg-last-name")?.value.trim() || "";
    const dob = dobInput?.value.trim() || "";

    if (!NAME_RE.test(firstName)) {
      showAlert(alertBox, "Please enter a valid first name (at least 2 letters).", "error");
      return;
    }
    if (middleName && !/^[a-zA-ZÀ-ÿ\s'.-]{1,60}$/.test(middleName)) {
      showAlert(alertBox, "Middle name can only contain letters, spaces, dots, or hyphens.", "error");
      return;
    }
    if (!NAME_RE.test(lastName)) {
      showAlert(alertBox, "Please enter a valid last name (at least 2 letters).", "error");
      return;
    }
    const dobErr = validateBirthDateClient(dob);
    if (dobErr) {
      showAlert(alertBox, dobErr, "error");
      return;
    }

    showStep(2);
  });

  document.getElementById("reg-back-btn")?.addEventListener("click", () => showStep(1));

  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    alertBox?.classList.add("hidden");
    const fd = new FormData(registerForm);

    const firstName = String(fd.get("firstName") || "").trim();
    const middleName = String(fd.get("middleName") || "").trim();
    const lastName = String(fd.get("lastName") || "").trim();
    const dateOfBirth = String(fd.get("dateOfBirth") || "").trim();
    const username = String(fd.get("username") || "").trim();
    const email = String(fd.get("email") || "").trim().toLowerCase();
    const password = String(fd.get("password") || "");
    const confirmPassword = String(fd.get("confirmPassword") || "");

    if (!USERNAME_RE.test(username)) {
      showAlert(alertBox, "Username must be 3–30 characters using only letters, numbers, dots, or underscores.", "error");
      return;
    }
    if (!EMAIL_RE.test(email)) {
      showAlert(alertBox, "Please enter a valid email address.", "error");
      return;
    }
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      showAlert(alertBox, "Password must be at least 8 characters and include at least 1 letter and 1 number.", "error");
      return;
    }
    if (password !== confirmPassword) {
      showAlert(alertBox, "Passwords do not match.", "error");
      return;
    }

    const submitBtn = document.getElementById("register-submit-btn");
    setSubmitLoading(submitBtn, true, "Creating account...", "Create Account");

    try {
      const res = await apiRequest("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          firstName,
          middleName,
          lastName,
          dateOfBirth,
          username,
          email,
          password,
        }),
      });
      setAuth(res.token, res.user);
      window.location.href = destinationForRole(res.user);
    } catch (err) {
      showAlert(alertBox, err.message, "error");
      setSubmitLoading(submitBtn, false, "Creating account...", "Create Account");
    }
  });
}