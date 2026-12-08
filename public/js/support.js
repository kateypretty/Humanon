import { apiRequest, getToken, getUser } from "./api.js";
import { escapeHtml, showToast } from "./dom.js";
import { finishPageLoad, initLayout } from "./layout.js";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function renderTicket(ticket, isAdmin) {
  const resolved = ticket.status === "RESOLVED";
  return `
    <article class="neu-card-sm space-y-3 p-4">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 class="break-words text-sm font-extrabold">${escapeHtml(ticket.subject)}</h3>
          <p class="text-xs text-slate-500">
            #${Number(ticket.id)} &middot; ${dateFormat.format(new Date(ticket.createdAt))}
            ${isAdmin && ticket.student ? ` &middot; @${escapeHtml(ticket.student.username)}` : ""}
          </p>
        </div>
        <span class="neu-pill px-2.5 py-1 text-xs font-bold">${resolved ? "Resolved" : "Open"}</span>
      </div>
      <p class="whitespace-pre-wrap break-words text-sm">${escapeHtml(ticket.description)}</p>
      ${ticket.resolvedAt ? `<p class="text-xs text-slate-500">Resolved ${dateFormat.format(new Date(ticket.resolvedAt))}</p>` : ""}
      ${ticket.resolution ? `
        <div class="neu-inset space-y-1 p-3">
          <h4 class="text-xs font-bold">Resolution</h4>
          <p class="whitespace-pre-wrap break-words text-sm">${escapeHtml(ticket.resolution)}</p>
        </div>` : ""}
      ${isAdmin && !resolved ? `
        <details class="border-t border-slate-400/20 pt-3">
          <summary class="cursor-pointer text-sm font-bold">Resolve request</summary>
          <form data-resolve-ticket="${Number(ticket.id)}" class="mt-3 space-y-2">
            <label class="block space-y-1.5 text-xs font-semibold">
              <span>Resolution note (optional, visible to the student)</span>
              <textarea name="resolution" rows="2" maxlength="500" class="neu-input w-full px-3 py-2 text-sm font-normal"></textarea>
            </label>
            <button type="submit" class="neu-btn-primary px-3.5 py-2 text-xs font-bold disabled:opacity-50">Mark resolved</button>
          </form>
        </details>` : ""}
    </article>`;
}

export async function initSupportPage(mode) {
  const isAdmin = mode === "admin";
  const title = isAdmin ? "Support Inbox" : "Student Support";
  await initLayout({ title, waitForData: true });
  if (!getToken() || getUser().role !== (isAdmin ? "ADMIN" : "STUDENT")) return;

  const endpoint = isAdmin ? "/admin/support" : "/support";
  const list = document.getElementById("support-tickets");
  const status = document.getElementById("support-status");
  const more = document.getElementById("support-more");
  const filter = document.getElementById("support-filter");
  const form = document.getElementById("support-form");
  let nextCursor = null;
  let loadVersion = 0;

  async function loadTickets(before = null) {
    const version = ++loadVersion;
    const params = new URLSearchParams();
    if (filter) params.set("status", filter.value);
    if (before) params.set("before", before);
    else list.replaceChildren();
    more.disabled = true;
    status.textContent = "Loading requests...";

    try {
      const response = await apiRequest(`${endpoint}?${params}`);
      if (version !== loadVersion || !response) return;
      list.insertAdjacentHTML("beforeend", response.data.map((ticket) => renderTicket(ticket, isAdmin)).join(""));
      nextCursor = response.nextCursor;
      status.textContent = list.childElementCount ? "" : "No requests found.";
    } catch (err) {
      if (version === loadVersion) {
        if (!before) nextCursor = null;
        status.textContent = err.message;
      }
    } finally {
      if (version === loadVersion) {
        more.hidden = !nextCursor;
        more.disabled = false;
        finishPageLoad();
      }
    }
  }

  filter?.addEventListener("change", () => loadTickets());
  more.addEventListener("click", () => loadTickets(nextCursor));
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      await apiRequest(endpoint, { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      form.reset();
      showToast("Support request sent.");
      await loadTickets();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      button.disabled = false;
    }
  });

  if (isAdmin) {
    list.addEventListener("submit", async (event) => {
      const resolutionForm = event.target.closest("[data-resolve-ticket]");
      if (!resolutionForm) return;
      event.preventDefault();
      const button = resolutionForm.querySelector("button[type=submit]");
      button.disabled = true;
      try {
        await apiRequest(`${endpoint}/${resolutionForm.dataset.resolveTicket}/resolve`, {
          method: "PATCH",
          body: JSON.stringify(Object.fromEntries(new FormData(resolutionForm))),
        });
        showToast("Request resolved.");
        await loadTickets();
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        button.disabled = false;
      }
    });
  }

  await loadTickets();
}
