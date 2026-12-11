import { apiRequest, getToken, getUser } from "./api.js";
import { confirmDialog, escapeHtml, formatDueDate, showToast } from "./dom.js";
import { finishPageLoad, initLayout, refreshNotificationBadge } from "./layout.js";

function renderAvatar(person, size = "h-8 w-8 text-xs") {
  if (!person) return "";
  const label = (person.firstName || person.name || person.username || "U")[0].toUpperCase();
  if (person.profilePicture) {
    return `<img src="${escapeHtml(person.profilePicture)}" alt="${escapeHtml(person.username)}" class="${size} shrink-0 rounded-xl object-cover" />`;
  }
  return `<div class="neu-btn-primary flex ${size} shrink-0 items-center justify-center rounded-xl font-extrabold">${escapeHtml(label)}</div>`;
}

function renderTicketRow(ticket, isAdmin) {
  const resolved = ticket.status === "RESOLVED";
  const accent = resolved ? "#10b981" : "#f59e0b";
  const tid = Number(ticket.id);
  const messages = Array.isArray(ticket.messages) ? ticket.messages : [];
  const lastMsg = messages.length ? messages[messages.length - 1] : null;
  const studentName = ticket.student
    ? ([ticket.student.firstName, ticket.student.lastName].filter(Boolean).join(" ") || ticket.student.name || ticket.student.username)
    : "";
  const previewText = lastMsg
    ? `${lastMsg.senderRole === "ADMIN" ? "Admin: " : "Student: "}${lastMsg.body === "(Photo attached)" ? "Sent a photo" : lastMsg.body}`
    : ticket.description || "";
  const activityTime = lastMsg?.createdAt || ticket.resolvedAt || ticket.createdAt;
  const hasNewMessage = isAdmin
    ? ticket.status === "OPEN" && (!lastMsg || lastMsg.senderRole === "STUDENT")
    : Boolean(ticket.hasUnreadAdminReply);

  return `
    <div role="button" tabindex="0" data-open-ticket="${tid}"
      class="neu-card-sm relative flex cursor-pointer items-center justify-between gap-3 overflow-hidden px-4 py-3.5 pl-5 pr-5 transition hover:-translate-y-0.5">
      <div class="absolute inset-y-2.5 left-2 w-1 rounded-full opacity-90" style="background:${accent}"></div>
      ${
        hasNewMessage
          ? '<span aria-label="New message" title="New reply or message" class="absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900"></span>'
          : ""
      }

      <div class="flex min-w-0 flex-1 items-center gap-3">
        ${isAdmin && ticket.student ? renderAvatar(ticket.student, "h-9 w-9 text-xs") : ""}
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <h3 class="truncate text-sm font-extrabold">${escapeHtml(ticket.subject)}</h3>
            <span class="neu-pill px-2 py-0.5 text-[10px] font-bold">#${tid}</span>
          </div>
          <p class="mt-0.5 truncate text-xs text-slate-500">${escapeHtml(previewText)}</p>
          <p class="mt-0.5 text-[10px] text-slate-400">
            ${formatDueDate(activityTime)}
            ${isAdmin && ticket.student ? ` • ${escapeHtml(studentName)} (@${escapeHtml(ticket.student.username)})` : ""}
          </p>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
          resolved ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
        }">${resolved ? "RESOLVED" : "OPEN"}</span>
        <span class="neu-btn inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-500" aria-label="Open discussion">
          <i data-lucide="chevron-right" class="h-4 w-4"></i>
        </span>
      </div>
    </div>`;
}

function renderMessageBubble(m) {
  const isAdminSender = m.senderRole === "ADMIN" || m.sender?.role === "ADMIN";
  const senderName = m.sender
    ? ([m.sender.firstName, m.sender.lastName].filter(Boolean).join(" ") || m.sender.name || m.sender.username)
    : isAdminSender
    ? "Administrator"
    : "Student";

  return `
    <div class="neu-inset space-y-2 p-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          ${renderAvatar(m.sender, "h-6 w-6 text-[10px]")}
          <span class="text-xs font-extrabold">${escapeHtml(senderName)}</span>
          <span class="rounded-full px-2 py-0.5 text-[9px] font-bold ${
            isAdminSender ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400" : "bg-slate-500/15 text-slate-600 dark:text-slate-300"
          }">${isAdminSender ? "ADMIN" : "STUDENT"}</span>
        </div>
        <span class="text-[10px] text-slate-400">${formatDueDate(m.createdAt)}</span>
      </div>
      ${m.body && m.body !== "(Photo attached)" ? `<p class="whitespace-pre-wrap break-words text-xs leading-relaxed">${escapeHtml(m.body)}</p>` : ""}
      ${
        m.attachment
          ? `<button type="button" data-zoom-img="${escapeHtml(m.attachment)}" class="block overflow-hidden rounded-xl border border-slate-300/20">
               <img src="${escapeHtml(m.attachment)}" alt="Reply attachment" class="max-h-36 w-auto rounded-xl object-contain transition hover:opacity-90" />
             </button>`
          : ""
      }
    </div>`;
}

function renderThreadTimelineHtml(ticket, isAdmin) {
  const resolved = ticket.status === "RESOLVED";
  const messages = Array.isArray(ticket.messages) ? ticket.messages : [];
  const starterPerson = isAdmin ? ticket.student : getUser();

  return `
    <div class="neu-inset space-y-2 p-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          ${starterPerson ? renderAvatar(starterPerson, "h-6 w-6 text-[10px]") : ""}
          <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Initial Request</span>
        </div>
        <span class="text-[10px] text-slate-400">${formatDueDate(ticket.createdAt)}</span>
      </div>
      <p class="whitespace-pre-wrap break-words text-xs leading-relaxed">${escapeHtml(ticket.description)}</p>
      ${
        ticket.attachment
          ? `<button type="button" data-zoom-img="${escapeHtml(ticket.attachment)}" class="block overflow-hidden rounded-xl border border-slate-300/20">
               <img src="${escapeHtml(ticket.attachment)}" alt="Attached screenshot" class="max-h-36 w-auto rounded-xl object-contain transition hover:opacity-90" />
             </button>`
          : ""
      }
    </div>

    ${
      messages.length
        ? `<div class="space-y-2 pt-1">
             <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Discussion (${messages.length})</p>
             ${messages.map(renderMessageBubble).join("")}
           </div>`
        : ""
    }

    ${
      resolved
        ? `<div class="neu-inset space-y-1 p-3">
             <div class="flex flex-wrap items-center justify-between gap-2">
               <span class="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
                 <i data-lucide="check-circle-2" class="h-3.5 w-3.5"></i>Marked Resolved
               </span>
               ${ticket.resolvedAt ? `<span class="text-[10px] text-slate-400">${formatDueDate(ticket.resolvedAt)}</span>` : ""}
             </div>
             ${ticket.resolution ? `<p class="whitespace-pre-wrap break-words text-xs">${escapeHtml(ticket.resolution)}</p>` : ""}
           </div>`
        : ""
    }`;
}

function renderThreadModalHtml(ticket, isAdmin, stagedPhoto = "") {
  const resolved = ticket.status === "RESOLVED";
  const tid = Number(ticket.id);
  const studentName = ticket.student
    ? ([ticket.student.firstName, ticket.student.lastName].filter(Boolean).join(" ") || ticket.student.name || ticket.student.username)
    : "";

  return `
    <!-- Modal Header -->
    <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-300/20 pb-3.5">
      <div class="flex min-w-0 flex-1 items-start gap-3">
        ${isAdmin && ticket.student ? renderAvatar(ticket.student, "h-10 w-10 text-xs") : ""}
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="break-words text-base font-extrabold tracking-tight">${escapeHtml(ticket.subject)}</h3>
            <span class="neu-pill px-2 py-0.5 text-[10px] font-bold">#${tid}</span>
            <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              resolved ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            }">${resolved ? "RESOLVED" : "OPEN"}</span>
          </div>
          <p class="mt-0.5 text-[11px] text-slate-500">
            ${formatDueDate(ticket.createdAt)}
            ${isAdmin && ticket.student ? ` • ${escapeHtml(studentName)} (@${escapeHtml(ticket.student.username)})` : ""}
            ${isAdmin && ticket.student?.email ? ` • ${escapeHtml(ticket.student.email)}` : ""}
          </p>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        ${
          isAdmin && !resolved
            ? `<button type="button" data-resolve-btn="${tid}" class="neu-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                 <i data-lucide="check-circle-2" class="h-3.5 w-3.5"></i>
                 <span>Mark Resolved</span>
               </button>`
            : ""
        }
        <button id="thread-modal-close" type="button" aria-label="Close" title="Close"
          class="neu-btn flex h-8 w-8 items-center justify-center rounded-xl">
          <i data-lucide="x" class="h-4 w-4"></i>
        </button>
      </div>
    </div>

    <!-- Scrollable Discussion Timeline -->
    <div id="thread-messages-scroll" class="my-3.5 flex-1 space-y-2.5 overflow-y-auto pr-1">
      ${renderThreadTimelineHtml(ticket, isAdmin)}
    </div>

    <!-- Chat Composer Bar (Black & White Neomorphism: Attach Photo + Input + Send Icon) -->
    ${
      !resolved
        ? `<form data-reply-form="${tid}" class="space-y-2 border-t border-slate-300/20 pt-3">
             <div data-reply-preview-wrap="${tid}" class="${stagedPhoto ? "" : "hidden"} px-1 pt-1">
               <div class="relative inline-block">
                 <img data-reply-preview-img="${tid}" src="${escapeHtml(stagedPhoto)}" alt="Reply photo"
                   class="max-h-24 rounded-xl border border-slate-300/20 object-contain shadow-xs" />
                 <button type="button" data-reply-photo-clear="${tid}" title="Remove photo" aria-label="Remove photo"
                   class="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full border border-white/80 bg-slate-900/90 text-white shadow-md transition hover:bg-rose-600">
                   <i data-lucide="x" class="h-3.5 w-3.5"></i>
                 </button>
               </div>
             </div>
             <div class="flex items-center gap-2">
               <label title="Attach photo" aria-label="Attach photo"
                 class="neu-btn inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl">
                 <i data-lucide="image" class="h-4 w-4"></i>
                 <input type="file" accept="image/png,image/jpeg,image/webp,image/*" data-reply-photo-input="${tid}" class="hidden" />
               </label>
               <input type="text" name="body" maxlength="2000" autocomplete="off" placeholder="Send a message"
                 class="neu-input h-10 min-w-0 flex-1 rounded-2xl px-4 text-xs" />
               <button type="submit" title="Send" aria-label="Send"
                 class="neu-btn-primary inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl disabled:opacity-50">
                 <i data-lucide="send" class="h-4 w-4"></i>
               </button>
             </div>
           </form>`
        : ""
    }`;
}

function exportTicketsCsv(tickets) {
  if (!tickets.length) {
    showToast("No requests to export right now.", "info");
    return;
  }
  const header = ["ID", "Student", "Username", "Subject", "Description", "Replies", "Status", "Created At", "Resolved At", "Resolution"];
  const rows = tickets.map((t) => [
    t.id,
    t.student?.name || "",
    t.student?.username ? `@${t.student.username}` : "",
    t.subject || "",
    (t.description || "").replaceAll("\n", " "),
    Array.isArray(t.messages) ? t.messages.length : 0,
    t.status || "",
    formatDueDate(t.createdAt),
    t.resolvedAt ? formatDueDate(t.resolvedAt) : "",
    (t.resolution || "").replaceAll("\n", " "),
  ]);
  const csv = [header, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "humanon-support-requests.csv";
  a.click();
  URL.revokeObjectURL(url);
  showToast("Support requests exported to CSV");
}

function readPhotoFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve("");
    if (!file.type.startsWith("image/")) {
      return reject(new Error("Please select a valid image file."));
    }
    if (file.size > 10 * 1024 * 1024) {
      return reject(new Error("Photo must be smaller than 10 MB."));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read selected image."));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const supported = ["image/png", "image/jpeg", "image/webp"].includes(file.type);
      if (supported && dataUrl.length <= 1_400_000) return resolve(dataUrl);
      const img = new Image();
      img.onerror = () => reject(new Error("Could not process selected image."));
      img.onload = () => {
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function initSupportPage(mode) {
  const isAdmin = mode === "admin";
  await initLayout({
    title: isAdmin ? "Support Inbox" : "Student Support",
    subtitle: isAdmin
      ? "Discuss student support requests and mark issues resolved in real time"
      : "Report an issue, ask a question, or chat with the admin team",
    waitForData: true,
    loadingText: isAdmin ? "Loading support inbox..." : "Loading student support...",
  });
  if (!getToken() || getUser().role !== (isAdmin ? "ADMIN" : "STUDENT")) {
    finishPageLoad();
    return;
  }

  const endpoint = isAdmin ? "/admin/support" : "/support";
  const list = document.getElementById("support-tickets");
  const status = document.getElementById("support-status");
  const more = document.getElementById("support-more");
  const filterPills = document.getElementById("support-filter-pills");
  const searchEl = document.getElementById("support-search");
  const exportBtn = document.getElementById("export-support-csv-btn");

  const form = document.getElementById("support-form");
  const formError = document.getElementById("support-form-error");
  const topicPills = document.getElementById("support-topic-pills");
  const subjectInput = document.getElementById("support-subject");
  const descInput = document.getElementById("support-desc");
  const subjCount = document.getElementById("support-subj-count");
  const descCount = document.getElementById("support-desc-count");

  const mainPhotoInput = document.getElementById("support-photo-input");
  const mainPhotoRemove = document.getElementById("support-photo-remove");
  const mainPhotoWrap = document.getElementById("support-photo-preview-wrap");
  const mainPhotoPreview = document.getElementById("support-photo-preview");

  const threadModal = document.getElementById("support-thread-modal");
  const threadModalPanel = document.getElementById("support-thread-modal-panel");

  const successModal = document.getElementById("support-success-modal");
  const successMsg = document.getElementById("support-success-msg");
  const successOk = document.getElementById("support-success-ok");
  const lightboxModal = document.getElementById("support-lightbox-modal");
  const lightboxImg = document.getElementById("support-lightbox-img");
  const lightboxClose = document.getElementById("support-lightbox-close");

  let activeStatus = isAdmin ? "OPEN" : "ALL";
  let loadedTickets = [];
  let nextCursor = null;
  let loadVersion = 0;
  let lastRenderSig = "";
  let mainAttachment = "";
  let openModalTicketId = null;
  let lastModalThreadSig = "";
  const replyAttachments = new Map();

  function openLightbox(src) {
    if (!lightboxModal || !lightboxImg || !src) return;
    lightboxImg.src = src;
    lightboxModal.classList.remove("hidden");
    lightboxModal.classList.add("flex");
  }
  function closeLightbox() {
    lightboxModal?.classList.add("hidden");
    lightboxModal?.classList.remove("flex");
    if (lightboxImg) lightboxImg.src = "";
  }
  lightboxClose?.addEventListener("click", closeLightbox);
  lightboxModal?.addEventListener("click", (e) => {
    if (e.target === lightboxModal) closeLightbox();
  });

  function showSuccessModal(ticketId) {
    if (!successModal) return;
    if (successMsg) {
      successMsg.textContent = `Support Request #${ticketId} has been submitted successfully! You will be alerted as soon as the Admin replies.`;
    }
    successModal.classList.remove("hidden");
    successModal.classList.add("flex");
    if (window.lucide) window.lucide.createIcons();
  }
  function closeSuccessModal() {
    successModal?.classList.add("hidden");
    successModal?.classList.remove("flex");
  }
  successOk?.addEventListener("click", closeSuccessModal);
  successModal?.addEventListener("click", (e) => {
    if (e.target === successModal) closeSuccessModal();
  });

  function closeThreadModal() {
    openModalTicketId = null;
    lastModalThreadSig = "";
    threadModal?.classList.add("hidden");
    threadModal?.classList.remove("flex");
    if (threadModalPanel) threadModalPanel.innerHTML = "";
  }

  function ticketSig(t) {
    return `${t.id}:${t.status}:${t.resolvedAt || ""}:${t.hasUnreadAdminReply ? 1 : 0}:${(t.messages || []).length}`;
  }

  function markTicketReadInClient(ticket) {
    if (isAdmin || !ticket?.hasUnreadAdminReply) return;
    const tid = Number(ticket.id);
    ticket.hasUnreadAdminReply = false;
    renderFilteredList(true);
    apiRequest("/support/mark-seen", {
      method: "PATCH",
      body: JSON.stringify({ ticketId: tid }),
    })
      .then(() => refreshNotificationBadge())
      .catch(() => {});
  }

  function openThreadModal(ticketId, { scrollBottom = true, forceFull = false } = {}) {
    const ticket = loadedTickets.find((t) => Number(t.id) === Number(ticketId));
    if (!ticket || !threadModal || !threadModalPanel) return;

    const tid = Number(ticket.id);
    markTicketReadInClient(ticket);

    const sig = ticketSig(ticket);
    const isSameTicketOpen = openModalTicketId === tid && !threadModal.classList.contains("hidden");

    if (isSameTicketOpen && !forceFull) {
      if (sig === lastModalThreadSig) return;
      lastModalThreadSig = sig;
      const hasComposer = Boolean(threadModalPanel.querySelector(`[data-reply-form="${tid}"]`));
      if (ticket.status === "OPEN" && hasComposer) {
        const scroller = document.getElementById("thread-messages-scroll");
        if (scroller) {
          scroller.innerHTML = renderThreadTimelineHtml(ticket, isAdmin);
          if (scrollBottom) scroller.scrollTop = scroller.scrollHeight;
          if (window.lucide) window.lucide.createIcons();
        }
        return;
      }
    }

    openModalTicketId = tid;
    lastModalThreadSig = sig;
    threadModalPanel.innerHTML = renderThreadModalHtml(ticket, isAdmin, replyAttachments.get(String(tid)) || "");
    threadModal.classList.remove("hidden");
    threadModal.classList.add("flex");
    if (window.lucide) window.lucide.createIcons();

    if (scrollBottom) {
      const scroller = document.getElementById("thread-messages-scroll");
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    }
  }

  threadModal?.addEventListener("click", (e) => {
    if (e.target === threadModal || e.target.closest("#thread-modal-close")) {
      closeThreadModal();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (lightboxModal && !lightboxModal.classList.contains("hidden")) {
      closeLightbox();
    } else if (threadModal && !threadModal.classList.contains("hidden")) {
      closeThreadModal();
    } else if (successModal && !successModal.classList.contains("hidden")) {
      closeSuccessModal();
    }
  });

  function buildSignature(tickets, q) {
    return q + "|" + tickets.map(ticketSig).join(",");
  }

  function renderFilteredList(force = false) {
    const q = (searchEl?.value || "").trim().toLowerCase();
    const visible = q
      ? loadedTickets.filter((t) =>
          [t.subject, t.description, t.resolution, t.student?.name, t.student?.username, t.student?.email].some((v) =>
            String(v || "").toLowerCase().includes(q)
          )
        )
      : loadedTickets;

    const sig = buildSignature(visible, q);
    if (!force && sig === lastRenderSig) return;
    lastRenderSig = sig;

    list.innerHTML = visible.map((t) => renderTicketRow(t, isAdmin)).join("");
    status.textContent = visible.length
      ? ""
      : q
      ? "No requests match your search."
      : isAdmin
      ? "No support requests in this status right now."
      : "No support requests yet. Use the form to contact the admin team.";
    if (window.lucide) window.lucide.createIcons();
  }

  async function loadTickets({ before = null, silent = false, forceRender = false, softFade = false } = {}) {
    const version = ++loadVersion;
    const params = new URLSearchParams();
    params.set("status", activeStatus);
    if (before) params.set("before", before);
    more.disabled = true;
    if (!before && !silent && !loadedTickets.length) status.textContent = "Loading requests...";
    if (softFade && list) list.classList.add("opacity-55");

    try {
      const response = await apiRequest(`${endpoint}?${params}`);
      if (version !== loadVersion || !response) return;

      loadedTickets = before ? [...loadedTickets, ...(response.data || [])] : [...(response.data || [])];
      nextCursor = response.nextCursor;

      if (response.summary) {
        const s = response.summary;
        const openEl = document.getElementById("sup-open-count");
        const resEl = document.getElementById("sup-resolved-count");
        const totEl = document.getElementById("sup-total-count");
        if (openEl) openEl.textContent = String(s.openCount ?? 0);
        if (resEl) resEl.textContent = String(s.resolvedCount ?? 0);
        if (totEl) totEl.textContent = String(s.totalCount ?? 0);
        const supLabels = {
          ALL: `All (${s.totalCount ?? 0})`,
          OPEN: `Open (${s.openCount ?? 0})`,
          RESOLVED: `Resolved (${s.resolvedCount ?? 0})`,
        };
        filterPills?.querySelectorAll("[data-support-status]").forEach((btn) => {
          if (supLabels[btn.dataset.supportStatus]) btn.textContent = supLabels[btn.dataset.supportStatus];
        });
      }

      if (openModalTicketId !== null) {
        openThreadModal(openModalTicketId, { scrollBottom: false });
      }
      renderFilteredList(forceRender);
      refreshNotificationBadge();
    } catch (err) {
      if (version === loadVersion && !silent) {
        if (!before) nextCursor = null;
        status.textContent = err.message;
      }
    } finally {
      if (version === loadVersion) {
        more.hidden = !nextCursor;
        more.disabled = false;
        list?.classList.remove("opacity-55");
        finishPageLoad();
      }
    }
  }

  filterPills?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-support-status]");
    if (!btn || btn.dataset.supportStatus === activeStatus) return;
    activeStatus = btn.dataset.supportStatus;
    filterPills.querySelectorAll("[data-support-status]").forEach((el) => el.classList.toggle("active", el === btn));
    loadTickets({ silent: true, softFade: true, forceRender: true });
  });

  searchEl?.addEventListener("input", () => renderFilteredList(true));
  exportBtn?.addEventListener("click", () => exportTicketsCsv(loadedTickets));
  more?.addEventListener("click", () => loadTickets({ before: nextCursor, forceRender: true }));

  function syncTopicPills() {
    const cur = (subjectInput?.value || "").trim().toLowerCase();
    topicPills?.querySelectorAll("[data-topic]").forEach((btn) => {
      btn.classList.toggle("active", Boolean(cur) && btn.dataset.topic.toLowerCase() === cur);
    });
  }

  topicPills?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-topic]");
    if (!btn || !subjectInput) return;
    const isAlreadySame = subjectInput.value.trim().toLowerCase() === btn.dataset.topic.toLowerCase();
    subjectInput.value = isAlreadySame ? "" : btn.dataset.topic;
    if (subjCount) subjCount.textContent = `${subjectInput.value.length} / 120`;
    syncTopicPills();
    subjectInput.focus();
  });

  subjectInput?.addEventListener("input", () => {
    if (subjCount) subjCount.textContent = `${subjectInput.value.length} / 120`;
    syncTopicPills();
  });
  descInput?.addEventListener("input", () => {
    if (descCount) descCount.textContent = `${descInput.value.length} / 2000`;
  });

  mainPhotoInput?.addEventListener("change", async () => {
    const file = mainPhotoInput.files?.[0];
    if (!file) return;
    try {
      mainAttachment = await readPhotoFile(file);
      if (mainPhotoPreview) mainPhotoPreview.src = mainAttachment;
      mainPhotoWrap?.classList.remove("hidden");
    } catch (err) {
      mainPhotoInput.value = "";
      showToast(err.message, "error");
    }
  });
  mainPhotoRemove?.addEventListener("click", () => {
    mainAttachment = "";
    if (mainPhotoInput) mainPhotoInput.value = "";
    if (mainPhotoPreview) mainPhotoPreview.src = "";
    mainPhotoWrap?.classList.add("hidden");
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (formError) {
      formError.classList.add("hidden");
      formError.textContent = "";
    }
    const subject = subjectInput?.value.trim() || "";
    const description = descInput?.value.trim() || "";
    if (!subject || !description) {
      if (formError) {
        formError.textContent = "Please enter both a subject and a description.";
        formError.classList.remove("hidden");
      }
      return;
    }

    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const res = await apiRequest(endpoint, {
        method: "POST",
        body: JSON.stringify({ subject, description, attachment: mainAttachment || null }),
      });
      form.reset();
      mainPhotoRemove?.click();
      syncTopicPills();
      if (subjCount) subjCount.textContent = "0 / 120";
      if (descCount) descCount.textContent = "0 / 2000";
      showSuccessModal(res?.data?.id || "");
      await loadTickets({ forceRender: true });
    } catch (err) {
      if (formError) {
        formError.textContent = err.message;
        formError.classList.remove("hidden");
      } else {
        showToast(err.message, "error");
      }
    } finally {
      button.disabled = false;
    }
  });

  list.addEventListener("click", (e) => {
    const row = e.target.closest("[data-open-ticket]");
    if (row) openThreadModal(row.dataset.openTicket, { forceFull: true, scrollBottom: true });
  });
  list.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const row = e.target.closest("[data-open-ticket]");
    if (row) {
      e.preventDefault();
      openThreadModal(row.dataset.openTicket, { forceFull: true, scrollBottom: true });
    }
  });

  threadModalPanel?.addEventListener("click", async (e) => {
    const zoomBtn = e.target.closest("[data-zoom-img]");
    if (zoomBtn) {
      openLightbox(zoomBtn.dataset.zoomImg);
      return;
    }

    const clearReplyBtn = e.target.closest("[data-reply-photo-clear]");
    if (clearReplyBtn) {
      const tid = clearReplyBtn.dataset.replyPhotoClear;
      replyAttachments.delete(tid);
      const wrap = threadModalPanel.querySelector(`[data-reply-preview-wrap="${tid}"]`);
      const img = threadModalPanel.querySelector(`[data-reply-preview-img="${tid}"]`);
      const inp = threadModalPanel.querySelector(`[data-reply-photo-input="${tid}"]`);
      if (img) img.src = "";
      if (inp) inp.value = "";
      wrap?.classList.add("hidden");
      return;
    }

    const resolveBtn = e.target.closest("[data-resolve-btn]");
    if (resolveBtn && isAdmin) {
      const tid = resolveBtn.dataset.resolveBtn;
      const ok = await confirmDialog({
        title: "Mark Request as Resolved?",
        message: "This closes the discussion and notifies the student that their request is resolved.",
        confirmText: "Mark Resolved",
        danger: false,
      });
      if (!ok) return;
      resolveBtn.disabled = true;
      try {
        await apiRequest(`${endpoint}/${tid}/resolve`, {
          method: "PATCH",
          body: JSON.stringify({ resolution: "Marked as resolved by Admin." }),
        });
        showToast("Request marked resolved!");
        closeThreadModal();
        await loadTickets({ forceRender: true });
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        resolveBtn.disabled = false;
      }
    }
  });

  threadModalPanel?.addEventListener("change", async (e) => {
    const fileInput = e.target.closest("[data-reply-photo-input]");
    if (!fileInput) return;
    const tid = fileInput.dataset.replyPhotoInput;
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readPhotoFile(file);
      replyAttachments.set(tid, dataUrl);
      const wrap = threadModalPanel.querySelector(`[data-reply-preview-wrap="${tid}"]`);
      const img = threadModalPanel.querySelector(`[data-reply-preview-img="${tid}"]`);
      if (img) img.src = dataUrl;
      wrap?.classList.remove("hidden");
    } catch (err) {
      fileInput.value = "";
      showToast(err.message, "error");
    }
  });

  threadModalPanel?.addEventListener("submit", async (event) => {
    const replyForm = event.target.closest("[data-reply-form]");
    if (!replyForm) return;
    event.preventDefault();
    const tid = replyForm.dataset.replyForm;
    const body = String(replyForm.elements.body?.value || "").trim();
    const attachment = replyAttachments.get(tid) || null;
    if (!body && !attachment) {
      showToast("Write a reply or attach a photo first.", "error");
      return;
    }

    const button = replyForm.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      await apiRequest(`${endpoint}/${tid}/reply`, {
        method: "POST",
        body: JSON.stringify({ body, attachment }),
      });
      replyAttachments.delete(tid);
      if (replyForm.elements.body) replyForm.elements.body.value = "";
      const wrap = threadModalPanel.querySelector(`[data-reply-preview-wrap="${tid}"]`);
      const img = threadModalPanel.querySelector(`[data-reply-preview-img="${tid}"]`);
      const inp = threadModalPanel.querySelector(`[data-reply-photo-input="${tid}"]`);
      if (img) img.src = "";
      if (inp) inp.value = "";
      wrap?.classList.add("hidden");

      showToast("Reply sent!");
      await loadTickets({ forceRender: true });
      openThreadModal(tid, { scrollBottom: true });
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      button.disabled = false;
    }
  });

  await loadTickets({ forceRender: true });

  setInterval(() => {
    if (document.visibilityState === "visible") loadTickets({ silent: true });
  }, 15_000);
}