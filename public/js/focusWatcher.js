import { apiRequest, getUser } from "./api.js";
import { formatDuration, showToast } from "./dom.js";

let sharedAudioCtx = null;
let alarmLoopId = null;
let alarmAutoStopId = null;

export function unlockAudio() {
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume();
    }
  } catch {}
}

export function playAlarmBurst() {
  try {
    unlockAudio();
    if (!sharedAudioCtx) return;
    const notes = [880, 1046.5, 1318.5, 1046.5];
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

export function stopAlarmSound() {
  if (alarmLoopId) {
    clearInterval(alarmLoopId);
    alarmLoopId = null;
  }
  if (alarmAutoStopId) {
    clearTimeout(alarmAutoStopId);
    alarmAutoStopId = null;
  }
}

export function startAlarmSound() {
  stopAlarmSound();
  playAlarmBurst();
  alarmLoopId = setInterval(playAlarmBurst, 1500);
  alarmAutoStopId = setTimeout(stopAlarmSound, 30000);
}

function ensureGlobalAlarmModal() {
  let modal = document.getElementById("global-focus-alarm-modal");
  if (modal) return modal;

  const host = document.createElement("div");
  host.innerHTML = `
    <div id="global-focus-alarm-modal" class="fixed inset-0 z-[85] hidden items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div class="neu-modal-panel w-full max-w-sm p-6 text-center space-y-4">
        <div class="neu-icon-well mx-auto flex h-14 w-14 items-center justify-center animate-bounce">
          <i data-lucide="alarm-clock" class="h-7 w-7"></i>
        </div>
        <div>
          <h3 id="global-alarm-modal-title" class="text-lg font-extrabold tracking-tight">Study Time Complete!</h3>
          <p id="global-alarm-modal-subtitle" class="mt-1 text-xs text-slate-500">Your study session is complete and saved.</p>
        </div>
        <div class="flex flex-col gap-2 pt-1">
          <button id="global-alarm-stop-btn" type="button" class="neu-btn-primary w-full py-2.5 text-sm font-bold">Stop Alarm</button>
          <button id="global-alarm-switch-btn" type="button" class="neu-btn w-full py-2 text-xs font-bold">Switch to Break</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(host.firstElementChild);
  return document.getElementById("global-focus-alarm-modal");
}

export function initFocusBackgroundWatcher() {
  if (window.__humanonFocusWatcherStarted) return;
  window.__humanonFocusWatcherStarted = true;

  const userKey = getUser().id || "guest";
  const storageKey = `humanon_focus_v3_${userKey}`;
  const alarmPrefKey = `humanon_focus_alarm_${userKey}`;

  // Unlock AudioContext on first interaction on the current page so background completion rings cleanly
  const handleUnlock = () => unlockAudio();
  document.addEventListener("pointerdown", handleUnlock, { once: true, capture: true });
  document.addEventListener("keydown", handleUnlock, { once: true, capture: true });

  let isCompleting = false;

  const openCompletionModal = (completedTab, completedMins) => {
    const modal = ensureGlobalAlarmModal();
    const titleEl = document.getElementById("global-alarm-modal-title");
    const subEl = document.getElementById("global-alarm-modal-subtitle");
    const stopBtn = document.getElementById("global-alarm-stop-btn");
    const switchBtn = document.getElementById("global-alarm-switch-btn");
    const isStudy = completedTab === "STUDY";

    if (titleEl) titleEl.textContent = isStudy ? "Study Time Complete!" : "Break Time Over!";
    if (subEl) {
      subEl.textContent = isStudy
        ? `Great job! Your ${formatDuration(completedMins)} study session is saved.`
        : `Your ${formatDuration(completedMins)} break is finished. Ready to study?`;
    }
    if (switchBtn) {
      switchBtn.textContent = isStudy ? "Switch to Break" : "Back to Study";
      switchBtn.dataset.nextTab = isStudy ? "BREAK" : "STUDY";
    }

    const closeModal = () => {
      stopAlarmSound();
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    };

    stopBtn.onclick = closeModal;
    switchBtn.onclick = () => {
      const nextTab = switchBtn.dataset.nextTab || "BREAK";
      try {
        const cur = JSON.parse(localStorage.getItem(storageKey) || "null");
        if (cur && typeof cur === "object") {
          cur.activeTab = nextTab;
          cur.isRunning = false;
          cur.endTimestamp = null;
          localStorage.setItem(storageKey, JSON.stringify(cur));
        }
      } catch {}
      closeModal();
      window.location.href = "/focus.html";
    };

    modal.classList.remove("hidden");
    modal.classList.add("flex");
    if (window.lucide) window.lucide.createIcons();
  };

  const checkTimerCompletion = async () => {
    if (isCompleting) return;
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;

    let state;
    try {
      state = JSON.parse(raw);
    } catch {
      return;
    }

    if (!state?.isRunning || !state?.endTimestamp) return;
    if (Date.now() < Number(state.endTimestamp)) return;

    isCompleting = true;
    try {
      const completedTab = state.activeTab === "BREAK" ? "BREAK" : "STUDY";
      const tabInfo = state.tabsState?.[completedTab] || {};
      const completedMins = Math.min(720, Math.max(1, Number(tabInfo.plannedMinutes || (completedTab === "STUDY" ? 25 : 5))));
      const savedTaskId = state.taskId || null;
      const savedNote = String(state.note || "").trim();

      // Update storage synchronously before awaiting API to prevent duplicate saves across tabs/pages
      if (state.tabsState?.[completedTab]) {
        state.tabsState[completedTab].remainingSeconds =
          state.tabsState[completedTab].totalSeconds || completedMins * 60;
      }
      state.isRunning = false;
      state.endTimestamp = null;
      state.note = "";
      localStorage.setItem(storageKey, JSON.stringify(state));

      if (localStorage.getItem(alarmPrefKey) !== "off") {
        startAlarmSound();
      }
      openCompletionModal(completedTab, completedMins);

      try {
        await apiRequest("/sessions", {
          method: "POST",
          body: JSON.stringify({
            taskId: savedTaskId,
            durationMinutes: completedMins,
            mode: completedTab === "STUDY" ? "FOCUS" : "BREAK",
            note: savedNote,
          }),
        });
        showToast(`Saved ${formatDuration(completedMins)} ${completedTab === "STUDY" ? "study" : "break"} session!`);
      } catch (err) {
        showToast(err.message || "Could not save session", "error");
      }

      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Humanon Focus Complete", {
          body: `Finished ${formatDuration(completedMins)} ${completedTab === "STUDY" ? "study" : "break"}!`,
        });
      }
    } finally {
      isCompleting = false;
    }
  };

  checkTimerCompletion();
  setInterval(checkTimerCompletion, 500);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkTimerCompletion();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === storageKey) checkTimerCompletion();
  });
}