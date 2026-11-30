export function getToken() {
  return localStorage.getItem("humanon_token");
}

export function getUser() {
  return JSON.parse(localStorage.getItem("humanon_user") || "{}");
}

export function setAuth(token, user) {
  localStorage.setItem("humanon_token", token);
  localStorage.setItem("humanon_user", JSON.stringify(user));
}

export function logout() {
  localStorage.removeItem("humanon_token");
  localStorage.removeItem("humanon_user");
  window.location.href = "/login.html";
}

export async function apiRequest(endpoint, options = {}) {
  const token = getToken();
  const response = await fetch(`/api${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  if (response.status === 401 && !endpoint.startsWith("/auth/")) {
    logout();
    return;
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || data.message || "Request failed");
  }
  return data;
}