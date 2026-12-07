import { apiRequest, getUser } from "./api.js";
import { applyDataColors, confirmDialog, escapeHtml, formatDueDate, formatDuration, showToast } from "./dom.js";
import { finishPageLoad } from "./layout.js";

const CIRCUMFERENCE = 2 * Math.PI * 52;
const userKey = getUser().id || "guest";
const STORAGE_KEY = `humanon_focus_v3_${userKey}`;
const RESUMABLE_KEY = `humanon_focus_resumable_${userKey}`;
const ALARM_PREF_KEY = `humanon_focus_alarm_${userKey}`;

const TAB_DEFAULTS = {
  STUDY: { apiMode: "FOCUS", defaultMins: 25, label: "Study" },
  BREAK: { apiMode: "BREAK", defaultMins: 5, label: "Break" },
};

function formatCountdown(secs) {
  const safe = Math.max(0, Math.round(secs));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getResumableMap() {
  try {
    return JSON.parse(localStorage.getItem(RESUMABLE_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function setResumableEntry(sessionId, entry) {
  if (!sessionId) return;
  const map = getResumableMap();
  map[String(sessionId)] = entry;
  localStorage.setItem(RESUMABLE_KEY, JSON.stringify(map));
}

function removeResumableEntry(sessionId) {
  const map = getResumableMap();
  if (map[String(sessionId)]) {
    delete map[String(sessionId)];
    localStorage.setItem(RESUMABLE_KEY, JSON.stringify(map));
  }
}

// Shared AudioContext unlocked on user gesture so the alarm always rings when 00:00 hits
let sharedAudioCtx = null;
let alarmLoopId = null;
let alarmAutoStopId = null;

function unlockAudio() {
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume();
    }
  } catch {}
}

function playAlarmBurst() {
  try {
    unlockAudio();
    if (!sharedAudioCtx) return;
    const notes = [880, 1046.5, 1318.5, 1046.5]; // crisp phone-style chime sequence
    notes.forEach((freq, idx) => {
      const start = sharedAudioCtx.currentTime + idx * 0.14;
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.28, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  } catch {}
}

function stopAlarmSound() {
  if (alarmLoopId) {
    clearInterval(alarmLoopId);
    alarmLoopId = null;
  }
  if (alarmAutoStopId) {
    clearTimeout(alarmAutoStopId);
    alarmAutoStopId = null;
  }
}

function startAlarmSound() {
  stopAlarmSound();
  playAlarmBurst();
  alarmLoopId = setInterval(playAlarmBurst, 1500);
  alarmAutoStopId = setTimeout(stopAlarmSound, 30000);
}

export async function initFocusPage() {
  const displayEl = document.getElementById("timer-display");
  const ringEl = document.getElementById("timer-ring");
  const modeBadgeEl = document.getElementById("timer-mode-badge");
  const subStatusEl = document.getElementById("timer-sub-status");
  const startBtn = document.getElementById("timer-start-btn");
  const resetBtn = document.getElementById("timer-reset-btn");
  const logNowBtn = document.getElementById("timer-log-now-btn");
  const taskSelectEl = document.getElementById("focus-task-select");
  const noteInputEl = document.getElementById("focus-note-input");
  const customHoursEl = document.getElementById("custom-hours-input");
  const customMinsEl = document.getElementById("custom-mins-input");
  const durationPreviewEl = document.getElementById("focus-duration-preview");
  const modesEl = document.getElementById("timer-modes");
  const presetsEl = document.getElementById("focus-presets");
  const listEl = document.getElementById("session-list");

  const alarmToggleBtn = document.getElementById("alarm-toggle-btn");
  const alarmTestBtn = document.getElementById("alarm-test-btn");
  const alarmModal = document.getElementById("focus-alarm-modal");
  const alarmModalTitle = document.getElementById("alarm-modal-title");
  const alarmModalSubtitle = document.getElementById("alarm-modal-subtitle");
  const alarmStopBtn = document.getElementById("alarm-stop-btn");
  const alarmSwitchBtn = document.getElementById("alarm-switch-btn");

  let alarmEnabled = localStorage.getItem(ALARM_PREF_KEY) !== "off";

  function syncAlarmToggleUI() {
    if (!alarmToggleBtn) return;
    alarmToggleBtn.classList.toggle("active", alarmEnabled);
    alarmToggleBtn.innerHTML = alarmEnabled
      ? '<i data-lucide="volume-2" class="h-3.5 w-3.5"></i><span>Alarm ON</span>'
      : '<i data-lucide="volume-x" class="h-3.5 w-3.5"></i><span>Muted</span>';
    if (window.lucide) window.lucide.createIcons();
  }
  syncAlarmToggleUI();

  alarmToggleBtn?.addEventListener("click", () => {
    unlockAudio();
    alarmEnabled = !alarmEnabled;
    localStorage.setItem(ALARM_PREF_KEY, alarmEnabled ? "on" : "off");
    syncAlarmToggleUI();
    showToast(alarmEnabled ? "Alarm sound enabled" : "Alarm sound muted", "info");
  });

  alarmTestBtn?.addEventListener("click", () => {
    unlockAudio();
    playAlarmBurst();
    showToast("Testing alarm ringtone", "info");
  });

  const tabsState = {
    STUDY: { plannedMinutes: 25, totalSeconds: 25 * 60, remainingSeconds: 25 * 60 },
    BREAK: { plannedMinutes: 5, totalSeconds: 5 * 60, remainingSeconds: 5 * 60 },
  };

  let activeTab = "STUDY";
  let endTimestamp = null;
  let intervalId = null;

  const getCurrent = () => tabsState[activeTab];

  function persistState(isRunning) {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        activeTab,
        tabsState,
        isRunning: Boolean(isRunning),
        endTimestamp: isRunning ? endTimestamp : null,
        taskId: taskSelectEl?.value || "",
        note: noteInputEl?.value || "",
      })
    );
  }

  function syncDurationInputs(updateFields = true) {
    const cur = getCurrent();
    const h = Math.floor(cur.plannedMinutes / 60);
    const m = cur.plannedMinutes % 60;
    if (updateFields) {
      if (customHoursEl) customHoursEl.value = String(h);
      if (customMinsEl) customMinsEl.value = String(m);
    }
    if (durationPreviewEl) durationPreviewEl.textContent = formatDuration(cur.plannedMinutes);
    presetsEl?.querySelectorAll("[data-preset-mins]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.presetMins) === cur.plannedMinutes);
    });
  }

  function syncTabPills() {
    modesEl?.querySelectorAll("[data-tab]").forEach((el) => {
      const key = el.dataset.tab;
      const st = tabsState[key];
      const isThisActiveAndRunning = key === activeTab && Boolean(intervalId);
      const isPaused = !isThisActiveAndRunning && st.remainingSeconds > 0 && st.remainingSeconds < st.totalSeconds;
      el.classList.toggle("active", key === activeTab);
      const base = TAB_DEFAULTS[key].label;
      el.textContent = isPaused ? `${base} (Paused ${formatCountdown(st.remainingSeconds)})` : base;
    });
  }

  function renderTimer() {
    const cur = getCurrent();
    const safeRemaining = Math.max(0, cur.remainingSeconds);
    const text = formatCountdown(safeRemaining);
    displayEl.textContent = text;
    displayEl.className =
      safeRemaining >= 3600
        ? "mt-0.5 text-2xl font-extrabold tracking-tight tabular-nums"
        : "mt-0.5 text-3xl font-extrabold tracking-tight tabular-nums";

    const progress = cur.totalSeconds > 0 ? safeRemaining / cur.totalSeconds : 1;
    ringEl.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - progress));

    const isRunning = Boolean(intervalId);
    const isPaused = !isRunning && safeRemaining > 0 && safeRemaining < cur.totalSeconds;
    const isBreak = activeTab === "BREAK";

    if (isRunning) modeBadgeEl.textContent = isBreak ? "ON BREAK" : "STUDYING";
    else if (isPaused) modeBadgeEl.textContent = "PAUSED";
    else modeBadgeEl.textContent = isBreak ? "BREAK READY" : "READY";

    if (subStatusEl) {
      subStatusEl.textContent = `${formatDuration(cur.plannedMinutes)} ${TAB_DEFAULTS[activeTab].label.toLowerCase()}`;
    }

    syncTabPills();
    document.title = `${text} (${TAB_DEFAULTS[activeTab].label}) — Humanon`;
  }

  function setStartButtonState(running) {
    const cur = getCurrent();
    const isPaused = !running && cur.remainingSeconds > 0 && cur.remainingSeconds < cur.totalSeconds;
    startBtn.innerHTML = running
      ? '<i data-lucide="pause" class="h-4 w-4"></i><span>Pause</span>'
      : `<i data-lucide="play" class="h-4 w-4"></i><span>${isPaused ? "Resume" : "Start"}</span>`;
    if (window.lucide) window.lucide.createIcons();
  }

  function pauseTimer() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (endTimestamp) {
      getCurrent().remainingSeconds = Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000));
    }
    endTimestamp = null;
    setStartButtonState(false);
    renderTimer();
    persistState(false);
  }

  function setTabDuration(mins, targetTab = activeTab, updateFields = true) {
    pauseTimer();
    activeTab = targetTab;
    const safeMins = Math.min(720, Math.max(1, Math.round(Number(mins) || 25)));
    tabsState[targetTab] = {
      plannedMinutes: safeMins,
      totalSeconds: safeMins * 60,
      remainingSeconds: safeMins * 60,
    };
    syncDurationInputs(updateFields);
    setStartButtonState(false);
    renderTimer();
    persistState(false);
  }

  function switchTab(targetTab) {
    if (targetTab === activeTab) return;
    if (intervalId) pauseTimer();
    activeTab = targetTab;
    syncDurationInputs(true);
    setStartButtonState(false);
    renderTimer();
    persistState(false);
  }

  function closeAlarmModal() {
    stopAlarmSound();
    alarmModal?.classList.add("hidden");
    alarmModal?.classList.remove("flex");
  }

  function openAlarmModal(completedTab, completedMins) {
    if (!alarmModal) return;
    const isStudy = completedTab === "STUDY";
    alarmModalTitle.textContent = isStudy ? "Study Time Complete!" : "Break Time Over!";
    alarmModalSubtitle.textContent = isStudy
      ? `Great job! Your ${formatDuration(completedMins)} study session is saved.`
      : `Your ${formatDuration(completedMins)} break is finished. Ready to study?`;
    alarmSwitchBtn.textContent = isStudy ? "Switch to Break" : "Back to Study";
    alarmSwitchBtn.dataset.nextTab = isStudy ? "BREAK" : "STUDY";
    alarmModal.classList.remove("hidden");
    alarmModal.classList.add("flex");
    if (window.lucide) window.lucide.createIcons();
  }

  alarmStopBtn?.addEventListener("click", closeAlarmModal);
  alarmSwitchBtn?.addEventListener("click", () => {
    const nextTab = alarmSwitchBtn.dataset.nextTab || "BREAK";
    closeAlarmModal();
    switchTab(nextTab);
  });

  async function saveSession(durationMinutes, tabKey = activeTab, remainingSecondsAfter = 0, originalPlannedMins = durationMinutes) {
    const apiMode = TAB_DEFAULTS[tabKey].apiMode;
    const savedTaskId = taskSelectEl.value || "";
    const savedNote = noteInputEl.value.trim();
    try {
      const res = await apiRequest("/sessions", {
        method: "POST",
        body: JSON.stringify({
          taskId: savedTaskId || null,
          durationMinutes,
          mode: apiMode,
          note: savedNote,
        }),
      });
      if (remainingSecondsAfter > 0 && res?.data?.id) {
        setResumableEntry(res.data.id, {
          remainingSeconds: remainingSecondsAfter,
          plannedMinutes: originalPlannedMins,
          tabKey,
          taskId: savedTaskId,
          note: savedNote,
        });
      }
      noteInputEl.value = "";
      showToast(`Saved ${formatDuration(durationMinutes)} ${apiMode === "FOCUS" ? "study" : "break"} session!`);
      await loadSessions();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function completeActiveTimer() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    endTimestamp = null;
    const cur = getCurrent();
    const completedMins = cur.plannedMinutes;
    const completedTab = activeTab;

    if (alarmEnabled) startAlarmSound();
    openAlarmModal(completedTab, completedMins);

    await saveSession(completedMins, completedTab, 0, completedMins);
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("Humanon Focus Complete", {
        body: `Finished ${formatDuration(completedMins)} ${TAB_DEFAULTS[completedTab].label.toLowerCase()}!`,
      });
    }
    cur.remainingSeconds = cur.totalSeconds;
    setStartButtonState(false);
    renderTimer();
    persistState(false);
  }

  function startCountdownLoop() {
    setStartButtonState(true);
    persistState(true);
    if (intervalId) clearInterval(intervalId);
    intervalId = setInterval(async () => {
      const cur = getCurrent();
      cur.remainingSeconds = Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000));
      renderTimer();
      if (cur.remainingSeconds <= 0) {
        await completeActiveTimer();
      }
    }, 500);
  }

  async function loadTasks() {
    try {
      const { data = [] } = await apiRequest("/tasks");
      const active = data.filter((t) => t.status !== "COMPLETED");
      taskSelectEl.innerHTML =
        '<option value="">General Study (No Specific Task)</option>' +
        active
          .map((t) => `<option value="${t.id}">${escapeHtml(t.title)}${t.Subject ? ` (${escapeHtml(t.Subject.name)})` : ""}</option>`)
          .join("");
      const qTaskId = new URLSearchParams(window.location.search).get("taskId");
      if (qTaskId && taskSelectEl.querySelector(`option[value="${qTaskId}"]`)) {
        taskSelectEl.value = qTaskId;
      }
    } catch {}
  }

  async function loadSessions() {
    try {
      const { summary = {}, data = [] } = await apiRequest("/sessions");
      document.getElementById("focus-stat-today").textContent = formatDuration(summary.todayMinutes || 0);
      document.getElementById("focus-stat-week").textContent = formatDuration(summary.weekMinutes || 0);
      const streak = summary.streakDays || 0;
      document.getElementById("focus-stat-streak").textContent = `${streak} ${streak === 1 ? "day" : "days"}`;

      const resumableMap = getResumableMap();

      listEl.innerHTML = data.length
        ? data
            .map((s) => {
              const when = formatDueDate(s.completedAt);
              const resEntry = resumableMap[String(s.id)];
              const hasRemaining = resEntry && resEntry.remainingSeconds > 0;
              const remLabel = hasRemaining ? formatCountdown(resEntry.remainingSeconds) : "";
              const accent = s.Task?.Subject?.color || (s.mode === "FOCUS" ? "#1e293b" : "#0ea5e9");
              const totalPlannedSecs = hasRemaining && resEntry.plannedMinutes > 0 ? resEntry.plannedMinutes * 60 : 0;
              const doneSecs = totalPlannedSecs > 0 ? Math.max(1, totalPlannedSecs - resEntry.remainingSeconds) : 0;
              const pct = totalPlannedSecs > 0
                ? Math.min(99, Math.max(4, Math.round((doneSecs / totalPlannedSecs) * 100)))
                : 100;

              return `
                <div class="neu-card-sm relative overflow-hidden p-3.5 pl-4.5">
                  <div class="absolute inset-y-2.5 left-1.5 w-1 rounded-full opacity-90" style="background:${escapeHtml(accent)}"></div>
                  <div class="flex items-start justify-between gap-2.5">
                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="neu-pill px-2.5 py-0.5 text-[10px] font-bold">${s.mode === "FOCUS" ? "STUDY" : "BREAK"} • ${formatDuration(s.durationMinutes)}</span>
                        ${s.Task?.Subject ? `<span class="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" data-color="${escapeHtml(s.Task.Subject.color)}">${escapeHtml(s.Task.Subject.name)}</span>` : ""}
                        ${hasRemaining ? `<span class="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">${remLabel} left</span>` : ""}
                      </div>
                      <p class="mt-1.5 truncate text-xs font-extrabold">${escapeHtml(s.Task?.title || "General Study")}</p>
                      ${s.note ? `<p class="mt-0.5 text-[11px] text-slate-500">${escapeHtml(s.note)}</p>` : ""}
                      <div class="mt-1.5 flex items-center gap-2 text-[10px] text-slate-400">
                        <span class="inline-flex items-center gap-1"><i data-lucide="clock" class="h-3 w-3"></i>${when}</span>
                      </div>
                      ${
                        hasRemaining
                          ? `<div class="mt-2 space-y-1">
                               <div class="neu-inset h-1.5 w-full overflow-hidden">
                                 <div class="neu-progress-fill h-full rounded-full" style="width:${pct}%"></div>
                               </div>
                             </div>`
                          : ""
                      }
                    </div>

                    <div class="flex shrink-0 items-center gap-1.5">
                      ${
                        hasRemaining
                          ? `<button type="button" data-continue-session="${s.id}" title="Continue remaining ${remLabel}"
                               class="neu-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-bold">
                               <i data-lucide="play" class="h-3 w-3"></i>
                               <span>Continue</span>
                             </button>`
                          : ""
                      }
                      <button type="button" data-del-session="${s.id}" title="Remove session" aria-label="Remove session"
                        class="neu-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-rose-500">
                        <i data-lucide="trash-2" class="h-3.5 w-3.5"></i>
                      </button>
                    </div>
                  </div>
                </div>`;
            })
            .join("")
        : '<div class="neu-inset p-6 text-center text-xs text-slate-500">No sessions saved yet. Press Start to begin!</div>';

      applyDataColors(listEl);
      if (window.lucide) window.lucide.createIcons();
    } catch (err) {
      listEl.innerHTML = `<p class="text-xs text-rose-500">${escapeHtml(err.message)}</p>`;
    }
  }

  modesEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tab]");
    if (!btn) return;
    switchTab(btn.dataset.tab);
  });

  const handleDurationAutoChange = (clampOnBlur = false) => {
    if (intervalId) {
      syncDurationInputs(true);
      showToast("Pause the timer before changing the length.", "info");
      return;
    }
    let h = Math.floor(Number(customHoursEl?.value || 0));
    let m = Math.floor(Number(customMinsEl?.value || 0));
    if (Number.isNaN(h) || h < 0) h = 0;
    if (h > 12) h = 12;
    if (Number.isNaN(m) || m < 0) m = 0;
    if (m > 59) m = 59;
    if (h === 12) m = 0;
    const total = Math.max(1, h * 60 + m);
    setTabDuration(total, activeTab, clampOnBlur);
  };

  customHoursEl?.addEventListener("input", () => handleDurationAutoChange(false));
  customMinsEl?.addEventListener("input", () => handleDurationAutoChange(false));
  customHoursEl?.addEventListener("change", () => handleDurationAutoChange(true));
  customMinsEl?.addEventListener("change", () => handleDurationAutoChange(true));

  presetsEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-preset-mins]");
    if (!btn) return;
    if (intervalId) {
      showToast("Pause the timer before changing the length.", "info");
      return;
    }
    setTabDuration(Number(btn.dataset.presetMins), activeTab, true);
  });

  taskSelectEl?.addEventListener("change", () => persistState(Boolean(intervalId)));
  noteInputEl?.addEventListener("input", () => persistState(Boolean(intervalId)));

  startBtn?.addEventListener("click", () => {
    unlockAudio();
    if (intervalId) {
      pauseTimer();
      return;
    }
    const cur = getCurrent();
    if (cur.remainingSeconds <= 0) cur.remainingSeconds = cur.totalSeconds;
    endTimestamp = Date.now() + cur.remainingSeconds * 1000;
    startCountdownLoop();
    renderTimer();
  });

  resetBtn?.addEventListener("click", () => {
    setTabDuration(getCurrent().plannedMinutes, activeTab, true);
  });

  logNowBtn?.addEventListener("click", async () => {
    const cur = getCurrent();
    const currentRem = endTimestamp ? Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000)) : cur.remainingSeconds;
    const elapsedSecs = cur.totalSeconds - currentRem;
    const isPartial = elapsedSecs > 0 && currentRem > 0;
    const elapsedMins = isPartial ? Math.max(1, Math.round(elapsedSecs / 60)) : cur.plannedMinutes;
    const remAfter = isPartial ? currentRem : 0;

    const ok = await confirmDialog({
      title: "Finish & Save Session?",
      message: remAfter > 0
        ? `Save ${formatDuration(elapsedMins)} now? You can continue the remaining ${formatCountdown(remAfter)} later from Recent Study History.`
        : `Log ${formatDuration(elapsedMins)} of ${TAB_DEFAULTS[activeTab].label.toLowerCase()} to your history?`,
      confirmText: "Save Session",
      danger: false,
    });
    if (!ok) return;
    pauseTimer();
    await saveSession(elapsedMins, activeTab, remAfter, cur.plannedMinutes);
    cur.remainingSeconds = cur.totalSeconds;
    setStartButtonState(false);
    renderTimer();
    persistState(false);
  });

  listEl?.addEventListener("click", async (e) => {
    const contBtn = e.target.closest("[data-continue-session]");
    if (contBtn) {
      unlockAudio();
      const sid = contBtn.dataset.continueSession;
      const entry = getResumableMap()[String(sid)];
      if (!entry) return;
      pauseTimer();
      activeTab = tabsState[entry.tabKey] ? entry.tabKey : "STUDY";
      const remMins = Math.max(1, Math.round(entry.remainingSeconds / 60));
      tabsState[activeTab] = {
        plannedMinutes: remMins,
        totalSeconds: entry.remainingSeconds,
        remainingSeconds: entry.remainingSeconds,
      };
      if (entry.taskId && taskSelectEl.querySelector(`option[value="${entry.taskId}"]`)) {
        taskSelectEl.value = entry.taskId;
      }
      if (entry.note) noteInputEl.value = entry.note;
      removeResumableEntry(sid);
      syncDurationInputs(true);
      endTimestamp = Date.now() + entry.remainingSeconds * 1000;
      startCountdownLoop();
      renderTimer();
      loadSessions();
      showToast(`Continuing ${formatDuration(remMins)} remaining!`);
      return;
    }

    const delBtn = e.target.closest("[data-del-session]");
    if (!delBtn) return;
    const ok = await confirmDialog({
      title: "Remove Study Log",
      message: "Remove this session from your study history?",
      confirmText: "Remove",
    });
    if (ok) {
      await apiRequest(`/sessions/${delBtn.dataset.delSession}`, { method: "DELETE" });
      removeResumableEntry(delBtn.dataset.delSession);
      showToast("Session removed");
      loadSessions();
    }
  });

  try {
    await Promise.all([loadTasks(), loadSessions()]);

    const savedRaw = localStorage.getItem(STORAGE_KEY);
    if (savedRaw) {
      try {
        const s = JSON.parse(savedRaw);
        if (s.activeTab && tabsState[s.activeTab]) activeTab = s.activeTab;
        if (s.tabsState) {
          for (const key of Object.keys(tabsState)) {
            const st = s.tabsState[key];
            if (st && typeof st.plannedMinutes === "number") {
              const p = Math.min(720, Math.max(1, st.plannedMinutes));
              tabsState[key] = {
                plannedMinutes: p,
                totalSeconds: Math.max(60, Number(st.totalSeconds || p * 60)),
                remainingSeconds: Math.min(Math.max(60, Number(st.totalSeconds || p * 60)), Math.max(0, Number(st.remainingSeconds ?? p * 60))),
              };
            }
          }
        }
        if (s.taskId && taskSelectEl.querySelector(`option[value="${s.taskId}"]`)) {
          taskSelectEl.value = s.taskId;
        }
        if (s.note) noteInputEl.value = s.note;

        syncDurationInputs(true);

        if (s.isRunning && s.endTimestamp) {
          const left = Math.ceil((s.endTimestamp - Date.now()) / 1000);
          if (left <= 0) {
            getCurrent().remainingSeconds = 0;
            renderTimer();
            await completeActiveTimer();
          } else {
            endTimestamp = s.endTimestamp;
            getCurrent().remainingSeconds = left;
            startCountdownLoop();
            renderTimer();
          }
        } else {
          setStartButtonState(false);
          renderTimer();
        }
      } catch {
        syncDurationInputs(true);
        setStartButtonState(false);
        renderTimer();
      }
    } else {
      syncDurationInputs(true);
      setStartButtonState(false);
      renderTimer();
    }
  } finally {
    finishPageLoad();
  }
}