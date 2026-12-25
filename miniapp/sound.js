/* SASHA UP — optional interface sounds (no autoplay, no external assets). */
(() => {
  const button = document.getElementById("soundToggle");
  if (!button) return;

  const STORAGE_KEY = "sasha_up_interface_sound_v1";
  let enabled = false;
  let audioContext = null;

  try { enabled = localStorage.getItem(STORAGE_KEY) === "on"; } catch {}

  function paint() {
    button.setAttribute("aria-pressed", String(enabled));
    button.setAttribute("aria-label", enabled ? "Выключить звуки интерфейса" : "Включить звуки интерфейса");
    button.title = enabled ? "Звуки включены" : "Звуки выключены";
    button.textContent = enabled ? "♪" : "♫";
  }

  function tone(frequency = 620, duration = 0.055, volume = 0.018, delay = 0) {
    if (!enabled) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      audioContext ||= new AudioContextClass();
      if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
      const startAt = audioContext.currentTime + delay;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, startAt);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + duration + 0.015);
    } catch {}
  }

  button.addEventListener("click", () => {
    enabled = !enabled;
    try { localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off"); } catch {}
    paint();
    if (enabled) {
      tone(660, 0.075, 0.022);
      tone(880, 0.09, 0.018, 0.085);
    }
  });

  document.addEventListener("click", event => {
    if (!enabled) return;
    const control = event.target.closest("button,[role='button'],a");
    if (!control || control === button || control.disabled || control.getAttribute("aria-disabled") === "true") return;
    const primary = control.matches(".primary,.finish-button,#saveSet");
    tone(primary ? 560 : 430, primary ? 0.07 : 0.045, primary ? 0.018 : 0.012);
  }, true);

  document.addEventListener("change", event => {
    if (!enabled) return;
    if (event.target.matches("input,select,textarea")) tone(720, 0.04, 0.01);
  }, true);

  paint();
})();
